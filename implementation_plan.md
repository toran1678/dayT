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

- **현재 목표**: **모바일 지도 핀치 줌·레이아웃, 푸터 가시성, 입력창 자동 확대 방지 및 모달 UX 일괄 개선**
- **세부 구현 내역**:
  1. **모바일 지도 핀치 줌 & UI 정돈 (`web/src/features/map/CourseRouteMap.tsx`, `web/src/features/courses/LocationPinPickerModal.tsx`, `web/src/features/places/ExploreClientView.tsx`)**:
     - `touch-none` + 비수동 `touchstart`/`touchmove`/`touchend` 및 Safari `gesture*` 차단을 적용해 두 손가락 핀치 시 전체 페이지가 확대되지 않고 지도만 부드럽게 줌 인/아웃되도록 구현
     - 모바일 폭에서 스케일 바, `이 지역에서 다시 탐색` 버튼, 우측 줌 컨트롤, 하단 플로팅 카드가 겹치지 않도록 배치 및 여백 조정
  2. **모바일 푸터 가시성 & 입력창 자동 확대 방지 (`web/src/components/layout/AppShell.tsx`, `web/src/app/globals.css`)**:
     - 고정 하단 독(`76px + env(safe-area-inset-bottom)`) 위로 푸터가 가려지지 않도록 `footer` 하단 안전 여백 보강
     - `max-width: 1023px` 이하 텍스트/숫자/날짜/select 입력 요소에 `font-size: 16px`을 보장해 iOS Safari 포커스 자동 확대 방지
  3. **모달 UX 개선 (`web/src/features/courses/AiCourseRecommendModal.tsx`, `web/src/features/auth/AuthModals.tsx`)**:
     - AI 코스 추천 생성 완료 시 모달 스크롤을 추천 결과 카드 위치로 자동 이동
     - 맞춤 코스 설계·핀 선택·로그인/프로필 모달 헤더에 우측 상단 닫기(`X`) 버튼 추가 및 모바일 패딩 조정
     - 로그인 모달 게스트 탭/CTA 텍스트(`닉네임 시작` → `게스트` / `게스트로 바로 시작`) 변경
  4. **검증**: `web` `npm run typecheck`, `npm run lint`, `npm run build` 통과 확인 및 `progress.md` 갱신
