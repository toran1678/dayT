import json
import os
import urllib.parse
import urllib.request

def load_env(path=".env"):
    env = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env

env = load_env()
NAVER_ID = env.get("NAVER_CLIENT_ID", "")
NAVER_SECRET = env.get("NAVER_CLIENT_SECRET", "")
KAKAO_KEY = env.get("KAKAO_REST_API_KEY") or env.get("KAKAO_CLIENT_ID") or ""

def fetch_json(url, headers):
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=4) as res:
            return json.loads(res.read().decode("utf-8"))
    except Exception as e:
        return {"error": str(e)}

places = [
    ("카페D플라워", "인천 연수구 학나래로46번길 19", 37.42275, 126.6989, "카페"),
    ("길리", "인천 연수구 선학로 90", 37.4239, 126.7010, "디저트카페"),
    ("소운", "인천 남동구 능허대로 583", 37.4071, 126.6834, "음식점"),
]

for name, addr, lat, lng, cat in places:
    print(f"\n=== {name} ({addr}) ===")
    if KAKAO_KEY:
        rurl = f"https://dapi.kakao.com/v2/local/geo/coord2regioncode.json?x={lng}&y={lat}"
        rdata = fetch_json(rurl, {"Authorization": f"KakaoAK {KAKAO_KEY}"})
        dongs = [(d.get("region_type"), d.get("region_2depth_name"), d.get("region_3depth_name")) for d in rdata.get("documents", [])]
        print("  Kakao coord2regioncode:", dongs)
        dong = dongs[0][2] if dongs else ""
    else:
        dong = ""

    queries = [
        f"{dong} {name}".strip(),
        f"{dong} {name} {cat}".strip(),
        f"연수구 {name}",
    ]
    if "D" in name:
        queries.append(f"{dong} 카페 D플라워".strip())
        queries.append(f"{dong} D플라워".strip())

    for q in queries:
        burl = "https://openapi.naver.com/v1/search/blog.json?" + urllib.parse.urlencode({"query": q, "display": 5, "sort": "sim"})
        bdata = fetch_json(burl, {"X-Naver-Client-Id": NAVER_ID, "X-Naver-Client-Secret": NAVER_SECRET})
        iurl = "https://openapi.naver.com/v1/search/image?" + urllib.parse.urlencode({"query": q, "display": 5, "sort": "sim"})
        idata = fetch_json(iurl, {"X-Naver-Client-Id": NAVER_ID, "X-Naver-Client-Secret": NAVER_SECRET})
        print(f"  [Q='{q}'] blog={len(bdata.get('items', []))}, img={len(idata.get('items', []))}")
        for it in bdata.get("items", [])[:2]:
            print("    BLOG:", it.get("title", "").replace("<b>", "").replace("</b>", ""), "|", it.get("link", ""))
        for it in idata.get("items", [])[:3]:
            print("    IMG:", it.get("title", "").replace("<b>", "").replace("</b>", ""), "|", it.get("link", "")[:80])

