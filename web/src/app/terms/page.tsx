import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "이용약관 | DayT",
  description:
    "DayT 데이트 코스 탐색·설계·공유 서비스 이용약관 및 위치 기반 탐색 안내입니다.",
};

export default function TermsOfServicePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="border-b border-line pb-5">
        <p className="text-[11px] font-bold tracking-widest text-primary uppercase">
          TERMS OF SERVICE
        </p>
        <h1 className="mt-1.5 text-2xl font-black tracking-tight text-foreground sm:text-3xl">
          DayT 이용약관
        </h1>
        <p className="mt-2 text-xs text-muted">
          시행일: 2026년 11월 29일 · 최종 수정: 2026년 12월 17일
        </p>
      </div>

      <article className="space-y-6 rounded-md border border-line bg-surface p-6 text-sm leading-relaxed text-foreground sm:p-8">
        <section className="space-y-2">
          <h2 className="text-base font-extrabold">제1조 (목적)</h2>
          <p className="text-muted">
            본 약관은 DayT(이하 &quot;서비스&quot;)가 제공하는 데이트 장소 탐색, AI
            맞춤 코스 설계, 코스 보관·공유, 커플 스페이스 및 일기장 기능의
            이용과 관련하여 서비스와 이용자 간의 권리·의무 및 책임사항을
            규정함을 목적으로 합니다.
          </p>
        </section>

        <section className="space-y-2 border-t border-line/70 pt-5">
          <h2 className="text-base font-extrabold">
            제2조 (계정 생성 및 로그인 방식)
          </h2>
          <ul className="list-disc space-y-1.5 pl-5 text-muted">
            <li>
              이용자는 카카오·Google 소셜 로그인, 자체 간편 회원가입(아이디·비밀번호),
              또는 게스트(닉네임 즉시 시작) 방식 중 선택해 서비스를 이용할 수
              있습니다.
            </li>
            <li>
              게스트 계정은 별도의 아이디/비밀번호 없이 현재 브라우저 세션을
              기반으로 제공되므로, 브라우저 데이터 초기화 또는 기기 변경 시 기존
              게스트 계정에 다시 접근하기 어려울 수 있습니다. 여러 기기에서
              데이터를 이어서 이용하려면 간편 회원가입 또는 소셜 로그인을
              권장합니다.
            </li>
            <li>
              타인의 계정을 도용하거나 허위 정보를 입력하는 행위는 제한될 수
              있습니다.
            </li>
          </ul>
        </section>

        <section className="space-y-2 border-t border-line/70 pt-5">
          <h2 className="text-base font-extrabold">
            제3조 (위치 정보 기반 탐색 및 커플 만남 인증 안내)
          </h2>
          <p className="text-muted">
            이용자가 브라우저 위치 권한 제공에 동의할 경우, 현재 위치 좌표를
            기준으로 지도 중심을 맞추고 주변 데이트 장소 및 행사·축제를 탐색하거나
            커플 스페이스(&quot;우리 둘&quot;)에서 1분 단위 근접 거리 확인을 통한
            만남·미션 인증을 이용할 수 있습니다. 해당 좌표는 탐색 요청 및
            근접 거리 비교(Redis 최대 90초 임시 유지)에만 사용되며 영구
            데이터베이스에 이동 이력으로 저장되지 않습니다.
          </p>
        </section>

        <section className="space-y-2 border-t border-line/70 pt-5">
          <h2 className="text-base font-extrabold">
            제4조 (커플 공유 공간 및 연결 해제 시 데이터 처리)
          </h2>
          <ul className="list-disc space-y-1.5 pl-5 text-muted">
            <li>
              커플로 연결된 이용자는 공유 코스(실시간 함께 수정 포함) 및 공유
              일기장 기능을 이용할 수 있습니다. 공유 코스·공유 일기를 개인
              영역으로 되돌리는 권한은 원작성자에게 있습니다.
            </li>
            <li>
              어느 한쪽이 환경설정에서 커플 연결을 해제하면 공유 일기는 해제
              시점으로부터 30일간 잠금·보관된 뒤 자동 영구 삭제되며, 30일 이내
              동일 두 계정이 다시 연결하면 기존 공유 기록과 커플 펫이 복구됩니다.
              개인 일기 및 개인 코스는 연결 해제와 무관하게 유지됩니다.
            </li>
          </ul>
        </section>

        <section className="space-y-2 border-t border-line/70 pt-5">
          <h2 className="text-base font-extrabold">
            제5조 (장소 정보 및 AI 추천 결과에 대한 고지)
          </h2>
          <p className="text-muted">
            서비스 내 매장 영업 여부, 메뉴 가격, 행사·축제 일정, 예상 이동 시간 및
            AI 추천 코스는 외부 공개 API 및 블로그 요약 데이터를 기반으로
            제공되며, 실제 현장 상황(휴무, 가격 변동, 조기 종료 등)과 다를 수
            있습니다. 방문 전 매장 상세 링크를 통해 최신 정보를 확인하시기
            바랍니다.
          </p>
        </section>

        <section className="space-y-2 border-t border-line/70 pt-5">
          <h2 className="text-base font-extrabold">
            제6조 (서비스 변경 및 중단)
          </h2>
          <p className="text-muted">
            서비스는 운영상·기술상 필요에 따라 제공 기능의 전부 또는 일부를
            수정하거나 중단할 수 있으며, 중요 변경 사항이 있는 경우 서비스 내
            화면 또는 본 약관을 통해 안내합니다.
          </p>
        </section>

        <section className="space-y-2 border-t border-line/70 pt-5">
          <h2 className="text-base font-extrabold">제7조 (문의)</h2>
          <p className="rounded-sm bg-surface-subtle px-4 py-2.5 text-xs font-semibold text-foreground">
            서비스 운영 문의: toran16784@gmail.com
          </p>
        </section>
      </article>

      <div className="flex items-center justify-between text-xs text-muted">
        <Link href="/privacy" className="font-bold hover:text-primary">
          개인정보처리방침 보기 →
        </Link>
        <Link href="/" className="font-bold hover:text-foreground">
          데이트 탐색으로 돌아가기
        </Link>
      </div>
    </div>
  );
}

