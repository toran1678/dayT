import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "개인정보처리방침 | DayT",
  description:
    "DayT 서비스의 개인정보 수집·이용·보관 및 브라우저 위치 정보 처리 원칙 안내입니다.",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="border-b border-line pb-5">
        <p className="text-[11px] font-bold tracking-widest text-primary uppercase">
          PRIVACY POLICY
        </p>
        <h1 className="mt-1.5 text-2xl font-black tracking-tight text-foreground sm:text-3xl">
          DayT 개인정보처리방침
        </h1>
        <p className="mt-2 text-xs text-muted">
          시행일: 2026년 11월 29일 · 최종 수정: 2026년 12월 17일
        </p>
      </div>

      <article className="space-y-6 rounded-md border border-line bg-surface p-6 text-sm leading-relaxed text-foreground sm:p-8">
        <section className="space-y-2">
          <h2 className="text-base font-extrabold">
            1. 수집하는 개인정보 항목 및 수집 방법
          </h2>
          <p className="text-muted">
            DayT(이하 &quot;서비스&quot;)는 회원가입, 로그인, 데이트 코스 추천 및 커플
            공간 기능을 제공하기 위해 최소한의 정보만 수집합니다.
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-muted">
            <li>
              <strong className="text-foreground">카카오·Google 소셜 로그인</strong>:
              소셜 제공자 고유 식별자(<code className="text-xs">oauth_id</code>),
              닉네임, (이용자가 동의하여 제공한 경우에 한해) 이메일 주소 및 프로필
              이미지 URL
            </li>
            <li>
              <strong className="text-foreground">간편 회원가입(자체 계정)</strong>:
              로그인 아이디, 단방향 암호화(BCrypt)된 비밀번호 해시, 닉네임
            </li>
            <li>
              <strong className="text-foreground">게스트 즉시 시작</strong>: 표시
              닉네임, 임의 생성 식별자
            </li>
            <li>
              <strong className="text-foreground">서비스 이용 과정 생성 데이터</strong>:
              작성·저장한 데이트 코스, 커플 초대 코드 및 연결·해제 상태 정보,
              데이트 일기, 프로필 및 일기에 첨부된 리사이징 이미지 데이터(Data URL),
              로그인 세션 유지를 위한 Refresh Token(Redis 임시 보관)
            </li>
          </ul>
        </section>

        <section className="space-y-2 border-t border-line/70 pt-5">
          <h2 className="text-base font-extrabold">
            2. 위치 정보의 처리 및 비저장 원칙
          </h2>
          <p className="text-muted">
            사용자가 지도 내 현재 위치 탐색, 핀 위치 설정 또는 커플 스페이스
            (&quot;우리 둘&quot;) 만남·근접 거리 인증을 위해 브라우저의 위치
            권한(<code className="text-xs">Geolocation</code>)에 동의한 경우,
            단말기가 전달하는 현재 좌표(위도·경도)는{" "}
            <strong className="text-foreground">
              지도 초기 중심 표시, 주변 장소 반경 검색 요청 및 커플 간 근접
              거리(300m 이내·1분 단위 동행) 확인 목적에만 일시적으로 사용
            </strong>
            됩니다.
          </p>
          <p className="text-muted">
            만남 인증용 좌표는 서버 캐시(Redis)에{" "}
            <strong className="text-foreground">최대 90초간만 임시 보관된 뒤 자동 삭제</strong>
            되며, DayT는 회원의 실시간 위치 이동 경로 또는 개인위치정보 이력을
            영구 데이터베이스(PostgreSQL)에 별도로 저장·보관하지 않습니다.
            브라우저 위치 권한을 거부하더라도 직접 지역 검색, 지도 핀 선택,
            코스 제작 및 일기장 기능은 정상 이용할 수 있습니다.
          </p>
        </section>

        <section className="space-y-2 border-t border-line/70 pt-5">
          <h2 className="text-base font-extrabold">
            3. 개인정보의 이용 목적
          </h2>
          <ul className="list-disc space-y-1.5 pl-5 text-muted">
            <li>회원 식별, 로그인 유지 및 부정 이용 방지</li>
            <li>맞춤 데이트 코스 추천, 코스 보관함, 실시간 공동 편집 기능 제공</li>
            <li>커플 연결, Grow Together 펫 성장 및 데이트 일기장 관리</li>
          </ul>
        </section>

        <section className="space-y-2 border-t border-line/70 pt-5">
          <h2 className="text-base font-extrabold">
            4. 개인정보의 보유 및 파기
          </h2>
          <p className="text-muted">
            회원의 개인정보는 서비스 이용 기간 동안 보유하며, 회원 탈퇴 또는
            삭제 요청 시 지체 없이 파기합니다. 커플 연결 해제 시 혼자 작성한 개인
            일기·개인 코스는 그대로 유지되며, 함께 작성한{" "}
            <strong className="text-foreground">
              공유 일기는 해제 시점으로부터 30일간 보관된 후 자동 영구 파기
            </strong>
            됩니다(30일 이내 동일 두 계정이 다시 연결하면 기존 공유 일기와 커플
            펫이 복구됩니다). 로그아웃 시 서버(Redis)에 보관된 Refresh Token은
            즉시 삭제되며, 만남 인증용 임시 위치 좌표는 90초 만료 후 자동
            소멸합니다.
          </p>
        </section>

        <section className="space-y-2 border-t border-line/70 pt-5">
          <h2 className="text-base font-extrabold">
            5. 제3자 제공 및 외부 API 연동
          </h2>
          <p className="text-muted">
            DayT는 이용자의 개인정보를 외부에 판매하거나 무단 제공하지
            않습니다. 다만 소셜 로그인 인증(카카오, Google) 및 주변 장소·지도·AI
            코스 추천 처리 과정에서 사용자가 선택한 검색어·지역 좌표 등 비식별
            요청 데이터가 연동 API(카카오 로컬, 네이버 검색, 한국관광공사
            TourAPI, Google AI/Maps, OpenStreetMap)에 전달될 수 있습니다.
          </p>
        </section>

        <section className="space-y-2 border-t border-line/70 pt-5">
          <h2 className="text-base font-extrabold">
            6. 이용자의 권리 및 문의처
          </h2>
          <p className="text-muted">
            이용자는 언제든지 서비스 내 설정 화면에서 닉네임 등 프로필 정보를
            수정하거나 로그아웃·데이터 삭제를 요청할 수 있습니다. 개인정보와
            관련한 문의 및 삭제 요청은 아래 연락처로 보내주시면 신속히
            처리하겠습니다.
          </p>
          <p className="rounded-sm bg-surface-subtle px-4 py-2.5 text-xs font-semibold text-foreground">
            운영 문의: toran16784@gmail.com
          </p>
        </section>
      </article>

      <div className="flex items-center justify-between text-xs text-muted">
        <Link href="/terms" className="font-bold hover:text-primary">
          이용약관 보기 →
        </Link>
        <Link href="/" className="font-bold hover:text-foreground">
          데이트 탐색으로 돌아가기
        </Link>
      </div>
    </div>
  );
}

