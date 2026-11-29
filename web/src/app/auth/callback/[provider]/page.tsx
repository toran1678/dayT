"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { ApiError } from "@/shared/api/client";
import type { OAuthProvider } from "@/shared/api/types";

function parseProviderParam(
  raw: string | string[] | undefined,
): OAuthProvider | null {
  if (typeof raw !== "string") return null;
  const upper = raw.toUpperCase();
  if (upper === "KAKAO" || upper === "GOOGLE") {
    return upper;
  }
  return null;
}

function getProviderLabel(provider: OAuthProvider | null): string {
  if (provider === "KAKAO") return "카카오";
  if (provider === "GOOGLE") return "Google";
  return "소셜";
}

function OAuthLoadingCard({ label }: { label: string }) {
  return (
    <div className="flex min-h-[55vh] items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-md border border-line bg-surface px-6 py-9 text-center shadow-xs">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-sm bg-surface-subtle">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        </div>
        <h1 className="mt-4 text-sm font-black tracking-tight text-foreground">
          {label} 계정으로 로그인 중
        </h1>
        <p className="mt-1.5 text-xs text-muted">
          계정을 확인한 뒤 자동으로 이동합니다.
        </p>
      </div>
    </div>
  );
}

function OAuthCallbackHandler() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { loginWithOAuth } = useAuth();
  const handledRef = useRef(false);
  const [asyncError, setAsyncError] = useState<string | null>(null);

  const provider = parseProviderParam(params.provider);
  const code = searchParams.get("code");
  const invalidRequestMessage =
    !provider || !code ? "유효하지 않은 소셜 인증 콜백 요청입니다." : null;

  useEffect(() => {
    if (!provider || !code || handledRef.current) return;
    handledRef.current = true;

    const redirectUri = `${window.location.origin}/auth/callback/${provider.toLowerCase()}`;

    void loginWithOAuth(provider, {
      authorizationCode: code,
      redirectUri,
    })
      .then(() => {
        router.replace("/");
      })
      .catch((err: unknown) => {
        if (err instanceof ApiError) {
          setAsyncError(err.message);
        } else {
          setAsyncError("소셜 로그인 처리 중 문제가 발생했습니다.");
        }
      });
  }, [provider, code, loginWithOAuth, router]);

  const displayError = invalidRequestMessage ?? asyncError;

  if (displayError) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center px-4">
        <div className="w-full max-w-sm rounded-md border border-line bg-surface px-6 py-8 text-center shadow-xs">
          <p className="text-sm font-extrabold text-red-600 dark:text-red-400">
            {displayError}
          </p>
          <p className="mt-1.5 text-xs text-muted">
            문제가 계속되면 다시 로그인을 시도해 주세요.
          </p>
          <button
            type="button"
            onClick={() => router.replace("/")}
            className="mt-5 rounded-sm bg-surface-dark px-5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90"
          >
            홈으로 돌아가기
          </button>
        </div>
      </div>
    );
  }

  return <OAuthLoadingCard label={getProviderLabel(provider)} />;
}

export default function OAuthCallbackPage() {
  return (
    <Suspense fallback={<OAuthLoadingCard label="소셜" />}>
      <OAuthCallbackHandler />
    </Suspense>
  );
}
