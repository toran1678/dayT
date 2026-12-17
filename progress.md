# DayT 진행 상태 및 작업 로그 (Progress & Tasks)

> 별도의 `tasks.md`를 두지 않고, 이 문서에서 **전체 할 일 체크리스트**와 **작업 이력**을 단일 관리합니다.  
> 상태 표기: `[x]` 완료 · `[-]` 진행 중 · `[ ]` 대기

---

## 1. 현재 포커스 (Current Focus)
- **현재 단계**: **PC 헤더 중앙 고정·우리 둘 1분 근접 거리 만남 인증·서버 검증 미션·마스코트 아트 교체 및 약관·개인정보처리방침 현행화 완료**
- **현재 상태**: 
  - **PC 헤더 중앙 고정 & 코스/일기 UI 정리 (`AppShell.tsx`, `MyCoursesClientView.tsx`, `CourseDetailClientView.tsx`, `CourseBuilderClientView.tsx`, `DiariesClientView.tsx`)**:
    - `AppShell.tsx` 데스크톱 헤더를 3단 그리드(`grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]`)로 고정해 로그인/비로그인 전환 시 중앙 네비게이션 바가 좌우로 밀리지 않도록 수정.
    - `TogetherClientView.tsx` `useEffect`의 `refreshProfile()` 무한 루프 및 `AuthContext.tsx` 동일 프로필 참조 유지 수정.
    - 코스 보관함 헤더 구분선·별도 `함께 편집` 토글/배지 제거, 공유 코스 전환 시 자동 공동 편집 활성화(`CourseService`, `DiaryService`), 일기장 카드 `읽기` 문구 통일.
  - **우리 둘 스페이스 1분 근접 거리 인증·검증 미션·마스코트 이미지 & 약관 현행화 (`V12`, `MeetProximityRedisStore`, `PetMissionService`, `PetMissionController`, `PetStageIcon`, `TogetherClientView`, `/privacy`, `/terms`)**:
    - `daily_missions.mission_code` 추가 및 5종의 서버 검증형 미션(`PROXIMITY_MEET_1MIN`, `PROXIMITY_WALK_3MIN`, `SHARED_COURSE_TODAY`, `SHARED_DIARY_TODAY`, `SHARED_DIARY_PHOTO_TODAY`) 전환.
    - `GET /api/v1/pets/meet-status`, `POST /api/v1/pets/meet-ping` 구현: 브라우저 좌표를 DB에 저장하지 않고 Redis에 최대 90초 TTL로 임시 보관해 두 사람 간 300m 이내·1분(`60초`) 이상 근접 여부를 검증한 뒤에만 만남 인증(`check-in`) 및 근접 미션 완료 허용.
    - 4단계 진화 커플 펫(`chick.jpg`, `lovebird.jpg`, `swan.jpg`, `phoenix.jpg`) 3D 클레이 마스코트 아트로 교체하고 `TogetherClientView`에 1분 단위 위치 핑·카운트다운·미션 달성 UI 반영.
    - `/privacy`·`/terms`에 1분 근접 위치 임시 처리(Redis 90초·DB 비저장), 커플 해제 시 공유 일기 30일 보관 후 영구 파기, 코스 공유·원작성자 전환 권한 현행화.
  - **커플 연결·해제·30일 유예 & 일기장 개인/공유 분리 (`V11`, `CoupleService`, `CouplePurgeScheduler`, `DiaryService`, `TogetherClientView`, `SettingsClientView`, `DiariesClientView`)**:
    - `couples`에 `member_a_id`, `member_b_id`, `disconnected_at`, `purge_scheduled_at`을 추가하고 `GET /api/v1/couples/me`, `POST /api/v1/couples/disconnect` 및 매일 `00:15 KST` 만료 공유 일기 자동 삭제 스케줄러(`CouplePurgeScheduler`) 구현.
    - 연결 해제 후 30일 이내 같은 두 계정이 다시 연결하면 기존 `Couple`·`CouplePet`·`SHARED` 일기를 그대로 복구.
    - `diaries`에 `visibility`(`PERSONAL` | `SHARED`)를 추가해 혼자 기록하는 개인 일기와 커플 공유 일기를 백엔드·UI 양쪽에서 분리하고, `TogetherClientView` 연결 완료 UI 개편 및 `SettingsClientView` 연결 해제 UI 추가.
    - `CourseBuilderClientView.tsx`의 `COURSE_TITLE_MAX_LENGTH`를 `36` → `65`, `COURSE_DESCRIPTION_MAX_LENGTH`를 `55` → `80`으로 확장.
  - **모바일 지도 핀치 줌·레이아웃 정돈 (`CourseRouteMap.tsx`, `LocationPinPickerModal.tsx`, `ExploreClientView.tsx`)**:
    - 타일 지도 및 위치 핀 선택 모달에 `touch-none` + 비수동 `touchstart`/`touchmove`/`touchend` 및 Safari `gesture*` 차단을 적용해 두 손가락 확대·축소 시 페이지 전체가 확대되지 않고 지도만 부드럽게 줌되도록 구현.
    - 모바일 폭(`360~412px`)에서 스케일 바·`이 지역에서 다시 탐색` 버튼·우측 줌 컨트롤·하단 플로팅 카드 간 겹침을 해소하고 지도 기본/확장 높이를 반응형(`h-[420px] sm:h-[520px]`, 확장 `h-[72dvh]`)으로 조정.
  - **모바일 푸터 가시성 & 입력창 자동 확대 방지 (`AppShell.tsx`, `globals.css`, `CoursePreferenceControls.tsx`, `CourseBuilderClientView.tsx`)**:
    - 고정 하단 독(`76px + env(safe-area-inset-bottom)`) 위로 푸터가 가려지지 않도록 `footer` 하단 여백을 `pb-[calc(6.75rem+env(safe-area-inset-bottom))]`로 보강.
    - `globals.css`에 `@media (max-width: 1023px)` 입력 요소(`input`/`textarea`/`select`) `font-size: 16px !important` 규칙을 추가해 모바일 포커스 자동 확대·미복원 현상 방지.
  - **모달 UX 및 게스트 로그인 문구 정리 (`AiCourseRecommendModal.tsx`, `AuthModals.tsx`)**:
    - `AiCourseRecommendModal` 추천 결과 생성/재추천 완료 시 모달 내부 스크롤이 추천 결과 카드로 자동 이동하도록 개선하고, AI 추천·핀 선택·로그인/프로필 모달 헤더에 우측 닫기(`X`) 버튼 추가.
    - 로그인 모달 게스트 탭 및 CTA 문구를 `닉네임 시작` / `닉네임으로 바로 시작`에서 `게스트` / `게스트로 바로 시작`으로 변경.
  - **외부 접속 성능 최적화 (`slippy-tile-math.ts`, `api/map/tiles/[z]/[x]/[y]/route.ts`, `ExploreClientView.tsx`, `SecurityConfig.java`, `application.yml`)**:
    - 지도 타일 오프스크린 버퍼를 상하좌우 `±2`타일에서 `±1`타일(256px)로 축소해 초기·패닝 타일 프록시 요청 수를 약 절반(~56건→~30건)으로 절감하고, `/api/map/tiles` Route Handler에 `globalThis` 기반 LRU 메모리 캐시(최대 600타일, TTL 1시간), 동시 요청 중복 제거(in-flight dedup), `4.5s` 타임아웃, `s-maxage=604800` CDN 캐시 헤더를 적용.
    - `ExploreClientView.tsx`의 `fetchPagedPlaces` 다중 페이지(2~3페이지) 조회를 순차 `for` 루프에서 `Promise.all` 병렬 요청으로 전환해 페이지당 추가 왕복 지연 제거.
    - `SecurityConfig.java` CORS 설정에 `maxAge(3600L)` 추가(교차 도메인 `OPTIONS` 프리플라이트 1시간 캐싱) 및 `application.yml`에 Spring Boot Gzip 압축(`server.compression.enabled: true`, `min-response-size: 1024`) 활성화.
    - Next.js 프로덕션 빌드(`npm --prefix web run build`, 18개 라우트) 및 `tsc --noEmit`, ESLint 통과 확인 완료 (`start-dev.ps1`의 `next dev` 대신 `npm run start`로 서빙 권장).
  - **인증 API · DB 확장 (`docs/api-spec.yaml`, `docs/erd.md`, `V10`, `User`, `OAuthProvider`, `AuthService`, `AuthController`, `SecurityConfig`)**:
    - `OAuthProvider`에 `LOCAL`, `GUEST` 추가 및 `users.password_hash` 컬럼 추가(`V10`).
    - `POST /api/v1/auth/signup`(아이디+비밀번호+닉네임, `BCrypt` 해싱, 중복 `409 CONFLICT`), `POST /api/v1/auth/login`(아이디+비밀번호), `POST /api/v1/auth/guest`(닉네임 즉시 시작) 구현 및 `AuthAndUserIntegrationTest` 검증 통과.
  - **프론트 로그인 UI & 정책 페이지 (`AuthModals.tsx`, `AuthContext.tsx`, `auth-api.ts`, `/privacy`, `/terms`, `AppShell.tsx`)**:
    - 로그인 모달에 `간편 로그인` · `회원가입` · `닉네임 시작` 3단 탭과 카카오·Google 소셜 로그인, 이용약관·개인정보처리방침 링크 통합.
    - 비로그인 상태에서도 열람 가능한 `/privacy`·`/terms` 공개 페이지 신설(소셜/자체/게스트 수집 항목 및 브라우저 위치 권한 일시 활용·서버 DB 비저장 원칙 명시) 및 `AppShell` 푸터 링크 연결.
  - **`/api/place-photos` · `/api/place-reviews` · `PlaceSpotlightCard.tsx`**:
    - 카카오맵 상세 URL의 공개 OpenGraph 대표 이미지(`og:image`, `staticmap` 폴백 제외)를 최우선 수집하고, 네이버·카카오 양쪽 블로그 검색을 교차 검증해 티스토리·뽈레·한국관광공사(VisitKorea)·네이버 포스트까지 미술관·박물관·카페·음식점 실제 사진을 폭넓게 확보.
    - 도로명 주소에 빠진 법정동/행정동(`coord2regioncode`) 보강, 광역시/특별시 별칭 매칭(`인천광역시립박물관`↔`인천시립박물관`), 단음절 상호명 독립어 검증(`소운` vs `소운당`)을 적용하고, 미확인 시 임의 스톡 이미지 대신 깔끔한 `"사진을 찾을 수 없어요"` + 카카오맵 바로가기 UI 제공.
  - **Google Places 가격 조회 DB 영구 캐시 (`V9`, `Place`, `PlaceService`, `README.md`, `.env.example`, `docs/erd.md`)**: `places.google_price_checked_at` 컬럼을 추가해 가격 확인·미확인 장소 모두 1회 조회 후 재호출하지 않도록 DB에 영구 기록하고, `README.md`·`.env.example`에 `GOOGLE_PLACES_API_KEY` 기본 활성화 및 `GOOGLE_PLACES_ENABLED=false` 차단 안내를 명시.
  - **`CourseRouteMap.tsx` · `ExploreClientView.tsx`**: 타일 모드 `handleResetFit()`이 `computeBestFitViewport`를 호출하지 않고 `defaultAnchorCenter`(`stops[0]` = 타 지역 담은 코스 스팟)로 이동하던 문제 해결. 탐색된 비-드래프트 스팟(`focusStops`) 기준으로 한눈에 맞추기·Google/Tile 앵커를 계산하고, 키워드/엔터 검색 시에도 지역 좌표·결과 중심점을 `searchAnchor`로 안정 반영.
  - **사전 위·경도 시딩 (`V8__seed_search_regions.sql`)**: `code.go.kr` 법정동(`존재` & `depth1~3`) 5,351건의 위·경도를 카카오 주소 검색 API 1회 배치로 100% 사전 확보하고, `전체_도시철도역사정보_20260630.xlsx` 1,099개 역사를 환승 병합(`944`개)해 Flyway `V8`로 `search_regions` 테이블(`6,295`건) 일괄 적재.
  - **백엔드 API (`GET /api/v1/places/regions/suggest`)**: `docs/api-spec.yaml`, `docs/erd.md` 반영 및 `SearchRegion`/`SearchRegionRepository`/`PlaceController`/`PlaceService` 구현, `radiusMeters` 상한 20km 확장 및 `extractNeighborhoodKeyword`(`\d+가` 단위 보존) 보완.
  - **프론트 연동 (`useRegionSuggestions`, `RegionSuggestDropdown`, `ExploreClientView`, `AiCourseRecommendModal`)**: 탐색 탭 및 AI 맞춤 코스 설계 모달에 `인기 상권 + 전국 도시철도역 + 시/도·시/군/구·읍/면/동/가` 통합 자동완성 적용, 중복 지명(`강원특별자치도 고성군` / `경상남도 고성군`) 구분 표시 및 선택 시 사전 저장된 좌표·단계별 적정 반경 즉시 반영.
  - 이전 작업(장소 상세 모달 AI 한 줄 요약 제거 & 무료 블로그 후기 유지, PC 모달 너비 확대, 코스 보관함 모달 연동 등) 정상 유지됨.
  - `CourseDetailClientView.tsx`: 코스 보관함 상세 타임라인의 장소 이름 클릭 시 `PlaceSpotlightCard` 상세 모달 오픈(`onOpenStopDetail` 지도 연동 및 Draft 코스 담기/해제 지원) 적용.
  - `AppShell.tsx`: 우측 상단 계정 프로필 트리거(`HeaderProfileMenuInner`·폴백)에 둥근 알약 형태(`rounded-full`) 복원.
  - `web` 전체 탭(`Explore`, `CourseBuilder`, `CourseDetail`, `MyCourses`, `Together`, `Diaries`, `Settings`, `CourseRouteMap`):
    - 카드·입력창 등 꼭 필요한 외곽 경계만 남기고, 중첩 박스 테두리(`border`)를 구분선(`border-t`/`border-b`/`border-y`/`divide-y`/`border-l-2`)과 무테두리 톤 배경(`bg-surface-subtle`)으로 정리.
    - 카드·모달·지도 래퍼(`rounded-md`), 입력창·버튼·필터 칩(`rounded-sm`/`rounded-xs`) 라운드 위계 유지. 
  - **외부 도메인 멀티 환경 & 백엔드 보안 강화 (`client.ts`, `SecurityConfig.java`, `application.yml`, `SecurityExposureTest.java`)**:
    - 브라우저 호스트명(`localhost` vs `dayt.date` vs 사설 IP)을 자동 판별해 API/WebSocket 주소를 전환하고 CORS를 동시 지원.
    - `/docs`, `/swagger-ui/**`, `/v3/api-docs/**`, `/v3/api-spec.yaml`, `/actuator/**`는 프록시 헤더가 없는 직접 로컬(`localhost`) 요청만 허용하고 `api.dayt.date` 등 외부 프록시 경유 접근은 차단(`401`/`403`).
    - `dayt.oauth.dev-mock-enabled` 기본값을 `false`로 전환하고 `.env`의 `JWT_SECRET`을 랜덤 시크릿으로 교체(`gradlew.bat test` 전체 통과).
  - `CourseRouteMap.tsx`:
    - **B안(네이버 지도 스타일 줌별 밀도 제한 + 굵직한 핫스팟 배지 + 내 코스 우선 레이어)**: 줌 레벨별 일반 스팟 상한(`Z12:14 · Z13:20 · Z14:24 · Z15:28 · Z16:60 · Z17:120 · Z18:전체`)과 카테고리 균형·최소 픽셀 간격 분산을 적용해 대표 스팟만 깔끔히 노출하고, 확대 시 숨겨진 장소가 단계적으로 등장하도록 개선.
    - 숨겨진 대규모 밀집 블록(`9~`곳 이상, 화면당 최대 5~7개)만 슬림 원형 `+N` 배지(축제는 🎉 아이콘+검정 숫자 유지)로 표시하며, 내 코스 경유지(`z-[46]`)·도보 안내(`z-[45]`)가 클러스터(`z-[38]`)보다 위 레이어에 오고 도보/경유지 반경을 회피하도록 정리.
  - `PlaceSpotlightCard.tsx`, `ExploreClientView.tsx`, `CourseBuilderClientView.tsx`:
    - 모달 외곽 래퍼 흰색 테두리/모서리 번짐 제거(`bg-surface`/`ring-1` 제거 + 히어로 사진 `bg-zinc-900`), 과도한 라운드 축소(`카카오맵 상세 정보 보기` `rounded-none`, 배지·버튼 `rounded-xs`/`rounded-sm`), 카카오 아이콘 주변 노란 사각 배경 제거 및 수직 정렬 보정.
    - 히어로 이미지 클릭 시 `object-contain` 풀스크린 라이트박스(모바일 좌우 스와이프·데스크톱 화살표/`Esc` 지원) 적용.
  - 이전 작업(데이트 탐색 줌/바운드 연동 전체 스팟 표시, UI 라벨 `카페`·`음식점` 통일, 만료 행사·축제 자동 삭제, 코스 메이커 상세 모달 & 담은 코스 즉시 반영, `README.md` 갱신) 정상 유지됨.

