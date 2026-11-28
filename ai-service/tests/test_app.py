from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient

from app.api.v1.internal_ai import (
    get_course_generate_service,
    get_place_enrich_service,
)
from app.main import app
from app.services.collector_service import ExternalPlaceCollector
from app.services.course_generate_service import (
    CourseGenerateService,
    CourseSelectLlmOutput,
    SelectedStopLlmItem,
)
from app.services.place_enrich_service import PlaceEnrichLlmOutput, PlaceEnrichService

client = TestClient(app)


def _sample_candidate(
    place_id: int,
    name: str,
    category_group: str,
    lat: float,
    lng: float,
    price: int = 18000,
) -> dict[str, Any]:
    return {
        "id": place_id,
        "externalProvider": "KAKAO",
        "externalPlaceId": f"kakao-{place_id}",
        "name": name,
        "categoryGroup": category_group,
        "foodCategory": "일식" if category_group == "RESTAURANT" else None,
        "subCategory": None,
        "address": "서울 성동구 성수동2가",
        "latitude": lat,
        "longitude": lng,
        "phone": None,
        "placeUrl": f"https://place.map.kakao.com/{place_id}",
        "thumbnailUrl": None,
        "avgPricePerPerson": price,
        "isIndoor": True,
        "hashtags": ["#성수_데이트"],
        "recommendedMenus": [],
        "aiSummary": "감각적인 성수 데이트 스팟",
        "eventStartDate": None,
        "eventEndDate": None,
    }


def test_health_endpoint() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "UP"
    assert body["service"] == "dayt-ai-service"
    assert body["defaultModel"] == "gemini-3.8-flash"
    assert "geminiKeyConfigured" in body


def test_openapi_matches_internal_ai_camel_case_contract() -> None:
    response = client.get("/openapi.json")
    assert response.status_code == 200
    spec = response.json()

    paths = spec["paths"]
    assert "/internal/ai/v1/courses/generate" in paths
    assert "/internal/ai/v1/places/enrich" in paths

    schemas = spec["components"]["schemas"]
    enrich_props = schemas["InternalPlaceEnrichResponse"]["properties"]
    assert {
        "placeId",
        "hashtags",
        "recommendedMenus",
        "avgPricePerPerson",
        "isIndoor",
        "oneLineSummary",
    } <= set(enrich_props.keys())

    course_gen_props = schemas["InternalAiCourseGenerateRequest"]["properties"]
    assert {"condition", "candidatePlaces"} <= set(course_gen_props.keys())


def test_place_enrich_with_mocked_gemini() -> None:
    class FakeGemini:
        is_configured = True

        def generate_structured(self, **kwargs: Any) -> PlaceEnrichLlmOutput:
            return PlaceEnrichLlmOutput(
                hashtags=["분위기 맛집", "#디저트_추천", "#채광_맛집"],
                recommended_menus=["무화과 타르트", "핸드드립 커피"],
                avg_price_per_person=12000,
                is_indoor=True,
                one_line_summary="통창 채광과 수제 타르트가 매력적인 성수 로스터리 카페입니다.",
            )

    class StubCollector(ExternalPlaceCollector):
        async def collect_place_snippets(self, **kwargs: Any) -> list[str]:
            return ["성수동 무화과 타르트와 핸드드립이 맛있는 채광 좋은 카페 후기"]

    app.dependency_overrides[get_place_enrich_service] = lambda: PlaceEnrichService(
        gemini=FakeGemini(),  # type: ignore[arg-type]
        collector=StubCollector(),
    )
    try:
        response = client.post(
            "/internal/ai/v1/places/enrich",
            json={
                "placeId": 42,
                "name": "성수 햇살 로스터리",
                "address": "서울 성동구 연무장길 10",
                "categoryGroup": "CAFE",
            },
        )
        assert response.status_code == 200
        body = response.json()
        assert body["placeId"] == 42
        assert body["hashtags"] == ["#분위기_맛집", "#디저트_추천", "#채광_맛집"]
        assert body["recommendedMenus"] == ["무화과 타르트", "핸드드립 커피"]
        assert body["avgPricePerPerson"] == 12000
        assert body["isIndoor"] is True
        assert "로스터리" in body["oneLineSummary"]
    finally:
        app.dependency_overrides.clear()


