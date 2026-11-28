"""Build Flyway V8 search_regions SQL seed from code.go.kr TXT + urban rail XLSX.

Usage (from repo root, using ai-service Python venv or any Python with requests):
  ai-service\\.venv\\Scripts\\python.exe scratch\\build_search_regions_seed.py
  ai-service\\.venv\\Scripts\\python.exe scratch\\build_search_regions_seed.py --dry-run
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import math
import pathlib
import re
import threading
import time
import xml.etree.ElementTree as ET
import zipfile
from typing import Any

import requests

REPO_ROOT = pathlib.Path(__file__).resolve().parents[1]
SEED_DIR = REPO_ROOT / "scratch" / "seed"
DEFAULT_CACHE_PATH = SEED_DIR / "region_coords_cache.jsonl"
DEFAULT_SQL_OUT_PATH = (
    REPO_ROOT
    / "backend"
    / "src"
    / "main"
    / "resources"
    / "db"
    / "migration"
    / "V8__seed_search_regions.sql"
)

LINE_STYLES: dict[str, tuple[str, str]] = {
    "1호선": ("1호선", "#0052A4"),
    "경부선": ("1호선", "#0052A4"),
    "경인선": ("1호선", "#0052A4"),
    "경원선": ("1호선", "#0052A4"),
    "장항선": ("1호선", "#0052A4"),
    "2호선": ("2호선", "#00A84D"),
    "3호선": ("3호선", "#EF7C1C"),
    "일산선": ("3호선", "#EF7C1C"),
    "4호선": ("4호선", "#00A5DE"),
    "안산과천선": ("4호선", "#00A5DE"),
    "진접선": ("4호선", "#00A5DE"),
    "5호선": ("5호선", "#996CAC"),
    "6호선": ("6호선", "#CD7C2F"),
    "7호선": ("7호선", "#747F00"),
    "도시철도 7호선": ("7호선", "#747F00"),
    "8호선": ("8호선", "#E6186C"),
    "수도권 광역철도 8호선": ("8호선", "#E6186C"),
    "서울 도시철도 9호선": ("9호선", "#BDB092"),
    "수도권  도시철도 9호선": ("9호선", "#BDB092"),
    "신분당선": ("신분당선", "#D4003B"),
    "분당선": ("수인분당", "#F5A200"),
    "수인선": ("수인분당", "#F5A200"),
    "경의중앙선": ("경의중앙", "#77C4A3"),
    "인천국제공항선": ("공항철도", "#0090D2"),
    "경춘선": ("경춘선", "#178C72"),
    "경강선": ("경강선", "#0054A6"),
    "서해선": ("서해선", "#8FC31F"),
    "김포도시철도": ("김포골드", "#A17800"),
    "우이신설선": ("우이신설", "#B0CE18"),
    "수도권 경량도시철도 신림선": ("신림선", "#6789CA"),
    "에버라인": ("에버라인", "#509F22"),
    "의정부": ("의정부", "#FD8100"),
    "인천지하철 1호선": ("인천1호선", "#7CA8D5"),
    "인천지하철 2호선": ("인천2호선", "#ED8B00"),
    "자기부상철도": ("자기부상", "#FFCD12"),
    "부산 도시철도 1호선": ("부산1호선", "#F06A00"),
    "부산 도시철도 2호선": ("부산2호선", "#81BF48"),
    "부산 도시철도 3호선": ("부산3호선", "#BB8C00"),
    "부산 경량도시철도 4호선": ("부산4호선", "#217DCB"),
    "부산김해경전철": ("부산김해", "#8652A1"),
    "동해선": ("동해선", "#003DA5"),
    "대구 도시철도 1호선": ("대구1호선", "#D93F5C"),
    "대구 도시철도 2호선": ("대구2호선", "#00AA80"),
    "대구 도시철도 3호선": ("대구3호선", "#FFB100"),
    "대경선": ("대경선", "#1D4ED8"),
    "광주도시철도 1호선": ("광주1호선", "#009088"),
    "대전 도시철도 1호선": ("대전1호선", "#007448"),
}

POPULAR_STATION_PRIORITY: dict[str, int] = {
    "성수역": 100,
    "홍대입구역": 98,
    "강남역": 96,
    "혜화역": 94,
    "한강진역": 92,
    "서울숲역": 91,
    "합정역": 90,
    "이태원역": 89,
    "잠실역": 88,
    "압구정로데오역": 87,
    "안국역": 86,
    "을지로3가역": 85,
    "망원역": 84,
    "인천터미널역": 83,
    "서면역": 82,
    "반월당역": 81,
    "중앙로역": 80,
}


def resolve_input_file(explicit: str | None, default_name: str, glob_pattern: str) -> pathlib.Path:
    if explicit:
        p = pathlib.Path(explicit)
        if not p.is_absolute():
            p = REPO_ROOT / p
        if not p.exists():
            raise FileNotFoundError(f"Input file not found: {p}")
        return p

    preferred = SEED_DIR / default_name
    if preferred.exists():
        return preferred

    matches = sorted(SEED_DIR.glob(glob_pattern))
    if matches:
        return matches[0]
    raise FileNotFoundError(f"No matching '{glob_pattern}' file found in {SEED_DIR}")


def load_kakao_key() -> str:
    env_path = REPO_ROOT / ".env"
    if not env_path.exists():
        raise RuntimeError(f".env file not found at {env_path}")
    for line in env_path.read_text(encoding="utf-8").splitlines():
        if line.startswith("KAKAO_REST_API_KEY="):
            key = line.split("=", 1)[1].strip().strip("\"'")
            if key and not key.startswith("your_"):
                return key
    raise RuntimeError("Valid KAKAO_REST_API_KEY not found in .env")


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def normalize_station_name(raw_name: str) -> str:
    s = re.sub(r"\s+", " ", raw_name).strip()
    if not s:
        return s
    m = re.match(r"^([^()]+?)(\(.+\))$", s)
    if m:
        base, paren = m.group(1).strip(), m.group(2).strip()
        if not base.endswith("역"):
            base = base + "역"
        return f"{base}{paren}"
    if not s.endswith("역"):
        return s + "역"
    return s


def map_line_style(raw_line: str) -> dict[str, str]:
    cleaned = re.sub(r"\s+", " ", raw_line).strip()
    if cleaned in LINE_STYLES:
        label, color = LINE_STYLES[cleaned]
        return {"label": label, "color": color}
    if raw_line in LINE_STYLES:
        label, color = LINE_STYLES[raw_line]
        return {"label": label, "color": color}
    return {"label": cleaned or "도시철도", "color": "#4F46E5"}


def parse_xlsx_stations(xlsx_path: pathlib.Path) -> list[dict[str, Any]]:
    ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(xlsx_path, "r") as z:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in z.namelist():
            root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in root.findall("s:si", ns):
                shared_strings.append(
                    "".join(t.text or "" for t in si.findall(".//s:t", ns))
                )
        sroot = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
        rows: list[dict[str, str]] = []
        for row in sroot.findall(".//s:sheetData/s:row", ns):
            vals: dict[str, str] = {}
            for c in row.findall("s:c", ns):
                col = "".join(ch for ch in c.attrib.get("r", "") if ch.isalpha())
                ctype = c.attrib.get("t")
                v_el = c.find("s:v", ns)
                is_el = c.find("s:is/s:t", ns)
                if is_el is not None and is_el.text is not None:
                    vals[col] = is_el.text
                elif v_el is not None and v_el.text is not None:
                    vals[col] = (
                        shared_strings[int(v_el.text)] if ctype == "s" else v_el.text
                    )
            rows.append(vals)

    clusters: list[dict[str, Any]] = []
    for r in rows[1:]:
        raw_name = (r.get("B") or "").strip()
        line_nm = (r.get("D") or "").strip()
        lat_str = (r.get("J") or "").strip()
        lng_str = (r.get("K") or "").strip()
        addr = re.sub(r"\s+", " ", (r.get("M") or "").strip())
        if not raw_name or not lat_str or not lng_str:
            continue
        lat = float(lat_str)
        lng = float(lng_str)
        norm_name = normalize_station_name(raw_name)
        base_no_paren = re.sub(r"\(.+\)$", "", norm_name).strip()
        line_obj = map_line_style(line_nm)

        addr_tokens = addr.split()
        area_prefix = " ".join(addr_tokens[:2]) if len(addr_tokens) >= 2 else addr

        matched = None
        for c in clusters:
            c_base = re.sub(r"\(.+\)$", "", c["name"]).strip()
            if c_base == base_no_paren and haversine_m(c["lat"], c["lng"], lat, lng) <= 700:
                matched = c
                break

        if matched is not None:
            if all(existing["label"] != line_obj["label"] for existing in matched["lines"]):
                matched["lines"].append(line_obj)
            if "(" in matched["name"] and "(" not in norm_name:
                matched["name"] = norm_name
            if not matched["subLabel"] and addr:
                matched["subLabel"] = addr
                matched["areaPrefix"] = area_prefix
        else:
            clusters.append(
                {
                    "kind": "STATION",
                    "code": f"ST:{(r.get('A') or '').strip() or norm_name}",
                    "depth": 0,
                    "name": norm_name,
                    "rawName": raw_name,
                    "areaPrefix": area_prefix,
                    "subLabel": addr or area_prefix,
                    "lines": [line_obj],
                    "lat": lat,
                    "lng": lng,
                    "priority": POPULAR_STATION_PRIORITY.get(norm_name, 0),
                }
            )

    name_counts: dict[str, int] = {}
    for c in clusters:
        name_counts[c["name"]] = name_counts.get(c["name"], 0) + 1

    for c in clusters:
        if name_counts[c["name"]] > 1 and c["areaPrefix"]:
            c["fullName"] = f"{c['name']} ({c['areaPrefix']})"
        else:
            c["fullName"] = c["name"]
    return clusters


def parse_txt_regions(txt_path: pathlib.Path) -> list[dict[str, Any]]:
    raw = txt_path.read_bytes()
    text = None
    for enc in ("utf-8-sig", "cp949", "euc-kr"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        raise RuntimeError(f"Unsupported encoding for {txt_path}")

    lines = [l for l in text.splitlines() if l.strip()]
    regions: list[dict[str, Any]] = []
    seen_codes: set[str] = set()

    for line in lines[1:]:
        parts = line.split("\t")
        if len(parts) < 3 or parts[2].strip() != "존재":
            continue
        code = parts[0].strip()
        full_name = re.sub(r"\s+", " ", parts[1].strip())
        if len(code) != 10 or not code.endswith("00") or code in seen_codes:
            continue
        seen_codes.add(code)

        tokens = full_name.split()
        if code.endswith("00000000") or len(tokens) == 1:
            depth = 1
            d1, d2, d3 = tokens[0], None, None
            short_name = tokens[0]
            sub_label = "시/도"
        elif code.endswith("00000"):
            depth = 2
            d1 = tokens[0]
            d2 = " ".join(tokens[1:])
            d3 = None
            short_name = d2
            sub_label = d1
        else:
            depth = 3
            d1 = tokens[0]
            if len(tokens) >= 4:
                d2 = " ".join(tokens[1:-1])
                d3 = tokens[-1]
            elif len(tokens) == 3:
                d2 = tokens[1]
                d3 = tokens[2]
            else:
                d2 = None
                d3 = tokens[-1]
            short_name = d3
            sub_label = " ".join(t for t in (d1, d2) if t)

        regions.append(
            {
                "kind": "REGION",
                "code": code,
                "depth": depth,
                "name": short_name,
                "fullName": full_name,
                "depth1": d1,
                "depth2": d2,
                "depth3": d3,
                "subLabel": sub_label,
                "lines": [],
                "priority": 10 if depth == 2 else (5 if depth == 3 else 1),
            }
        )
    return regions


def build_address_fallbacks(full_name: str) -> list[str]:
    candidates = [full_name]
    if full_name == "전남광주통합특별시":
        candidates.extend(["광주광역시", "전라남도"])
    elif full_name.startswith("전남광주통합특별시 "):
        rest = full_name.removeprefix("전남광주통합특별시 ").strip()
        candidates.extend([f"광주광역시 {rest}", f"전라남도 {rest}", rest])
    if full_name.startswith("강원특별자치도"):
        candidates.append(full_name.replace("강원특별자치도", "강원도", 1))
    if full_name.startswith("전북특별자치도"):
        candidates.append(full_name.replace("전북특별자치도", "전라북도", 1))
    if "출장소" in full_name:
        candidates.append(re.sub(r"\s+\S*출장소", "", full_name).strip())
    return list(dict.fromkeys(c for c in candidates if c))


def geocode_regions(
    regions: list[dict[str, Any]],
    cache_path: pathlib.Path,
) -> dict[str, tuple[float, float]]:
    cache: dict[str, tuple[float, float]] = {}
    if cache_path.exists():
        for line in cache_path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            row = json.loads(line)
            if row.get("lat") is not None and row.get("lng") is not None:
                cache[row["code"]] = (float(row["lat"]), float(row["lng"]))

    todo = [r for r in regions if r["code"] not in cache]
    print(f"[GEOCODE] cached={len(cache)}, todo={len(todo)}", flush=True)
    if not todo:
        return cache

    kakao_key = load_kakao_key()
    headers = {"Authorization": f"KakaoAK {kakao_key}"}

    test_resp = requests.get(
        "https://dapi.kakao.com/v2/local/search/address.json",
        headers=headers,
        params={"query": "서울특별시", "size": 1},
        timeout=5,
    )
    test_resp.raise_for_status()

    lock = threading.Lock()
    thread_local = threading.local()
    done_count = 0
    miss_count = 0
    net_errors = 0

    def get_session() -> requests.Session:
        sess = getattr(thread_local, "session", None)
        if sess is None:
            sess = requests.Session()
            sess.headers.update(headers)
            thread_local.session = sess
        return sess

    def resolve_one(reg: dict[str, Any]) -> tuple[str, str, tuple[float, float] | None, bool]:
        sess = get_session()
        lat_lng: tuple[float, float] | None = None
        had_net_error = False
        for q in build_address_fallbacks(reg["fullName"]):
            for attempt in range(3):
                try:
                    resp = sess.get(
                        "https://dapi.kakao.com/v2/local/search/address.json",
                        params={"query": q, "size": 1},
                        timeout=8,
                    )
                    if resp.status_code == 429:
                        time.sleep(0.5 * (attempt + 1))
                        continue
                    resp.raise_for_status()
                    docs = resp.json().get("documents") or []
                    if docs and docs[0].get("y") and docs[0].get("x"):
                        lat_lng = (float(docs[0]["y"]), float(docs[0]["x"]))
                        break
                    break
                except Exception:
                    had_net_error = True
                    time.sleep(0.2 * (attempt + 1))
            if lat_lng is not None:
                break

        if lat_lng is None and not had_net_error:
            for q in build_address_fallbacks(reg["fullName"]):
                try:
                    resp = sess.get(
                        "https://dapi.kakao.com/v2/local/search/keyword.json",
                        params={"query": q, "size": 1},
                        timeout=8,
                    )
                    if resp.status_code == 200:
                        docs = resp.json().get("documents") or []
                        if docs and docs[0].get("y") and docs[0].get("x"):
                            lat_lng = (float(docs[0]["y"]), float(docs[0]["x"]))
                            break
                except Exception:
                    had_net_error = True
        return reg["code"], reg["fullName"], lat_lng, had_net_error

    cache_path.parent.mkdir(parents=True, exist_ok=True)
    with cache_path.open("a", encoding="utf-8") as cache_file:
        pool = concurrent.futures.ThreadPoolExecutor(max_workers=20)
        try:
            futures = [pool.submit(resolve_one, r) for r in todo]
            for fut in concurrent.futures.as_completed(futures):
                code, full_name, lat_lng, had_net_error = fut.result()
                with lock:
                    done_count += 1
                    if lat_lng is not None:
                        cache[code] = lat_lng
                        cache_file.write(
                            json.dumps(
                                {
                                    "code": code,
                                    "fullName": full_name,
                                    "lat": lat_lng[0],
                                    "lng": lat_lng[1],
                                },
                                ensure_ascii=False,
                            )
                            + "\n"
                        )
                    elif had_net_error:
                        net_errors += 1
                    else:
                        miss_count += 1
                        cache_file.write(
                            json.dumps(
                                {
                                    "code": code,
                                    "fullName": full_name,
                                    "lat": None,
                                    "lng": None,
                                },
                                ensure_ascii=False,
                            )
                            + "\n"
                        )
                    if done_count % 500 == 0 or done_count == len(todo):
                        cache_file.flush()
                        print(
                            f"[GEOCODE] progress {done_count}/{len(todo)} (misses={miss_count}, net_errors={net_errors})",
                            flush=True,
                        )
        finally:
            pool.shutdown(wait=True, cancel_futures=True)
    return cache


def sql_str(val: str | None) -> str:
    if val is None:
        return "NULL"
    return "'" + val.replace("'", "''") + "'"


def write_v8_sql(
    stations: list[dict[str, Any]],
    regions: list[dict[str, Any]],
    coords: dict[str, tuple[float, float]],
    out_path: pathlib.Path,
) -> None:
    lines: list[str] = [
        "-- =====================================================================",
        "-- DayT Search Regions & National Urban Rail Stations Seed (V8)",
        "-- Sources: code.go.kr (depth1~3 active) + National Urban Rail XLSX",
        "-- =====================================================================",
        "",
        "CREATE EXTENSION IF NOT EXISTS pg_trgm;",
        "",
        "CREATE TABLE IF NOT EXISTS search_regions (",
        "    id          BIGSERIAL PRIMARY KEY,",
        "    kind        VARCHAR(20) NOT NULL,",
        "    code        VARCHAR(40) NULL,",
        "    depth       SMALLINT NOT NULL,",
        "    name        VARCHAR(100) NOT NULL,",
        "    full_name   VARCHAR(180) NOT NULL,",
        "    depth1      VARCHAR(40) NULL,",
        "    depth2      VARCHAR(50) NULL,",
        "    depth3      VARCHAR(50) NULL,",
        "    sub_label   VARCHAR(140) NULL,",
        "    lines_json  JSONB NOT NULL DEFAULT '[]'::jsonb,",
        "    latitude    DOUBLE PRECISION NOT NULL,",
        "    longitude   DOUBLE PRECISION NOT NULL,",
        "    priority    INTEGER NOT NULL DEFAULT 0",
        ");",
        "",
        "CREATE INDEX IF NOT EXISTS idx_search_regions_kind_depth ON search_regions (kind, depth);",
        "CREATE INDEX IF NOT EXISTS idx_search_regions_name_trgm ON search_regions USING GIN (name gin_trgm_ops);",
        "CREATE INDEX IF NOT EXISTS idx_search_regions_full_name_trgm ON search_regions USING GIN (full_name gin_trgm_ops);",
        "",
    ]

    all_rows: list[tuple[Any, ...]] = []
    for st in stations:
        all_rows.append(
            (
                "STATION",
                st["code"],
                0,
                st["name"],
                st["fullName"],
                None,
                None,
                None,
                st["subLabel"],
                json.dumps(st["lines"], ensure_ascii=False),
                round(st["lat"], 6),
                round(st["lng"], 6),
                st["priority"],
            )
        )

    skipped_regions = 0
    for reg in regions:
        ll = coords.get(reg["code"])
        if ll is None:
            skipped_regions += 1
            continue
        all_rows.append(
            (
                "REGION",
                reg["code"],
                reg["depth"],
                reg["name"],
                reg["fullName"],
                reg["depth1"],
                reg["depth2"],
                reg["depth3"],
                reg["subLabel"],
                "[]",
                round(ll[0], 6),
                round(ll[1], 6),
                reg["priority"],
            )
        )

    batch_size = 500
    for i in range(0, len(all_rows), batch_size):
        chunk = all_rows[i : i + batch_size]
        lines.append(
            "INSERT INTO search_regions (kind, code, depth, name, full_name, depth1, depth2, depth3, sub_label, lines_json, latitude, longitude, priority) VALUES"
        )
        value_rows = []
        for row in chunk:
            (
                kind,
                code,
                depth,
                name,
                full_name,
                d1,
                d2,
                d3,
                sub_label,
                lines_json,
                lat,
                lng,
                prio,
            ) = row
            value_rows.append(
                f"({sql_str(kind)}, {sql_str(code)}, {depth}, {sql_str(name)}, {sql_str(full_name)}, "
                f"{sql_str(d1)}, {sql_str(d2)}, {sql_str(d3)}, {sql_str(sub_label)}, "
                f"{sql_str(lines_json)}::jsonb, {lat}, {lng}, {prio})"
            )
        lines.append(",\n".join(value_rows) + ";")
        lines.append("")

    out_path.write_text("\n".join(lines), encoding="utf-8")
    print(
        f"[SQL] wrote {out_path} -> stations={len(stations)}, regions={len(regions) - skipped_regions} (skipped_no_coord={skipped_regions})",
        flush=True,
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--txt", default=None, help="Path to code.go.kr legal-dong TXT file")
    parser.add_argument("--xlsx", default=None, help="Path to national urban rail XLSX file")
    parser.add_argument("--cache", default=str(DEFAULT_CACHE_PATH), help="Path to JSONL geocode cache")
    parser.add_argument("--out", default=str(DEFAULT_SQL_OUT_PATH), help="Output Flyway SQL path")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    txt_path = resolve_input_file(args.txt, "법정동코드 전체자료.txt", "*.txt")
    xlsx_path = resolve_input_file(args.xlsx, "전체_도시철도역사정보_20260630.xlsx", "*.xlsx")
    stations = parse_xlsx_stations(xlsx_path)
    regions = parse_txt_regions(txt_path)
    print(f"[PARSE] merged_stations={len(stations)}, regions={len(regions)}", flush=True)
    if args.dry_run:
        return

    coords = geocode_regions(regions, pathlib.Path(args.cache))
    write_v8_sql(stations, regions, coords, pathlib.Path(args.out))


if __name__ == "__main__":
    main()