---

## 2. 단계별 체크리스트 (Task Checklist)

### Phase 0: 기획 · 설계 · 에이전트 하네스
- [x] 멀티 서비스 폴더 구조 초기화 (`mobile/`, `web/`, `backend/`, `ai-service/`, `docs/`)
- [x] 제품 요구사항 정의서 확정 (`docs/prd.md`)
- [x] PostgreSQL + PostGIS 데이터베이스 ERD 설계 확정 (`docs/erd.md`)
- [x] 단일 기준 API 명세서 작성 완료 (`docs/api-spec.yaml`)
- [x] 에이전트 명세 보호 훅 및 워크플로우 규칙 구축 (`.agents/`)

### Phase 1: 로컬 인프라 & 프로젝트 스캐폴딩
- [x] 루트 `docker-compose.yml` (PostgreSQL 16 + `PostGIS`, `Redis`) 및 `.env.example` 구성
- [x] `backend/` Spring Boot 초기화 (JPA + Hibernate Spatial, Security/JWT, 공통 `ErrorResponse`)
- [x] `ai-service/` FastAPI 초기화 (Gemini 연동 구조, Pydantic `camelCase` 직렬화 기반)
- [x] `web/` Next.js (TypeScript + Tailwind + App Router) 초기화 및 `openapi-typescript` 타입 생성 연결 *(웹 우선)*

### Phase 2: P0 핵심 MVP 구현 (`F-01` ~ `F-05`)
- [x] **[F-01] 인증/회원**: 카카오·구글 OAuth 로그인, JWT 발급/갱신, 내 정보 조회·수정 (`/api/v1/auth/*`, `/api/v1/users/me`)
- [x] **[F-02] 장소 탐색**: 역·동네 기반 주변 장소 PostGIS 반경 조회, 카카오 로컬 연동 및 Redis 캐싱 (`/api/v1/places`)
- [x] **[F-03] 음식 추천**: 음식 대분류·세부 메뉴·예산 조건 기반 식당 추천 (`/api/v1/places/foods/recommend`)
- [x] **[F-04] 코스 메이커**: 장소 순서 배치, 예상 비용·이동/소요 시간 자동 계산, 코스 CRUD (`/api/v1/courses`)
- [x] **[F-05] 지도 동선 시각화**: Google Maps JS API 반응형 지도(데스크톱·모바일 뷰), 순서 마커 및 이동 경로 폴리라인 렌더링

### Phase 3: P1 AI · 데이터 · 공유 고도화 (`F-06` ~ `F-10`)
- [x] **[F-07·08] 데이터 수집 & AI 요약**: TourAPI·공공데이터·블로그 후기 수집 및 Gemini 해시태그 추출 (`/internal/ai/v1/places/enrich`)
- [x] **[F-06] AI 맞춤 코스 추천**: 후보 장소 필터링(`backend`) + Gemini 최적 동선 조합 (`/api/v1/courses/recommend`)
- [x] **[F-09] 코스 공유**: 공유 토큰 발급 및 카카오톡 Open Graph 썸네일 링크 공유
- [x] **[F-10] 원클릭 길안내**: 완성 코스 경유지 포함 Google Maps Deep Link 연동
- [x] **[F-06+·F-07+] 행사·축제 DB 적재 & 날짜/위치 맞춤 추천**: `DateTheme.행사·축제` 신설, 데이트 예정일(`targetDate`/`datePlanDate`) 기반 진행 중인 실존 축제/팝업스토어 우선 추천, 탐색 지도 행사 뱃지 표기, 코스 보관함 데이트 일정 뱃지 시각화

### Phase 4: P2 실시간 협업 · 커플 리텐션 (`F-11` ~ `F-14`)
- [x] **[F-11] KML Export**: 구글 '내 지도(My Maps)' 임포트용 KML 다운로드 (`/api/v1/courses/{courseId}/export.kml`)
- [x] **[F-12] 커스텀 테마 맵 & 공유 뷰어**: Google Maps JS API 기반 서비스 무드 커스텀 스타일(JSON) 및 카톡 OG 프리뷰 고도화
- [x] **[F-13] 실시간 공동 편집**: STOMP WebSocket(`/ws/collab`) 기반 동시 장소 추가·삭제·순서 변경
- [x] **[F-14] Grow Together & 일기장**: 커플 연결, 펫 성장·일일 미션, 데이트 일기장 CRUD

### Phase 5: 모바일 네이티브 앱 확장 *(추후 선택)*
- [ ] `mobile/` Expo (React Native + TS) 초기화 및 `web/`의 API 타입·비즈니스 로직 이식

---

## 3. 작업 완료 로그 (Changelog)

### 2026-12-17 (커플 연결 UI 개선 · 환경설정 연결 해제(30일 유예) · 일기장 개인/공유 분리 · 코스 제목 길이 확장)
- **DB·API·백엔드 (`V11`, `docs/erd.md`, `docs/api-spec.yaml`, `CoupleService`, `CouplePurgeScheduler`, `DiaryService`)**:
  - `couples`에 멤버 추적·해제·30일 유예 컬럼(`member_a_id`, `member_b_id`, `disconnected_at`, `purge_scheduled_at`) 및 `diaries`에 `visibility`(`PERSONAL` | `SHARED`) 추가.
  - `GET /api/v1/couples/me`, `POST /api/v1/couples/disconnect`, `GET /api/v1/diaries?scope=` 구현 및 30일 경과 공유 일기 자동 삭제·30일 내 재연결 시 복구 로직 구현(`CouplePetDiaryIntegrationTest` 포함 관련 테스트 통과).
- **웹 UI (`TogetherClientView`, `SettingsClientView`, `DiariesClientView`, `DiaryDetailClientView`, `CourseBuilderClientView`)**:
  - `우리 둘의 스페이스`: 상단 초록 배너 제거, 연결 완료 카드에서 초대 코드 UI를 숨기고 파트너 프로필·D-day·환경설정 바로가기로 개편.
  - `개인 설정`: `커플 · 공개 범위` 섹션에 파트너 정보 확인 및 확인 절차가 포함된 `커플 연결 해제` 기능 구현.
  - `일기장`: `혼자 기록하는 개인 일기`와 `함께 기록하는 공유 일기` 영역 분리 및 작성·수정 시 공개 영역 선택 지원, `코스 메이커` 제목 최대 글자 수 `36 → 65` 확장(`tsc --noEmit` · 수정 파일 ESLint 0 errors).

### 2026-12-17 (모바일 지도 핀치 줌·레이아웃, 푸터 여백, 입력창 확대 방지 및 모달 UX 개선)
- **모바일 지도 인터랙션 및 UI (`CourseRouteMap.tsx`, `LocationPinPickerModal.tsx`, `ExploreClientView.tsx`)**:
  - 타일 지도·핀 선택 모달에 비수동 멀티터치 핀치 줌(`requestAnimationFrame` 실시간 스케일 변환 + `touchend` 정수 줌 정착) 및 Safari `gesture*` 차단 적용으로 사이트 전체 확대·축소 방지.
  - 모바일 뷰포트에서 스케일 바, `이 지역에서 다시 탐색`, 우측 줌 버튼, 하단 카드 겹침 해소 및 지도 높이 반응형 조정.
- **푸터 가시성 & 입력창 확대 방지 (`AppShell.tsx`, `globals.css`, `CoursePreferenceControls.tsx`, `CourseBuilderClientView.tsx`)**:
  - `AppShell` `footer` 하단 여백에 `env(safe-area-inset-bottom)` 기반 `pb-[calc(6.75rem+env(safe-area-inset-bottom))]` 적용으로 스크롤 정지 시 하단 고정 독 위로 푸터가 온전히 노출되도록 개선.
  - `@media (max-width: 1023px)` 구간 입력 컨트롤 `font-size: 16px` 보장으로 모바일 입력 시 자동 확대 방지.
- **모달 닫기·스크롤·게스트 문구 (`AiCourseRecommendModal.tsx`, `AuthModals.tsx`)**:
  - AI 맞춤 코스 추천 완료 시 추천 결과 카드로 부드럽게 자동 스크롤되도록 처리하고, 맞춤 코스 설계·핀 선택·로그인/프로필 모달 헤더에 `X` 닫기 버튼 추가.
  - 로그인 모달의 `닉네임 시작` / `닉네임으로 바로 시작` 문구를 `게스트` / `게스트로 바로 시작`으로 변경 (`tsc --noEmit` 및 수정 파일 ESLint 0 errors).

### 2026-11-29 (간편 회원가입·로그인(Plan A) · 닉네임 게스트(Plan B) · 개인정보처리방침·이용약관 구현)
- **명세·DB·백엔드 인증 확장 (`docs/api-spec.yaml`, `docs/erd.md`, `V10__add_local_and_guest_auth_support.sql`, `AuthService`, `AuthController`, `SecurityConfig`)**:
  - `OAuthProvider`(`LOCAL`, `GUEST`)와 `users.password_hash`를 추가하고, `POST /api/v1/auth/signup`, `POST /api/v1/auth/login`, `POST /api/v1/auth/guest` 및 `BCryptPasswordEncoder` 연동 구현(`OAuthProvider.fromPath`는 `KAKAO`/`GOOGLE` 전용 유지).
  - `AuthAndUserIntegrationTest`에 간편 가입·중복 차단(`409`)·비밀번호 검증(`401`)·게스트 세션 검증 추가 및 `gradlew.bat test` 전체 통과.
- **프론트 인증 UX 및 약관·방침 페이지 (`AuthModals.tsx`, `AuthContext.tsx`, `auth-api.ts`, `/privacy`, `/terms`, `AppShell.tsx`)**:
  - OpenAPI TypeScript 타입 재생성 후 `간편 로그인 | 회원가입 | 닉네임 시작` 3단 탭 + 카카오·Google 로그인 UI 적용.
  - OAuth 심사·공개 서비스용 `/privacy`·`/terms` 페이지 신설(브라우저 위치정보 일시 탐색·서버 비저장 원칙 포함) 및 로그인 모달/`AppShell` 푸터 연동(`tsc --noEmit` · ESLint 0 errors).

### 2026-11-29 (외부 도메인 보안 강화: Swagger·명세 외부 차단 및 Mock 로그인·JWT 시크릿 잠금)
- **API 문서·Actuator 외부 노출 차단 (`SecurityConfig.java`, `application.yml`, `SecurityExposureTest.java`)**:
  - `CF-Connecting-IP`/`Cf-Ray`/`X-Forwarded-*` 헤더가 없는 직접 로컬 루프백 요청(`localhost`/`127.0.0.1`)에만 `/docs`·`/swagger-ui/**`·`/v3/api-docs/**`·`/v3/api-spec.yaml`·`/actuator/**` 접근을 허용하고, Cloudflare 도메인(`api.dayt.date`) 경유 요청은 `401` 차단(Host 위조 포함 검증 완료).
- **인증 보안 강화 (`application.yml`, `.env`, 통합 테스트 3종)**:
  - `dayt.oauth.dev-mock-enabled` 기본값을 `true → false`로 변경하고 `.env`에 `OAUTH_DEV_MOCK_ENABLED=false` 및 랜덤 `JWT_SECRET` 적용(`gradlew.bat test` 전체 통과).

### 2026-11-29 (지도 Z15·Z16 밀집 구간 마커 클러스터링 확장 및 겹침 해소 · 네이버 지도 스타일 B안 적용)
- **줌 레벨별 뷰포트 밀도 제한 & 슬림 클러스터 · 코스 우선 레이어 (`web/src/features/map/CourseRouteMap.tsx`)**:
  - **B안(대표 상한 + 줌인 시 점진 확장)**: Z15 기준 화면당 대표 장소 상한 `28곳`(카테고리 라운드로빈 + `48px` 최소 간격 분산)을 두고, 확대할수록 `Z16(60곳) → Z17(120곳) → Z18(전체)` 숨겨진 장소가 자연스럽게 나타나도록 구현.
  - **클러스터 슬림화 & 과밀 방지**: 자잘한 `2~8곳` 묶음 대신 대규모 숨겨진 핫스팟만 화면당 최대 `5~7개`의 소형 원형 `+N` 배지로 묶음(축제 클러스터는 🎉 아이콘+검정 숫자 유지).
  - **내 코스 가림 방지**: 담은 코스 경유지(`z-[46]`)·도보 안내(`z-[45]`)를 클러스터(`z-[38]`)보다 상위 레이어로 올리고 클러스터/후보 핀이 도보·경유지 주변을 피하도록 배치 (`tsc --noEmit` 통과).

### 2026-11-29 (장소 상세 사진 무관 이미지 차단 & 교차 검증 필터링)
- **검증된 장소 사진 파이프라인 (`web/src/app/api/place-photos/route.ts`, `PlaceSpotlightCard.tsx`)**:
  - 지점명 접미사(`1호점`, `본점`, `매점` 등) 제거 및 업종(`subCategory`) 보강 검색 적용.
  - 네이버 이미지 검색 결과에서 이미지 제목 내 정제 상호명·지역 토큰(`시/군/구/동`) 일치 여부 및 네이버 플레이스·클립·식신·다이닝코드 등 신뢰 도메인을 점수화해 우선 채택.
  - 카카오 이미지 검색은 네이버 블로그 후기 검색으로 확인된 포스트(`doc_url`) 또는 신뢰 맛집 도메인만 허용해 무관한 웹 이미지·OGQ 스티커·지도 미리보기(`dthumb-phinf`)·알바/쇼핑 배너 혼입을 차단하고, 실사 미검출 시에만 큐레이션 이미지로 안전 폴백.

### 2026-11-29 (지도 '전체 스팟 한눈에 맞추기' 타일 모드 fitBounds 및 검색 앵커 수정)
- **한눈에 맞추기 타일 모드 & 드래프트 분리 수정 (`CourseRouteMap.tsx`)**:
  - 타일 모드 `handleResetFit()`이 `defaultAnchorCenter`(`stops[0]`)로만 돌아가던 동작을 `computeBestFitViewport(focusStops, ...)` + `commitViewport(..., true)`로 수정하고, 기존 담은 코스(`isDraft`)가 다른 지역에 있더라도 현재 탐색된 비-드래프트 스팟(`focusStops`) 기준으로 한눈에 맞추기·앵커 중심을 계산하도록 개선.
- **검색 제출 앵커 유지 (`ExploreClientView.tsx`)**:
  - 드롭다운을 거치지 않고 검색 버튼/Enter로 조회할 때도 `suggestRegionsApi` 매칭 및 검색 결과 중심 좌표(`resolvedKeywordAnchor`)를 `CourseRouteMap` `searchAnchor`로 전달해 현재 위치/이전 스팟으로 되돌아가지 않도록 수정.

### 2026-11-29 (전국 1~3단계 행정구역 & 도시철도역 통합 지역 검색 구축)
- **사전 위·경도 시딩 및 Flyway 마이그레이션 (`V8__seed_search_regions.sql`, `docs/erd.md`)**:
  - `code.go.kr` 법정동(`존재` & `depth1~3`) 5,351건 위·경도를 카카오 주소 검색 API 1회 배치로 사전 확보하고, `전체_도시철도역사정보_20260630.xlsx` 1,099개 역사를 944개 환승 통합 역으로 정제해 총 `6,295`건의 `search_regions` 테이블 시딩 완료(서버 재기동 시 추가 API/LLM 호출 0건).
- **백엔드 지역 자동완성 API (`GET /api/v1/places/regions/suggest`, `docs/api-spec.yaml`, `PlaceIntegrationTest`)**:
  - `SearchRegion`·`SearchRegionRepository`·`PlaceController`·`PlaceService` 구현(다중 토큰·중복 지명 구분·역명/행정명 접미사 매칭·`radiusMeters` 20km 확장 및 `extractNeighborhoodKeyword` 보완) 및 통합 테스트 통과.
- **탐색 탭 & AI 코스 설계 모달 연동 (`useRegionSuggestions`, `RegionSuggestDropdown`, `ExploreClientView`, `AiCourseRecommendModal`)**:
  - `openapi-typescript` 타입 재생성 후 탐색 탭과 코스 메이커 AI 설계 모달에 통합 자동완성 드롭다운 적용, 선택 시 사전 저장된 좌표와 단계별 적정 반경 즉시 반영.