def test_place_enrich_skips_gemini_when_no_real_snippets() -> None:
    called = False

    class GuardGemini:
        is_configured = True

        def generate_structured(self, **kwargs: Any) -> PlaceEnrichLlmOutput:
            nonlocal called
            called = True
            raise AssertionError("Gemini must NOT be called when snippets are empty")

    class EmptyCollector(ExternalPlaceCollector):
        async def collect_place_snippets(self, **kwargs: Any) -> list[str]:
            return []

    app.dependency_overrides[get_place_enrich_service] = lambda: PlaceEnrichService(
        gemini=GuardGemini(),  # type: ignore[arg-type]
        collector=EmptyCollector(),
    )
    try:
        response = client.post(
            "/internal/ai/v1/places/enrich",
            json={
                "placeId": 99,
                "name": "아싸구내식당매점",
                "address": "인천 남동구 남동서로53번길 71",
                "categoryGroup": "RESTAURANT",
            },
        )
        assert response.status_code == 200
        assert called is False
        body = response.json()
        assert body["oneLineSummary"] == ""
        assert body["recommendedMenus"] == []
    finally:
        app.dependency_overrides.clear()


def test_course_generate_filters_hallucinated_ids_and_builds_polyline() -> None:
    class FakeGemini:
        is_configured = True

        def generate_structured(self, **kwargs: Any) -> CourseSelectLlmOutput:
            # Includes hallucinated place_id=99999 which MUST be filtered out!
            return CourseSelectLlmOutput(
                suggested_title="비 오는 날 성수 아늑한 일식 & 카페 루트",
                ai_reason="실내 동선 위주로 짧은 도보 거리 내에 식사와 디저트를 연결했습니다.",
                selected_stops=[
                    SelectedStopLlmItem(
                        place_id=101,
                        estimated_cost=36000,
                        stay_minutes=70,
                        memo="오픈 직후 방문 추천",
                    ),
                    SelectedStopLlmItem(
                        place_id=99999,
                        estimated_cost=50000,
                        stay_minutes=60,
                        memo="환각 장소 (제거되어야 함)",
                    ),
                    SelectedStopLlmItem(
                        place_id=102,
                        estimated_cost=22000,
                        stay_minutes=60,
                        memo="창가 좌석 디저트 타임",
                    ),
                ],
            )

    app.dependency_overrides[get_course_generate_service] = (
        lambda: CourseGenerateService(gemini=FakeGemini())  # type: ignore[arg-type]
    )
    try:
        payload = {
            "condition": {
                "regionKeyword": "성수역",
                "themeTags": ["감성 카페", "맛집 투어"],
                "foodCategories": ["일식"],
                "budgetPerPerson": 35000,
                "timeSlot": "HALF_DAY",
                "moodKeywords": ["비 오는 날"],
            },
            "candidatePlaces": [
                _sample_candidate(101, "연무장 카츠", "RESTAURANT", 37.5445, 127.0560, 18000),
                _sample_candidate(102, "성수 햇살 로스터리", "CAFE", 37.5439, 127.0582, 11000),
            ],
        }
        response = client.post("/internal/ai/v1/courses/generate", json=payload)
        assert response.status_code == 200
        body = response.json()
        assert body["suggestedTitle"] == "비 오는 날 성수 아늑한 일식 & 카페 루트"
        assert len(body["places"]) == 2
        assert [p["place"]["id"] for p in body["places"]] == [101, 102]
        assert body["places"][0]["travelMinutesToNext"] >= 1
        assert body["places"][1]["travelMinutesToNext"] == 0
        assert body["totalEstimatedCost"] == 58000
        assert len(body["routePolyline"]) == 2
    finally:
        app.dependency_overrides.clear()


def test_course_generate_empty_candidates_returns_400_error_contract() -> None:
    payload = {
        "condition": {
            "regionKeyword": "성수역",
            "themeTags": ["감성 카페"],
            "budgetPerPerson": 30000,
            "timeSlot": "HALF_DAY",
        },
        "candidatePlaces": [],
    }
    response = client.post("/internal/ai/v1/courses/generate", json=payload)
    assert response.status_code == 400
    body = response.json()
    assert body["code"] == "INVALID_INPUT"
    assert "timestamp" in body


