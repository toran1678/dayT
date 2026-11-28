from __future__ import annotations

import logging
import math

from pydantic import BaseModel, Field

from app.core.exceptions import AppError
from app.core.gemini import GeminiClientWrapper
from app.schemas.internal_ai import (
    CoursePlaceDetailItem,
    CourseRecommendationPreview,
    CourseRecommendRequest,
    DateTheme,
    DateTimeSlot,
    InternalAiCourseGenerateRequest,
    LatLngPoint,
    PlaceCategoryGroup,
    PlaceDetail,
)

logger = logging.getLogger(__name__)

_EARTH_RADIUS_METERS = 6_371_000.0
_URBAN_DETOUR_FACTOR = 1.25
_WALKING_METERS_PER_MIN = 67.0


class SelectedStopLlmItem(BaseModel):
    place_id: int = Field(description="반드시 candidatePlaces 목록에 존재하는 후보 장소 id")
    estimated_cost: int = Field(description="2인 기준 해당 장소 예상 지출 비용(원 단위 정수)")
    stay_minutes: int = Field(description="권장 체류 시간(분 단위 정수, 보통 45~100)")
    memo: str = Field(description="해당 장소 방문 순서 팁 및 추천 포인트 (60자 이내)")


class CourseSelectLlmOutput(BaseModel):
    suggested_title: str = Field(description="감성적이고 직관적인 데이트 코스 제목 (40자 이내)")
    ai_reason: str = Field(
        description="동선 흐름·예산·분위기 측면에서 이 코스를 추천하는 이유 (150자 이내)"
    )
    selected_stops: list[SelectedStopLlmItem] = Field(
        description="방문 순서대로 정렬된 2~4개의 경유지 목록 (반드시 제공된 후보 ID만 사용)"
    )