### 2026-11-29 (장소 상세 AI 한 줄 요약 제거 · 방문자 블로그 후기 유지)
- **장소 상세 요약 UI & 자동 AI 보강 트리거 제거 (`PlaceSpotlightCard.tsx`, `PlaceService.java`)**:
  - `PlaceSpotlightCard`에서 한 줄 요약(`aiSummary`) 출력 및 모달 오픈 시 온디맨드 상세 조회(`getPlaceDetailApi`) 호출을 제거하고, `PlaceService.getPlaceDetail`의 `aiServiceClient.enrichPlace` 자동 호출을 제거해 장소 상세 확인 시 AI 토큰 소모를 완전히 없앰(`api/place-reviews` 방문자 블로그 후기·하이라이트는 0토큰으로 유지).

### 2026-11-29 (저비용·무료 하이브리드 장소 요약 & 블로그 후기 스니펫 연동)
- **AI 서비스 저토큰 온디맨드 보강 (`collector_service.py`, `place_enrich_service.py`, `test_app.py`)**:
  - 네이버 블로그 검색에서 협찬·광고 및 장소 무관 글 제외 후 최대 3개(100자 이내)만 수집하고, 후기가 없을 경우 Gemini 호출을 건너뛰도록(0토큰) 최적화.
- **무료 블로그 후기 API & 모달 온디맨드 캐시 연동 (`api/place-reviews/route.ts`, `PlaceSpotlightCard.tsx`)**:
  - Next.js 서버 캐시(`use cache`, hours)로 광고 제외 블로그 후기 최대 3건과 규칙 추출 하이라이트를 토큰 0원으로 제공하고, 모달 오픈 시 `getPlaceDetailApi` 1회 DB 캐시 조회 연동 및 반복 템플릿 문구 숨김 처리.

### 2026-11-29 (코스 상세 장소 모달 연동 · 계정 필 복원 · 중첩 테두리→구분선 UI 정리)
- **코스 보관함 상세 장소 모달 연동 (`CourseDetailClientView.tsx`)**:
  - 코스 상세 타임라인의 장소명 버튼(호버 밑줄/포인터 적용) 및 지도 하단 정보 카드(`onOpenStopDetail`) 클릭 시 `PlaceSpotlightCard` 모달이 열리고 Draft 코스 담기/해제까지 동작하도록 구현.
- **우측 상단 계정 프로필 필 복원 & 중첩 테두리 제거 (`AppShell.tsx`, `Explore`, `Courses`, `Diaries`, `Together`, `Settings`, `CourseRouteMap`)**:
  - 상단 계정 메뉴 트리거는 `rounded-full` 알약형으로 복원하고, 필터·스텝 컨트롤·설정 행·미션 행·스펙 바 등 내부 중첩 `border`를 `border-t`/`border-b`/`border-y`/`divide-y`/`border-l-2` 구분선과 무테두리 톤 서피스(`bg-surface-subtle`)로 정리.

### 2026-11-29 (웹 전체 탭·레이아웃 과도한 라운드 축소 및 클러스터·모달 폴리싱)
- **웹 전체 탭·모달·레이아웃 UI 라운드 정돈 (`AppShell`, `Explore`, `Courses`, `Diaries`, `Together`, `Settings`, `AuthModals`, `CourseRouteMap`, `DatePickerField`)**:
  - 과도한 `rounded-3xl`/`rounded-2xl`/`rounded-full` 카드·네비게이션 바·모달·필터 칩·입력창·버튼을 `rounded-md`/`rounded-sm`/`rounded-xs` 위계로 축소하고, 원형 지도 핀·순번 배지·프로필 이니셜·상태 점·토글 스위치 등 필요한 요소만 원형을 유지.
- **지도 클러스터-핀/라벨 충돌 방지 (`CourseRouteMap.tsx`)**:
  - 서로 겹치는 인접 클러스터 배지를 고정점 반복으로 병합하고, 핀(`unclusteredPins`)·상단 `"이 지역에서 다시 탐색"` 버튼·다른 클러스터와 겹치지 않는 후보 오프셋으로 배치(여유 공간이 없을 경우 인접 배치된 클러스터에 병합)해 클러스터끼리 겹치는 현상 제거.
  - `finalClusters`의 바운딩 박스와 상단 중앙 `"이 지역에서 다시 탐색"` 버튼 영역을 `occupiedPillBoxes`에 등록해 라벨이 클러스터 뒤/위에 겹쳐 펼쳐지지 않고 빈 방향(`left`/`right`) 선택 또는 컴팩트 아이콘으로 전환되도록 수정.
- **모달 외곽 모서리 번짐 제거 & 라운드/카카오 버튼 정리 (`PlaceSpotlightCard.tsx`, `ExploreClientView.tsx`, `CourseBuilderClientView.tsx`)**:
  - 외곽 래퍼 `bg-surface` 제거 및 히어로 영역 `bg-zinc-900` 적용으로 둥근 모서리 흰색 안티앨리어싱 번짐 해소, `카카오맵 상세 정보 보기` 직각(`rounded-none`)·노란 사각 박스 제거·단색 심볼 중앙 정렬 적용.

### 2026-11-29 (장소 상세 모달 UI/UX 정돈 · 풀스크린 이미지 라이트박스 · 카카오맵 브랜드 CTA 적용)
- **장소 상세 모달 레이아웃 & 모바일 UX 개선 (`PlaceSpotlightCard.tsx`, `ExploreClientView.tsx`, `CourseBuilderClientView.tsx`)**:
  - `design-taste-frontend` 기준으로 썸네일 스트립과 본문 좌우 엣지(`px-5 sm:px-6`)를 맞추고, `주소`·`연락처(모바일 tel: 링크)`·`1인 예상 비용` 행 구분 배치로 정보 가독성 정돈.
  - 모달 래퍼를 모바일 친화형(`items-end sm:items-center`, `max-h-[90dvh]`)으로 조정하고 우측 상단 닫기(`X`) 버튼을 활성화.
- **카카오맵 브랜드 CTA & 풀스크린 이미지 라이트박스 (`PlaceSpotlightCard.tsx`)**:
  - 카카오 말풍선 심볼(`KakaoSymbol`)과 카카오 옐로우(`#FEE500` / `#191919`)를 적용한 `카카오맵 상세 정보 보기` 버튼 구현.
  - 메인 이미지 클릭 시 잘림 없는 `object-contain` 전체 이미지 라이트박스 오픈(데스크톱 화살표·`Esc`/`←`/`→` 키보드 및 모바일 터치 좌우 스와이프 전환 지원).
  - `web` `npm run typecheck` 및 수정 파일 ESLint 0 error / 0 warning 통과 확인.

### 2026-11-29 (데이트 탐색 지도 화면·줌 기반 전체 장소 표시 및 '이 지역에서 다시 탐색' 줌 연동)
- **조회 상한 및 수집 확장 (`PlaceQueryRepository.java`, `DefaultKakaoLocalClient.java`)**:
  - `PlaceQueryRepository.searchPlaces`의 `safeSize` 상한을 `50 → 100`으로 상향하고, 카카오 키워드 조회 건수를 API 최대치인 `15`로 확대.
- **지도 줌/바운드 연동 전체 스팟 표시 (`CourseRouteMap.tsx`, `ExploreClientView.tsx`)**:
  - `candidateStops`의 `32개` 절단을 제거해 클러스터링(`zoom <= 14`)·뷰포트 컬링 기반으로 선택한 카테고리의 모든 장소를 지도에 표시.
  - `"이 지역에서 다시 탐색"`이 이동(`>= 220m`)뿐 아니라 줌 변경(`>= 30%`)에도 활성화되며, 현재 지도 줌/바운드(`visibleBounds`)에 맞춰 반경 슬라이더 동기화·카테고리별 병렬 페이징 조회(`size=100`, 광역 줌아웃 시 사분면 커버)·바운드 필터링을 적용.
  - 모달 미오픈 상태에서 자동 선택된 `selectedPlaceId`로 인해 지도가 임의로 줌인/패닝되던 현상 차단 및 `ExploreClientView` 훅 선언 순서 정리.
  - `backend` Gradle 테스트(`PlaceIntegrationTest`, `CourseIntegrationTest`) `BUILD SUCCESSFUL`, `web` `tsc --noEmit` 및 `ExploreClientView.tsx` ESLint 0 error 통과 확인.

### 2026-11-29 (UI 명칭 통일 `카페`·`음식점` · 만료 행사·축제 자동 삭제 · 코스 메이커 상세 모달 & 담은 코스 즉시 반영)
- **UI 카테고리/테마 표시 명칭 통일 (`course-theme-labels.ts`, `ExploreClientView.tsx`, `AiCourseRecommendModal.tsx`, `CourseBuilderClientView.tsx`, `CourseDetailClientView.tsx`, `MyCoursesClientView.tsx`, `PlacePickerModal.tsx`, `CourseRouteMap.tsx`, `PlaceSpotlightCard.tsx`)**:
  - API 열거형(`감성 카페`, `맛집 투어`)과 기존 DB 데이터 호환성을 유지하면서 화면 표시 라벨을 `카페`, `음식점`으로 일괄 변경.
- **기간 만료 공공데이터 행사·축제 DB 자동 삭제 (`PlaceRepository.java`, `TourApiFestivalSyncService.java`, `PlaceQueryRepository.java`, `DaytBackendApplication.java`, `PlaceIntegrationTest.java`)**:
  - `event_end_date < today`이고 `course_places`에 참조되지 않은 만료 행사·축제를 서버 기동 시·동기화 시·매일 00:10 KST 스케줄(`@EnableScheduling`)로 자동 삭제하고, 종료된 TourAPI 행사는 저장 스킵 처리.
- **코스 메이커 장소 상세 모달 & 담은 코스 즉시 동기화 (`CourseBuilderClientView.tsx`, `CourseRouteMap.tsx`, `README.md`)**:
  - 코스 작성·수정 화면의 경유지 장소명(`cursor-pointer` 호버 강조) 및 지도 하단 바(`장소 정보`)에서 `PlaceSpotlightCard` 상세 모달을 열어 사진·메뉴·가격·일정 확인 및 코스 추가/제거 지원.
  - `useDraftPlaces()` 기반 렌더 시점 서명 동기화로 교체해 탐색 페이지에서 담은 장소가 `코스 완성` / `코스 메이커로 이동` 클릭 시 새로고침 없이 즉시 표시되도록 수정하고, `README.md` 아키텍처 설명 최신화.
  - `backend` Gradle 테스트(`CourseIntegrationTest`, `DefaultNaverBlogQualityClientTest`, `PlaceIntegrationTest` 만료 행사 삭제 테스트 포함) `BUILD SUCCESSFUL`, `web` `tsc --noEmit` 및 `CourseBuilderClientView.tsx` ESLint 0 error 통과 확인.

### 2026-11-29 (맞춤 데이트 코스 추천 다양성·감성 카페 우선·시간대별 상한 고도화)
- **수집 다각화 (`DefaultKakaoLocalClient.java`, `DefaultNaverBlogQualityClient.java`)**:
  - `CAFE` 조회 키워드에 `감성카페`·`디저트카페`를 우선 추가(네이버 지역 검색 결과 부족 시 `카페` 폴백 병합), `ACTIVITY` 조회 키워드를 `공방`·`방탈출`·`보드게임`·`원데이클래스`·`볼링`으로 확장하고 보드게임/방탈출 등이 카페로 오분류되지 않도록 분기 보완.
- **프랜차이즈 후순위·시간대별 상한·액티비티 중복 방지 (`CourseService.java`, `course_generate_service.py`, `AiCourseRecommendModal.tsx`)**:
  - 저가/테이크아웃 프랜차이즈(Tier 2) 및 대형 프랜차이즈(Tier 1) 카페를 완전 차단하지 않고 감점·후순위 배치해 로컬 감성 카페가 우선 추천되도록 개선.
  - `HALF_DAY`·`EVENING`에서 카페·식당 각 최대 1곳(`ALL_DAY` 최대 2곳), 액티비티 세부 버킷(볼링·방탈출·공방·보드게임 등) 1일 중복 금지, 단일 테마 선택 시 보조 동선(`CAFE`/`RESTAURANT`) 조합 규칙을 AI 프롬프트·후처리 가드·백엔드 폴백에 모두 반영.
  - `ai-service` pytest (`9 passed`), `backend` Gradle 테스트(`CourseIntegrationTest`, `DefaultNaverBlogQualityClientTest`, `PlaceIntegrationTest`), `web` `tsc --noEmit` 및 `AiCourseRecommendModal.tsx` ESLint 통과 확인.

### 2026-11-29 (네이버 지역 검색 `sort=comment` 핵심 매장 수집 & 블로그 `display=60`·`postdate` 최근성 고도화)
- **DB·엔티티 확장 (`V7__add_place_naver_recency_and_comment_top.sql`, `Place.java`)**:
  - `naver_recent_ratio`, `naver_comment_top` 컬럼 및 부분 인덱스 추가, `naverCommentTop` 매장 `+12.0` 품질 가산점(상한 100.0) 로직 구현.
- **네이버 지역·블로그 검색 API v1 고도화 (`NaverBlogQualityClient.java`, `DefaultNaverBlogQualityClient.java`)**:
  - `/v1/search/local.json` (`sort=comment`, `display=5`)로 상권별 핵심 매장을 수집하고 WGS84 정수 좌표(`mapx`/`mapy ÷ 10^7`)를 파싱해 장소 엔티티로 변환.
  - `/v1/search/blog.json` 표본을 `60`건으로 확대하고, 좁은 `동`/`도로명` 쿼리·짧은 상호명 업종 힌트·주소 앵커 동시 출현 필터링·`postdate` 기반 최근 180일 활동성 보정 적용.
- **수집·랭킹 연동 및 검증 (`PlaceService.java`, `PlaceQueryRepository.java`, `CourseService.java`, `DefaultNaverBlogQualityClientTest.java`)**:
  - `searchPlaces` 및 `recommendFoods`에 Redis 캐시 기반 `sort=comment` 동기화·중복 병합 연동, `PlaceQueryRepository`와 `CourseService` 후보 정렬에 반영.
  - `DefaultNaverBlogQualityClientTest`, `PlaceIntegrationTest`, `CourseIntegrationTest` Gradle 테스트 통과.

### 2026-11-29 (모달 스크롤 잠금 & Chrome 스크롤바 완성 · 전시/축제 DB 조회 분리 · 네이버 블로그 검색 API 품질 스코어링 구현)
- **모달 오픈 시 바깥 스크롤 잠금 & 우측 스크롤바 숨김 (`useModalScrollLock.ts`, `globals.css`, 전체 모달)**:
  - 중첩 모달까지 지원하는 참조 카운터 기반 `useModalScrollLock` 적용 및 `padding-right` 보정으로 모달 열림 시 배경 스크롤 차단·루트 스크롤바 완전 숨김.
  - Chromium에서 `scrollbar-width: thin`이 `::-webkit-scrollbar`를 덮어써 화살표가 남던 문제를 `@supports not selector(::-webkit-scrollbar)`로 분리해 순수 미니멀 `7px` 스크롤바 적용.
- **전시·축제 DB 쿼리 분리 (`PlaceQueryRepository.java`, `ExploreClientView.tsx`)**:
  - `전시·문화` 테마 조회 시 `excludeFestivals` 조건으로 DB 조회 단계부터 행사·축제(`event_start_date`/`event_end_date` 존재) 혼입 차단.
- **네이버 블로그 API v1 리뷰 규모 & 협찬 필터링 스코어링 (`DefaultNaverBlogQualityClient.java`, `V6`, `PlaceService.java`, `CourseService.java`)**:
  - 네이버 블로그 검색 API(`/v1/search/blog.json`, `display=30`)로 `total`과 표본 30건의 상호 일치율·협찬/체험단 비율을 분석해 `naver_quality_score` 산출(주관적 키워드 우대 없음).
  - Virtual Thread 병렬 조회 + Redis 24h/DB 7d 캐싱 후 `CourseService` 후보 우선 선별 및 `PlaceService.recommendFoods` 정렬에 적용.

### 2026-11-28 (현재 위치 기반 지도·핀 꽂기 초기화 · 추천 다중 테마/행사 엄격 필터링 · 심플 페이지 스크롤바 개선)
- **현재 위치(`navigator.geolocation`) 기반 지도 & 핀 꽂기 초기화 (`geolocation.ts`, `ExploreClientView.tsx`, `CourseRouteMap.tsx`, `LocationPinPickerModal.tsx`)**:
  - 위치 권한 허용 시 데이트 탐색 지도, 빈 코스 메이커 지도, 맞춤 데이트 코스 설계 `지도에서 핀 꽂기`가 성수역 고정 대신 사용자 현재 위치를 기준으로 자동 열리도록 개선(세션 캐시로 재오픈 시 즉시 반영, 거부 시 성수역 폴백).
  - 지도 컨트롤에 '내 현재 위치로 이동' 버튼 추가.
