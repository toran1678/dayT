"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarHeart,
  Check,
  CheckCircle2,
  Copy,
  Flame,
  HeartHandshake,
  Loader2,
  Settings,
  Sparkles,
  UserPlus,
  X,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { ApiError } from "@/shared/api/client";
import { isValidImageSrc } from "@/shared/lib/image-upload";
import { AuthGateCard } from "@/shared/ui/AuthGateCard";
import type {
  CoupleInviteResponse,
  CouplePetResponse,
  CoupleSummary,
  DailyMissionItem,
} from "@/shared/api/types";
import {
  checkInPetTodayApi,
  completeDailyMissionApi,
  connectCoupleApi,
  createOrGetCoupleInviteApi,
  dispatchPetUpdated,
  fetchMyCoupleSummaryApi,
  fetchMyPetApi,
  fetchTodayMissionsApi,
} from "./together-api";
import { PetStageIcon } from "./PetStageIcon";
import { DatePickerField } from "@/components/ui/DatePickerField";

function getPetStageMeta(characterType?: string) {
  switch (characterType) {
    case "LOVEBIRD":
      return {
        quote: "“함께 걸은 길만큼 우리도 부쩍 자랐어요!”",
        stageLabel: "설렘 앵무",
      };
    case "SWAN":
      return {
        quote: "“어느 동네를 가도 이제 호흡이 척척 맞네요!”",
        stageLabel: "로맨틱 백조",
      };
    case "PHOENIX":
      return {
        quote: "“전설의 커플! 앞으로의 모든 계절도 함께해요.”",
        stageLabel: "전설의 불사조",
      };
    default:
      return {
        quote: "“이번 주말엔 어디로 데이트 가나요?”",
        stageLabel: "아기 삐약이",
      };
  }
}

function getTodaySeoulIso(): string {
  const formatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

function computeDDayCount(startedDate?: string | null, todayIso?: string | null): number | null {
  if (!startedDate || !todayIso) return null;
  const startMs = Date.parse(`${startedDate}T00:00:00Z`);
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(todayMs)) return null;
  const diffDays = Math.floor((todayMs - startMs) / 86_400_000) + 1;
  return diffDays >= 1 ? diffDays : null;
}

function formatIsoDateKo(isoString?: string | null): string {
  if (!isoString) return "";
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return isoString;
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(parsed);
}

