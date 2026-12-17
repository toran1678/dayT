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

- **현재 목표**: **우리 둘 스페이스 1분 근접 거리 인증·서버 검증 미션·마스코트 아트 교체 및 약관·개인정보처리방침 현행화**
- **세부 구현 내역**:
  1. **명세 및 타입 동기화 (`docs/api-spec.yaml`, `web/src/shared/types/api.d.ts`)**:
     - `CourseListItem` 스키마에 `creatorId`, `coupleId`, `isCollabOpen` 추가 및 `openapi-typescript` 타입 재생성
  2. **백엔드 코스 공유·권한 일관화 (`backend/`)**:
     - `CourseListItem`: `creatorId`, `coupleId`, `isCollabOpen` 반환 추가
     - `DiaryRepository` / `DiaryService`: `SHARED` 일기에 코스를 연결(`createDiary`, `updateDiary`)하면 활성 커플의 공유 코스(`linkCoupleIfAbsent`)로 자동 전환하고, 기존 `SHARED` 일기가 연결된 코스도 파트너가 조회 가능하도록 `CourseService.canViewCourse` 보완
     - `CourseService`: `applyCourseUpdate`에서 `shareWithCouple` 명시적 전환 처리(공유 → 개인 전환은 원작성자만 허용) 및 `updateCollaboration(false)` 시 `coupleId`를 해제하지 않고 실시간 공동 편집만 종료
  3. **프런트엔드 UI 개편 (`web/`)**:
     - `MyCoursesClientView`: 일기장과 동일하게 `혼자 쓰는 개인 코스` / `함께 쓰는 공유 코스` 영역 분리, 커플 미연결 시 공유 탭 안내 카드 및 `개인`/`공유` 배지 표시
     - `CourseBuilderClientView`: 생성·수정 시 `개인 코스` / `공유 코스` 선택 토글 제공(미연결 시 공유 비활성, 비작성자 공유 → 개인 전환 제한 안내)
  4. **검증**: 백엔드 테스트(`CourseIntegrationTest`, `CouplePetDiaryIntegrationTest`, `CourseCollabWebSocketTest`, `./gradlew.bat test`), `web` `tsc --noEmit` / ESLint, `progress.md` 갱신