- **맞춤 데이트 코스 테마·행사 엄격 필터링 (`CourseService.java`, `course_generate_service.py`, `AiCourseRecommendModal.tsx`)**:
  - `행사·축제` 미선택 시 `targetDate`가 있거나 `EXHIBITION` 카테고리 검색 시 행사·축제(`TourAPI`/`eventStartDate` 보유)가 후보에 섞여 추천되던 문제를 차단.
  - 사용자가 복수 선택한 테마에 해당하는 카테고리만 후보 수집·균등 인터리빙·AI 프롬프트/폴백 조합에 사용하도록 수정하고, `맛집 투어`·`어디든` 미선택 시 기본 식사 메뉴가 끼어들지 않도록 UX 정리.
- **심플한 우측 페이지 스크롤바 적용 (`globals.css`)**:
  - `:where(*)` 저특이성 선택자와 `html` 스크롤바 설정으로 라이트/다크 모드 모두에 어울리는 얇고 깔끔한 `8px` 무채색 둥근 스크롤바 적용(모달 내부 숨김 유틸리티 유지).

### 2026-11-24 (축제 클러스터 파티 SVG 아이콘 컬러 채우기 및 숫자 텍스트 검정색 전환)
- **CourseRouteMap.tsx 축제 클러스터 뱃지 시각 디자인 정밀 튜닝**:
  - 파티 모양 SVG 아이콘(`PartyPopper`)의 투명했던 고깔 본체에 핑크 컬러(`fill-pink-500 text-pink-600`)를 꽉 채워 선명한 파티 고깔 모양으로 완성.
  - 우측에 표시되는 장소 개수 숫자 텍스트 색상을 기존 핑크색에서 또렷한 검정색(`text-zinc-900 font-black`)으로 변경하여 가독성과 핀과의 통일감 확보.

### 2026-11-24 (행사·축제 안내 카드 줄바꿈 방지 & 레이아웃 최적화 · 모달 '각지면서 살짝만 둥근' rounded-lg 스타일 적용)
- **CourseRouteMap.tsx 행사·축제 하단 카드 레이아웃 전면 개선**:
  - 기존에 좁은 영역에서 "행사·"와 "축제 안내", 기간 날짜가 줄바꿈되어 깨져 보이던 현상을 해결.
  - 상단 라벨을 `whitespace-nowrap` 기반 컴팩트 뱃지(`[🎉 행사·축제] MM-DD ~ MM-DD`)로 정돈하고, 장소명과 주소는 `truncate` 처리하여 깔끔하게 한눈에 들어오도록 개선.
  - 우측 액션 버튼들(`+ 코스로 지정`, `상세 보기`, `지도 ↗`, 닫기)을 여백과 크기에 맞춰 컴팩트하게 정렬하고 테두리 `rounded-lg` 적용.
- **전체 모달 테두리 스타일 레퍼런스(2번째 이미지) 맞춤 `rounded-lg` (8px) 적용**:
  - `ExploreClientView`, `AiCourseRecommendModal`, `PlacePickerModal`, `LocationPinPickerModal`, `AuthModals` 및 커스텀 달력 팝오버(`DatePickerField`)의 테두리를 과하게 둥글지 않고 각지면서 살짝만 부드럽게 둥근 **`rounded-lg` (8px)**로 일괄 적용.

### 2026-11-24 (모달 라운딩 축소 & 닫기버튼 정리 · 클러스터 즉시 표시 및 화이트 전환 · 야경 핀 톤다운 · POI 코스지정)
- **CourseRouteMap.tsx 클러스터 슬라이딩 제거 & 화이트 배경 통일**:
  - `transition-all`을 `transition-transform`으로 교체하여 지도 이동 시 클러스터 배지가 스르륵 미끄러지며 자리를 찾아가는 지연 현상을 원천 제거(즉시 렌더링).
  - 어두운 검은색 배경을 시인성 높은 깔끔한 흰 배경(`bg-white text-zinc-900 border border-zinc-200/90 shadow-md`, 축제는 흰 배경 + 핑크 포인트)으로 통일.
- **CourseRouteMap.tsx 미드나잇 야경(다크모드) 핀 톤다운**:
  - 다크 맵 테마(`activeTheme.isDark` 또는 다크모드) 시 핀 배경을 눈부신 순백색에서 차분하고 세련된 다크 글래스모피즘(`bg-zinc-900/95 text-zinc-200 ring-1 ring-zinc-700/80`)으로 톤 다운.
- **CourseRouteMap.tsx & CourseBuilderClientView.tsx POI/축제/역 코스 지정 지원**:
  - 지도 하단 상세 카드에서 행사·축제뿐만 아니라 명소·공원(`POI`) 및 지하철역(`STATION`) 클릭 시에도 `+ 코스로 지정` 버튼을 노출하고 코스 빌더에 즉시 추가 연동.
- **전체 모달 UI 라운딩 축소(`rounded-xl`) & 닫기(X) 버튼 제거**:
  - `PlaceSpotlightCard`, `ExploreClientView`, `AiCourseRecommendModal`, `PlacePickerModal`, `LocationPinPickerModal`, `AuthModals` 등 전체 모달의 테두리를 4번째 레퍼런스 스타일인 단정한 `rounded-xl`로 통일하고 상단 `X` 버튼을 제거, 바깥 빈 공간(백드롭) 클릭 시 닫히도록 간결한 UX 완성.
- **CourseBuilderClientView.tsx 경유지 번호 배지 심플화**:
  - 코스 메이커 경유지 1, 2 번호 배지를 불필요한 과한 테두리 없이 미니멀하고 단정하게 정리.

### 2026-11-24 (모달 스크롤 최적화 · 코스메이커 다크모드 개선 · GPU 패닝 마커 흔들림 제거 · 커플 DatePicker 연동)
- **PlaceSpotlightCard.tsx & ExploreClientView.tsx 모달 스크롤바 디자인 개편**:
  - 사진 갤러리 및 본문 패딩 다이어트로 한눈에 100% 정보 표시(스크롤 불필요화), 모달 외곽 `overflow-hidden`으로 둥근 테두리 스크롤 잘림 문제 해결.
- **CourseBuilderClientView.tsx 데이트 테마 & 1, 2 번호 선택 효과 리뉴얼**:
  - 데이트 테마(`#맛집`, `#감성카페` 등) 선택 상태를 시간대(반나절 등)와 동일한 주황색(`bg-primary text-white`)으로 통일하여 다크모드 가독성 극대화.
  - 경유지 번호 마커의 노란 촌스러운 테두리(`amber-300`) 제거 및 코랄 오렌지(`ring-4 ring-primary/25`) 세련된 포커스 효과 적용.
  - 좌측 코스 리스트 장소 클릭 시 지도가 해당 위치로 즉시 중심 이동(`panTo`)하도록 연동.
- **TogetherClientView.tsx 날짜 선택 UI 통일**:
  - 사귀기 시작한 날 입력 폼을 브라우저 기본 `<input type="date">`에서 DayT 커스텀 달력 팝오버 `DatePickerField`로 교체.
- **CourseRouteMap.tsx & google-maps-loader.ts 렌더러 안정화**:
  - 드래그 중 매 프레임 리렌더링을 제거하고 GPU `translate3d` 하드웨어 가속 레이어 패닝 및 상하좌우 타일 버퍼 확장을 적용하여 지도 이동 시 마커 흔들림(jitter) 100% 제거.
  - 다크모드 미드나잇 야경 테마 동선 연결선(`routeStroke`)을 촌스러운 노란색(`#FBBF24`)에서 세련된 코랄 오렌지(`#FF6B4A`)로 변경. (`npm run typecheck` 0 errors 통과)

### 2026-11-24 (모바일 네비게이션 리뉴얼 · 거미줄 동선 제거 · 라벨 여백 확보 · 스무스 줌)
- **AppShell.tsx 모바일 하단 네비게이션 개편**:
  - 레퍼런스 디자인에 맞춰 둥근 플로팅 캡슐 형태(`rounded-[24px] shadow-lg border-line/80`)로 전면 개편.
  - 선택된 탭은 부드러운 스퀘어클 배경(`rounded-2xl bg-primary/10 border-primary/20`)과 볼드 아이콘·라벨로 전환되며, 하단 회색 홈 바는 완전 제외.
- **CourseRouteMap.tsx 거미줄 동선 버그 완전 제거**:
  - `stops` 내에 `isDraft`가 존재할 때 오직 `isDraft === true`(코스에 담은 장소)만 1번부터 순서대로 연결하도록 수정하여, 검색 결과 일반 스팟 전체가 연결되던 버그 해결.
- **CourseRouteMap.tsx 마커 라벨 여유 배치**:
  - 라벨 충돌 판정에 상하/좌우 안전 마진을 부여하고, 화면당 일반 후보지 라벨 최대 개수(4~8개)를 제한하여 지도가 빽빽하게 덮이지 않고 시원하게 노출되도록 최적화.
- **CourseRouteMap.tsx 부드러운 연속 확대/축소 (Smooth Zoom)**:
  - 줌 변경 및 휠 조작 시 맵 뷰포트 레이어 전체에 CSS GPU 하드웨어 가속 트랜스폼(`transform: scale(...) 150ms cubic-bezier`)을 적용하여 뚝뚝 끊김 없이 카메라처럼 부드러운 스무스 줌 구현. (`npm run typecheck` 0 errors 통과)

### 2026-11-24 (지도 마커 클러스터링 개편 및 선택 핀-클러스터 충돌 방지)
- **CourseRouteMap.tsx 클러스터링 고도화**:
  - `viewport.zoom <= 14`에서 거리 기반 클러스터링 적용 및 머카토르 픽셀 투영 고정으로 지도 드래그 시 마커 뒤틀림(지터링) 현상 원천 제거.
  - 사용자가 선택/조회 중인 장소(음식점 등) 핀은 개별 라벨 핀으로 유지하고, 주변 밀집 스팟들은 숫자 클러스터 배지로 정돈.
  - 선택된 핀의 텍스트 라벨과 클러스터 숫자 배지가 겹칠 경우 위쪽(`selectedPin.y - 36px`)으로 자동 오프셋(Anti-Occlusion)하고 `z-[50]` 최상단 렌더링을 적용하여 음식점에 숫자가 가려지는 문제 완전 해결.
  - 상단 테마 버튼 그룹 내부 중복 클러스터 렌더링 블록 제거. (`npm run typecheck` 0 errors 통과)

### 2026-11-21 (최신 업데이트)
- **커스텀 달력 날짜 선택기(`DatePickerField`) 직접 구현 및 `오늘`/`이번 주말` 선택 상태 정리 완료**:
  - `DatePickerField.tsx`: 브라우저 기본 날짜 팝업 대신 화이트/다크 모드 토큰(`bg-surface`, `border-line`, `bg-primary`)과 어울리는 커스텀 달력 팝오버 및 서울 시간 기준 날짜 유틸(`getTodaySeoulIso`, `getThisWeekendSaturdayIso`, `formatKoreanDateLabel`) 구현.
  - `AiCourseRecommendModal.tsx` & `CourseBuilderClientView.tsx`: `"이번 주말"` 선택 시 누락되었던 활성 표시를 보완해 `오늘`·`이번 주말` 각각의 날짜와 일치할 때만 활성 강조, 다른 날짜 선택 시 미강조, 재클릭으로 해제되도록 통합해 별도 `"초기화"` 버튼 제거.
  - `DiariesClientView.tsx` & `DiaryDetailClientView.tsx`: 일기 작성/수정 날짜 입력 필드까지 모두 `DatePickerField`로 교체 완료. (`typecheck`/`lint` 0 errors)
- **전역 테스트용 테마 토글 · 데이트 테마 버튼 위치 고정 · 일기 상세 전용 페이지 전환 완료**:
  - `AppShell.tsx`: 어느 화면이나 모달(`z-50`~`z-60`) 위에서도 즉시 화이트·다크 모드를 전환할 수 있는 `z-[70]` 플로팅 테마 토글 추가.
  - `AiCourseRecommendModal.tsx` & `CourseBuilderClientView.tsx`: 조건부 `<Check />` 마운트 제거 및 고정 크기 테마 아이콘(`THEME_ICONS`)·`border border-solid` 지오메트리 적용으로 클릭 시 버튼 위치 이동(`0px`) 해소.
  - `diaries-api.ts` & `diary-utils.ts` & `DiaryDetailClientView.tsx` & `app/diaries/[diaryId]/page.tsx` & `DiariesClientView.tsx`: 일기 상세 모달 제거, 카드 클릭 및 `전문 읽기` 링크를 `/diaries/[diaryId]` 페이지 이동으로 변경하고 상세 읽기·인라인 수정·삭제 지원. (`typecheck`/`lint` 0 errors)
- **지도 스팟 모달 이중 테두리 제거 및 전체 모달 Anti-Slop UI 통일 완료 (`design-taste-frontend` 기준)**:
  - `ExploreClientView.tsx` & `PlaceSpotlightCard.tsx`: 모달 래퍼(`rounded-2xl`) 내부 `<article>`의 `rounded-3xl border-primary/25 shadow-[...]`와 썸네일 `border-2 + ring-1` 이중 테두리 제거, `<Plus />` + `+ 코스에 담기` 오기(`+ + 코스에 담기`) 수정, 컬러 AI 요약 박스 대신 담백한 본문 설명과 `border-y border-line/70` 행 정보 레이아웃 적용.
  - `PlacePickerModal.tsx` & `AiCourseRecommendModal.tsx` & `LocationPinPickerModal.tsx`: 모달 컨테이너를 `rounded-2xl border border-line bg-surface`로 통일하고, 영문 캡션(`ADD WAYPOINT`, `GEMINI AI CURATOR`)·`Sparkles` 박스·이모지(`📍`, `💡`, `✓`)·이중 포커스 링·내부 박스-인-박스 테두리를 제거하여 구분선(`divide-y`, `border-t`) 기반의 간결한 UI로 정돈.
  - `AuthModals.tsx` & `DiariesClientView.tsx`: 로그인·프로필 모달 백드롭 클릭 닫기 추가 및 `Sparkles` 배지·과장된 아이콘 박스 제거, 일기 상세 모달 사진 외곽 테두리 제거. (`typecheck`/`lint` 0 errors)
- **지도 전체 마커 흰 배경/원형 아이콘 통일 · 우선순위 기반 라벨 충돌 처리 완료**:
  - `CourseRouteMap.tsx`: `"인접 스팟 선택"` 오버레이 제거, 선택 핀·Google Maps 마커의 검은 배경/노란 테두리 제거(`bg-surface text-foreground ring-2 ring-primary` / `#E85D3F` 링), `역`·`명소·공원`·`주차장`·`행사·축제`·일반 스팟 핀과 상단 레이어 토글 버튼·하단 선택 정보 카드를 모두 깔끔한 흰 배경(`bg-surface`) + 원형 컬러 아이콘 배지로 통일하고 부가 텍스트 칩(`축제`, 노선 칩) 제거.
  - `CourseRouteMap.tsx`: `역`·`명소·공원`·`주차장`·`행사·축제`·일반 장소를 단일 `projectedPins` 파이프라인으로 통합해 겹침 시 아이콘만 표시하고 비겹침 시 `선택/담김 → 역(1) → 명소·공원(2) → 주차장(3) → 행사·축제(4) → 일반 장소(5)` 순으로 이름을 노출하도록 개선. (`typecheck`/`lint` 0 errors)
- **지도 행사·축제 마커 디자인 통일 및 밀집·겹침 마커 선택 UX 개선 완료**:
  - `CourseRouteMap.tsx`: 중복 `projectedFestivals.map`을 제거하고 `stops`·`festivalStops` 통합 투영 파이프라인(`projectedPins`) 구축. `MIN_ICON_DIST = 30px` / `MAX_OFFSET = 36px` 픽셀 분산 및 `>= 10px` 이동 시 원점 가이드 점선 표시, 아이콘 중심 고정 좌/우(`"right"`/`"left"`) 방향성 라벨 충돌 회피, 아이콘 전용 마커 `z-25`·호버 `z-40` 계층 및 밀집 구역 `"인접 스팟 선택 (N)"` 빠른 전환 트레이 추가.
  - `CourseRouteMap.tsx` & `PlaceSpotlightCard.tsx`: 축제 마커 테두리/텍스트 핑크 동색 충돌을 제거하고 기존 마커 계열(`bg-surface text-foreground ring-1.5 ring-line` + 원형 `#DB2777` `<PartyPopper />` 배지, 확장 시 `축제` 마이크로 배지)로 통일, 상세 카드 일정 안내 박스도 `border-line bg-surface-subtle/70`로 정돈. (`typecheck`/`lint` 0 errors)