def test_course_generate_strictly_filters_selected_themes_and_excludes_unrequested_festivals() -> None:
    class FallbackGemini:
        is_configured = False

    app.dependency_overrides[get_course_generate_service] = (
        lambda: CourseGenerateService(gemini=FallbackGemini())  # type: ignore[arg-type]
    )
    try:
        festival_cand = _sample_candidate(201, "성수 거리 축제", "EXHIBITION", 37.5442, 127.0541, 0)
        festival_cand["externalProvider"] = "TOUR_API"
        festival_cand["subCategory"] = "축제·행사"
        festival_cand["eventStartDate"] = "2026-01-01"
        festival_cand["eventEndDate"] = "2026-12-31"

        payload = {
            "condition": {
                "regionKeyword": "성수역",
                "targetDate": "2026-11-28",
                "themeTags": ["감성 카페", "전시·문화"],
                "foodCategories": ["일식"],
                "budgetPerPerson": 30000,
                "timeSlot": "HALF_DAY",
            },
            "candidatePlaces": [
                festival_cand,
                _sample_candidate(202, "성수 카츠", "RESTAURANT", 37.5440, 127.0550, 18000),
                _sample_candidate(203, "서울숲 공원", "PARK", 37.5443, 127.0374, 0),
                _sample_candidate(204, "성수 로스터리", "CAFE", 37.5449, 127.0523, 10000),
                _sample_candidate(205, "미디어 전시관", "EXHIBITION", 37.5469, 127.0449, 15000),
            ],
        }
        response = client.post("/internal/ai/v1/courses/generate", json=payload)
        assert response.status_code == 200
        selected_ids = {p["place"]["id"] for p in response.json()["places"]}
        assert selected_ids == {204, 205}
    finally:
        app.dependency_overrides.clear()


def test_course_generate_prioritizes_indie_cafes_and_caps_cafes_in_half_day_and_evening() -> None:
    class FallbackGemini:
        is_configured = False

    app.dependency_overrides[get_course_generate_service] = (
        lambda: CourseGenerateService(gemini=FallbackGemini())  # type: ignore[arg-type]
    )
    try:
        mega = _sample_candidate(301, "메가MGC커피 성수점", "CAFE", 37.5445, 127.0558, 4000)
        starbucks = _sample_candidate(302, "스타벅스 성수역점", "CAFE", 37.5446, 127.0559, 6500)
        indie = _sample_candidate(303, "온기 로스터리 성수", "CAFE", 37.5450, 127.0540, 11000)
        indie["subCategory"] = "디저트카페"
        restaurant = _sample_candidate(304, "연무장 소바", "RESTAURANT", 37.5440, 127.0550, 18000)
        exhibition = _sample_candidate(305, "성수 아트 갤러리", "EXHIBITION", 37.5455, 127.0530, 15000)

        for slot in ("HALF_DAY", "EVENING"):
            payload = {
                "condition": {
                    "regionKeyword": "성수역",
                    "themeTags": ["감성 카페", "맛집 투어"],
                    "foodCategories": ["일식"],
                    "budgetPerPerson": 35000,
                    "timeSlot": slot,
                },
                "candidatePlaces": [mega, starbucks, indie, restaurant, exhibition],
            }
            response = client.post("/internal/ai/v1/courses/generate", json=payload)
            assert response.status_code == 200
            places = response.json()["places"]
            cafes = [p["place"] for p in places if p["place"]["categoryGroup"] == "CAFE"]
            assert len(cafes) == 1
            assert cafes[0]["id"] == 303
    finally:
        app.dependency_overrides.clear()


