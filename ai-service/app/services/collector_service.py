from __future__ import annotations

import logging
import re

import httpx

from app.core.config import Settings, get_settings
from app.schemas.internal_ai import PlaceCategoryGroup

logger = logging.getLogger(__name__)

_HTML_TAG_RE = re.compile(r"<[^>]+>")
_WHITESPACE_RE = re.compile(r"\s+")
_NON_ALNUM_KO_RE = re.compile(r"[^0-9a-zA-Z가-힣\s]")

_SPONSORED_MARKERS = (
    "협찬",
    "제공받",
    "제공 받",
    "무료제공",
    "무료 제공",
    "무료로 제공",
    "서비스를 제공",
    "식사권",
    "원고료",
    "소정의",
    "초대받아",
    "초대를 받아",
    "지원받아",
    "대가를",
    "체험단",
    "서포터즈",
    "기자단",
    "유료광고",
    "#광고",
    "[광고]",
    "리뷰노트",
    "미블",
    "레뷰",
    "디너의여왕",
    "서울오빠",
    "강남맛집",
    "체리뷰",
    "파블로",
    "놀러와체험단",
    "제품만을",
)


def _strip_html(text: str) -> str:
    cleaned = _HTML_TAG_RE.sub("", text)
    cleaned = (
        cleaned.replace("&quot;", '"')
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&#39;", "'")
    )
    return _WHITESPACE_RE.sub(" ", cleaned).strip()


def _is_sponsored(text: str) -> bool:
    lowered = text.lower()
    return any(marker in lowered for marker in _SPONSORED_MARKERS)


def _is_relevant_to_place(place_name: str, text: str) -> bool:
    cleaned_name = _NON_ALNUM_KO_RE.sub(" ", place_name).strip()
    compact_name = cleaned_name.replace(" ", "")
    compact_text = _NON_ALNUM_KO_RE.sub("", text)
    if len(compact_name) >= 2 and compact_name in compact_text:
        return True
    tokens = [t for t in cleaned_name.split() if len(t) >= 2]
    if not tokens:
        return True
    return any(token in compact_text for token in tokens)


def _truncate_snippet(text: str, max_len: int = 100) -> str:
    if len(text) <= max_len:
        return text
    return text[: max_len - 1].rstrip() + "…"


class ExternalPlaceCollector:
    """[F-07] Collects non-sponsored Naver Blog review snippets & TourAPI spot metadata."""

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()

    @property
    def _naver_configured(self) -> bool:
        cid = self._settings.naver_client_id.strip()
        csec = self._settings.naver_client_secret.strip()
        return (
            bool(cid)
            and bool(csec)
            and not cid.startswith("your_")
            and not csec.startswith("your_")
        )

    @property
    def _tour_api_configured(self) -> bool:
        key = self._settings.tour_api_service_key.strip()
        return bool(key) and not key.startswith("your_")

    async def collect_place_snippets(
        self,
        *,
        name: str,
        address: str,
        category_group: PlaceCategoryGroup,
    ) -> list[str]:
        snippets: list[str] = []

        if self._naver_configured:
            snippets.extend(await self._fetch_naver_blog_snippets(name, address))

        if self._tour_api_configured and category_group in {
            PlaceCategoryGroup.EXHIBITION,
            PlaceCategoryGroup.PARK,
            PlaceCategoryGroup.ACTIVITY,
        }:
            snippets.extend(await self._fetch_tour_api_snippets(name))

        # Keep at most 3 concise snippets to bound LLM input tokens cleanly;
        # return [] when no real external info exists so LLM enrichment is skipped (0 tokens).
        return snippets[:3]

    async def _fetch_naver_blog_snippets(
        self, name: str, address: str
    ) -> list[str]:
        region = address.split()[1] if len(address.split()) > 1 else ""
        query = f"{region} {name} 후기".strip()
        headers = {
            "X-Naver-Client-Id": self._settings.naver_client_id.strip(),
            "X-Naver-Client-Secret": self._settings.naver_client_secret.strip(),
        }
        try:
            async with httpx.AsyncClient(timeout=3.5) as client:
                resp = await client.get(
                    "https://openapi.naver.com/v1/search/blog.json",
                    params={"query": query, "display": 8, "sort": "sim"},
                    headers=headers,
                )
                if resp.status_code != 200:
                    return []
                items = resp.json().get("items", [])
                results: list[str] = []
                for item in items:
                    title = _strip_html(str(item.get("title", "")))
                    desc = _strip_html(str(item.get("description", "")))
                    combined = f"{title} - {desc}".strip(" -")
                    if not combined:
                        continue
                    if _is_sponsored(combined):
                        continue
                    if not _is_relevant_to_place(name, combined):
                        continue
                    results.append(_truncate_snippet(desc or title, 100))
                    if len(results) >= 3:
                        break
                return results
        except Exception as exc:
            logger.debug("Naver blog snippet collection skipped: %s", exc)
            return []

    async def _fetch_tour_api_snippets(self, name: str) -> list[str]:
        params = {
            "serviceKey": self._settings.tour_api_service_key.strip(),
            "MobileOS": "ETC",
            "MobileApp": "DayT",
            "_type": "json",
            "keyword": name,
            "numOfRows": 3,
            "pageNo": 1,
        }
        try:
            async with httpx.AsyncClient(timeout=3.5) as client:
                resp = await client.get(
                    "https://apis.data.go.kr/B551011/KorService1/searchKeyword1",
                    params=params,
                )
                if resp.status_code != 200:
                    return []
                body = resp.json()
                raw_items = (
                    body.get("response", {})
                    .get("body", {})
                    .get("items", {})
                    .get("item", [])
                )
                if isinstance(raw_items, dict):
                    raw_items = [raw_items]
                results: list[str] = []
                for entry in raw_items:
                    title = str(entry.get("title", "")).strip()
                    addr = str(entry.get("addr1", "")).strip()
                    if title:
                        results.append(f"한국관광공사 등록 명소: {title} ({addr})")
                return results
        except Exception as exc:
            logger.debug("TourAPI snippet collection skipped: %s", exc)
            return []