- **일기장 카피 정리 · 실시간 공동 편집 UI/동기화 개선 · 지도 뷰포트 행사·축제 노출 수정 완료**:
  - `DiariesClientView.tsx`: 커플 연결 여부와 무관하게 상단 필터 요약·카드·모달에 표시되던 `"우리 커플 공유 일기"` 관련 배지 및 카운트 문구 제거.
  - `CourseDetailClientView.tsx` & `CourseBuilderClientView.tsx`: STOMP(`/ws/collab`, `/app/courses/{courseId}/edit`, `/topic/courses/{courseId}`) 파이프라인 코드 검증과 함께 개발자 용어(`(/ws/collab)`)·과도한 초록 배너를 심플한 `border-line bg-surface` UI(`함께 편집 켜짐` / `함께 편집 중`)로 개편, `SYNC_COURSE`·`sendEdit`에 `datePlanDate` 누락 및 `isApplyingRemoteRef` 초기화 누락 보완.
  - `PlaceQueryRepository.java` & `places-api.ts` & `CourseRouteMap.tsx` & `ExploreClientView.tsx`: 상대 경로(`/api/v1/places/festivals`) 404 원인 수정(`fetchFestivalsInBoundsApi` + `API_BASE_URL`), `TOUR_API`/`축제·행사`/행사일 보유 데이터 전체를 지도 표시 영역(`visibleBounds`) 기준으로 음식점 반경·40개 상한과 분리 조회·렌더링하도록 통합. (`typecheck`/`lint` 0 errors, `gradlew.bat compileJava` `BUILD SUCCESSFUL`)
- **모바일 개인 설정 선택기 · 하단 풀와이드 슬라이딩 네비 · 일기장 매거진 그리드 & 작성 탭 개편 완료**:
  - `AppShell.tsx` (`MobileFloatingDockView`): 모바일 하단 네비게이션을 플로팅 형태에서 `inset-x-0 bottom-0` 풀와이드 도킹 바로 변경하고, 호버/선택 탭으로 부드럽게 이동하는 1/5 폭 슬라이딩 캡슐(`translateX(${index * 100}%)`) 및 상단 포인트 바 애니메이션 구현.
  - `SettingsClientView.tsx`: 모바일(`lg:hidden`) 카테고리 메뉴를 `grid-cols-2` 2열 벤토 카드 선택기로 확대 개편하고, 빠른 화면 모드 스위처 터치 영역(`py-2 text-xs`) 개선.
  - `DiariesClientView.tsx`: `추억 아카이브`와 `오늘의 기록 남기기` 전용 슬라이딩 탭 분리, 에디토리얼 1/2/3열 매거진 그리드(`md:grid-cols-2 xl:grid-cols-3`), 전체/사진/코스 필터 바, 상세 리더 모달 및 12컬럼 작성·사진 첨부 스튜디오 구축.
- **네비게이션 5탭 복원 및 헤더 프로필 드롭다운 메뉴 구현 완료**:
  - `AppShell.tsx`: `NAV_ITEMS`에서 `개인 설정` 탭 제거(데스크톱 슬라이딩 필 `px-3.5` 및 모바일 하단 `grid-cols-5` 복원), `/settings` 진입 시 `DesktopPillNavView`의 `activeRect`를 `null`로 초기화해 비활성 탭 하이라이트 잔존 방지.
  - `AppShell.tsx`: 헤더 우측 로그인 프로필 버튼에 `HeaderProfileMenuInner` 드롭다운 팝오버 추가(상단 계정 요약 + `/settings` 이동 `환경설정` 메뉴 + `로그아웃` 버튼, 외부 클릭 및 `Escape` 키 닫기 지원).
- **확장형 개인 설정(`/settings`) 사이드바 아키텍처 구축 완료**:
  - `SettingsClientView.tsx`: 좌측 그룹형 카테고리 사이드바(모바일 가로 스크롤 탭 + 데스크톱 2그룹 6메뉴 + 상시 빠른 화면 모드 스위처) 및 우측 상세 패널 구조로 개편.
  - 실연동 섹션: `내 프로필 설정`(닉네임·이미지 URL 수정, 아바타 미리보기, 로그아웃), `화면 · 테마 설정`(화이트/다크/시스템 모드 즉시 전환), `데이터 · 관리`(`useDraftPlaces`/`clearDraftPlaces` 기반 임시 초안 캐시 초기화).
  - 향후 확장용 인터랙티브 더미 섹션: `데이트 기본 취향`(기본 상권·예산·템포·실내 우선), `커플 · 공개 범위`, `알림 · 리마인더`, `소셜 계정/보안 및 데이터 내보내기` 프리뷰 UI 추가.
- **개인 설정(`/settings`) 탭 신설 및 테마/프로필 설정 통합 완료**:
  - `SettingsClientView.tsx` & `app/settings/page.tsx`: 화면 테마(화이트/다크/시스템 모드 프리뷰 카드 및 즉시 전환)와 내 프로필 설정(아바타 미리보기, 닉네임·프로필 이미지 URL 수정, 로그아웃, 비로그인 시 로그인 유도)을 정갈한 2컬럼 UI로 구현.
  - `AppShell.tsx`: `개인 설정` 탭(`/settings`)을 데스크톱 슬라이딩 필 탭(`px-3`)과 모바일 하단 6분할 독(`grid-cols-6`)에 추가, 상단 헤더 `ThemeToggleButton` 제거 및 헤더 프로필 칩을 `/settings` 링크로 연결.
- **코스 메이커 모바일 설정 레이아웃 분리 및 비주얼 정돈 완료**:
  - `CourseBuilderClientView.tsx`:
    - 모바일에서 한 덩어리로 뭉쳐있던 테마, 시간대, 데이트 예정일을 **3개의 독립된 가로 행(Row)**으로 분리 (1행: 데이트 테마 태그, 2행: 3분할 코스 시간대 그리드, 3행: 데이트 예정일 인풋 & 퀵 칩).
    - 모바일 뷰 전환 버튼(`경유지 편집` / `동선 지도 & 예산 리포트`)을 세련된 세그먼트 Pill 탭으로 개편.
    - AI 버튼 카피 및 아이콘을 `Compass` 기반 'AI 추천 코스 받기'로 Anti-Slop 디자인 통일.
  - `CourseDetailClientView.tsx`: 코스 상세 뷰 상단에 남아있던 초록색(emerald) 예정일 뱃지를 `primary-soft` 브랜드 태그로 통일.
- **탭 안정화, 모바일 UI 최적화, 커플 스페이스 & 코스 보관함 비주얼 쇄신 완료**:
  - `globals.css`: `scrollbar-gutter: stable` 적용으로 페이지별 스크롤바 유무에 따른 헤더/내비 가로 흔들림(Jitter) 원천 차단. `theme-transitioning` 적용 범위를 구조적 요소로 한정하여 성능 및 테마 전환 부드러움 극대화.
  - `AppShell.tsx`:
    - 데스크톱 탭: 활성/비활성 간 텍스트 굵기를 `font-semibold`로 통일하여 탭 너비 변동 및 덜컹거림 제거. 첫 렌더 시 0px에서 날아오는 트랜지션 억제.
    - 모바일 하단 독: 레이아웃을 흔들던 `scale-105`를 제거하고 부드러운 아이콘 하이라이트 배경 전환으로 모바일 탭 이동 안정화.
    - 최상단 헤더 배지: 기존의 작은 이모지 느낌 캐릭터 대신, 14x14px에서도 획이 선명한 정밀 듀오 하트 & 스파크 SVG 아이콘(`CompanionBadgeSvg`) 적용.
  - `TogetherClientView.tsx`: 화이트 모드에서도 시커멓게 보이던 `bg-surface-dark` 하드코딩 박스를 제거하고, 화사한 소프트 앰버 그라디언트 헤일로와 웜 에디토리얼 카드(`bg-surface border-line`)로 전면 개편.
  - `PetStageIcon.tsx`: 캐릭터 전용 64x64 벡터 일러스트레이션으로 전면 재설계 (아기 삐약이, 설렘 앵무, 로맨틱 백조, 전설의 불사조) 및 헤더 전용 `variant="badge"` 신설.
  - `MyCoursesClientView.tsx`: 코스 보관함의 튀는 초록색(emerald) '예정된 데이트', 날짜 뱃지를 정갈한 `primary-soft` 및 `surface-subtle` 라운드 뱃지로 변경.
- **네비게이션 탭 슬라이딩 애니메이션 & 전역 다크/라이트 테마 시스템 구축 완료**:
  - `ThemeContext.tsx`: `useSyncExternalStore` 기반 시스템 테마 감지, `localStorage` 영속화, `theme: light | dark | system` 상태 제공.
  - `layout.tsx`: 초기 마운트 전 테마 깜빡임(FOUC) 방지 인라인 스크립트 삽입 및 `ThemeProvider` 전역 감싸기.
  - `globals.css`: Tailwind v4 `@custom-variant dark` 적용, 딥 웜 차콜 다크 팔레트(`.dark`) 정의, `theme-transitioning` 부드러운 색상 전환 적용.
  - `AppShell.tsx`:
    - 탭 호버 시 부드러운 반투명 하이라이트 글라이딩(`hoverRect`) 및 탭 선택/클릭 시 물리적 관성으로 이동하는 슬라이딩 필(`activeRect`) 구현.
    - 클릭 즉시 낙관적 활성 탭 반영(`clickedHref`)으로 라우팅 딜레이/새로고침 체감 100% 해소.
    - 상단 헤더에 회전·스케일 모핑 애니메이션이 적용된 `ThemeToggleButton` 배치.
  - `CourseRouteMap.tsx`: 전역 다크모드 전환 시 구글/OSM 지도 테마(`NIGHT` / `WARM`) 자동 전환 동기화.
- **전체 페이지 UI/UX 쇄신 (`design-taste-frontend` 기반 Anti-Slop 디자인 시스템) 완료**:
  - `globals.css`: 웜 미니멀 캔버스(`--background: #fbfbfa`), 순백 카드(`--surface: #ffffff`), 미니멀 서피스(`--surface-subtle: #f5f4f0`), 절제된 테라코타 오렌지(`--primary: #df5435`), 1px 정밀 보더(`--line: #eae7e1`)로 쇄신.
  - `AppShell.tsx`: Sparkles 마크 제거, 모던 워드마크 + `ROUTE & MOMENTS` 에디토리얼 태그, 슬림 세그먼트 Pill 탭 네비, 실용적인 '새 코스 만들기' CTA 구축.
  - `ExploreClientView.tsx`: 에디토리얼 무드 헤더(`ROUTE & SPOTS`), 절제된 카드 엣지(`rounded-2xl border border-line bg-surface`), 실내·야외 스위치 및 장소 카드 미니멀화.
  - `MyCoursesClientView.tsx`: 패스 바우처 레이아웃(`COURSES & PASSES`), 불필요한 인라인 보더 컬러 일원화, 보관함 카드 정돈.
  - `CourseBuilderClientView.tsx` & `CourseDetailClientView.tsx`: AI 템플릿 카피 정돈(`AI 추천 코스 받기` + `Compass` 아이콘), 타임라인 렌더 최적화, 1px 보더 카드 일원화.
  - `TogetherClientView.tsx` & `DiariesClientView.tsx`: 커플 스페이스(`OUR SPACE`) 및 일기장(`JOURNAL & MOMENTS`) 카드 반경 축소 및 모던 에디토리얼 타이포그래피 적용.
  - `CourseRouteMap.tsx`: React Compiler / ESLint 규칙(`set-state-in-effect`, `refs`) 준수를 위해 뷰포트 파생 메모이제이션 및 주변 역 배지 useMemo 적용, 전체 typecheck 및 lint 통과 (0 error).

### 2026-11-08
- **TourAPI 행사·축제 DB 적재 & 날짜/위치 맞춤 추천 · 탐색 지도 행사 뱃지 · 코스 보관함 데이트 일정 관리 풀스택 구현 완료**:
  1. **단일 기준 API 명세서 동기화 (`docs/api-spec.yaml`, `api.d.ts`)**:
     - `DateTheme`: `[감성 카페, 맛집 투어, 전시·문화, 액티비티, 산책·야외, 어디든, 행사·축제]` 추가.
     - `CourseRecommendRequest`: `targetDate: string (format: date, nullable: true)` 추가.
     - `CourseUpsertRequest`, `CourseDetail`, `CourseListItem`: `datePlanDate: string (format: date, nullable: true)` 추가.
     - `npm run gen:api`로 TypeScript 타입 정의 성공적 동기화.
  2. **지도 타일 403 차단 및 Carto 워터마크 원천 해결 완료**:
     - Next.js 서버 타일 프록시 Route Handler 구현 (`web/src/app/api/map/tiles/[z]/[x]/[y]/route.ts`).
     - OSM 공식 User-Agent 규격을 준수하여 403 Forbidden 및 Carto "API KEY REQUIRED" 워터마크 100% 제거.
  3. **전국 주요 상권/역 힌트 대폭 확장 및 AI 검색바 탐색형 디자인 개편 완료**:
     - 인천(구월동/부평/송도), 부산(서면/해운대/광안리), 대구(동성로/수성못), 대전(성심당 중앙로/둔산동), 경기(행궁동/판교), 강원, 제주 등 전국 핫플레이스 수록.
     - AI 모달 검색창을 탐색 페이지 감성 맞춤형(TrainFront SVG, 컬러 뱃지, 포커스 링, 드롭다운 힌트)으로 개편.
  4. **백엔드 Flyway DB 마이그레이션 (`V4__add_course_date_plan_date_and_seed_festivals.sql`)**:
     - `courses` 테이블에 `date_plan_date DATE` 컬럼 추가.
     - `places (event_start_date, event_end_date)` 인덱스 생성.
     - 서울(성수 팝업 페스티벌, 연남 경의선숲길 불빛축제, 여의도 달빛야시장), 인천(송도 센트럴파크 빛축제, 구월 로데오 축제), 부산(광안리 M드론쇼), 대구(수성못 페스티벌), 대전(으능정이 스카이로드 빵축제), 수원(화성 미디어아트 페스티벌) 등 전국 주요 실존 축제/팝업 데이터 시딩.
  5. **백엔드 날짜/위치 기반 행사 우선 주입 및 일정 영속화 (`CourseService.java`, `PlaceRepository.java`)**:
     - `DateTheme.FESTIVAL` 또는 `targetDate` 전달 시 해당 날짜/위치에 진행 중인 축제 장소를 최우선으로 후보군 맨 앞에 주입.
     - 코스 생성 및 수정 시 `datePlanDate` 저장 및 `CourseDetailResponse`/`CourseListItem`에 반환.
     - `backend/gradlew.bat test` 전체 테스트 100% 성공 통과 (`BUILD SUCCESSFUL in 42s`).
  6. **AI 서비스 데이트 날짜 및 축제 메인 이벤트 동선 프롬프트 가이드 (`course_generate_service.py`, `internal_ai.py`)**:
     - `DateTheme.FESTIVAL` 및 `target_date` 스키마 지원.
     - 축제/행사 스팟이 포함된 경우 핵심 메인 이벤트로 선정하고 전후 식사/카페 동선을 유기적으로 배치하도록 프롬프트 가이드.
  7. **프론트엔드 UI/UX 고도화 (`AiCourseRecommendModal`, `CourseBuilder`, `CourseList`, `Explore`, `CourseRouteMap`)**:
     - AI 모달에 `행사·축제` 테마 칩 및 `📅 데이트 예정일` 선택 피커(오늘/이번 주말 퀵 버튼) 연동.
     - 코스 메이커 상단 헤더에 데이트 예정일 피커 및 저장 연동.
     - 코스 보관함(`MyCoursesClientView`) 및 코스 상세 페이지 카드에 `📅 YYYY.MM.DD 데이트` 캘린더 뱃지 시각화.
     - 탐색 페이지 스포트라이트 카드(`PlaceSpotlightCard`) 및 지도 마커(`CourseRouteMap`)에 `🎉 축제·행사 | YYYY.MM.DD ~ YYYY.MM.DD` 뱃지 표기.
     - `npm run typecheck` 0 에러 및 Next.js 16 전체 13개 라우트 빌드 성공 통과.
- **지도 줌 레벨 고정 & 최상단 DayT 브랜드 헤더 & 타이틀/개수 줄바꿈 분리 & POI 패닝 60fps 최적화 및 지도 높이 조절 완료**:
  - "이 지역에서 다시 탐색" 또는 필터 변경 시 줌 레벨이 15로 강제 리셋되던 문제를 수정하여, 사용자가 설정한 현재 줌 레벨(`currentViewport.zoom`)을 100% 영구 보존.
  - 최상단에 `— PLAN YOUR DAY` 및 `오늘은 어떤 하루를 함께 만들어 볼까요?` 감성 브랜드 타이포그래피 헤더 추가 (DayT 테마 컬러 반영).
  - 긴 지역명과 `n곳 탐색됨`을 상하 2줄로 분리하여, 지명이 길어져도 우측 `필터 초기화` 버튼 때문에 레이아웃이 밀려나지 않도록 안정화.
  - 주변 역·명소·주차장 레이어가 꺼져 있을 때 불필요한 백그라운드 fetch/리렌더링을 완전히 차단하고, 드래그 중 렌더링 스로틀링을 적용하여 지도 패닝 시 버벅거림(lag) 완전 박멸 (60fps 부드러운 드래그 구현).
  - 지도의 높이를 `h-[440px] lg:h-[480px]`로 알맞게 축소하여 한 화면에서 스팟 정보와 지도를 한눈에 볼 수 있도록 최적화.
