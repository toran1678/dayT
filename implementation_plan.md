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

- **현재 목표**: **맞춤 데이트 코스 추천 품질·다양성 고도화 (감성 카페 우선, 시간대별 카페 상한, 액티비티 중복 방지, 단일/소수 테마 보완)**
- **세부 구현 내역**:
  1. **수집 쿼리 보강 (`DefaultKakaoLocalClient.java`, `DefaultNaverBlogQualityClient.java`)**:
     - `CAFE` 조회 시 `감성카페`·`디저트카페`·`카페` 키워드 병행 수집으로 로컬/테마 카페 후보 풀 확보
     - `ACTIVITY` 조회 시 `공방`·`방탈출`·`보드게임`·`볼링`·`원데이클래스` 등으로 검색 다양화
  2. **감성 카페 Soft Penalty & 액티비티 세부 버킷 분산 (`CourseService.java`, `course_generate_service.py`)**:
     - 저가/테이크아웃 프랜차이즈(Tier 1)와 일반 대형 프랜차이즈(Tier 2)를 완전 배제하지 않고 감점/후순위 배치(로컬 카페 우선, 부족 시 차선책 유지)
     - `ACTIVITY`를 세부 버킷(`볼링`, `방탈출`, `공방`, `보드게임`, `클라이밍`, `사진`, `오락`)으로 분류해 후보 풀과 최종 선택에서 동일 업종 중복 방지
  3. **시간대별 카테고리 상한 & 단일 테마 보조 동선 보완 (`CourseService.java`, `course_generate_service.py`)**:
     - `HALF_DAY`·`EVENING` 시간대 `CAFE` 최대 1곳·`RESTAURANT` 최대 1곳(`ALL_DAY` 최대 2곳) 상한 적용 (LLM 프롬프트 + `_assemble_preview` 후처리 가드 + Java/Python 폴백 일관 적용)
     - 1개 테마만 선택한 경우(`ANYWHERE`/`FESTIVAL` 제외) 주 테마 스팟과 중복되지 않는 보조 동선(`CAFE`/`RESTAURANT`) 후보를 보완 수집해 완성도 높은 코스 구성 (`행사·축제`는 명시 선택 시에만 포함 유지)
  4. **추천 모달 카피 정리 (`AiCourseRecommendModal.tsx`)**:
     - 시간대 라벨(`반나절 (2~3곳)`, `종일 (4~5곳)`) 및 테마 선택 보조 안내 문구 정돈
  5. **테스트 & 검증**:
     - `ai-service` pytest(프랜차이즈 후순위, 반나절/저녁 카페 1곳 제한, 볼링 중복 방지, 단일 테마 보조 동선, 기존 엄격 테마 필터링 회귀 검증)
     - `backend` Gradle 테스트(`DefaultNaverBlogQualityClientTest`, `CourseIntegrationTest` + 신규 단위/통합 검증)
     - `web` `npm run typecheck` 및 `npm run lint` 통과 확인
