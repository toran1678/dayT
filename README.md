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

## 2. 현재 추천 · 품질 검증 아키텍처

DayT의 장소 탐색과 AI 맞춤 데이트 코스 추천은 **외부 무료 API 수집 → 네이버 기반 객관적 품질 검증 → 테마 엄격 필터링 → Gemini AI 동선 설계** 4단계로 동작합니다.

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

## 4. 주요 문서 바로가기

- **기획 요구사항 (PRD)**: [docs/prd.md](./docs/prd.md)
- **데이터베이스 설계 (PostGIS ERD)**: [docs/erd.md](./docs/erd.md)
- **단일 API 계약 명세 (OpenAPI 3.0)**: [docs/api-spec.yaml](./docs/api-spec.yaml)
- **구현 계획서**: [implementation_plan.md](./implementation_plan.md)
- **진행 현황 & 작업 로그**: [progress.md](./progress.md)