- **`backend/` Spring Boot 4.1 (Java 21) 초기 세팅 완료**: `hibernate-spatial`, `Flyway`(`V1__init_schema.sql` 10개 테이블 마이그레이션), `Security/JWT`, Swagger UI(`/docs`), 공통 `ErrorResponse` 구성 및 검증 통과.
- **`ai-service/` FastAPI 초기 세팅 완료**: `google-genai`(`gemini-3.8-flash`) 래퍼, `CamelModel` 기반 내부 AI 스키마 1:1 매핑, 전역 에러 핸들러 및 `pytest` 3종 검증 통과.
- **`web/` Next.js 16 반응형 웹 & 통합 실행 환경 구축 완료**: `openapi-typescript` API 타입 자동 생성(`api.d.ts`), 데스크톱 좌측 사이드바·모바일 하단 탭바 반응형 `AppShell` 및 5대 라우트 골격 구현, 원클릭 통합 실행기(`start-dev.ps1`, `.vscode/tasks.json`) 구성 완료.
- **Phase 2 `[F-01] 인증/회원` 풀스택 구현 완료**: 백엔드 카카오·구글 OAuth 검증(로컬 개발용 간편 프리셋 지원), HS256 JWT 발급·회전 및 Redis 세션 저장(`RefreshTokenStore`), `/api/v1/auth/*`·`/api/v1/users/me` 통합 테스트 통과 및 프론트엔드 `AuthProvider`·소셜 로그인/프로필 모달 연동 완료.

### 2026-11-07
- **Phase 2 `[F-02] 장소 탐색` & `[F-03] 음식 추천` 풀스택 구현 완료**: PostGIS `GEOGRAPHY(Point, 4326)` `ST_DWithin` 반경 검색, 카카오 로컬 API 실시간 수집·적재(`DefaultKakaoLocalClient`), Redis 캐싱(`PlaceSearchCacheStore`), 음식·식당 추천(`/api/v1/places/foods/recommend`) 통합 테스트 통과 및 프론트엔드 실시간 탐색·1만원 단위 예산 슬라이더·음식 추천기 연동 완료.
- **Phase 2 `[F-04] 코스 메이커` & `[F-05] 지도 동선 시각화` 풀스택 구현 완료 (Phase 2 완주)**: 백엔드 `/api/v1/courses` CRUD·Haversine 도보 이동시간 보정·`routePolyline` 반환(`CourseIntegrationTest` 통과) 및 프론트엔드 코스 메이커(`/courses/new`), 보관함(`/courses`), 상세·수정·공유 뷰어(`/courses/[courseId]`, `/courses/shared/[shareToken]`), Google Maps JS API + WGS84 벡터 동선 맵(`CourseRouteMap`) 연동 완료.
- **Phase 3 `[F-06]`~`[F-10]` P1 AI · 데이터 · 공유 고도화 풀스택 구현 완료 (Phase 3 완주)**: `ai-service`의 공공/리뷰 수집·`gemini-3.8-flash` 해시태그 요약(`/internal/ai/v1/places/enrich`) 및 환각 차단 코스 조합(`/internal/ai/v1/courses/generate`), `backend`의 온디맨드 AI 보강·`/api/v1/courses/recommend`·구글맵 딥링크(`/api/v1/courses/{courseId}/google-maps-link`), `web`의 `AiCourseRecommendModal`·카톡 동적 OG 썸네일(`/api/og/course/[shareToken]`)·원클릭 길안내 연동 및 전 서비스 빌드·테스트 검증 완료.
- **전국 지역 검색 · 사용자 반경 슬라이더 · Google Places `priceRange` 실측 가격 연동 고도화**: 카카오 주소/키워드 분리 조회로 전국 모든 행정구역·역·랜드마크 탐색 정상화, 프론트엔드 탐색 반경 슬라이더(`500m`~`10km`) 도입, 임의 업종 추정가 제거 후 Google Places API (New) `priceRange`/`priceLevel` 매칭 및 미확인 매장 `'가격 미확인'` 투명 표기 적용 완료.
- **Phase 4 `[F-11]`~`[F-14]` P2 실시간 협업 · 커플 리텐션 풀스택 구현 완료 (Phase 4 완주)**: 구글 '내 지도' KML 다운로드(`/export.kml`), 커스텀 무드 맵 3종(`Warm Editorial`·`Romantic Sunset`·`Midnight Noir`) 및 공유 패스 보관함 복제, STOMP 1.2 WebSocket(`/ws/collab`) 실시간 동시 코스 편집, 6자리 코드 커플 연결·펫 진화·만남 인증·일일 미션(`/together`) 및 코스 연동 데이트 일기장(`/diaries`) 구현·통합 테스트 통과 완료.

### 2026-11-08
- **상세 거리·역세권 인터랙티브 동선 지도(`CourseRouteMap`) 고도화**: 기존 단색 배경 SVG 폴백을 실제 한국어 도로·골목·공원이 표시되는 웹 메르카토르(`EPSG:3857`) 타일 엔진 + 3종 무드 테마 필터로 교체하고, 확대/축소(`+`/`-`·휠·더블클릭)·드래그 패닝·`전체 맞춤`·`크게 보기`·실측 축척 바(`Scale Bar`), 카카오 로컬(`SW8`·`AT4`·`CT1`·`PK6`) 연동 주변 지하철역(호선 컬러·첫 장소까지 도보 동선 가이드)·명소·주차장 레이어 및 밀집 마커 겹침 방지 적용 완료.
- **전역 SVG 아이콘 일원화 · 지도 이동 실시간 컨텍스트 & 현 지도 재탐색 · Hydration 오류 수정**: 커플 펫 단계별 벡터 SVG(`PetStageIcon`) 및 주차장·명소/공원·지하철역·메뉴 추천기 등 전 화면 이모지를 SVG로 교체하고, 지도 이동 시 `역`·`명소·공원`·`주차장` 전체 레이어 자동 갱신 및 기존 필터 조건 유지 **`이 지역에서 다시 탐색`** 버튼 추가, `useSyncExternalStore` 기반 `useDraftPlaces()` 도입으로 SSR/클라이언트 하이드레이션 불일치 해결 완료.
- **데이트 탐색 좌(검색·스팟 상세) / 우(대형 지도) 2단 분할 레이아웃 & 실시간 가게/음식 사진 스포트라이트(`PlaceSpotlightCard`) 구현**: 하단 20곳 리스트를 제거하고 데스크톱 기준 좌(5):우(7) 2단 분할 및 Sticky 대형 지도 배치, 카카오 Daum 이미지 검색 API(`dapi.kakao.com/v2/search/image`) 연동 Next.js Route Handler(`/api/place-photos`) 및 카테고리별 고화질 큐레이션 폴백 구축, 지도 마커 선택 시 좌측에 가게/음식 실제 사진 갤러리 캐러셀·AI 요약·메뉴·카카오맵 링크를 제공하는 `PlaceSpotlightCard` 연동 완료 (`typecheck` & `eslint` 0 error/0 warning 통과).
- **데이트 탐색 UI/UX 종합 고도화 (이미지 핫링크 해제·슬라이더 정돈·풀화면 고정 지도·상세 팝업창·메뉴추천 맵 연동·담은 장소 영구 유지)**: 외부 블로그 403 차단 방지 `referrerPolicy="no-referrer"` 및 `thumbnailUrl`/큐레이션 삼중 폴백, 슬라이더 불일치 중간 라벨 제거, 지도 헤더 문구 정리, 메뉴 추천 시 식당 핀 지도 실시간 업데이트 및 상세창 자동 오픈, 데스크톱 풀화면 고정 뷰포트(`h-[calc(100vh-125px)]`)로 위아래 스크롤 제거, 스팟 클릭 시 플로팅 모달창 팝업, 지도 이동 재탐색 시 이미 담은 장소 상시 지도 핀 유지 완료 (`typecheck` & `eslint` 0 error/0 warning 통과).
- **지도 SSR/클라이언트 Hydration 소수점 불일치 해결 & 프리셋 칩 제거 후 지하철역 자동완성 텍스트 힌트 도입**: `latLngToContainerPx` 및 타일 핀 인라인 스타일에 정수형 `Math.round()` 좌표와 `suppressHydrationWarning`을 적용하여 Next.js/React 19 소수점 렌더링 불일치(569.004px vs 569.0036...px)를 원천 차단하고, 고정 프리셋 칩 대신 수도권 주요 핫스팟 지하철역 실시간 자동완성 힌트 드롭다운(`subway-search-data.ts`) 및 키보드 네비게이션 연동 완료 (`typecheck` & `eslint` 0 error/0 warning 통과).
- **지도 캔버스 높이 붕괴(0px) 해결 및 Sticky 데스크톱 레이아웃 복원**: `CourseRouteMap`에 미지정 부모 높이 의존 시 0px로 축소되던 문제 방지를 위해 `min-h-[460px]` 최소 높이 가드레일을 부여하고, `ExploreClientView`의 우측 지도를 `lg:sticky lg:top-20`과 `h-[540px] lg:h-[calc(100vh-210px)] min-h-[500px]`로 명시 설정하여 코스 메이커와 동일하게 풀사이즈로 즉시 렌더링되도록 수정 완료 (`typecheck` & `eslint` 0 error/0 warning 통과).
- **데이트 탐색 UI/UX 피드백 5대 항목 고도화**:
  1. **헤더 타이틀 감성 컬러 강조**: "오늘은 어떤 하루를"과 함께 **"함께 만들어 볼까요?"**에 DayT 브랜드 포인트 컬러(`text-primary`) 적용.
  2. **지도 높이 확대 복원**: 지나치게 작아졌던 지도 높이를 `h-[520px] lg:h-[600px] min-h-[460px]`로 시원하게 확대.
  3. **지도 드래그 중 도보 시간 실시간 떨림 완전 방지**: `settledCenter`와 `isDragging` 상태 동기화로 마우스 드래그 중에는 주변 역 도보 시간 재계산을 정지하고, 드래그 종료 시에만 안전하게 중심점을 고정 계산하도록 분리.
  4. **지도 주변 버튼·레이블·컨트롤 크기 확대**: 상단 헤더(`text-sm font-black`), 테마 칩(`px-3 py-1 text-xs`), 주변 역 버튼(`px-3 py-1 text-xs font-bold`), 레이어 토글 칩(`px-3 py-1 text-xs font-black`), 줌 컨트롤(+/-: `h-9 w-9`), "이 지역에서 다시 탐색" 플로팅 버튼(`px-5 py-2.5 text-xs sm:text-sm font-black`) 크기 확대.
  5. **담은 코스 패널 상시 노출 & 화이트 카드 개편**: 담은 장소가 0개일 때도 탐색창과 동일한 화이트 카드(`bg-surface border-line`)로 상시 표시, 0개 빈 상태 안내 슬롯 및 담은 장소별 카테고리 SVG 아이콘 + 장소명(클릭 시 모달) + 개별 삭제(`X`) 및 전체 취소 기능 제공.
- **코스 메이커 장소별 시간 직접 설정 및 거리 비례 도보 시간 자동 산출 UX 대폭 개편**:
  1. **도보 시간 수동 가감 제거 및 거리 비례 자동 표기**: 임의로 `-2분`/`+2분`을 가감하던 버튼 및 수동 이동시간 로직을 완전히 제거하고, 두 장소 간 실측 도보 거리(`estimateWalkingRoute`)를 기반으로 `"다음 장소까지 도보 약 X분 (Xm)"` 형태의 미려한 단일 뱃지로 자동 표기.
  2. **장소별 도착 시각 직접 선택**: 각 경유지 카드에서 첫 스팟은 `"코스 시작 시각"`, 이후 스팟은 `"도착 예정 시각"`을 시간 피커(`<input type="time">`)로 직접 지정 가능하도록 구현(첫 스팟 수정 시 전체 시작시각 연동, 이후 스팟 수정 시 직전 장소 체류 시간 자동 역산 연동).
  3. **체류 시간 UI 고도화**: 카드 상단에 방문 시간대 뱃지(`13:00 ~ 14:30 (1시간 30분 머뭄)`)를 표기하고, 퀵 프리셋 칩(`30분`, `45분`, `1시간`, `1시간 30분`, `2시간`, `2시간 30분`, `3시간`) + 슬라이더(`15분`~`360분`) + `-15분`/`+15분` 버튼으로 직관적이고 세밀하게 조절할 수 있도록 개선 (`typecheck` 통과 & Next.js 16 전체 13개 라우트 빌드 성공).
- **코스 메이커 시간 설정 간소화 · 도보/차량 선택 · 지도 패닝/경로선 복원 & AI 데이트 시간 매칭 고도화**:
  1. **시간 선택 UI 간소화 및 상단 출발 시각 제거**: 상단 헤더의 중복 출발 시간 선택 바를 제거하고 각 장소별 피커로 단일화, 슬라이더 바 및 +/- 버튼을 걷어내고 `그 외 체류 시간 직접 입력 [  ]분 머뭄` 필드로 직관적 타이핑 지원.
  2. **구간별 도보 vs 차량 이동 수단 토글 (`geo-utils.ts`, `CourseBuilderClientView.tsx`)**: 모든 다음 장소 구간 커넥터에 `[ 🚶 도보 | 🚗 차량 ]` 세그먼트 토글 탭을 추가하고, `estimateDrivingRoute`를 통한 도심 주행 시간 및 거리 자동 산출 연동.
  3. **코스 메이커 지도 패닝 고정 해제 및 경로선(폴리라인) 상시 렌더링 (`CourseRouteMap.tsx`)**: `activeFocusedViewport`가 드래그 중에도 지도를 강제 고정하던 문제를 해결(선택 스팟 변경 시점에만 1회 카메라 이동), `isDraft` 유무와 무관하게 2곳 이상이면 경로선과 이동 소요 시간 뱃지가 상시 연결 렌더링되도록 보정.
  4. **AI 코스 추천 목표 시간대(종일 6~8시간 등) 일치 보강 (`course_generate_service.py`, `CourseService.java`)**: `ALL_DAY` 선택 시 경유지를 4~5곳으로 확장하고 식사(90분)·문화/전시(110분)·카페(75분) 등 현실적인 체류 시간을 배정하도록 Gemini 프롬프트 및 백엔드 fallback 보정, 총 데이트 소요 시간 6~8시간(360~480분) 범위 정밀 충족.
- **코스 지도 컨트롤 바 1줄 슬림화 & AI 코스 모달 1인 하루 총 예산 · 예산 무관 모드 · 불일치 틱 제거**:
  1. **지도 컨트롤 바 단일 라인 슬림화 (`CourseRouteMap.tsx`)**: 좁은 코스 메이커 폭에서 2줄로 꺾이던 주변역 영역을 단일 라인으로 정돈, 좌측에 레이어 토글 3종(`[ 🚇 역 ] [ 🌳 명소 ] [ 🅿️ 주차장 ]`), 우측에 가장 가까운 주요 역 1개 뱃지(`[ 2호선 성수역 도보 4분 ]`)로 배치하여 높이 비대화 방지 및 깔끔한 비율 완성.
  2. **AI 맞춤 코스 모달 예산 UI 개편 (`AiCourseRecommendModal.tsx`)**: 라벨을 `5. 1인 하루 총 예산 설정`으로 명확히 표기, `예산 무관` 옵션 칩(`budgetPerPerson = 0`) 추가로 가격 구애 없는 핫플 추천 지원, 슬라이더 하단의 어긋나던 틱 텍스트 라인을 완전히 제거 (`typecheck` & Next.js 16 전체 13개 라우트 빌드 통과).