def test_course_generate_blocks_duplicate_bowling_and_excess_cafe_from_llm_output() -> None:
    class DuplicatePickingGemini:
        is_configured = True

        def generate_structured(self, **kwargs: Any) -> CourseSelectLlmOutput:
            # Simulates Gemini picking 2 bowling alleys and 2 cafes in HALF_DAY
            return CourseSelectLlmOutput(
                suggested_title="성수 액티비티 & 카페 코스",
                ai_reason="볼링과 카페를 연속으로 즐기는 코스",
                selected_stops=[
                    SelectedStopLlmItem(place_id=401, estimated_cost=30000, stay_minutes=70, memo="볼링 1"),
                    SelectedStopLlmItem(place_id=402, estimated_cost=30000, stay_minutes=70, memo="볼링 2"),
                    SelectedStopLlmItem(place_id=404, estimated_cost=18000, stay_minutes=60, memo="카페 1"),
                    SelectedStopLlmItem(place_id=405, estimated_cost=16000, stay_minutes=60, memo="카페 2"),
                ],
            )

    app.dependency_overrides[get_course_generate_service] = (
        lambda: CourseGenerateService(gemini=DuplicatePickingGemini())  # type: ignore[arg-type]
    )
    try:
        bowl1 = _sample_candidate(401, "성수 락볼링장", "ACTIVITY", 37.5441, 127.0551, 15000)
        bowl1["subCategory"] = "볼링장"
        bowl2 = _sample_candidate(402, "건대 스트라이크 볼링센터", "ACTIVITY", 37.5442, 127.0552, 15000)
        bowl2["subCategory"] = "볼링장"
        workshop = _sample_candidate(403, "성수 향수 조향공방", "ACTIVITY", 37.5448, 127.0545, 38000)
        workshop["subCategory"] = "공방"
        cafe1 = _sample_candidate(404, "성수 로스터리", "CAFE", 37.5449, 127.0523, 10000)
        cafe2 = _sample_candidate(405, "투썸플레이스 성수점", "CAFE", 37.5440, 127.0560, 8000)
        festival = _sample_candidate(406, "미요청 축제", "EXHIBITION", 37.5443, 127.0541, 0)
        festival["subCategory"] = "축제·행사"
        festival["eventStartDate"] = "2026-01-01"
        festival["eventEndDate"] = "2026-12-31"

        payload = {
            "condition": {
                "regionKeyword": "성수역",
                "themeTags": ["액티비티"],
                "budgetPerPerson": 50000,
                "timeSlot": "HALF_DAY",
            },
            "candidatePlaces": [bowl1, bowl2, workshop, cafe1, cafe2, festival],
        }
        response = client.post("/internal/ai/v1/courses/generate", json=payload)
        assert response.status_code == 200
        selected_ids = [p["place"]["id"] for p in response.json()["places"]]
        # Duplicate bowling (402), excess cafe (405), and unrequested festival (406) must NOT appear
        assert 402 not in selected_ids
        assert 405 not in selected_ids
        assert 406 not in selected_ids
        assert 401 in selected_ids
        assert 404 in selected_ids
        assert 403 in selected_ids
    finally:
        app.dependency_overrides.clear()


def test_single_activity_theme_pairs_diverse_activity_with_companion_cafe_or_dining() -> None:
    class FallbackGemini:
        is_configured = False

    app.dependency_overrides[get_course_generate_service] = (
        lambda: CourseGenerateService(gemini=FallbackGemini())  # type: ignore[arg-type]
    )
    try:
        bowl1 = _sample_candidate(501, "성수 볼링클럽", "ACTIVITY", 37.5441, 127.0551, 15000)
        bowl2 = _sample_candidate(502, "성수 스타 볼링장", "ACTIVITY", 37.5442, 127.0552, 15000)
        escape = _sample_candidate(503, "성수 키이스케이프 방탈출", "ACTIVITY", 37.5446, 127.0547, 25000)
        cafe = _sample_candidate(504, "연무장 무드 카페", "CAFE", 37.5451, 127.0541, 11000)
        festival = _sample_candidate(505, "주말 야시장 축제", "EXHIBITION", 37.5453, 127.0539, 0)
        festival["eventStartDate"] = "2026-01-01"
        festival["eventEndDate"] = "2026-12-31"

        payload = {
            "condition": {
                "regionKeyword": "성수역",
                "themeTags": ["액티비티"],
                "budgetPerPerson": 50000,
                "timeSlot": "HALF_DAY",
            },
            "candidatePlaces": [bowl1, bowl2, escape, cafe, festival],
        }
        response = client.post("/internal/ai/v1/courses/generate", json=payload)
        assert response.status_code == 200
        selected = response.json()["places"]
        selected_ids = [p["place"]["id"] for p in selected]
        assert len(selected_ids) == 3
        assert 505 not in selected_ids
        assert not (501 in selected_ids and 502 in selected_ids)
        assert 503 in selected_ids
        assert 504 in selected_ids
    finally:
        app.dependency_overrides.clear()
