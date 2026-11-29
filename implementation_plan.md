# DayT 구현 계획서 (Implementation Plan)

> **기준 문서**: [docs/prd.md](./docs/prd.md) · [docs/erd.md](./docs/erd.md) · [docs/api-spec.yaml](./docs/api-spec.yaml)  
> **진행 현황 체크리스트**: [progress.md](./progress.md) (`tasks.md` 별도 생성 없이 `progress.md`에서 통합 관리)

---

## 1. 전체 개발 로드맵 (Phases)

| 단계        | 목표                                      | 핵심 범위                                                                                                                                    |
| :---------- | :---------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase 0** | 기획 · 설계 · 하네스 구축                 | PRD, PostGIS ERD, OpenAPI 3.0 명세 확정, 에이전트 API/워크플로우 가드레일 설정                                                               |
| **Phase 1** | 인프라 & 서비스 스캐폴딩                  | `docker-compose`(PostgreSQL 16 + PostGIS, Redis), `backend`(Spring Boot), `ai-service`(FastAPI), `web`(Next.js TS + API 타입 생성) 초기 세팅 |
| **Phase 2** | **P0 핵심 MVP** (`F-01`~`F-05`)           | 반응형 웹 대시보드 기반 소셜 로그인(JWT) → 지역·음식 장소 탐색(PostGIS·Redis) → 커스텀 코스 CRUD → 지도 마커·폴리라인 동선 렌더링            |
| **Phase 3** | **P1 AI · 공유 고도화** (`F-06`~`F-10`)   | 공공/리뷰 수집 및 Gemini 해시태그 요약 → 조건 맞춤 AI 코스 자동 추천 → 카톡 공유 & 구글맵 원클릭 길안내                                      |
| **Phase 4** | **P2 실시간 · 커플 확장** (`F-11`~`F-14`) | KML 내보내기, STOMP 실시간 공동 코스 편집(`/ws/collab`), 커플 연결·펫 성장·데이트 일기장                                                     |
| **Phase 5** | **모바일 앱 확장** _(추후)_               | `web/`의 API 타입·비즈니스 로직을 재사용하여 `mobile/`(Expo React Native) 네이티브 앱으로 이식                                               |

---

## 2. 구현 원칙 (Architecture Guardrails)

- **클라이언트 전략 (Web-First + 완벽한 모바일 반응형)**: 주력 프론트엔드는 `web/`(Next.js)로 먼저 구현하되, 데스크톱(`lg` 이상)에서는 **상단 세그먼트 필(Pill) 네비게이션 + 풀와이드 맵 분할 뷰**, 스마트폰 브라우저(`lg` 미만)에서는 **플로팅 글래스 하단 독(Bottom Dock) 중심의 모바일 앱 뷰**로 자동 전환되도록 전 화면을 반응형으로 설계한다. (완성 후 API 타입·비즈니스 로직을 재사용해 `mobile/` Expo 앱으로 확장)
- **DB & 공간 연산**: 일반 `postgres` 이미지 대신 **`postgis/postgis:16-3.4`** 를 사용해 `GEOGRAPHY(Point, 4326)` 반경 탐색과 `JSONB` 해시태그 인덱싱을 지원한다.
- **환각(Hallucination) 방지 파이프라인**: AI 코스 추천 시 LLM이 임의로 장소를 지어내지 못하도록, 반드시 `backend`가 DB 내 실존 후보 장소를 먼저 추려 `ai-service`(`InternalAiCourseGenerateRequest`)에 전달한다.
- **계약 우선(Contract-First)**: 모든 DTO·Pydantic·TS 타입은 `docs/api-spec.yaml`과 1:1 일치시킨다.

---

## 3. 현재 작업 계획 (Active Plan)

> _새로운 기능이나 단계(Phase) 구현에 착수할 때 에이전트가 아래 섹션을 현재 작업의 세부 설계(대상 파일, 구현 순서, 검증 방법)로 갱신합니다._

- **현재 목표**: **개인 설정 '데이트 기본 취향' 실제 저장·연동 및 AI 맞춤 코스 설계 UI·예산 직접 입력 개선**
- **세부 구현 내역**:
  1. **공통 취향 저장소 및 옵션 상수 분리 (`web/src/features/courses/date-preferences.ts`)**:
     - `UserDatePreferences` 스키마(`regionKeyword`, `regionCoords`, `radiusKm`, `themes`, `foodCategories`, `budgetPerPerson`, `timeSlot`) 정의 및 `localStorage`(`dayt_date_preferences_v1`) 기반 `loadDatePreferences` / `saveDatePreferences` / `useSyncExternalStore` 구독 구현
     - `THEMES`, `THEME_ICONS`, `FOODS`, `TIME_SLOTS` 상수를 단일 소스화하고 기본 식사 메뉴를 `[]`(미선택)로 변경
  2. **공통 입력 컨트롤 추출 (`web/src/features/courses/CoursePreferenceControls.tsx`)**:
     - `RegionAutocompleteInput`(전국 지역·지하철역 자동완성), `RadiusRangeControl`(탐색 반경 슬라이더·프리셋), `BudgetDirectInput`(1인 하루 예산 직접 입력 + `예산 무관` 토글) 구현
  3. **개인 설정 '데이트 기본 취향' 구현 (`web/src/features/settings/SettingsClientView.tsx`)**:
     - 기존 미리보기 배지/더미 상태/비 오는 날 토글/한정 상권 버튼을 제거하고, 지역·역명 자동완성, 반경, 데이트 테마, 선호 식사 메뉴, 예산 직접 입력, 코스 시간대 저장 기능 연동
  4. **AI 맞춤 코스 모달 연동 및 버그 수정 (`web/src/features/courses/AiCourseRecommendModal.tsx`)**:
     - 모달 마운트 시 저장된 기본 취향 자동 로드 (`음식점`/`어디든` 테마 강제 활성화 없이 선호 식사 메뉴만 보관 후 테마 선택 시 반영)
     - 기본 식사 메뉴 `일식` 자동 선택 버그 제거 및 예산 슬라이더를 직접 입력(`BudgetDirectInput`)으로 교체
  5. **검증**: `web` `npx tsc --noEmit` 및 수정 파일 ESLint 통과, `progress.md` 갱신