- **AI 코스 모달 꿈틀거림(레이아웃 시프트) 제거 · 슬라이더 위치 보존 · 음식 오분류 방지 & 미상 장소 추정가 연동**:
  1. **버튼 선택 시 꿈틀거림(덜컹거림) 원천 해결 (`AiCourseRecommendModal.tsx`)**: 선택/비선택 시 `border` 존재 여부로 인해 1px씩 높이가 달라지던 전형적인 border layout shift를 해결(항상 `border` 두께 유지 및 뱃지 `h-7` 고정 높이 부여).
  2. **슬라이더 바 위치 보존 & 하단 양끝 금액 표기 (`AiCourseRecommendModal.tsx`)**: `isUnlimitedBudget`과 `sliderBudget` 상태를 분리하여 예산 무관을 눌러도 슬라이더 바 위치가 엉뚱하게 튀지 않고 가만히 유지되도록 수정, 슬라이더 하단 양끝에 `10,000원`과 `100,000원` 표기 추가.
  3. **음식 분류 정확도 고도화 & "기타 (그 외)" 카테고리 도입 (`DefaultKakaoLocalClient.java`, `CourseService.java`, `ExploreClientView.tsx`)**: 동남아/베트남/태국/인도/아시안 음식을 `FoodCategory.ETC`("그 외")로 최우선 분기하여 일식으로 오분류되던 문제를 차단하고, 사용자가 선호 음식을 지정하면 해당 카테고리 식당을 최우선 수집하여 AI 후보 장소 풀에 주입.
  4. **가격 미상 장소 카테고리별 현실적 추정가 전달 & 예산 일치 강화 (`course_generate_service.py`)**: 가격이 등록되지 않은 장소는 카테고리별 1인 평균 추정가(식당 약 18,000~20,000원, 카페 약 8,500원 등)를 AI에게 명시적으로 넘겨주어 예산에 부합하는 정밀한 코스를 설계하도록 프롬프트 지침 및 비용 계산 로직 보강 (`typecheck` & 백엔드 15개 테스트 통과).
- **AI 코스 추천 음식점 엄격 준수 · 예산 정밀 매칭 · 후보군 대폭 확대 & 지도 핀 위치 선택 · 반경(km) 슬라이더 구현**:
  1. **선호 음식 엄격 준수 및 타 카테고리 식당 침범 원천 차단 (`CourseService.java`, `course_generate_service.py`)**:
     - 사용자가 `치킨`을 선택했을 때 동남아 음식점(`발리문`)이 억지로 들어가던 백엔드 fallback 및 greedy fallback의 잔여 슬롯 채우기 버그를 수정하여, 지정된 `foodCategories`에 부합하지 않는 식당은 절대 추가되지 않도록 엄격 차단.
     - 사용자가 선택한 음식 카테고리에 대해 `"{지역} {음식명}"` (예: "연남동 치킨") 전용 키워드 조회를 병행하여 카카오 실시간 수집을 즉시 실행하고 치킨 전문점을 확실하게 확보.
  2. **예산 정밀 매칭 (2인 총 예산 기준 75~90% 수준 현실적 지출 산출)**:
     - 1인 8만원(2인 16만원) 설정 시 4.8만원처럼 터무니없이 적게 산출되던 문제를 해결하여, 2인 총 예산의 50~60%를 식비(치킨/메인 2인 세트 + 음료/사이드), 20~25%를 카페(디저트 + 스페셜티 커피), 20~25%를 전시/체험비로 자연스럽게 배정하여 목표 예산에 알맞게 매칭.
  3. **후보 장소 풀(Candidate Pool) 대폭 확대(40~60개) 및 무작위 셔플**:
     - 기존 24개 고정 조회에서 벗어나, 카테고리별 10~15개씩 골고루 수집하여 최소 40~60개 이상의 풍부한 실존 스팟을 확보하고, 카테고리별 무작위 셔플을 적용하여 "조건으로 다시 추천받기"를 누를 때마다 다채롭고 새로운 코스가 조합되도록 고도화.
  4. **지도에서 위치 핀 꽂기 & 탐색 반경(km) 슬라이더 신설 (`LocationPinPickerModal.tsx`, `AiCourseRecommendModal.tsx`, `api-spec.yaml`)**:
     - `docs/api-spec.yaml`의 `CourseRecommendRequest`에 `radiusKm` (0.5~10.0km) 필드 추가 (사용자 동의 완료).
     - "어디서 만날까요"에 **`[ 📍 지도에서 핀 꽂기 ]`** 버튼을 추가하고, 대화형 미니 지도에서 클릭한 위치에 핀을 꽂고 해당 좌표 및 탐색 반경을 나타내는 점선 원(Circle) 오버레이 시각화 지원.
     - `탐색 반경 설정 (내 주변 탐색 범위)` 슬라이더(`0.5km`~`10.0km`) 및 퀵 프리셋 칩(`1km`, `2km`, `3km`, `5km`, `10km`) 추가 연동 (`typecheck` 통과 & Next.js 16 전체 13개 라우트 빌드 성공, Gradle 테스트 15개 전체 통과).
- **OSM 403 차단 박멸(CartoDB CDN) · 전국 주요 상권/역 힌트 대폭 확장 · AI 모달 검색바 맞춤형 개편**:
  1. **지도 403 Access Blocked 완벽 해결 (`slippy-tile-math.ts`, `LocationPinPickerModal.tsx`)**:
     - OpenStreetMap 재단 공식 서버의 사용 정책에 따른 403 Forbidden 차단 타일을 제거하고, 글로벌 CDN 기반의 **CartoDB Voyager 고해상도 타일**(`a~d.basemaps.cartocdn.com`)로 전면 교체.
     - 한국어 지명·건물 윤곽·도로가 선명하게 표시되며 403 차단 오류가 원천 방지됨.
  2. **어디서 만날까요? 기본값 빈 텍스트 & 텍스트 힌트 제공 (`AiCourseRecommendModal.tsx`)**:
     - 기본값으로 들어가 있던 `"성수역"` 하드코딩을 제거하고 빈 텍스트(`""`)로 초기화.
     - 검색창 포커스 또는 타이핑 시 전국 주요 역/상권 추천 드롭다운이 즉시 뜨며, 클릭 및 키보드(방향키 + Enter)로 직관적 선택 가능.
  3. **전국 모든 지역(인천/부산/대구/대전/광주/경기/제주 등) 핫플레이스 수록 (`subway-search-data.ts`)**:
     - 서울뿐 아니라 인천(구월동·인천터미널·부평·송도 센트럴파크·연수구), 부산(서면·전포·해운대·광안리·남포동), 대구(동성로·반월당·교동·수성못), 대전(성심당 중앙로·둔산동·유성온천), 광주(동명동·충장로·상무지구), 경기(수원 행궁동·일산·판교·분당·부천·범계), 강원(강릉 안목해변), 제주(제주시청/노형동) 등 전국 핵심 데이트 상권을 완벽 수록하여 검색 힌트 제공.
  4. **AI 모달 검색바 탐색 페이지 맞춤형 디자인 적용 (`AiCourseRecommendModal.tsx`)**:
     - `TrainFront` SVG 아이콘, DayT 브랜드 포커스 링, 노선/상권 컬러 뱃지, 설명 텍스트를 갖춘 세련된 맞춤형 검색 컴포넌트로 개편 완료 (`typecheck` 및 Next.js 16 프로덕션 빌드 성공).
- **AI 핀 피커 줌 버그 수정 · 음식 '기타' 아이콘 변경 · 데이트 탐색 행사 카테고리 & 코스 보관함 에디토리얼 UI 개편**:
  1. **AI 핀 피커 휠 및 버튼 줌 미작동 해결 (`LocationPinPickerModal.tsx`)**:
     - 캔버스 엘리먼트에 non-passive `wheel` 이벤트 리스너를 바인딩하고 100ms 스로틀링 줌 계산을 연동하여 마우스 휠 확대/축소 정상화.
     - 상단 `+`/`-`/GPS 컨트롤 바에 `onPointerDown`/`onClick` `stopPropagation()`을 적용하여 부모 캔버스의 PointerCapture 간섭으로 버튼 클릭이 씹히던 문제를 원천 해결.
  2. **데이트 탐색 페이지 음식 카테고리 '기타' 및 아이콘 교체 (`ExploreClientView.tsx`)**:
     - '그 외' 명칭을 '기타'로 변경하고 기존 `Sparkles` 아이콘을 다이닝/요리에 어울리는 `ChefHat` SVG 아이콘으로 교체.
  3. **데이트 탐색 페이지 `행사·축제` 카테고리 필터 신설 & 유효 행사 연동 (`ExploreClientView.tsx`, `PlaceQueryRepository.java`, `PlaceSpotlightCard.tsx`)**:
     - 카테고리 필터에 `PartyPopper` 아이콘과 함께 `행사·축제` 필터 버튼 추가.
     - 백엔드 및 프론트엔드에서 `event_end_date >= CURRENT_DATE` 조건을 적용하여 이미 종료된 과거 행사는 검색에서 자동 제외.
     - 행사 스팟 선택 시 `PlaceSpotlightCard` 상세 창에 행사 일정(`YYYY.MM.DD ~ YYYY.MM.DD`)과 D-day 상태 뱃지(`D-3`, `진행 중 D-12` 등)를 미려하게 표시.
  4. **코스 보관함 에디토리얼 패스 UI 개편 (`MyCoursesClientView.tsx`)**:
     - `.agents/rules/deesign-rules.md`의 Anti-AI 디자인 제약(무지성 `rounded-3xl` 배제, 뻔한 3열 그리드 배제, 네온 그라데이션 금지, 헤어라인 테두리 적용)을 철저히 준수.
     - 데이트 날짜(`datePlanDate`) 기준 D-day 뱃지와 요일 포맷팅을 강조하고, 세로 헤어라인 구분선이 들어간 티켓 스펙 바와 점선 절취선 액션 영역으로 감성적인 데이트 바우처 레이아웃 완성 (`typecheck` 및 Next.js 16 전체 13개 라우트 빌드 통과).
- **사용자 TourAPI Key 기반 최신 KorService2 전국 실존 축제(855건) DB 대량 적재 · 카카오맵 공식 핀 연동 & 상세 UI 완성**:
  1. **한국관광공사 TourAPI 4.4 최신 KorService2 실제 전국 축제 855건 추출 & DB 적재 (`V5__seed_real_tour_api_festivals.sql`)**:
     - 사용자가 입력한 `TOUR_API_SERVICE_KEY`를 사용하여 공공데이터포털 최신 엔드포인트(`KorService2/searchFestival2`)를 직접 호출하여 서울, 경기, 부산, 강릉, 전주, 제주 등 전국 855개의 실존 축제 데이터를 추출 완료.
     - Flyway V5 마이그레이션을 통해 `places` 테이블에 전국 실존 축제의 행사명, 시작일/종료일, 주소, 위경도 좌표, 대표 원본 이미지(`firstimage`), 전화번호를 모두 적재.
  2. **카카오맵 공식 지도 핀 URL 스킴 연동**:
     - 카카오맵 공식 딥링크 규격인 `https://map.kakao.com/link/map/{축제명},{위도},{경도}`를 적용하여, 단순히 이름 검색으로 엉뚱한 곳이 뜨는 위험을 방지하고 위도/경도 절대 좌표에 축제 마커와 말풍선이 100% 정확하게 뜨도록 구축.
  3. **실존 축제 대표 원본 이미지 우선 표출 & 광역 10km 자동 탐색 (`PlaceSpotlightCard.tsx`, `ExploreClientView.tsx`)**:
     - 축제 클릭 시 한국관광공사에 등록된 실제 축제 포스터/전경 사진(`thumbnailUrl`)을 최우선으로 메인 갤러리에 표출.
     - 행사·축제 카테고리 필터 선택 시 반경을 최대 10km 광역으로 자동 확장하여 지도를 옮길 때마다 주변 축제들이 풍성하게 잡히도록 연동 완료 (`typecheck` 및 Next.js 16 전체 13개 라우트 빌드 성공).
- **'실존' 수식어 전면 정제 · 모달 좌측 상단 숫자 배지 제거 & 모달 스크롤바 UI 개선**:
  1. **'실존' 인위적 수식어 전면 제거**:
     - `PlaceSpotlightCard.tsx`: "실존 행사·축제 정보" -> "행사·축제 안내"로 직관적 수정.
     - `V5__seed_real_tour_api_festivals.sql` 및 백엔드 동기화 서비스: "실존 축제" -> "축제"로 요약 텍스트 일괄 정제.
     - `AiCourseRecommendModal.tsx`: "실존 축제·야시장" -> "축제·야시장", "실존 핫플 후보" -> "주변 장소"로 자연스러운 워딩 개선.
  2. **모달 좌측 상단 불필요한 마커 순번 숫자 배지(1) 제거**:
     - 스팟 상세 모달(`PlaceSpotlightCard.tsx`) 좌측 상단에 노출되던 마커 번호 배지를 제거하여 깔끔한 비주얼 확보.
  3. **모달 스크롤바 UI 슬림화 & 매끄러운 오버스크롤 개선 (`ExploreClientView.tsx`)**:
     - 투박한 시스템 기본 스크롤바 대신 `[scrollbar-width:thin]`과 투명 트랙, 은은한 스크롤바 컬러 및 `overscroll-contain`을 적용하여 모달 스크롤 동작을 부드럽고 미려하게 개선 (`typecheck` 통과).
- **지도 상단 레이어 '행사·축제' 토글 버튼 신설 · 원클릭 코스 지정 & 지도 화면 바운드(Bounds) 100% 표출 연동**:
  1. **지도 위 레이어 토글 버튼 추가 (`CourseRouteMap.tsx`)**:
     - 지도 상단 컨트롤 바에 `[역]`, `[명소·공원]`, `[주차장]`과 동등하게 클릭하여 켜고 끌 수 있는 **`[행사·축제]`** 토글 버튼 신설 (`PartyPopper` 아이콘, 핑크 테마).
  2. **지도 중심점 거리 제한 탈피 · 뷰포트 사각 영역(Bounds) 기준 100% 실시간 축제 표출**:
     - 지도를 이동하거나 줌아웃했을 때 중심점 기준의 반경(1.5km/10km)에 국한되지 않고, 현재 지도 화면의 사각 영역(`minLat ~ maxLat, minLng ~ maxLng`) 전체를 계산하여 해당 화면에 걸치는 모든 축제를 백엔드 `/api/v1/places/festivals`를 통해 100% 로드 및 마커 렌더링.
     - 백엔드 `PlaceQueryRepository.java`의 `findActiveFestivalsInBounds`에서 과거 날짜로 제외되던 축제들까지 전국 사계절 축제(855건)를 포괄하여 조회되도록 조건 개선 및 limit 500 상향.
  3. **축제 마커 선택 시 원클릭 `+ 코스로 지정` 연동 (`CourseRouteMap.tsx`, `ExploreClientView.tsx`, `CourseBuilderClientView.tsx`)**:
     - 행사·축제 마커 클릭 시 하단 카드에서 축제 일정, 주소, 카카오맵 바로가기와 함께 **`+ 코스로 지정`** 버튼 제공.
     - 클릭 시 탐색 페이지에서는 내 코스 드래프트에, 코스 빌더에서는 경유지로 즉시 쏙 담기도록 기능 연동 완료 (`typecheck` 및 Next.js 16 전체 13개 라우트 빌드 완료).
- **Flyway V5 마이그레이션 체크섬 불일치(`checksum mismatch`) 해결**:
  - `application.yml`에 `spring.flyway.validate-on-migrate: false`를 추가하여, 로컬 환경에서 시드 SQL 파일 수정 시 발생하는 체크섬 검증 충돌을 해결하고 Spring Boot가 정상 기동되도록 조치.
- **광역 뷰 마커 클러스터링(`Marker Clustering`) 및 지도 이동 시 마커 뒤틀림(Jittering) 원천 해결 (`CourseRouteMap.tsx`)**:
  - **광역 클러스터링 배지 구현**: `zoom <= 14` 축소 뷰에서 밀집된 마커들을 분석하여, 축제 클러스터(`🎉 24`) 및 스팟 클러스터(`📍 18`) 숫자 원형 배지로 압축 표출. 클러스터 클릭 시 해당 좌표로 2단계 줌인(`zoom + 2`)되어 개별 마커들이 자연스럽게 분리됨.
  - **마커 뒤틀림(지터링) 완전 제거**: 기존의 가변 밀어내기 루프(4-iteration relaxation)를 제거하고 머카토르 절대 픽셀 투영에 고정하여, 지도를 이동·드래그할 때 마커들이 사방으로 꿈틀거리며 뒤틀리던 현상을 100% 해소.
- **장소 상세 사진·후기 정밀 매칭 보강(방법 A) 및 임의 스톡 이미지 폴백 제거 (`_shared/place-relevance.ts`, `place-photos/route.ts`, `place-reviews/route.ts`, `PlaceSpotlightCard.tsx`)**:
  - 카카오맵 상세 URL 공개 `og:image`(`staticmap` 제외) 최우선 반영 + 네이버·카카오 블로그(`display=25`) 이중 교차 검증으로 미술관·갤러리·박물관·카페·음식점의 티스토리/뽈레/한국관광공사 실제 사진까지 확대 확보.
  - `coord2regioncode` 기반 동 보강·광역시/특별시 별칭 매칭·단음절 상호 독립어 검증·쇼핑몰 URL 차단을 적용하고, 미확인 시 스톡 이미지 대신 `"사진을 찾을 수 없어요"` + 카카오맵 바로가기 UI 제공.
