"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Check, Loader2, LogOut, X } from "lucide-react";
import { ApiError } from "@/shared/api/client";
import type { OAuthProvider } from "@/shared/api/types";
import { useBackdropClose } from "@/shared/ui/useBackdropClose";
import { useModalScrollLock } from "@/shared/ui/useModalScrollLock";
import { buildOAuthAuthorizeUrl } from "./auth-api";
import { useAuth } from "./AuthContext";
import { ProfileAvatarField } from "./ProfileAvatarField";

type AuthMode = "login" | "signup" | "guest";
type DevSeedPreset = "dayt" | "partner";

const PROVIDER_LABELS: Record<OAuthProvider, string> = {
  KAKAO: "카카오",
  GOOGLE: "Google",
  LOCAL: "간편 계정",
  GUEST: "게스트",
};

function KakaoSymbol() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M9 1.5C4.30558 1.5 0.5 4.44729 0.5 8.08297C0.5 10.4272 2.08074 12.4856 4.46289 13.6498L3.45577 17.3455C3.36686 17.6718 3.73936 17.9317 4.02472 17.7418L8.43572 14.8058C8.62217 14.8191 8.81036 14.8259 9 14.8259C13.6944 14.8259 17.5 11.8786 17.5 8.08297C17.5 4.44729 13.6944 1.5 9 1.5Z"
        fill="#000000"
      />
    </svg>
  );
}

function GoogleSymbol() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M17.64 9.20455C17.64 8.56636 17.5827 7.95273 17.4764 7.36364H9V10.845H13.8436C13.635 11.97 13.0009 12.9232 12.0477 13.5614V15.8195H14.9564C16.6582 14.2527 17.64 11.9455 17.64 9.20455Z"
        fill="#4285F4"
      />
      <path
        d="M9 18C11.43 18 13.4673 17.1941 14.9564 15.8195L12.0477 13.5614C11.2418 14.1014 10.2109 14.4205 9 14.4205C6.65591 14.4205 4.67182 12.8373 3.96409 10.71H0.957275V13.0418C2.43818 15.9832 5.48182 18 9 18Z"
        fill="#34A853"
      />
      <path
        d="M3.96409 10.71C3.78409 10.17 3.68182 9.59318 3.68182 9C3.68182 8.40682 3.78409 7.83 3.96409 7.29V4.95818H0.957275C0.347727 6.17318 0 7.54773 0 9C0 10.4523 0.347727 11.8268 0.957275 13.0418L3.96409 10.71Z"
        fill="#FBBC05"
      />
      <path
        d="M9 3.57955C10.3214 3.57955 11.5077 4.03364 12.4405 4.92545L15.0218 2.34409C13.4632 0.891818 11.4259 0 9 0C5.48182 0 2.43818 2.01682 0.957275 4.95818L3.96409 7.29C4.67182 5.16273 6.65591 3.57955 9 3.57955Z"
        fill="#EA4335"
      />
    </svg>
  );
}

export function AuthModals() {
  const {
    user,
    isLoginModalOpen,
    isProfileModalOpen,
    closeLoginModal,
    closeProfileModal,
  } = useAuth();

  return (
    <>
      {isLoginModalOpen && <LoginDialog onClose={closeLoginModal} />}
      {isProfileModalOpen && user && (
        <ProfileDialog onClose={closeProfileModal} />
      )}
    </>
  );
}

function hasAnyMissingOAuthKey(): boolean {
  const kakaoKey = process.env.NEXT_PUBLIC_KAKAO_CLIENT_ID;
  const googleKey = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const kakaoReady = Boolean(
    kakaoKey && kakaoKey.trim() && !kakaoKey.startsWith("your_"),
  );
  const googleReady = Boolean(
    googleKey && googleKey.trim() && !googleKey.startsWith("your_"),
  );
  return !kakaoReady || !googleReady;
}

