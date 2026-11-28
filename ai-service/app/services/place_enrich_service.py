from __future__ import annotations

import logging

from pydantic import BaseModel, Field

from app.core.gemini import GeminiClientWrapper
from app.schemas.internal_ai import (
    InternalPlaceEnrichRequest,
    InternalPlaceEnrichResponse,
    PlaceCategoryGroup,
)
from app.services.collector_service import ExternalPlaceCollector

logger = logging.getLogger(__name__)


class PlaceEnrichLlmOutput(BaseModel):
    hashtags: list[str] = Field(
        description="'#'으로 시작하는 데이트 분위기·특징 해시태그 3~4개 (예: #감성_조명, #디저트_맛집)"
    )
    recommended_menus: list[str] = Field(
        description="대표 추천 메뉴 또는 관람 포인트 2~3개"
    )
    avg_price_per_person: int | None = Field(
        default=None,
        description="후기 본문에 실제 메뉴 가격·입장료 숫자가 명시된 경우에만 계산한 1인 지출 비용(원 단위). 가격 근거가 없으면 반드시 null",
    )
    is_indoor: bool = Field(description="실내 데이트 공간 여부 (실내면 true, 야외면 false)")
    one_line_summary: str = Field(
        description="실제 후기에서 확인된 분위기·메뉴·특징 중심의 구체적 1줄 요약 (70자 이내, 상투적 문구 금지)"
    )


def _normalize_hashtag(tag: str) -> str:
    cleaned = tag.strip().replace(" ", "_")
    if not cleaned:
        return ""
    return cleaned if cleaned.startswith("#") else f"#{cleaned}"


def _build_heuristic_enrichment(
    payload: InternalPlaceEnrichRequest,
    *,
    snippets: list[str] | None = None,
) -> InternalPlaceEnrichResponse:
    region = payload.address.split()[1] if len(payload.address.split()) > 1 else "서울"
    cat = payload.category_group

    if cat == PlaceCategoryGroup.CAFE:
        tags = ["#카페", f"#{region}_카페", "#실내_데이트"]
        price = None
        indoor = True
    elif cat == PlaceCategoryGroup.RESTAURANT:
        tags = ["#음식점", f"#{region}_맛집", "#커플_식사"]
        price = None
        indoor = True
    elif cat == PlaceCategoryGroup.EXHIBITION:
        tags = ["#전시_문화", f"#{region}_전시", "#실내_데이트"]
        price = None
        indoor = True
    elif cat == PlaceCategoryGroup.ACTIVITY:
        tags = ["#액티비티", "#이색_체험", "#실내_데이트"]
        price = None
        indoor = True
    elif cat == PlaceCategoryGroup.PARK:
        tags = ["#산책_코스", "#야외_힐링", f"#{region}_산책"]
        price = 0
        indoor = False
    else:
        tags = [f"#{region}_스팟", "#데이트"]
        price = None
        indoor = True

    # Never fabricate fake food menus or repetitive canned blurbs when reviews are absent.
    first_snippet = (snippets or [None])[0]
    summary = first_snippet[:90].rstrip() if first_snippet else ""

    return InternalPlaceEnrichResponse(
        place_id=payload.place_id,
        hashtags=tags,
        recommended_menus=[],
        avg_price_per_person=price,
        is_indoor=indoor,
        one_line_summary=summary,
    )


class PlaceEnrichService:
    """[F-08] Enriches a place once on-demand with Gemini (`gemini-3.8-flash`) only when real reviews exist."""

    def __init__(
        self,
        gemini: GeminiClientWrapper | None = None,
        collector: ExternalPlaceCollector | None = None,
    ) -> None:
        self._gemini = gemini or GeminiClientWrapper()
        self._collector = collector or ExternalPlaceCollector()

    async def enrich_place(
        self, payload: InternalPlaceEnrichRequest
    ) -> InternalPlaceEnrichResponse:
        snippets = await self._collector.collect_place_snippets(
            name=payload.name,
            address=payload.address,
            category_group=payload.category_group,
        )

        # Skip Gemini completely (0 LLM tokens) when no real external reviews exist.
        if not snippets or not self._gemini.is_configured:
            return _build_heuristic_enrichment(payload, snippets=snippets)

        compact_snippets = [s.strip()[:110] for s in snippets[:3] if s.strip()]
        joined_snippets = "\n".join(f"- {s}" for s in compact_snippets)
        prompt = (
            f"장소:{payload.name}({payload.category_group.value}) / {payload.address}\n"
            f"후기:\n{joined_snippets}\n"
            "위 후기에 근거해 한국어 메타데이터를 추출하세요.\n"
            "- one_line_summary: '인근에서 방문하기 좋은' 같은 뻔한 문구 없이 후기 속 분위기·대표메뉴·장점을 70자 이내 1줄로 요약\n"
            "- recommended_menus: 후기에서 확인된 메뉴·포인트 최대 3개(없으면 빈 배열)\n"
            "- avg_price_per_person: 후기에 명시된 가격이 없으면 반드시 null"
        )

        try:
            llm_out = self._gemini.generate_structured(
                prompt=prompt,
                schema_cls=PlaceEnrichLlmOutput,
                system_instruction=(
                    "한국 장소 리뷰 요약기. 후기에 있는 사실만 간결하게 JSON으로 추출하세요."
                ),
            )
            tags = [
                normalized
                for raw in llm_out.hashtags
                if (normalized := _normalize_hashtag(raw))
            ][:5]
            if not tags:
                tags = _build_heuristic_enrichment(payload, snippets=snippets).hashtags

            return InternalPlaceEnrichResponse(
                place_id=payload.place_id,
                hashtags=tags,
                recommended_menus=llm_out.recommended_menus[:4],
                avg_price_per_person=llm_out.avg_price_per_person,
                is_indoor=llm_out.is_indoor,
                one_line_summary=llm_out.one_line_summary.strip()[:280],
            )
        except Exception as exc:
            logger.warning(
                "Gemini place enrich failed for placeId=%s (%s); using heuristic fallback.",
                payload.place_id,
                exc,
            )
            return _build_heuristic_enrichment(payload, snippets=snippets)