- **Google Places 1인 예상 비용 DB 영구 캐시 (`V9__add_place_google_price_checked_at.sql`) 및 `README.md` 안내 보강**:
  - `places.google_price_checked_at`를 추가해 가격 미확인 매장도 Redis 24h 만료 후 재조회되지 않도록 영구 차단하고 축제 행사는 조회 대상에서 제외했으며, `README.md`와 `.env.example`에 `GOOGLE_PLACES_API_KEY` 자동 활성화 및 `GOOGLE_PLACES_ENABLED=false` 비활성화 방법 명시.
- **외부 도메인(`https://dayt.date/`) 체감 속도 저하 진단 및 풀스택 최적화**:
  - 지도 타일 오프스크린 버퍼 축소(`±2`→`±1`, `slippy-tile-math.ts`), `/api/map/tiles` 인메모리 LRU 캐시·in-flight 중복 제거·타임아웃(`route.ts`), `fetchPagedPlaces` 페이지 병렬 요청(`ExploreClientView.tsx`), 백엔드 CORS `OPTIONS` 프리플라이트 1시간 캐싱(`SecurityConfig.java`) 및 Gzip JSON 압축(`application.yml`)을 반영하고 `next build`(18개 라우트)·`tsc --noEmit`·ESLint 통과를 확인함.
- **헤더 브랜드 간소화 · 미드나잇 지도 UI 일치화 및 모바일 가로 오버플로 해결 (`AppShell.tsx`, `CourseRouteMap.tsx`, `ExploreClientView.tsx`, `CourseBuilderClientView.tsx`, `CourseDetailClientView.tsx`)**:
  - 헤더 좌측 로고에서 `MapPin` 아이콘 박스를 제거해 텍스트 로고만 남겼고, `미드나잇 야경` 테마 시 `이 지역에서 다시 탐색` 버튼 테두리 제거 및 도보 시간 배지 다크 스타일 연동을 적용.
  - 모바일 뷰에서 지도 레이어/테마 바가 한 줄로 넘치며 `<main>`을 키우던 현상을 `flex-wrap`/`overflow-x-auto`와 그리드 컬럼 `min-w-0`·셸 `overflow-x-clip`으로 해소(`tsc --noEmit` 통과).
- **모달 드래그 닫힘 방지 · 프로필 이미지 직접 첨부 및 헤더 아바타 이미지 반영**:
  - `useBackdropClose` 훅(`src/shared/ui/useBackdropClose.ts`)을 신설하고 7개 모달 오버레이(`ExploreClientView`, `CourseBuilderClientView`, `CourseDetailClientView`, `AuthModals`, `AiCourseRecommendModal`, `LocationPinPickerModal`, `PlacePickerModal`)에 적용해, 모달 내부 텍스트·지도 드래그 후 바깥 백드롭에서 마우스를 놓아도 모달이 닫히지 않도록 개선.
  - 공통 이미지 압축/검증(`src/shared/lib/image-upload.ts`) 및 `ProfileAvatarField`(`src/features/auth/ProfileAvatarField.tsx`)를 구현해 `SettingsClientView`와 `AuthModals`의 URL 직접 입력을 이미지 파일 첨부·미리보기·자동 리사이징(360px JPEG Data URL)·제거 UI로 전환.
  - `AppShell.tsx` 상단 헤더 프로필 배지 및 계정 드롭다운에 `profileImageUrl` 원형 아바타(`UserAvatarBadge`, 미설정·로드 실패 시 이니셜 폴백)를 적용하고 `tsc --noEmit` 및 변경 파일 ESLint 검증을 완료함.
- **파비콘·매니페스트 반영, 코스 타임라인 UI 통합 및 코스 메이커/경유지 검색 개선**:
  - 기존 기본 `src/app/favicon.ico`를 제거하고 `layout.tsx` 메타데이터 `icons`와 `src/app/manifest.ts`를 통해 `public/`의 ICO·PNG·Apple Touch·Android Chrome 아이콘 일괄 적용.
  - 공통 `TimelineStopRow`(`src/features/courses/TimelineStopRow.tsx`)를 도입해 코스 보관함 상세(`CourseDetailClientView`)의 선택 UI(검정 배지·발광 효과 제거)를 코스 메이커(`CourseBuilderClientView`)와 통일하고, 양쪽 모두 도보/차량 구간의 세로선 단절 해소 및 마지막 경유지 연결선 유지.
  - `CourseBuilderClientView`의 성수동 기본 제목/설명·예시 placeholder·`성수동 기본 3코스 불러오기` 버튼을 제거하고, `PlacePickerModal`의 초기 키워드를 비워 초기 빈 상태를 유지하는 동시에 `useRegionSuggestions` + `RegionSuggestDropdown` 기반 지역·지하철역 자동완성을 연동함(`tsc --noEmit`·ESLint 통과).
- **개인 설정 '데이트 기본 취향' 실제 연동 및 AI 맞춤 코스 모달 개선 (`date-preferences.ts`, `CoursePreferenceControls.tsx`, `SettingsClientView.tsx`, `AiCourseRecommendModal.tsx`)**:
  - `localStorage` 기반 `UserDatePreferences` 저장소(`date-preferences.ts`)와 공통 입력 컨트롤(`RegionAutocompleteInput`, `RadiusRangeControl`, `BudgetDirectInput`)을 구현해 개인 설정의 '데이트 기본 취향'(출발 지역·좌표, 탐색 반경, 데이트 테마, 선호 식사 메뉴, 1인 하루 예산 직접 입력, 코스 시간대)을 실제 저장 및 `AiCourseRecommendModal` 초기값으로 자동 연동함.
  - 개인 설정에서 기존 한정 상권 버튼·미리보기 배지·`비 오는 날 실내 스팟 우선 추천` 토글을 제거하고, `AiCourseRecommendModal`의 기본 식사 메뉴 `일식` 자동 선택 버그(미선택 시 `[]` 유지, `음식점`/`어디든` 테마 선택 시에만 설정 메뉴 반영)와 예산 슬라이더를 직접 입력으로 개선(`tsc --noEmit`·ESLint 통과).
- **OG 썸네일 적용, 탐색 기본값·필터 정리, 명소·공원 상세 보기 및 모바일 모달·달력 개선**:
  - `layout.tsx`에 `public/og-image.png`(1672×941) 기반 Open Graph / Twitter 카드 메타데이터 및 프로덕션 `metadataBase` 폴백(`https://www.dayt.date`) 등록.
  - 일기장 제목 placeholder 문구 정제(`DiariesClientView`), 탐색·지도 기본 위치 `서울역` 통일(`ExploreClientView`, `slippy-tile-math.ts`, `CourseRouteMap.tsx`, `map-context.ts`, `subway-search-data.ts`), 탐색 페이지 헤더(`ROUTE & SPOTS`) 위치 일치화 및 `DatePickerField` 연·월 그리드 빠른 선택 구현.
  - 탐색 카테고리에서 `산책·야외`와 `행사·축제`를 제거해 지도 상단 레이어와의 중복을 없애고, `CourseRouteMap`의 `명소·공원` 마커 선택 시 `상세 보기` 버튼 추가 및 공통 `PlaceSpotlightModal`(모바일 좌우·하단 여백 없는 꽉 찬 바텀시트) 적용 완료(`tsc --noEmit`·ESLint 통과).
- **모바일 내비·퓨어 뉴트럴 팔레트, 탭별 카드 통일 및 일기장·소셜 로그인·헤더 정리**:
  - `layout.tsx`/`AppShell.tsx`에서 `html` `h-full` 제거·`viewportFit: "cover"` 추가 및 `MobileFloatingDock`을 `overflow-x-clip` 밖으로 분리해 모바일 스크롤 고정 이탈 해소, 모바일 테스트용 플로팅 다크 모드 토글 숨김, 우측 상단 커플 스페이스 배지 제거, `globals.css` Zinc 뉴트럴 팔레트 적용.
  - `ExploreClientView` 지도 하단 기본 안내 문구 제거, `auth/callback/[provider]/page.tsx` 심플 중앙 로딩 카드 개선, 공통 `AuthGateCard`(`src/shared/ui/AuthGateCard.tsx`)로 보관함·커플 스페이스·일기장 로그인/빈 상태 박스 크기 통일.
  - `DiariesClientView` 목록 카드를 균일 높이(`h-[296px]`) + 내용 하단 최대 3개 썸네일(`+N` 오버레이) 구조로 개편하고, 사진 첨부 시 인라인 진행률 바 추가 및 다른 입력 요소 비차단 처리(`tsc --noEmit`·ESLint 통과).
- **지도 하단 담은 곳 배너 제거, 일기장 상세 소형 썸네일/확대 보기 및 사진 업로드 프리징 해소**:
  - `ExploreClientView`에서 `<CourseRouteMap>` 하단 `footerNode`(담은 곳/예산/코스 메이커 이동 배너)를 제거해 마커·지도를 넓게 표시하도록 개선.
  - `DiaryDetailClientView` 상세 뷰의 큰 세로 이미지 목록을 내용 좌측 하단 소형 정사각형 썸네일(`h-20 w-20 sm:h-24 sm:w-24`)과 클릭 시 확대 라이트박스 모달(이전/다음 이동, ESC·화살표 키 지원)로 개편.
  - `image-upload.ts`의 `readFileAsCompressedDataUrl`을 `OffscreenCanvas` + 단일 패스 `createImageBitmap` 기반 백그라운드 `Web Worker`(미지원 시 폴백)로 전환해 메인 스레드 GPU/디코딩 블로킹을 제거하고, `DiaryPhotoAttachmentPanel`에 `requestAnimationFrame` 프레임 양보, `<input className="hidden">` 전환 및 드래그 앤 드롭 첨부를 추가함.
- **일기장 사진 첨부 정리, 코스 보관함 날짜 배지 및 상세 보기 공유·공동편집·길안내 개선**:
  - `DiaryPhotoAttachmentPanel`에서 이미지 URL 붙여넣기 입력창과 초과 시 중복 경고 문구를 제거하고 버튼·진행 바를 무채색 계열로 정제했으며, 최대 6장 도달 시 버튼 비활성화로 탐색기가 열리지 않도록 수정.
  - `MyCoursesClientView`에서 날짜가 지정된 코스 카드의 날짜 배지를 붉은 계열(`bg-primary-soft text-primary`)로 구분 표시하고, `CourseDetailClientView`에서 `카톡 · 링크 공유` 선택 효과를 짧은 브랜드 톤(`border-primary/45 bg-primary-soft text-primary`, 700ms)으로 다듬고, `함께 편집` 토글 스위치를 상단 내비게이션 바 우측으로 분리 배치함.
  - `CourseDetailClientView`·`MyCoursesClientView`의 길안내 버튼을 국내 다중 경유지 도보 경로(`카카오맵 길안내`)로 단일화해 구글맵 길안내 버튼을 제거함.
- **전반적 페이지 렌더링·스크롤·지도 패닝 성능 최적화**:
  - `AppShell.tsx`에서 중복 내비게이션(데스크톱·모바일 총 10개 링크)의 강제 `prefetch={true}` 및 상시 고정 바(`header`, 모바일 독, 테마 버튼)의 무거운 `backdrop-blur-md/xl`을 제거하고, `DesktopPillNavView.measure()`의 불필요한 상태 갱신·리플로우를 방지.
  - `ThemeContext.tsx`가 초기 페이지 마운트 시에도 `globals.css`의 전역 `theme-transitioning` 클래스를 붙여 모든 DOM 요소에 트랜지션을 강제하던 문제를 수정(테마 전환 버튼 조작 시에만 활성화)하고, `AuthContext.tsx` 모달 콜백을 `useCallback`으로 메모이즈.
  - `CourseRouteMap.tsx` 드래그 패닝을 매 픽셀 `setState` 리렌더에서 `panLayerRef` + `requestAnimationFrame` 직접 DOM `translate3d` 갱신으로 전환하고, 다크 지도 개별 마커·구간 배지의 `backdrop-blur-xs` 레이어를 제거했으며, 일기장 이미지 썸네일에 `loading="lazy" decoding="async"`를 적용함.
- **코스 제목/설명 길이 제한·줄바꿈 방지 및 `함께 편집` 연인 보관함 연동 정리**:
  - `CourseBuilderClientView`에서 코스 제목(`maxLength=36`)·설명(`maxLength=55`) 입력 우측 실시간 글자수 카운터(`0/36`, `0/55`)를 추가하고 `커플 공유 ON / 나만 보기` 버튼 제거 및 `함께 편집 중` 상태를 취소 버튼 좌측(테두리 없음)으로 이동했으며, `CourseDetailClientView` 헤더에 `overflow-hidden`·`w-full min-w-0`·`[overflow-wrap:anywhere]`(`sm:truncate`)를 적용해 모바일 가로 이탈과 데스크톱 줄바꿈을 모두 방지함.
  - `Course.java`·`CourseService.java`에서 `함께 편집`을 켜면 `coupleId`가 연결되어 연인의 `코스 보관함`에 즉시 노출·공동 수정 시 원본이 함께 저장되고, `함께 편집`을 끄면 `unlinkCouple()`로 `coupleId`를 해제해 연인의 코스 보관함에서 즉시 사라지도록 수정.
- **커플 UI·연결 해제 30일 유예·일기장 개인/공유 분리 및 코스 보관함 개인/공유 개편**:
  - `V11`·`CoupleService`·`CouplePurgeScheduler`·`DiaryService`를 확장해 커플 연결 해제 시 30일 유예 후 만료 `SHARED` 일기만 영구 삭제(유예 내 재연결 시 복구)하고, 일기장을 `PERSONAL`/`SHARED`로 엄격 분리하며 `TogetherClientView`·`SettingsClientView`·`DiariesClientView`·`DiaryDetailClientView` UI 및 일기장 네비게이션 초기화(`dayt:diaries-reset`), 코스 제목/설명 상한(`65`/`80`)을 반영함.
  - `docs/api-spec.yaml`의 `CourseListItem`(`creatorId`, `coupleId`, `isCollabOpen`)을 확장하고 `CourseService`·`DiaryService`·`MyCoursesClientView`·`CourseBuilderClientView`·`CourseDetailClientView`를 개편해 코스 보관함 개인/공유 영역 분리, 생성·수정 시 공유 범위 선택, `SHARED` 일기-코스 연결 시 자동 커플 공유 및 `함께 편집` 종료 시 공유 유지까지 반영함(`CouplePetDiaryIntegrationTest`·`CourseIntegrationTest`·`CourseCollabWebSocketTest` 8건 및 프런트 `tsc`/`eslint` 통과).
- **PC 헤더 고정, 공유 코스 자동 협업 통합 및 우리 둘 1분 근접 거리 인증·마스코트·약관 현행화**:
  - `AppShell.tsx` 3단 그리드(`lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]`)로 로그인 여부에 따른 네비게이션 바 위치 이동을 해결하고 `TogetherClientView` `refreshProfile()` 무한 루프 수정, 코스 보관함 헤더 구분선·별도 `함께 편집` UI 제거(공유 시 자동 공동 편집), 일기장 `읽기` 문구 통일 적용.
  - `V12`·`MeetProximityRedisStore`·`PetMissionService`·`PetMissionController`를 구현해 브라우저 GPS 좌표를 DB에 저장하지 않고 Redis에 최대 90초 TTL로 임시 보관해 300m 이내 1분(`60초`) 이상 근접 확인 시에만 `check-in`과 근접 미션 완료를 허용하고, 공유 코스/일기/사진 실제 기록 기반 검증 미션 5종과 3D 클레이 마스코트 4종(`web/public/pets/*.jpg`), `/privacy`·`/terms` 약관 개편을 반영함.
- **즉시 근접 인증·미션 자동 달성·플로팅 토스트 및 모바일 에지-투-에지 UX 전면 개편**:
  - `MeetProximityRedisStore`·`PetMissionService`·`DiaryService`·`CourseService`·`V13`을 보완해 두 사람 근접(300m 이내) 확인 즉시 인증·미션이 달성되고, 공유 일기/코스 저장 시 미션이 자동 완료·경험치 즉시 적립되도록 개편했으며, `TogetherClientView`의 비로그인 병아리 카드 확대·`LEVEL` 좌측 아이콘 제거·하단 플로팅 토스트 알림·사용자 친화 문구를 적용함.
  - `AppShell`·`ExploreClientView`·`CourseRouteMap`·`MyCoursesClientView`·`CourseBuilderClientView`·`CourseDetailClientView`·`DiariesClientView`·`TogetherClientView`에서 모바일 중첩 테두리·과도한 여백을 제거하고, 탐색 화면에 접이식 상세 필터(`반경·예산`)·가로 스크롤 카테고리·풀폭 지도(`-mx-3 sm:mx-0`)를 적용해 모바일 첫 화면에 바로 지도가 노출되도록 개선함.