function LoginDialog({ onClose }: { onClose: () => void }) {
  useModalScrollLock(true);
  const backdropClose = useBackdropClose(onClose);
  const { loginWithOAuth, loginLocal, signupLocal, loginAsGuest } = useAuth();
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [devSeed, setDevSeed] = useState<DevSeedPreset>("dayt");
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const showDevPresetBox = hasAnyMissingOAuthKey();

  const isBusy = loadingAction !== null;

  async function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    setLoadingAction(authMode);

    try {
      if (authMode === "login") {
        await loginLocal({
          loginId: loginId.trim(),
          password,
        });
      } else if (authMode === "signup") {
        await signupLocal({
          loginId: loginId.trim(),
          password,
          nickname: nickname.trim(),
        });
      } else {
        await loginAsGuest({
          nickname: nickname.trim(),
        });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage(
          "백엔드 서버에 연결할 수 없습니다. 잠시 후 다시 시도해주세요.",
        );
      }
    } finally {
      setLoadingAction(null);
    }
  }

  async function handleProviderClick(provider: "KAKAO" | "GOOGLE") {
    setErrorMessage(null);
    const authorizeUrl = buildOAuthAuthorizeUrl(
      provider,
      window.location.origin,
    );

    if (authorizeUrl) {
      window.location.href = authorizeUrl;
      return;
    }

    setLoadingAction(provider);
    try {
      await loginWithOAuth(provider, {
        authorizationCode: `dev:${devSeed}`,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage(
          "백엔드 서버에 연결할 수 없습니다. Spring Boot 서버가 실행 중인지 확인해주세요.",
        );
      }
    } finally {
      setLoadingAction(null);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dayt-login-title"
      {...backdropClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[90dvh] w-full max-w-md overflow-y-auto modal-scroll-hidden rounded-lg border border-line bg-surface p-5 shadow-2xl sm:p-7"
      >
        <div className="flex items-start justify-between gap-3">
          <h2
            id="dayt-login-title"
            className="text-2xl font-black tracking-tight text-foreground"
          >
            Day<span className="text-primary">T</span> 시작하기
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="로그인 창 닫기"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-muted transition-colors hover:bg-surface-subtle hover:text-foreground"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-muted">
          로그인하면 나만의 데이트 코스를 보관하고 연인과 커플 스페이스·일기장을 함께 사용할 수 있습니다.
        </p>

        {/* Auth Mode Tabs: Plan A (Login / Signup) + Plan B (Guest) */}
        <div
          role="tablist"
          aria-label="로그인 방식 선택"
          className="mt-5 grid grid-cols-3 rounded-sm border border-line bg-surface-subtle p-1"
        >
          {(
            [
              { id: "login", label: "간편 로그인" },
              { id: "signup", label: "회원가입" },
              { id: "guest", label: "게스트" },
            ] as const
          ).map((tab) => {
            const active = authMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                disabled={isBusy}
                onClick={() => {
                  setAuthMode(tab.id);
                  setErrorMessage(null);
                }}
                className={`rounded-xs py-1.5 text-xs font-extrabold transition-colors ${
                  active
                    ? "bg-surface text-foreground shadow-2xs"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Form Body */}
        <form onSubmit={(e) => void handleFormSubmit(e)} className="mt-4 space-y-3">
          {authMode !== "guest" && (
            <div>
              <label
                htmlFor="dayt-auth-login-id"
                className="block text-[11px] font-bold text-foreground"
              >
                아이디
              </label>
              <input
                id="dayt-auth-login-id"
                type="text"
                required
                minLength={authMode === "signup" ? 4 : 1}
                maxLength={30}
                autoComplete="username"
                placeholder={
                  authMode === "signup"
                    ? "영문·숫자·._- 4~30자"
                    : "아이디를 입력하세요"
                }
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                className="mt-1 w-full rounded-sm border border-line bg-background px-3.5 py-2.5 text-sm font-medium text-foreground outline-none transition-colors focus:border-primary"
              />
            </div>
          )}

          {authMode !== "login" && (
            <div>
              <label
                htmlFor="dayt-auth-nickname"
                className="block text-[11px] font-bold text-foreground"
              >
                닉네임
              </label>
              <input
                id="dayt-auth-nickname"
                type="text"
                required
                maxLength={50}
                autoComplete="nickname"
                placeholder="예: 성수동데이트러버"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                className="mt-1 w-full rounded-sm border border-line bg-background px-3.5 py-2.5 text-sm font-medium text-foreground outline-none transition-colors focus:border-primary"
              />
            </div>
          )}

          {authMode !== "guest" && (
            <div>
              <label
                htmlFor="dayt-auth-password"
                className="block text-[11px] font-bold text-foreground"
              >
                비밀번호
              </label>
              <input
                id="dayt-auth-password"
                type="password"
                required
                minLength={authMode === "signup" ? 8 : 1}
                maxLength={72}
                autoComplete={
                  authMode === "signup" ? "new-password" : "current-password"
                }
                placeholder={
                  authMode === "signup" ? "8자 이상 입력" : "비밀번호를 입력하세요"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-sm border border-line bg-background px-3.5 py-2.5 text-sm font-medium text-foreground outline-none transition-colors focus:border-primary"
              />
            </div>
          )}

          {authMode === "guest" && (
            <p className="rounded-sm bg-surface-subtle px-3 py-2 text-[11px] leading-relaxed text-muted">
              닉네임만 입력하면 가입 없이 게스트로 바로 이용합니다. 현재 브라우저 세션에 저장되며, 다른 기기에서 계정을 이어서 쓰려면{" "}
              <button
                type="button"
                onClick={() => {
                  setAuthMode("signup");
                  setErrorMessage(null);
                }}
                className="font-bold text-primary underline underline-offset-2"
              >
                회원가입
              </button>{" "}
              또는 소셜 로그인을 이용해 주세요.
            </p>
          )}

          <button
            type="submit"
            disabled={isBusy}
            className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-sm bg-primary px-4 text-sm font-extrabold text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loadingAction === authMode && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            <span>
              {authMode === "login"
                ? "로그인"
                : authMode === "signup"
                  ? "가입하고 바로 시작"
                  : "게스트로 바로 시작"}
            </span>
          </button>
        </form>

        {/* Divider */}
        <div className="my-5 flex items-center gap-3">
          <span className="h-px flex-1 bg-line" />
          <span className="text-[11px] font-semibold text-muted">
            또는 소셜 계정으로 계속
          </span>
          <span className="h-px flex-1 bg-line" />
        </div>

        {/* Official Kakao & Google Brand Guideline Buttons */}
        <div className="space-y-2.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleProviderClick("KAKAO")}
            className="relative flex h-11 w-full cursor-pointer items-center justify-center rounded-sm bg-[#FEE500] px-4 text-[14px] font-semibold text-black/85 transition-colors hover:bg-[#FDD800] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span className="absolute left-4 flex items-center">
              {loadingAction === "KAKAO" ? (
                <Loader2 className="h-[18px] w-[18px] animate-spin text-black/85" />
              ) : (
                <KakaoSymbol />
              )}
            </span>
            <span>카카오로 계속하기</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleProviderClick("GOOGLE")}
            className="relative flex h-11 w-full cursor-pointer items-center justify-center rounded-sm border border-[#DADCE0] bg-white px-4 text-[14px] font-semibold text-[#1F1F1F] transition-colors hover:bg-[#F8FAFD] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span className="absolute left-4 flex items-center">
              {loadingAction === "GOOGLE" ? (
                <Loader2 className="h-[18px] w-[18px] animate-spin text-[#4285F4]" />
              ) : (
                <GoogleSymbol />
              )}
            </span>
            <span>Google로 계속하기</span>
          </button>
        </div>

        {showDevPresetBox && (
          <div className="mt-4 rounded-sm bg-surface-subtle/80 p-3.5">
            <p className="text-[11px] font-bold text-foreground">
              로컬 개발 간편 인증 프리셋
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              OAuth 콘솔 키 미설정 상태에서는 클릭 시 아래 테스트 계정으로 바로 로그인됩니다.
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDevSeed("dayt")}
                className={`rounded-sm px-3 py-1.5 text-xs font-bold transition-colors ${
                  devSeed === "dayt"
                    ? "bg-surface-dark text-white"
                    : "bg-surface text-muted hover:text-foreground"
                }`}
              >
                계정 A (기본 내 계정)
              </button>
              <button
                type="button"
                onClick={() => setDevSeed("partner")}
                className={`rounded-sm px-3 py-1.5 text-xs font-bold transition-colors ${
                  devSeed === "partner"
                    ? "bg-surface-dark text-white"
                    : "bg-surface text-muted hover:text-foreground"
                }`}
              >
                계정 B (연인 테스트용)
              </button>
            </div>
          </div>
        )}

        {errorMessage && (
          <p className="mt-4 rounded-sm bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-600 dark:bg-red-950/40 dark:text-red-400">
            {errorMessage}
          </p>
        )}

        {/* Legal links required for OAuth review & user transparency */}
        <p className="mt-5 border-t border-line/70 pt-3.5 text-center text-[11px] leading-relaxed text-muted">
          계속 진행하면 DayT{" "}
          <Link
            href="/terms"
            onClick={onClose}
            className="font-semibold text-foreground underline underline-offset-2 hover:text-primary"
          >
            이용약관
          </Link>{" "}
          및{" "}
          <Link
            href="/privacy"
            onClick={onClose}
            className="font-semibold text-foreground underline underline-offset-2 hover:text-primary"
          >
            개인정보처리방침
          </Link>
          에 동의하게 됩니다.
        </p>
      </div>
    </div>
  );
}

function ProfileDialog({ onClose }: { onClose: () => void }) {
  useModalScrollLock(true);
  const backdropClose = useBackdropClose(onClose);
  const { user, updateProfile, logout } = useAuth();
  const [nickname, setNickname] = useState(user?.nickname ?? "");
  const [profileImageUrl, setProfileImageUrl] = useState(
    user?.profileImageUrl ?? "",
  );
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!user) return null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    setSavedNotice(false);
    setIsSaving(true);

    try {
      await updateProfile({
        nickname: nickname.trim(),
        profileImageUrl: profileImageUrl.trim() || null,
      });
      setSavedNotice(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("프로필 수정 중 오류가 발생했습니다.");
      }
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dayt-profile-title"
      {...backdropClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md rounded-lg border border-line bg-surface p-5 shadow-2xl sm:p-7"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2
                id="dayt-profile-title"
                className="text-lg font-black text-foreground"
              >
                내 프로필 설정
              </h2>
              <span className="rounded-xs bg-surface-subtle px-2.5 py-0.5 text-[10px] font-extrabold text-muted">
                {PROVIDER_LABELS[user.oauthProvider] ?? user.oauthProvider}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted">
              {user.email ?? "이메일 미등록"} ·{" "}
              {user.coupleId ? `커플 #${user.coupleId} 연결됨` : "솔로 모드"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="프로필 설정 닫기"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-muted transition-colors hover:bg-surface-subtle hover:text-foreground"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="profile-nickname"
              className="block text-xs font-bold text-foreground"
            >
              닉네임 (최대 50자)
            </label>
            <input
              id="profile-nickname"
              type="text"
              required
              maxLength={50}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              className="mt-1.5 w-full rounded-sm border border-line bg-background px-3.5 py-2.5 text-sm font-semibold text-foreground outline-none transition-colors focus:border-foreground"
            />
          </div>

          <ProfileAvatarField
            inputId="profile-image-file"
            value={profileImageUrl}
            onChange={(nextValue) => {
              setProfileImageUrl(nextValue);
              setSavedNotice(false);
            }}
            onError={setErrorMessage}
          />

          {errorMessage && (
            <p className="rounded-sm bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-600">
              {errorMessage}
            </p>
          )}

          {savedNotice && (
            <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600">
              <Check className="h-3.5 w-3.5" />
              <span>프로필이 저장되었습니다.</span>
            </p>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 rounded-sm border border-line px-4 py-2.5 text-xs font-bold text-muted transition-colors hover:border-red-300 hover:text-red-600"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>로그아웃</span>
            </button>

            <button
              type="submit"
              disabled={isSaving || !nickname.trim()}
              className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-5 py-2.5 text-xs font-extrabold text-white transition-colors hover:bg-primary-hover disabled:opacity-50"
            >
              {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>변경사항 저장</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