export function TogetherClientView() {
  const {
    user,
    isInitializing,
    openLoginModal,
    refreshProfile,
    authenticatedFetch,
  } = useAuth();

  const [inviteInfo, setInviteInfo] = useState<CoupleInviteResponse | null>(
    null,
  );
  const [connectedSummary, setConnectedSummary] =
    useState<CoupleSummary | null>(null);
  const [pet, setPet] = useState<CouplePetResponse | null>(null);
  const [missions, setMissions] = useState<DailyMissionItem[]>([]);
  const [todayIso, setTodayIso] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);

  const [partnerCodeInput, setPartnerCodeInput] = useState("");
  const [startedDateInput, setStartedDateInput] = useState("");
  const [isGeneratingCode, setIsGeneratingCode] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const [completingMissionId, setCompletingMissionId] = useState<number | null>(
    null,
  );
  const [copiedCode, setCopiedCode] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const userId = user?.id ?? null;
  const userCoupleId = user?.coupleId ?? null;

  useEffect(() => {
    if (isInitializing || !userId) {
      return;
    }
    let active = true;
    async function loadSpace() {
      try {
        const [invite, summary] = await Promise.all([
          createOrGetCoupleInviteApi(authenticatedFetch),
          fetchMyCoupleSummaryApi(authenticatedFetch).catch(() => null),
        ]);
        if (!active) return;
        setInviteInfo(invite);
        setConnectedSummary(summary);

        if (
          summary &&
          ((summary.status === "CONNECTED" && !userCoupleId) ||
            (summary.status !== "CONNECTED" && Boolean(userCoupleId)))
        ) {
          await refreshProfile();
        }

        const [petData, missionList] = await Promise.all([
          fetchMyPetApi(authenticatedFetch),
          fetchTodayMissionsApi(authenticatedFetch),
        ]);
        if (!active) return;
        setPet(petData);
        setTodayIso(getTodaySeoulIso());
        dispatchPetUpdated(petData);
        setMissions(missionList);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError) {
          setFeedbackMessage({ type: "error", text: err.message });
        }
      } finally {
        if (active) setHasLoaded(true);
      }
    }
    void loadSpace();
    return () => {
      active = false;
    };
  }, [isInitializing, userId, userCoupleId, authenticatedFetch, refreshProfile]);

  async function handleGenerateInviteCode() {
    if (!user) {
      openLoginModal();
      return;
    }
    setIsGeneratingCode(true);
    setFeedbackMessage(null);
    try {
      const invite = await createOrGetCoupleInviteApi(authenticatedFetch);
      setInviteInfo(invite);
      await refreshProfile();
      const [petData, missionList] = await Promise.all([
        fetchMyPetApi(authenticatedFetch),
        fetchTodayMissionsApi(authenticatedFetch),
      ]);
      setPet(petData);
      dispatchPetUpdated(petData);
      setMissions(missionList);
    } catch (err) {
      setFeedbackMessage({
        type: "error",
        text:
          err instanceof ApiError
            ? err.message
            : "초대 코드를 발급하지 못했습니다.",
      });
    } finally {
      setIsGeneratingCode(false);
    }
  }

  async function handleCopyInviteCode() {
    if (!inviteInfo?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(inviteInfo.inviteCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleConnectPartner() {
    if (!user) {
      openLoginModal();
      return;
    }
    const cleanCode = partnerCodeInput.trim().toUpperCase();
    if (!cleanCode) {
      setFeedbackMessage({
        type: "error",
        text: "상대방에게 전달받은 6자리 초대 코드를 입력해주세요.",
      });
      return;
    }

    setIsConnecting(true);
    setFeedbackMessage(null);
    try {
      const summary = await connectCoupleApi(authenticatedFetch, {
        inviteCode: cleanCode,
        startedDate: startedDateInput || null,
      });
      setConnectedSummary(summary);
      setInviteInfo((prev) =>
        prev
          ? {
              ...prev,
              coupleId: summary.id ?? prev.coupleId,
              status: summary.status,
            }
          : {
              coupleId: summary.id ?? 0,
              inviteCode: cleanCode,
              status: summary.status,
            },
      );
      setPartnerCodeInput("");
      await refreshProfile();

      const [petData, missionList] = await Promise.all([
        fetchMyPetApi(authenticatedFetch),
        fetchTodayMissionsApi(authenticatedFetch),
      ]);
      setPet(petData);
      dispatchPetUpdated(petData);
      setMissions(missionList);

      setFeedbackMessage({
        type: "success",
        text: summary.partnerNickname
          ? `${summary.partnerNickname}님과 커플 연결이 완료되었어요! 이제 공유 일기장과 코스 공동 편집을 이용할 수 있습니다.`
          : "커플 연결이 완료되었어요!",
      });
    } catch (err) {
      setFeedbackMessage({
        type: "error",
        text:
          err instanceof ApiError
            ? err.message
            : "초대 코드 연결 중 오류가 발생했습니다.",
      });
    } finally {
      setIsConnecting(false);
    }
  }

  async function handleCheckInToday() {
    if (!user) {
      openLoginModal();
      return;
    }
    setIsCheckingIn(true);
    setFeedbackMessage(null);
    try {
      const updatedPet = await checkInPetTodayApi(authenticatedFetch);
      setPet(updatedPet);
      setTodayIso(getTodaySeoulIso());
      setFeedbackMessage({
        type: "success",
        text: "오늘의 만남 인증 완료! 커플 펫이 +20 XP 성장했어요.",
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setFeedbackMessage({
          type: "error",
          text: "오늘은 이미 만남 인증을 완료했어요! 내일 데이트에서 또 인증해보세요.",
        });
      } else {
        setFeedbackMessage({
          type: "error",
          text:
            err instanceof ApiError
              ? err.message
              : "만남 인증 처리 중 오류가 발생했습니다.",
        });
      }
    } finally {
      setIsCheckingIn(false);
    }
  }

  async function handleCompleteMission(mission: DailyMissionItem) {
    if (!user) {
      openLoginModal();
      return;
    }
    if (mission.isCompleted) return;
    setCompletingMissionId(mission.missionLogId);
    setFeedbackMessage(null);
    try {
      const updatedMission = await completeDailyMissionApi(
        authenticatedFetch,
        mission.missionLogId,
      );
      setMissions((prev) =>
        prev.map((m) =>
          m.missionLogId === updatedMission.missionLogId ? updatedMission : m,
        ),
      );
      const updatedPet = await fetchMyPetApi(authenticatedFetch);
      setPet(updatedPet);
      dispatchPetUpdated(updatedPet);
      setFeedbackMessage({
        type: "success",
        text: `'${mission.title}' 달성! +${mission.rewardExp} XP가 적립되었어요.`,
      });
    } catch (err) {
      setFeedbackMessage({
        type: "error",
        text:
          err instanceof ApiError
            ? err.message
            : "미션 완료 처리에 실패했습니다.",
      });
    } finally {
      setCompletingMissionId(null);
    }
  }

  const isAlreadyCheckedInToday =
    todayIso !== null && pet?.lastMetDate === todayIso;
  const stageMeta = getPetStageMeta(pet?.characterType);
  const expPercent = pet
    ? Math.min(100, Math.round((pet.exp / Math.max(1, pet.nextLevelExp)) * 100))
    : 0;
  const remainingExp = pet ? Math.max(0, pet.nextLevelExp - pet.exp) : 100;
  const coupleStatus = connectedSummary?.status ?? inviteInfo?.status ?? "PENDING";
  const coupleDDay = computeDDayCount(connectedSummary?.startedDate, todayIso);
  const partnerAvatarUrl = connectedSummary?.partnerProfileImageUrl?.trim() ?? "";
  const canShowPartnerAvatar =
    Boolean(partnerAvatarUrl) && isValidImageSrc(partnerAvatarUrl);

  if (!isInitializing && !user) {
    return (
      <div className="space-y-6">
        <header>
          <div className="flex items-center gap-2">
            <span className="h-0.5 w-5 bg-primary" />
            <p className="text-xs font-bold tracking-widest text-primary uppercase">
              OUR SPACE
            </p>
          </div>
          <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">
            우리 둘의 스페이스
          </h1>
          <p className="mt-1 text-sm text-muted">
            로그인 후 초대 코드로 연인과 연결하면 코스와 펫, 데이트 일기장이 실시간으로 동기화됩니다.
          </p>
        </header>

        <AuthGateCard
          icon={<PetStageIcon className="h-7 w-7" />}
          title="우리 커플만의 캐릭터를 함께 키워보세요"
          description="만남 인증과 작은 데이트 미션을 달성할 때마다 아기 삐약이가 설렘 앵무, 로맨틱 백조로 진화합니다."
          actions={
            <button
              type="button"
              onClick={openLoginModal}
              className="rounded-sm bg-surface-dark px-6 py-2.5 text-xs font-bold text-white transition-colors hover:bg-black"
            >
              로그인하고 커플 스페이스 시작하기
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-0.5 w-5 bg-primary" />
            <p className="text-xs font-bold tracking-widest text-primary uppercase">
              OUR SPACE
            </p>
          </div>
          <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">
            우리 둘의 스페이스
          </h1>
          <p className="mt-1 text-sm text-muted">
            데이트 체크인과 미션으로 캐릭터를 키우고 함께 쌓은 시간을 기록해요.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 self-start rounded-sm bg-surface-subtle px-3.5 py-1.5 text-xs font-bold text-foreground sm:self-auto">
          <Flame className="h-4 w-4 text-primary" />
          <span>
            {coupleStatus === "CONNECTED" ? "커플 연결됨 · " : "연결 대기 중 · "}
            누적 만남 {pet?.totalMeetDays ?? 0}회
          </span>
        </div>
      </header>

      {feedbackMessage && (
        <div
          className={`flex items-center justify-between gap-3 rounded-sm border px-4 py-3 text-xs font-bold ${
            feedbackMessage.type === "success"
              ? "border-primary/30 bg-primary-soft/60 text-foreground"
              : "border-red-300/70 bg-red-50 text-red-600 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-400"
          }`}
        >
          <span>{feedbackMessage.text}</span>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            aria-label="알림 닫기"
            className="shrink-0 rounded-xs p-0.5 text-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {!hasLoaded ? (
        <div className="flex min-h-72 flex-col items-center justify-center rounded-md border border-line bg-surface p-10">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
          <p className="mt-3 text-xs font-bold text-muted">
            커플 스페이스와 펫 정보를 불러오고 있어요...
          </p>
        </div>
      ) : (
        <section className="grid gap-6 lg:grid-cols-12">
          {/* Pet Character Card (Bright & warm in Light mode, sleek in Dark mode) */}
          <div className="flex flex-col justify-between rounded-md border border-line bg-surface p-6 sm:p-8 text-foreground shadow-xs lg:col-span-6">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-xs bg-primary-soft px-3 py-1 text-[11px] font-bold text-primary">
                <Sparkles className="h-3.5 w-3.5" />
                LEVEL {String(pet?.level ?? 1).padStart(2, "0")} ·{" "}
                {pet?.name ?? stageMeta.stageLabel}
              </span>
              <span className="text-xs font-semibold text-muted">
                다음 진화까지 {remainingExp} XP
              </span>
            </div>

            <div className="my-8 flex flex-col items-center text-center">
              <div className="relative flex h-36 w-36 items-center justify-center rounded-md bg-gradient-to-b from-primary/10 via-amber-100/30 to-surface-subtle dark:from-primary/20 dark:via-white/5 dark:to-surface-subtle">
                <PetStageIcon
                  characterType={pet?.characterType}
                  className="h-24 w-24 drop-shadow-sm"
                />
              </div>
              <h2 className="mt-4 text-xl font-black text-foreground tracking-tight">
                {stageMeta.quote}
              </h2>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-muted">
                {isAlreadyCheckedInToday
                  ? `오늘(${todayIso}) 만남 인증을 완료했어요! 미션을 달성하면 추가 경험치를 얻을 수 있어요.`
                  : "오늘 연인과 만났다면 만남 인증 버튼으로 경험치를 선물해 주세요."}
              </p>
            </div>

            <div className="space-y-4">
              <div className="border-t border-line/70 pt-4">
                <div className="flex justify-between text-xs font-bold text-foreground">
                  <span>성장 경험치</span>
                  <span className="text-primary font-black">
                    {pet?.exp ?? 0} / {pet?.nextLevelExp ?? 100} XP
                  </span>
                </div>
                <div className="mt-2 h-2.5 overflow-hidden rounded-xs bg-line dark:bg-white/10">
                  <div
                    style={{ width: `${expPercent}%` }}
                    className="h-full rounded-xs bg-gradient-to-r from-primary to-amber-500 transition-all duration-500"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={isCheckingIn || isAlreadyCheckedInToday}
                onClick={() => void handleCheckInToday()}
                className="flex w-full items-center justify-center gap-2 rounded-sm bg-primary py-3.5 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-muted"
              >
                {isCheckingIn ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isAlreadyCheckedInToday ? (
                  <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                ) : null}
                <span>
                  {isAlreadyCheckedInToday
                    ? "오늘 만남 인증 완료됨 (내일 다시 가능)"
                    : "오늘의 만남 인증하기 (+20 XP)"}
                </span>
              </button>
            </div>
          </div>

          {/* Right Stacked Bento Cards */}
          <div className="flex flex-col gap-6 lg:col-span-6">
            {/* Couple Status or Invite & Connect Ticket */}
            <article className="rounded-md border border-line bg-surface p-6 shadow-xs">
              {coupleStatus === "CONNECTED" ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-primary">
                      <HeartHandshake className="h-4 w-4" />
                      <span>커플 연결 중</span>
                    </div>
                    {coupleDDay !== null && (
                      <span className="inline-flex items-center gap-1 rounded-xs bg-primary-soft px-2.5 py-0.5 text-[11px] font-extrabold text-primary">
                        <CalendarHeart className="h-3 w-3" />
                        <span>D+{coupleDDay}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3.5 rounded-sm bg-surface-subtle/75 p-4">
                    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-sm font-black text-white shadow-2xs">
                      {canShowPartnerAvatar ? (
                        <Image
                          src={partnerAvatarUrl}
                          alt={`${connectedSummary?.partnerNickname ?? "연인"} 프로필`}
                          fill
                          unoptimized
                          referrerPolicy="no-referrer"
                          className="object-cover"
                        />
                      ) : (
                        <span>
                          {(connectedSummary?.partnerNickname ?? "연").slice(0, 1)}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-base font-extrabold text-foreground">
                        {connectedSummary?.partnerNickname
                          ? `${connectedSummary.partnerNickname}님과 함께하는 중`
                          : "연인과 함께 데이트 기록을 쌓고 있어요"}
                      </h3>
                      <p className="mt-0.5 text-xs text-muted">
                        {connectedSummary?.startedDate
                          ? `${connectedSummary.startedDate}부터 함께 · 공유 일기 및 코스 공동 편집 활성`
                          : "공유 일기장과 코스 실시간 공동 편집을 이용할 수 있어요."}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3 text-xs">
                    <Link
                      href="/diaries"
                      className="inline-flex items-center gap-1 font-bold text-primary hover:underline"
                    >
                      <span>공유 일기장 바로가기</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      href="/settings?section=couple"
                      className="inline-flex items-center gap-1 font-semibold text-muted transition-colors hover:text-foreground"
                    >
                      <Settings className="h-3.5 w-3.5" />
                      <span>환경설정에서 연결 관리</span>
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold text-primary">
                        <HeartHandshake className="h-4 w-4" />
                        <span>연인 연결 · 초대 코드</span>
                      </div>
                      <h3 className="mt-1 text-base font-extrabold text-foreground">
                        6자리 코드로 커플 스페이스를 연결하세요
                      </h3>
                      <p className="mt-1 text-xs text-muted">
                        내 코드를 복사해 연인에게 보내거나, 연인의 초대 코드를 아래에 입력해 즉시 연결할 수 있어요.
                      </p>
                    </div>
                  </div>

                  {connectedSummary?.pendingReconnectPartnerNickname &&
                    connectedSummary?.pendingReconnectPurgeAt && (
                      <div className="mt-3 rounded-sm border border-primary/25 bg-primary-soft/45 px-3.5 py-2.5 text-xs leading-relaxed text-foreground">
                        <span className="font-bold text-primary">공유 기록 보관 안내: </span>
                        {connectedSummary.pendingReconnectPartnerNickname}님과 작성했던 공유 일기는{" "}
                        <span className="font-bold">
                          {formatIsoDateKo(connectedSummary.pendingReconnectPurgeAt)}
                        </span>
                        까지 보관 후 자동 삭제됩니다. 그전에 다시 연결하면 그대로 복구됩니다.
                      </div>
                    )}

                  {/* My Invite Code */}
                  <div className="mt-4 flex items-center justify-between border-y border-dashed border-primary/35 bg-primary-soft/35 px-4 py-3">
                    <div>
                      <p className="text-[10px] font-bold text-muted">내 초대 코드</p>
                      <span className="font-mono text-base font-black tracking-[0.25em] text-foreground">
                        {inviteInfo?.inviteCode ?? "------"}
                      </span>
                    </div>

                    {inviteInfo ? (
                      <button
                        type="button"
                        onClick={() => void handleCopyInviteCode()}
                        className="inline-flex items-center gap-1.5 rounded-sm bg-surface px-3.5 py-1.5 text-xs font-bold text-foreground shadow-2xs hover:bg-surface-subtle"
                      >
                        {copiedCode ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span>복사됨!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 text-primary" />
                            <span>코드 복사</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isGeneratingCode}
                        onClick={() => void handleGenerateInviteCode()}
                        className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-3.5 py-1.5 text-xs font-bold text-white"
                      >
                        <span>코드 발급</span>
                      </button>
                    )}
                  </div>

                  {/* Connect with Partner Code */}
                  <div className="mt-4 space-y-2.5 rounded-sm bg-background p-4">
                    <p className="text-xs font-extrabold text-foreground">
                      상대방 초대 코드로 연결하기
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        maxLength={20}
                        value={partnerCodeInput}
                        onChange={(e) =>
                          setPartnerCodeInput(e.target.value.toUpperCase())
                        }
                        placeholder="상대방 6자리 코드 입력"
                        className="rounded-sm border border-line bg-surface px-3.5 py-2 font-mono text-xs font-bold tracking-widest uppercase outline-none focus:border-primary"
                      />
                      <DatePickerField
                        value={startedDateInput}
                        onChange={setStartedDateInput}
                        placeholder="사귀기 시작한 날"
                        className="w-full text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isConnecting}
                      onClick={() => void handleConnectPartner()}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm bg-surface-dark py-2.5 text-xs font-extrabold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                    >
                      {isConnecting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />
                      ) : (
                        <UserPlus className="h-3.5 w-3.5 text-amber-300" />
                      )}
                      <span>연인과 커플 연결 확정하기</span>
                    </button>
                  </div>
                </>
              )}
            </article>

            {/* Daily Date Missions */}
            <article className="flex-1 rounded-md border border-line bg-surface p-6 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-extrabold text-foreground">
                    오늘의 데이트 미션
                  </h3>
                  <p className="mt-0.5 text-[11px] text-muted">
                    클릭해 완료하면 즉시 커플 펫 경험치가 적립됩니다
                  </p>
                </div>
                <Link
                  href="/diaries"
                  className="text-xs font-bold text-primary hover:underline"
                >
                  일기장 바로가기 →
                </Link>
              </div>

              <div className="mt-4 divide-y divide-line/70 border-t border-line/70">
                {missions.map((mission) => {
                  const isBusy = completingMissionId === mission.missionLogId;
                  return (
                    <button
                      key={mission.missionLogId}
                      type="button"
                      disabled={mission.isCompleted || isBusy}
                      onClick={() => void handleCompleteMission(mission)}
                      className={`flex w-full items-center justify-between gap-3 px-2 py-3 text-left transition-colors ${
                        mission.isCompleted
                          ? "opacity-75"
                          : "hover:bg-surface-subtle/65"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {isBusy ? (
                          <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary" />
                        ) : (
                          <CheckCircle2
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              mission.isCompleted
                                ? "text-primary"
                                : "text-muted/40"
                            }`}
                          />
                        )}
                        <div>
                          <p
                            className={`text-xs font-bold ${
                              mission.isCompleted
                                ? "text-foreground/70 line-through"
                                : "text-foreground"
                            }`}
                          >
                            {mission.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted">
                            {mission.description}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-xs bg-surface-subtle px-2.5 py-1 text-[11px] font-extrabold text-primary">
                        {mission.isCompleted
                          ? "완료됨"
                          : `+${mission.rewardExp} XP`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </article>
          </div>
        </section>
      )}
    </div>
  );
}
