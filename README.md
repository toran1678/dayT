# DayT — 하루 전체를 책임지는 올인원 데이트 코스 플랫폼

맛집·카페·전시·놀거리 반경 탐색부터 예산 맞춤 메뉴 추천, Gemini 기반 AI 데이트 코스 설계, 실시간 공동 편집, 커플 캐릭터 성장(Grow Together) 및 데이트 일기장까지 한곳에서 연결하는 멀티 서비스 모노레포입니다.

---

## 1. 서비스 아키텍처 구성

| 디렉터리 | 역할 | 핵심 기술 스택 |
| :--- | :--- | :--- |
| **`web/`** | 주력 클라이언트 (데스크톱 대시보드 + 모바일 반응형 웹) | Next.js 16 (App Router), TypeScript, Tailwind CSS v4, `openapi-typescript` |
| **`backend/`** | 메인 API · 인증 · 공간 검색 · 실시간 협업 서버 | Java 21, Spring Boot 4.1, JPA + Hibernate Spatial(PostGIS), Flyway, Security/JWT, STOMP |
| **`ai-service/`** | 내부 전용 AI 추천 · 장소 리뷰 요약 마이크로서비스 | Python 3.12 (`venv`), FastAPI, Pydantic v2, `google-genai` (`gemini-3.8-flash`) |
| **`mobile/`** | *(Phase 5 추후 확장)* 모바일 네이티브 앱 | Expo (React Native), TypeScript |
| **`docs/`** | 단일 진실 공급원 (SSoT) 설계 명세 | `prd.md`, `erd.md`, `api-spec.yaml` |

---

## 2. 추천 · 품질 검증 아키텍처

DayT의 장소 탐색과 AI 맞춤 데이트 코스 추천은 **외부 API 수집 → 네이버 기반 품질 검증 → 테마 필터링 → Gemini AI 동선 설계** 4단계로 동작합니다.

1. **다원 장소 수집 및 병합 (`backend/place`)**
   - **카카오 로컬 API (`DefaultKakaoLocalClient`)**: 역·상권 키워드 및 좌표·반경(`radiusMeters`) 기반 주변 장소 수집(`KAKAO`), PostGIS `ST_DWithin` 반경 조회 및 Redis 캐싱. 카페는 `감성카페`·`디저트카페`·`카페`, 액티비티는 `공방`·`방탈출`·`보드게임`·`원데이클래스`·`볼링`으로 다각화해 수집.
   - **네이버 지역 검색 API (`/v1/search/local.json`, `sort=comment`)**: 상권별 댓글·리뷰 상위 핵심 매장을 우선 수집(`카페`는 `감성카페` 우선 조회 후 부족 시 일반 `카페` 보강)해 WGS84 좌표(`mapx`/`mapy ÷ 10^7`)를 파싱하고, 반경 `200m` 내 유사 상호의 기존 장소에 `naverCommentTop` 플래그(`+12.0` 가산점)를 병합하거나 `NAVER` 제공자로 신규 저장.
   - **TourAPI (`TourApiFestivalSyncService`)**: 전국 행사·축제 일정을 DB에 동기화하며, `행사·축제` 테마를 명시 선택한 경우에만 `targetDate` 기준 진행 중인 축제를 추천 후보에 포함(`전시·문화` 단독 조회 시 DB 쿼리 단계 `excludeFestivals`로 혼입 차단). 종료일(`event_end_date`)이 지난 미참조 공공데이터 행사는 기동 시·동기화 시·매일 00:10(KST) 스케줄러로 자동 삭제.
2. **블로그 기반 객관적 품질 스코어링 (`DefaultNaverBlogQualityClient`)**
   - 유료 Google Places 과금 없이 네이버 블로그 검색 API(`/v1/search/blog.json`, `display=60`, `sort=sim`)를 Virtual Thread 병렬 호출 + Redis(24h)/PostgreSQL(7d) 캐싱으로 운영.
   - **검색 정밀도 보강**: 광역 `구`보다 좁은 **동/읍/면 → 도로명 → 구/군/시** 순으로 지역 토큰을 우선 추출하고, 공백 제외 `3글자 이하` 상호명은 업종 힌트(`맛집`/`카페`/`전시`/`공방`)를 추가하며 지역 앵커 동시 출현 여부로 동명이인 노이즈를 제거.
   - **점수 산출 기준**: 상호·지역 일치율(`relevanceRatio`)로 실리뷰 수를 보정하고, 표본 60건 내 협찬·체험단·광고 마커 비율(`sponsoredRatio`) 감점 및 `postdate` 기반 **최근 180일 활동성 비율**(`recentRatio`) 보정을 결합해 `naver_quality_score` 산출(주관적 감성 키워드 우대 없음).