def _estimate_walking_minutes(a: PlaceDetail, b: PlaceDetail) -> int:
    if a.id == b.id:
        return 0
    d_lat = math.radians(b.latitude - a.latitude)
    d_lon = math.radians(b.longitude - a.longitude)
    lat1 = math.radians(a.latitude)
    lat2 = math.radians(b.latitude)
    sin_val = (
        math.sin(d_lat / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(d_lon / 2) ** 2
    )
    straight_m = 2 * _EARTH_RADIUS_METERS * math.atan2(
        math.sqrt(sin_val), math.sqrt(max(0.0, 1.0 - sin_val))
    )
    if straight_m < 15.0:
        return 1
    return max(1, round((straight_m * _URBAN_DETOUR_FACTOR) / _WALKING_METERS_PER_MIN))


def _target_stop_count(slot: DateTimeSlot, candidate_count: int) -> int:
    if slot == DateTimeSlot.ALL_DAY:
        desired = 5 if candidate_count >= 5 else 4
    elif slot == DateTimeSlot.HALF_DAY:
        desired = 3
    else:  # EVENING
        desired = 3 if candidate_count >= 3 else 2
    return max(1, min(desired, candidate_count))


def _default_stay_minutes(
    cat: PlaceCategoryGroup, slot: DateTimeSlot = DateTimeSlot.HALF_DAY
) -> int:
    if slot == DateTimeSlot.ALL_DAY:
        if cat == PlaceCategoryGroup.RESTAURANT:
            return 90
        if cat in {PlaceCategoryGroup.EXHIBITION, PlaceCategoryGroup.ACTIVITY}:
            return 110
        if cat == PlaceCategoryGroup.PARK:
            return 70
        if cat == PlaceCategoryGroup.CAFE:
            return 75
        return 60

    if slot == DateTimeSlot.EVENING:
        if cat == PlaceCategoryGroup.RESTAURANT:
            return 80
        if cat == PlaceCategoryGroup.CAFE:
            return 70
        return 60

    # HALF_DAY
    if cat == PlaceCategoryGroup.RESTAURANT:
        return 70
    if cat in {PlaceCategoryGroup.EXHIBITION, PlaceCategoryGroup.ACTIVITY}:
        return 85
    if cat == PlaceCategoryGroup.CAFE:
        return 60
    return 55


def _default_two_person_cost(place: PlaceDetail, budget_per_person: int = 0) -> int:
    if place.avg_price_per_person is not None and place.avg_price_per_person > 0:
        return max(0, place.avg_price_per_person * 2)
    if place.category_group == PlaceCategoryGroup.PARK:
        return 0
    target_two = budget_per_person * 2 if budget_per_person > 0 else 0
    if target_two > 0:
        if place.category_group == PlaceCategoryGroup.RESTAURANT:
            return max(30000, round(target_two * 0.55 / 1000) * 1000)
        if place.category_group == PlaceCategoryGroup.CAFE:
            return max(16000, round(target_two * 0.22 / 1000) * 1000)
        return max(20000, round(target_two * 0.23 / 1000) * 1000)
    if place.category_group == PlaceCategoryGroup.CAFE:
        return 18000
    return 36000


_LOW_COST_TAKEOUT_FRANCHISES = (
    "메가커피",
    "메가mgc",
    "컴포즈",
    "빽다방",
    "더벤티",
    "매머드",
    "바나프레소",
    "하삼동",
    "우지커피",
    "텐퍼센트",
    "백억커피",
    "카페인중독",
    "만랩커피",
    "감성커피",
    "테이크아웃커피",
)

_MAINSTREAM_CAFE_FRANCHISES = (
    "스타벅스",
    "투썸플레이스",
    "투썸",
    "이디야",
    "할리스",
    "엔제리너스",
    "파스쿠찌",
    "탐앤탐스",
    "카페베네",
    "공차",
    "커피빈",
    "폴바셋",
    "드롭탑",
    "달콤커피",
    "셀렉토커피",
)


def _cafe_franchise_tier(place: PlaceDetail) -> int:
    if place.category_group != PlaceCategoryGroup.CAFE:
        return 0
    normalized = f"{place.name} {place.sub_category or ''}".lower().replace(" ", "")
    if any(kw in normalized for kw in _LOW_COST_TAKEOUT_FRANCHISES):
        return 2
    if any(kw in normalized for kw in _MAINSTREAM_CAFE_FRANCHISES):
        return 1
    return 0


def _activity_bucket(place: PlaceDetail) -> str:
    combined = f"{place.name} {place.sub_category or ''}".lower().replace(" ", "")
    if "볼링" in combined:
        return "BOWLING"
    if "방탈출" in combined:
        return "ESCAPE"
    if "보드게임" in combined:
        return "BOARD_GAME"
    if "클라이밍" in combined or "볼더링" in combined:
        return "CLIMBING"
    if any(kw in combined for kw in ("사진관", "포토", "네컷", "스튜디오")):
        return "PHOTO"
    if any(kw in combined for kw in ("오락", "스크린", "다트", "당구", "포켓볼", "사격", "vr")):
        return "ARCADE"
    if any(
        kw in combined
        for kw in (
            "공방",
            "원데이",
            "클래스",
            "도예",
            "향수",
            "조향",
            "가죽",
            "목공",
            "비누",
            "베이킹",
            "플라워",
            "터프팅",
            "반지",
            "공예",
        )
    ):
        return "WORKSHOP"
    return f"OTHER_{place.id}"


def _max_cafe_count(slot: DateTimeSlot) -> int:
    return 2 if slot == DateTimeSlot.ALL_DAY else 1


def _max_restaurant_count(slot: DateTimeSlot) -> int:
    return 2 if slot == DateTimeSlot.ALL_DAY else 1


def _is_single_primary_theme(themes: set[DateTheme]) -> bool:
    return (
        len(themes) == 1
        and DateTheme.ANYWHERE not in themes
        and DateTheme.FESTIVAL not in themes
    )


def _matches_food_preference(place: PlaceDetail, cond: CourseRecommendRequest) -> bool:
    if not cond.food_categories or place.category_group != PlaceCategoryGroup.RESTAURANT:
        return True
    return place.food_category is not None and place.food_category in cond.food_categories


def _is_festival_place(place: PlaceDetail) -> bool:
    return (
        place.event_start_date is not None
        or place.event_end_date is not None
        or place.sub_category == "축제·행사"
    )


def _matches_requested_themes(place: PlaceDetail, themes: set[DateTheme]) -> bool:
    if _is_festival_place(place):
        return DateTheme.FESTIVAL in themes
    if not themes or DateTheme.ANYWHERE in themes:
        return True
    allowed: set[PlaceCategoryGroup] = set()
    if DateTheme.FOOD_TOUR in themes:
        allowed.add(PlaceCategoryGroup.RESTAURANT)
    if DateTheme.CAFE in themes:
        allowed.add(PlaceCategoryGroup.CAFE)
    if DateTheme.EXHIBITION in themes:
        allowed.add(PlaceCategoryGroup.EXHIBITION)
    if DateTheme.ACTIVITY in themes:
        allowed.add(PlaceCategoryGroup.ACTIVITY)
    if DateTheme.WALK in themes:
        allowed.add(PlaceCategoryGroup.PARK)
    return place.category_group in allowed


def _matches_allowed_pool(place: PlaceDetail, themes: set[DateTheme]) -> bool:
    if _matches_requested_themes(place, themes):
        return True
    if _is_festival_place(place) or not _is_single_primary_theme(themes):
        return False
    if place.category_group in {PlaceCategoryGroup.CAFE, PlaceCategoryGroup.RESTAURANT}:
        return True
    return (
        (DateTheme.CAFE in themes or DateTheme.FOOD_TOUR in themes)
        and place.category_group == PlaceCategoryGroup.PARK
    )


def _interleave_candidates_by_category(
    candidates: list[PlaceDetail], limit: int = 30
) -> list[PlaceDetail]:
    """Ensure multi-selected themes and activity subtypes are fairly represented, with indie cafes first."""
    buckets: dict[str, list[PlaceDetail]] = {}
    for p in candidates:
        key = "FESTIVAL" if _is_festival_place(p) else p.category_group.value
        buckets.setdefault(key, []).append(p)

    if PlaceCategoryGroup.CAFE.value in buckets:
        buckets[PlaceCategoryGroup.CAFE.value].sort(key=_cafe_franchise_tier)

    if PlaceCategoryGroup.ACTIVITY.value in buckets:
        act_sub_buckets: dict[str, list[PlaceDetail]] = {}
        for p in buckets[PlaceCategoryGroup.ACTIVITY.value]:
            act_sub_buckets.setdefault(_activity_bucket(p), []).append(p)
        mixed_activities: list[PlaceDetail] = []
        sub_lists = list(act_sub_buckets.values())
        sub_idx = 0
        while True:
            added = False
            for lst in sub_lists:
                if sub_idx < len(lst):
                    mixed_activities.append(lst[sub_idx])
                    added = True
            if not added:
                break
            sub_idx += 1
        buckets[PlaceCategoryGroup.ACTIVITY.value] = mixed_activities

    interleaved: list[PlaceDetail] = []
    bucket_lists = list(buckets.values())
    idx = 0
    while len(interleaved) < limit:
        added_any = False
        for lst in bucket_lists:
            if idx < len(lst):
                interleaved.append(lst[idx])
                added_any = True
                if len(interleaved) >= limit:
                    break
        if not added_any:
            break
        idx += 1
    return interleaved


def _score_candidate(place: PlaceDetail, cond: CourseRecommendRequest) -> float:
    score = 10.0
    rainy = any(
        kw in " ".join(cond.mood_keywords) for kw in ("비", "실내", "우천", "눈", "추운")
    )
    if rainy and place.is_indoor is True:
        score += 18.0
    elif rainy and place.is_indoor is False:
        score -= 20.0

    if (
        cond.food_categories
        and place.food_category is not None
        and place.food_category in cond.food_categories
    ):
        score += 16.0

    themes = set(cond.theme_tags)
    primary_bonus = 18.0 if _is_single_primary_theme(themes) else 0.0
    if DateTheme.CAFE in themes and place.category_group == PlaceCategoryGroup.CAFE:
        score += 12.0 + primary_bonus
    if (
        DateTheme.FOOD_TOUR in themes
        and place.category_group == PlaceCategoryGroup.RESTAURANT
    ):
        score += 12.0 + primary_bonus
    if (
        DateTheme.EXHIBITION in themes
        and place.category_group == PlaceCategoryGroup.EXHIBITION
        and not _is_festival_place(place)
    ):
        score += 14.0 + primary_bonus
    if (
        DateTheme.ACTIVITY in themes
        and place.category_group == PlaceCategoryGroup.ACTIVITY
    ):
        score += 14.0 + primary_bonus
    if DateTheme.WALK in themes and place.category_group == PlaceCategoryGroup.PARK:
        score += 14.0 + primary_bonus
    if DateTheme.FESTIVAL in themes and _is_festival_place(place):
        score += 25.0

    franchise_tier = _cafe_franchise_tier(place)
    if franchise_tier == 2:
        score -= 45.0
    elif franchise_tier == 1:
        score -= 25.0

    if place.avg_price_per_person is not None and cond.budget_per_person > 0:
        if place.avg_price_per_person <= cond.budget_per_person:
            score += 6.0
        else:
            score -= 8.0

    return score


def _build_greedy_fallback_selection(
    cond: CourseRecommendRequest,
    candidates: list[PlaceDetail],
) -> CourseSelectLlmOutput:
    theme_set = set(cond.theme_tags)
    filtered = [p for p in candidates if _matches_allowed_pool(p, theme_set)]
    pool = filtered if filtered else candidates

    target_n = _target_stop_count(cond.time_slot, len(pool))
    max_cafes = _max_cafe_count(cond.time_slot)
    max_restaurants = _max_restaurant_count(cond.time_slot)

    scored = sorted(
        pool,
        key=lambda p: _score_candidate(p, cond),
        reverse=True,
    )

    # Build round-robin preference matchers strictly from requested themes
    has_anywhere = not theme_set or DateTheme.ANYWHERE in theme_set
    single_primary = _is_single_primary_theme(theme_set)
    matchers = []
    if has_anywhere or DateTheme.FOOD_TOUR in theme_set:
        matchers.append(
            lambda p: not _is_festival_place(p)
            and p.category_group == PlaceCategoryGroup.RESTAURANT
        )
    if DateTheme.FESTIVAL in theme_set:
        matchers.append(_is_festival_place)
    if has_anywhere or DateTheme.EXHIBITION in theme_set:
        matchers.append(
            lambda p: not _is_festival_place(p)
            and p.category_group == PlaceCategoryGroup.EXHIBITION
        )
    if has_anywhere or DateTheme.ACTIVITY in theme_set:
        matchers.append(
            lambda p: not _is_festival_place(p)
            and p.category_group == PlaceCategoryGroup.ACTIVITY
        )
    if has_anywhere or DateTheme.WALK in theme_set:
        matchers.append(
            lambda p: not _is_festival_place(p)
            and p.category_group == PlaceCategoryGroup.PARK
        )
    if has_anywhere or DateTheme.CAFE in theme_set:
        matchers.append(
            lambda p: not _is_festival_place(p)
            and p.category_group == PlaceCategoryGroup.CAFE
        )

    chosen: list[PlaceDetail] = []
    used_ids: set[int] = set()
    used_activity_buckets: set[str] = set()
    cafe_count = 0
    restaurant_count = 0

    primary_passes = (
        2
        if single_primary
        and any(
            t in theme_set
            for t in (DateTheme.ACTIVITY, DateTheme.EXHIBITION, DateTheme.WALK)
        )
        else 1
    )

    for _ in range(primary_passes):
        for matcher in matchers:
            if len(chosen) >= target_n:
                break
            match = next(
                (
                    p
                    for p in scored
                    if p.id not in used_ids
                    and matcher(p)
                    and _matches_food_preference(p, cond)
                    and not (
                        p.category_group == PlaceCategoryGroup.CAFE
                        and cafe_count >= max_cafes
                    )
                    and not (
                        p.category_group == PlaceCategoryGroup.RESTAURANT
                        and restaurant_count >= max_restaurants
                    )
                    and not (
                        p.category_group == PlaceCategoryGroup.ACTIVITY
                        and _activity_bucket(p) in used_activity_buckets
                    )
                ),
                None,
            )
            if match:
                chosen.append(match)
                used_ids.add(match.id)
                if match.category_group == PlaceCategoryGroup.CAFE:
                    cafe_count += 1
                elif match.category_group == PlaceCategoryGroup.RESTAURANT:
                    restaurant_count += 1
                elif match.category_group == PlaceCategoryGroup.ACTIVITY:
                    used_activity_buckets.add(_activity_bucket(match))

    cafe_passes = (1, max_cafes) if max_cafes > 1 else (max_cafes,)
    for pass_cafe_cap in cafe_passes:
        for candidate in scored:
            if len(chosen) >= target_n:
                break
            if candidate.id in used_ids or not _matches_food_preference(candidate, cond):
                continue
            if candidate.category_group == PlaceCategoryGroup.CAFE and cafe_count >= pass_cafe_cap:
                continue
            if (
                candidate.category_group == PlaceCategoryGroup.RESTAURANT
                and restaurant_count >= max_restaurants
            ):
                continue
            if (
                candidate.category_group == PlaceCategoryGroup.ACTIVITY
                and _activity_bucket(candidate) in used_activity_buckets
            ):
                continue
            chosen.append(candidate)
            used_ids.add(candidate.id)
            if candidate.category_group == PlaceCategoryGroup.CAFE:
                cafe_count += 1
            elif candidate.category_group == PlaceCategoryGroup.RESTAURANT:
                restaurant_count += 1
            elif candidate.category_group == PlaceCategoryGroup.ACTIVITY:
                used_activity_buckets.add(_activity_bucket(candidate))

    # 만약 목표 개수를 채우지 못했더라도 일치하지 않는 식당·중복 업종은 억지로 추가하지 않음
    if not chosen:
        chosen = scored[:target_n]

    # Nearest-neighbor spatial ordering from the first chosen anchor
    ordered: list[PlaceDetail] = [chosen[0]]
    remaining = chosen[1:]
    while remaining:
        last = ordered[-1]
        nearest = min(remaining, key=lambda nxt: _estimate_walking_minutes(last, nxt))
        ordered.append(nearest)
        remaining.remove(nearest)

    theme_str = (
        " · ".join(t.value for t in cond.theme_tags[:2])
        if cond.theme_tags
        else "맞춤 감성"
    )
    mood_prefix = f"{cond.mood_keywords[0]} " if cond.mood_keywords else ""
    title = f"{mood_prefix}{cond.region_keyword} {theme_str} 데이트 루트"[:50]
    reason = (
        f"'{cond.region_keyword}' 주변 실존 핫플 중 테마({theme_str})와 "
        f"1인 예산({cond.budget_per_person:,}원)에 맞춰 도보 이동 피로도를 최소화한 동선으로 구성했어요."
    )

    stops = [
        SelectedStopLlmItem(
            place_id=p.id,
            estimated_cost=_default_two_person_cost(p, cond.budget_per_person),
            stay_minutes=_default_stay_minutes(p.category_group, cond.time_slot),
            memo=p.ai_summary[:55] if p.ai_summary else f"{p.name} 시그니처 코스 즐기기",
        )
        for p in ordered
    ]

    return CourseSelectLlmOutput(
        suggested_title=title,
        ai_reason=reason,
        selected_stops=stops,
    )


def _assemble_preview(
    selection: CourseSelectLlmOutput,
    candidate_map: dict[int, PlaceDetail],
    fallback_cond: CourseRecommendRequest,
    all_candidates: list[PlaceDetail],
) -> CourseRecommendationPreview:
    # Anti-Hallucination & Composition Guard: drop missing IDs, excess cafes/restaurants, and duplicate activity subtypes
    max_cafes = _max_cafe_count(fallback_cond.time_slot)
    max_restaurants = _max_restaurant_count(fallback_cond.time_slot)
    valid_stops: list[SelectedStopLlmItem] = []
    seen_ids: set[int] = set()
    used_activity_buckets: set[str] = set()
    cafe_count = 0
    restaurant_count = 0
    dropped_for_diversity = 0

    for item in selection.selected_stops:
        if item.place_id not in candidate_map or item.place_id in seen_ids:
            continue
        place = candidate_map[item.place_id]
        if place.category_group == PlaceCategoryGroup.CAFE and cafe_count >= max_cafes:
            dropped_for_diversity += 1
            continue
        if (
            place.category_group == PlaceCategoryGroup.RESTAURANT
            and restaurant_count >= max_restaurants
        ):
            dropped_for_diversity += 1
            continue
        if place.category_group == PlaceCategoryGroup.ACTIVITY:
            bucket = _activity_bucket(place)
            if bucket in used_activity_buckets:
                dropped_for_diversity += 1
                continue
            used_activity_buckets.add(bucket)

        valid_stops.append(item)
        seen_ids.add(item.place_id)
        if place.category_group == PlaceCategoryGroup.CAFE:
            cafe_count += 1
        elif place.category_group == PlaceCategoryGroup.RESTAURANT:
            restaurant_count += 1

    if dropped_for_diversity > 0 and valid_stops:
        target_refill = min(
            _target_stop_count(fallback_cond.time_slot, len(all_candidates)),
            len(valid_stops) + dropped_for_diversity,
        )
        scored_replacements = sorted(
            all_candidates,
            key=lambda p: _score_candidate(p, fallback_cond),
            reverse=True,
        )
        for cand in scored_replacements:
            if len(valid_stops) >= target_refill:
                break
            if cand.id in seen_ids or not _matches_food_preference(cand, fallback_cond):
                continue
            if cand.category_group == PlaceCategoryGroup.CAFE and cafe_count >= max_cafes:
                continue
            if (
                cand.category_group == PlaceCategoryGroup.RESTAURANT
                and restaurant_count >= max_restaurants
            ):
                continue
            if (
                cand.category_group == PlaceCategoryGroup.ACTIVITY
                and _activity_bucket(cand) in used_activity_buckets
            ):
                continue

            valid_stops.append(
                SelectedStopLlmItem(
                    place_id=cand.id,
                    estimated_cost=_default_two_person_cost(
                        cand, fallback_cond.budget_per_person
                    ),
                    stay_minutes=_default_stay_minutes(
                        cand.category_group, fallback_cond.time_slot
                    ),
                    memo=(
                        cand.ai_summary[:55]
                        if cand.ai_summary
                        else f"{cand.name} 시그니처 포인트 즐기기"
                    ),
                )
            )
            seen_ids.add(cand.id)
            if cand.category_group == PlaceCategoryGroup.CAFE:
                cafe_count += 1
            elif cand.category_group == PlaceCategoryGroup.RESTAURANT:
                restaurant_count += 1
            elif cand.category_group == PlaceCategoryGroup.ACTIVITY:
                used_activity_buckets.add(_activity_bucket(cand))

    if not valid_stops:
        fallback = _build_greedy_fallback_selection(fallback_cond, all_candidates)
        valid_stops = fallback.selected_stops
        selection = fallback

    detail_items: list[CoursePlaceDetailItem] = []
    polyline: list[LatLngPoint] = []
    total_cost = 0
    total_minutes = 0

    for idx, stop in enumerate(valid_stops):
        place = candidate_map[stop.place_id]
        is_last = idx == len(valid_stops) - 1
        next_place = (
            candidate_map[valid_stops[idx + 1].place_id] if not is_last else None
        )
        travel_mins = (
            _estimate_walking_minutes(place, next_place) if next_place else 0
        )
        cost = max(0, stop.estimated_cost)
        stay = max(20, stop.stay_minutes)

        total_cost += cost
        total_minutes += stay + travel_mins

        detail_items.append(
            CoursePlaceDetailItem(
                visit_order=idx + 1,
                estimated_cost=cost,
                stay_minutes=stay,
                travel_minutes_to_next=travel_mins,
                memo=stop.memo.strip() if stop.memo else None,
                place=place,
            )
        )
        polyline.append(
            LatLngPoint(latitude=place.latitude, longitude=place.longitude)
        )

    # Ensure total minutes match requested slot expectations (e.g. ALL_DAY: 6~8h, HALF_DAY: 3~4h)
    min_target = (
        360
        if fallback_cond.time_slot == DateTimeSlot.ALL_DAY
        else (180 if fallback_cond.time_slot == DateTimeSlot.HALF_DAY else 120)
    )
    if total_minutes < min_target and detail_items:
        deficit = min_target - total_minutes
        add_per_stop = math.ceil(deficit / len(detail_items))
        total_minutes = 0
        for item in detail_items:
            item.stay_minutes += add_per_stop
            total_minutes += item.stay_minutes + item.travel_minutes_to_next

    return CourseRecommendationPreview(
        suggested_title=selection.suggested_title.strip(),
        ai_reason=selection.ai_reason.strip(),
        total_estimated_cost=total_cost,
        total_duration_minutes=total_minutes,
        places=detail_items,
        route_polyline=polyline,
    )


class CourseGenerateService:
    """[F-06] Anti-Hallucination Gemini (`gemini-3.8-flash`) Date Course Builder."""

    def __init__(self, gemini: GeminiClientWrapper | None = None) -> None:
        self._gemini = gemini or GeminiClientWrapper()

    async def generate_course(
        self, payload: InternalAiCourseGenerateRequest
    ) -> CourseRecommendationPreview:
        raw_candidates = payload.candidate_places
        if not raw_candidates:
            raise AppError(
                status_code=400,
                code="INVALID_INPUT",
                message="추천 가능한 후보 장소 목록(candidatePlaces)이 비어 있습니다.",
            )

        cond = payload.condition
        theme_set = set(cond.theme_tags)
        filtered_candidates = [
            p for p in raw_candidates if _matches_allowed_pool(p, theme_set)
        ]
        if not filtered_candidates:
            raise AppError(
                status_code=400,
                code="INVALID_INPUT",
                message="선택하신 데이트 테마에 부합하는 후보 장소가 없습니다.",
            )

        candidates = filtered_candidates
        candidate_map = {p.id: p for p in candidates}
        target_count = _target_stop_count(cond.time_slot, len(candidates))

        if not self._gemini.is_configured:
            fallback_sel = _build_greedy_fallback_selection(cond, candidates)
            return _assemble_preview(fallback_sel, candidate_map, cond, candidates)

        prompt_candidates = _interleave_candidates_by_category(candidates, limit=30)
        candidate_lines = []
        for p in prompt_candidates:
            if p.avg_price_per_person is not None:
                price_val = p.avg_price_per_person
                price_txt = f"1인 {price_val:,}원"
            else:
                price_val = _default_two_person_cost(p) // 2
                price_txt = f"1인 약 {price_val:,}원 (추정가)"

            indoor_txt = (
                "실내"
                if p.is_indoor is True
                else ("야외" if p.is_indoor is False else "실내외")
            )
            tags_txt = ", ".join(p.hashtags[:3])
            event_txt = ""
            if p.event_start_date and p.event_end_date:
                event_txt = f" | [진행 중인 행사/축제 기간: {p.event_start_date} ~ {p.event_end_date}]"
            cafe_hint = " | [대형/테이크아웃 프랜차이즈-후순위]" if _cafe_franchise_tier(p) > 0 else ""
            act_hint = (
                f" | 세부유형={_activity_bucket(p)}"
                if p.category_group == PlaceCategoryGroup.ACTIVITY
                else ""
            )
            candidate_lines.append(
                f"- id={p.id} | {p.name} | 분류={p.category_group.value}"
                f"({p.food_category.value if p.food_category else p.sub_category or ''}) | "
                f"{indoor_txt} | {price_txt}{event_txt}{cafe_hint}{act_hint} | 좌표=({p.latitude:.5f},{p.longitude:.5f}) | 태그=[{tags_txt}]"
            )

        slot_guide = {
            DateTimeSlot.ALL_DAY: "종일 코스 (목표 총 데이트 시간: 6~8시간 / 360~480분, 권장 경유지: 4~5곳, 장소별 체류 시간: 80~120분)",
            DateTimeSlot.HALF_DAY: "반나절 코스 (목표 총 데이트 시간: 3~4시간 / 180~240분, 권장 경유지: 2~3곳, 장소별 체류 시간: 60~85분)",
            DateTimeSlot.EVENING: "저녁 무드 (목표 총 데이트 시간: 2~3시간 / 120~180분, 권장 경유지: 2~3곳, 장소별 체류 시간: 70~90분)",
        }.get(cond.time_slot, "맞춤 코스")

        budget_guide = (
            "예산 무관 (가격에 구애받지 않고 평점과 분위기 최고 핫플레이스 중심)"
            if cond.budget_per_person == 0
            else f"1인 하루 {cond.budget_per_person:,}원 (2인 하루 총 {cond.budget_per_person * 2:,}원 내외)"
        )
        food_req = (
            f"반드시 {', '.join(f.value for f in cond.food_categories)} 식당을 포함할 것"
            if cond.food_categories
            else "음식 메뉴 무관"
        )
        date_line = f"- 데이트 예정 일자: {cond.target_date}\n" if cond.target_date else ""

        theme_names = ", ".join(t.value for t in cond.theme_tags) if cond.theme_tags else "맞춤 코스"
        if DateTheme.FESTIVAL in theme_set:
            festival_rule = "4. 데이트 테마에 '행사·축제'가 포함되어 있으므로 진행 중인 행사·축제 장소를 핵심 스팟으로 포함해 전후 동선과 자연스럽게 연결하세요.\n"
        elif _is_single_primary_theme(theme_set):
            festival_rule = (
                f"4. 사용자가 핵심 테마로 '{theme_names}'를 선택했으므로 해당 테마 장소를 우선 배치하고, "
                "남은 동선은 식사(최대 1곳)·감성 카페(최대 1곳) 등 보조 스팟과 자연스럽게 조합하세요(행사·축제는 제외).\n"
            )
        else:
            festival_rule = f"4. 사용자가 선택한 테마({theme_names})에 해당하는 장소 유형들만 고르게 조합해 구성하고, 선택하지 않은 테마(특히 행사·축제 등)는 절대 포함하지 마세요.\n"

        cafe_limit_txt = (
            "가급적 1곳(최대 2곳)" if cond.time_slot == DateTimeSlot.ALL_DAY else "반드시 최대 1곳"
        )
        rest_limit_txt = "최대 2곳" if cond.time_slot == DateTimeSlot.ALL_DAY else "최대 1곳"

        prompt = (
            f"[데이트 요청 조건]\n"
            f"- 희망 지역: {cond.region_keyword}\n"
            f"{date_line}"
            f"- 테마 (필수 준수): {theme_names}\n"
            f"- 선호 음식: {food_req}\n"
            f"- 1인 하루 총 데이트 예산: {budget_guide}\n"
            f"- 시간대 및 목표 소요 시간 가이드: {slot_guide} (권장 경유지 수: {target_count}곳)\n"
            f"- 분위기 키워드: {', '.join(cond.mood_keywords) or '자연스러운 데이트'}\n\n"
            f"[검증된 실존 후보 장소 풀 (반드시 아래 id 중에서만 선택할 것)]\n"
            + "\n".join(candidate_lines)
            + "\n\n"
            f"위 후보 장소 중 동선이 겹치거나 되돌아가지 않도록 {target_count}곳 내외를 순서대로 골라주세요.\n"
            f"1. 식당을 고를 때는 사용자의 선호 음식 조건({food_req})을 최우선으로 엄격히 일치시키세요. 조건에 맞지 않는 다른 요리 종류(예: 동남아/양식/일식 등)의 식당을 식사 장소로 절대 선정하지 마세요.\n"
            f"2. 각 장소의 예상 비용(estimated_cost)은 제공된 1인 가격(또는 추정가)을 기준으로 2인 총 지출 금액으로 산출하고, "
            f"전체 장소의 예상 비용 합계가 사용자의 예산({budget_guide})에 잘 맞아떨어지도록(2인 총 예산의 75%~100% 수준) 메뉴/주문 수준을 고려해 합리적으로 작성하세요. 터무니없이 적은 금액으로 과소책정하지 마세요.\n"
            f"3. 선택한 시간대 가이드({slot_guide})의 목표 총 소요 시간 범위에 정확히 부합하도록 각 장소의 권장 체류 시간(stay_minutes)을 넉넉하고 현실감 있게 배정하세요.\n"
            f"{festival_rule}"
            f"5. [다양성·감성 기준 엄수] 카페는 {cafe_limit_txt}, 식당은 {rest_limit_txt}만 포함하세요. "
            f"카페를 고를 때는 스타벅스·투썸플레이스·메가커피 등 프랜차이즈(후순위 표기)보다 개성 있는 로컬·디저트·테마 감성 카페를 최우선으로 선정하고(적절한 로컬 카페가 없을 때만 프랜차이즈 허용), "
            f"액티비티는 세부유형이 겹치지 않게(예: 볼링장 2곳, 방탈출 2곳 등 동일 업종 중복 절대 금지) 서로 다른 활동으로 구성하세요.\n"
            f"6. 목록에 없는 place_id는 절대 생성하지 마세요."
        )

        try:
            llm_selection = self._gemini.generate_structured(
                prompt=prompt,
                schema_cls=CourseSelectLlmOutput,
                system_instruction=(
                    "당신은 한국 커플 데이트 동선 설계 전문가 DayT AI입니다. "
                    "반드시 입력된 후보 장소(candidatePlaces)의 id만 사용하여 식당·문화/산책·카페 흐름이 "
                    "자연스럽고 도보 이동이 짧은 코스를 구성하세요."
                ),
            )
            return _assemble_preview(llm_selection, candidate_map, cond, candidates)
        except Exception as exc:
            logger.warning(
                "Gemini course generation failed for region=%s (%s); using spatial fallback.",
                cond.region_keyword,
                exc,
            )
            fallback_sel = _build_greedy_fallback_selection(cond, candidates)
            return _assemble_preview(fallback_sel, candidate_map, cond, candidates)