3. **테마 필터링 · 다양성 가드 & 후보 우선순위 선별 (`CourseService`)**
   - 다중 테마 선택 시 선택 테마(`DateTheme`)·음식 카테고리·실내 조건에 맞는 장소만 엄격 필터링하며, 단일 테마(`어디든`·`행사·축제` 제외) 선택 시 주 테마 중심 + 보조 식사/카페 동선을 자연스럽게 보완.
   - **감성 카페 우선 & 프랜차이즈 후순위**: 저가/테이크아웃 및 대형 프랜차이즈 카페에 2티어 감점(Soft Penalty)을 적용해 로컬 카페를 우선 배치(후보 부족 시에만 차선책 유지).
   - **시간대 상한 & 액티비티 중복 방지**: `HALF_DAY`·`EVENING`은 카페·식당 각 최대 1곳(`ALL_DAY` 최대 2곳)으로 제한하고, 액티비티를 세부 버킷(`볼링`·`방탈출`·`공방`·`보드게임` 등)으로 인터리빙해 동일 업종 중복을 차단.
4. **Gemini AI 동선 조합 & 지도·코스 UI (`ai-service`, `web/`)**
   - **`ai-service` (`gemini-3.8-flash`)**: 검증된 후보 경유지, 1인 예산, 시간대(`HALF_DAY`·`EVENING`·`ALL_DAY`), 무드 키워드를 조합해 최적 이동 동선·예상 2인 비용·체류 시간·방문 팁을 생성하며, 응답 조립 단계(`_assemble_preview`)에서도 환각 ID·초과 카페·중복 액티비티를 한 번 더 차단(AI 미응답 시 `CourseService` 폴백 동선 생성).
   - **탐색 · 코스 메이커 연동 (`web/`)**: `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`가 유효하면 Google Maps JS API를, 미설정 환경에서는 `/api/map/tiles/[z]/[x]/[y]` 서버 프록시로 OpenStreetMap 타일을 렌더링. 탐색 화면에서 담은 코스는 `useDraftPlaces` 기반으로 코스 메이커에 즉시 동기화되며, 코스 메이커에서도 경유지 이름 클릭 시 장소 상세 모달(`PlaceSpotlightCard`)을 바로 확인할 수 있음.

---

## 3. 빠른 시작 (통합 실행 가이드)

### 사전 준비 (최초 1회)
1. 루트 `.env.example`을 복사해 `.env` 파일을 생성하고 API 키 및 포트(`SERVER_PORT`, `AI_SERVER_PORT` 등)를 설정합니다.
2. Docker Desktop이 실행 중인지 확인합니다. (상세 인프라 설정은 [infra-setup.md](./infra-setup.md) 참고)
3. `ai-service/` 가상환경(`.venv`) 및 `web/` 의존성(`npm install`)을 설치합니다.

> **⚠️ Google Places API (`GOOGLE_PLACES_API_KEY`) 사용 및 과금 주의사항**
> - **자동 활성화 기본값**: `.env`에 `GOOGLE_PLACES_API_KEY`가 설정되어 있으면 `dayt.google-places.enabled` 기본값이 **`true`** 이므로, 백엔드(`DefaultGooglePlacesPriceClient`)가 장소 검색·음식 추천·상세 조회 시 `1인 예상 비용` 보강을 위해 Google Places API (New) `/v1/places:searchText` (`places.priceRange`, `places.priceLevel` 포함 → **Text Search Enterprise 티어, 월 1,000건 무료 / 초과 시 자동 종량제 전환**)를 자동 호출합니다.
> - **DB 영구 캐시 (`places.google_price_checked_at`)**: 한 번 Google Places로 조회한 장소는 가격 유무와 관계없이 `google_price_checked_at` 타임스탬프와 `avg_price_per_person`을 PostgreSQL에 영구 저장하므로, Redis가 초기화되거나 시간이 지나도 같은 장소를 다시 조회할 때는 재호출하지 않습니다.
> - **완전 비활성화 방법 (호출 0건 고정)**: `1인 예상 비용` 자동 조회를 원치 않거나 무료 한도 초과를 원천 차단하려면 `.env`에 아래 설정을 명시하세요(`.env.example` 기본값도 `false`로 설정되어 있으며, 기능을 켜려면 `true`로 변경).
>   ```env
>   GOOGLE_PLACES_ENABLED=false
>   ```

### 방법 A: 원클릭 PowerShell 스크립트 실행 (권장)
프로젝트 루트에서 아래 명령어 한 줄로 Docker 인프라(`PostGIS`, `Redis`)와 3개 서버(`backend`, `ai-service`, `web`)를 한 번에 실행합니다.

```powershell
.\start-dev.ps1
```

- 인프라(DB·Redis)만 먼저 띄우고 싶을 때: `.\start-dev.ps1 -InfraOnly`

### 방법 B: 에디터 내장 터미널 탭으로 한 번에 실행 (VS Code / Antigravity)
1. `Ctrl + Shift + P` → **`Tasks: Run Task`** 선택
2. **`DayT: Start All Services`** 클릭 시 에디터 하단 분할 터미널 탭에서 4개 작업이 동시에 실행됩니다.

---

## 4. 지역 · 도시철도역 시드 데이터 (`search_regions`)

지역·지하철역 자동완성 API(`GET /api/v1/places/regions/suggest`)는 전국 1~3단계 행정구역(시/도·시/군/구·읍/면/동/가) **5,351건**과 도시철도역 **944개**(총 **6,295건**) 데이터를 기반으로 동작합니다.

* **초기 데이터 자동 적재**: 백엔드 기동 시 Flyway([V8__seed_search_regions.sql](./backend/src/main/resources/db/migration/V8__seed_search_regions.sql))가 `search_regions` 테이블과 좌표를 자동으로 적재합니다.
* **시드 데이터 재생성 (`scratch/build_search_regions_seed.py`)**: 행정구역 개편이나 신규 노선 추가 시 아래 절차로 V8 SQL을 다시 생성할 수 있습니다.
  1. **원본 파일 준비 (`scratch/seed/`)** *(파일명이 달라도 `.txt`, `.xlsx` 자동 탐색, `--txt` / `--xlsx` 인자로 직접 지정 가능)*:
     * **법정동코드 전체자료 (`*.txt`)**: [행정표준코드관리시스템(code.go.kr)](https://www.code.go.kr) → `[코드검색] > 법정동 > 자료 다운로드` (`존재` 상태 및 `depth1~3`만 자동 필터링, `CP949`/`EUC-KR`/`UTF-8` 지원)
     * **전국도시철도역사정보표준데이터 (`*.xlsx`)**: [공공데이터포털(data.go.kr)](https://www.data.go.kr) 또는 [철도산업정보센터(data.kric.go.kr)](https://data.kric.go.kr)에서 다운로드 (위도·경도·환승노선 포함)
  2. 루트 `.env`에 `KAKAO_REST_API_KEY` 설정
  3. 프로젝트 루트에서 스크립트 실행:
     ```powershell
     # 파싱 건수 사전 점검 (외부 API 호출 없음)
     ai-service\.venv\Scripts\python.exe scratch\build_search_regions_seed.py --dry-run

     # 위·경도 배치 수집 및 Flyway V8 SQL 생성
     ai-service\.venv\Scripts\python.exe scratch\build_search_regions_seed.py
     ```
  * 수집 중간 결과는 `scratch/seed/region_coords_cache.jsonl`에 기록되어 중단 후 재실행 시 이어받기가 지원됩니다.
  * 이미 마이그레이션이 완료된 로컬 DB에 변경분 재적용이 필요하면 `docker compose down -v`로 볼륨을 초기화하거나 새 마이그레이션 버전(`V9__...`)으로 반영합니다.

---

## 5. 주요 문서 바로가기

- **기획 요구사항 (PRD)**: [docs/prd.md](./docs/prd.md)
- **데이터베이스 설계 (PostGIS ERD)**: [docs/erd.md](./docs/erd.md)
- **단일 API 계약 명세 (OpenAPI 3.0)**: [docs/api-spec.yaml](./docs/api-spec.yaml)
- **구현 계획서**: [implementation_plan.md](./implementation_plan.md)
- **진행 현황 & 작업 로그**: [progress.md](./progress.md)

---

## 6. 공공데이터 출처

* **행정구역(법정동코드) 데이터**: 행정안전부 행정표준코드관리시스템([code.go.kr](https://www.code.go.kr))
* **도시철도 역사 데이터**: 국가철도공단 · 공공데이터포털([data.go.kr](https://www.data.go.kr)) 『전국도시철도역사정보표준데이터』
* **전국 행사·축제 데이터**: 한국관광공사 국문 관광정보 서비스(`TourAPI KorService2`)
