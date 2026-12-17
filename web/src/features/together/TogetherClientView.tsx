"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarHeart,
  Check,
  CheckCircle2,
  Copy,
  Flame,
  HeartHandshake,
  Loader2,
  LocateFixed,
  Lock,
  Radio,
  Settings,
  Sparkles,
  Square,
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
  MeetProximityStatus,
} from "@/shared/api/types";
import {
  checkInPetTodayApi,
  completeDailyMissionApi,
  connectCoupleApi,
  createOrGetCoupleInviteApi,
  dispatchPetUpdated,
  fetchMeetStatusApi,
  fetchMyCoupleSummaryApi,
  fetchMyPetApi,
  fetchTodayMissionsApi,
  sendMeetPingApi,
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
  const [meetStatus, setMeetStatus] = useState<MeetProximityStatus | null>(null);
  const [isTrackingProximity, setIsTrackingProximity] = useState(false);
  const [isPingingLocation, setIsPingingLocation] = useState(false);
  const [secondsUntilNextPing, setSecondsUntilNextPing] = useState(60);
  const [geoError, setGeoError] = useState<string | null>(null);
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

  const announceNewlyCompletedMissions = useCallback(
    (missionList: DailyMissionItem[]) => {
      if (typeof window === "undefined") return;
      const newlyCompleted: DailyMissionItem[] = [];
      for (const m of missionList) {
        if (!m.isCompleted) continue;
        const key = `dayt:mission-toasted:${m.assignedDate}:${m.missionLogId}`;
        try {
          if (!window.sessionStorage.getItem(key)) {
            window.sessionStorage.setItem(key, "1");
            newlyCompleted.push(m);
          }
        } catch {
          // ignore storage access errors
        }
      }
      if (newlyCompleted.length > 0) {
        const totalExp = newlyCompleted.reduce(
          (sum, item) => sum + item.rewardExp,
          0,
        );
        const headline =
          newlyCompleted.length === 1
            ? `'${newlyCompleted[0].title}' 미션 성공!`
            : `오늘의 데이트 미션 ${newlyCompleted.length}건 달성!`;
        setFeedbackMessage({
          type: "success",
          text: `${headline} (+${totalExp} XP)`,
        });
      }
    },
    [],
  );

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

        const missionList = await fetchTodayMissionsApi(authenticatedFetch);
        const [petData, proximityStatus] = await Promise.all([
          fetchMyPetApi(authenticatedFetch),
          fetchMeetStatusApi(authenticatedFetch).catch(() => null),
        ]);
        if (!active) return;
        setPet(petData);
        setTodayIso(getTodaySeoulIso());
        dispatchPetUpdated(petData);
        setMissions(missionList);
        if (proximityStatus) {
          setMeetStatus(proximityStatus);
        }
        announceNewlyCompletedMissions(missionList);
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
  }, [
    isInitializing,
    userId,
    userCoupleId,
    authenticatedFetch,
    refreshProfile,
    announceNewlyCompletedMissions,
  ]);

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
      const missionList = await fetchTodayMissionsApi(authenticatedFetch);
      const petData = await fetchMyPetApi(authenticatedFetch);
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

      const missionList = await fetchTodayMissionsApi(authenticatedFetch);
      const [petData, proximityStatus] = await Promise.all([
        fetchMyPetApi(authenticatedFetch),
        fetchMeetStatusApi(authenticatedFetch).catch(() => null),
      ]);
      setPet(petData);
      dispatchPetUpdated(petData);
      setMissions(missionList);
      if (proximityStatus) {
        setMeetStatus(proximityStatus);
      }

      setFeedbackMessage({
        type: "success",
        text: summary.partnerNickname
          ? `${summary.partnerNickname}님과 커플 연결이 완료되었어요! 이제 공유 일기장과 공유 코스를 함께 이용할 수 있습니다.`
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

  useEffect(() => {
    if (!feedbackMessage) {
      return;
    }
    const timer = window.setTimeout(() => {
      setFeedbackMessage(null);
    }, 4500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [feedbackMessage]);

  const sendOneProximityPing = useCallback(async () => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      setGeoError("현재 브라우저에서 위치 정보(Geolocation)를 지원하지 않습니다.");
      setIsTrackingProximity(false);
      return;
    }

    setIsPingingLocation(true);
    setGeoError(null);
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 10000,
        });
      });

      const status = await sendMeetPingApi(authenticatedFetch, {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      });
      setMeetStatus(status);
      setSecondsUntilNextPing(60);

      const missionList = await fetchTodayMissionsApi(authenticatedFetch).catch(
        () => null,
      );
      if (missionList) {
        setMissions(missionList);
        announceNewlyCompletedMissions(missionList);
        const updatedPet = await fetchMyPetApi(authenticatedFetch).catch(
          () => null,
        );
        if (updatedPet) {
          setPet(updatedPet);
          dispatchPetUpdated(updatedPet);
        }
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 404) {
          setGeoError("아직 만남 확인 기능이 서버에 반영되지 않았어요. 백엔드 서버를 재시작한 뒤 다시 시도해 주세요.");
          setIsTrackingProximity(false);
        } else {
          setGeoError(err.message);
        }
      } else if (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        typeof (err as { code: unknown }).code === "number"
      ) {
        const code = (err as { code: number }).code;
        if (code === 1) {
          setGeoError("위치 권한이 꺼져 있어요. 브라우저에서 위치 접근을 허용해 주세요.");
          setIsTrackingProximity(false);
        } else if (code === 3) {
          setGeoError("위치 확인이 조금 늦어지고 있어요. 잠시 후 다시 확인해 볼게요.");
        } else {
          setGeoError("현재 위치를 찾지 못했어요. 기기의 위치 설정을 확인해 주세요.");
        }
      } else {
        setGeoError("위치를 확인하는 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.");
      }
    } finally {
      setIsPingingLocation(false);
    }
  }, [authenticatedFetch, announceNewlyCompletedMissions]);

  useEffect(() => {
    if (!isTrackingProximity) {
      return;
    }

    const pingInterval = window.setInterval(() => {
      void sendOneProximityPing();
    }, 60_000);

    const statusPollInterval = window.setInterval(() => {
      void fetchMeetStatusApi(authenticatedFetch)
        .then(async (status) => {
          setMeetStatus(status);
          if (status.isProximityVerified) {
            const missionList = await fetchTodayMissionsApi(
              authenticatedFetch,
            ).catch(() => null);
            if (missionList) {
              setMissions(missionList);
              announceNewlyCompletedMissions(missionList);
              const updatedPet = await fetchMyPetApi(authenticatedFetch).catch(
                () => null,
              );
              if (updatedPet) {
                setPet(updatedPet);
                dispatchPetUpdated(updatedPet);
              }
            }
          }
        })
        .catch(() => {});
    }, 5_000);

    const countdownInterval = window.setInterval(() => {
      setSecondsUntilNextPing((prev) => (prev <= 1 ? 60 : prev - 1));
    }, 1_000);

    return () => {
      window.clearInterval(pingInterval);
      window.clearInterval(statusPollInterval);
      window.clearInterval(countdownInterval);
    };
  }, [
    isTrackingProximity,
    sendOneProximityPing,
    authenticatedFetch,
    announceNewlyCompletedMissions,
  ]);

  function handleStartProximityTracking() {
    if (!user) {
      openLoginModal();
      return;
    }
    setIsTrackingProximity(true);
    setSecondsUntilNextPing(60);
    void sendOneProximityPing();
  }

  function handleStopProximityTracking() {
    setIsTrackingProximity(false);
    setSecondsUntilNextPing(60);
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
      setIsTrackingProximity(false);
      const refreshedStatus = await fetchMeetStatusApi(authenticatedFetch).catch(
        () => null,
      );
      if (refreshedStatus) {
        setMeetStatus(refreshedStatus);
      }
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
          icon={<PetStageIcon className="h-full w-full" />}
          iconWrapperClassName="h-32 w-32 sm:h-36 sm:w-36 overflow-hidden rounded-2xl border border-line/80 bg-[#FFF7ED] shadow-xs"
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
    <div className="space-y-4 sm:space-y-6">
      <header className="flex flex-col justify-between gap-2.5 sm:flex-row sm:items-end sm:gap-3">
        <div>
          <div className="hidden items-center gap-2 sm:flex">
            <span className="h-0.5 w-5 bg-primary" />
            <p className="text-xs font-bold tracking-widest text-primary uppercase">
              OUR SPACE
            </p>
          </div>
          <h1 className="text-xl font-black tracking-tight sm:mt-2 sm:text-3xl">
            우리 둘의 스페이스
          </h1>
          <p className="mt-1 hidden text-sm text-muted sm:block">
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
          role="status"
          aria-live="polite"
          className={`fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-sm items-center gap-3 rounded-lg border px-4 py-3 text-xs font-bold shadow-lg backdrop-blur-md transition-all lg:inset-x-auto lg:right-6 lg:bottom-20 ${
            feedbackMessage.type === "success"
              ? "border-primary/35 bg-surface/95 text-foreground"
              : "border-red-300/70 bg-red-50/95 text-red-700 dark:border-red-900/60 dark:bg-red-950/90 dark:text-red-300"
          }`}
        >
          {feedbackMessage.type === "success" && (
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
          )}
          <span className="flex-1 leading-snug">{feedbackMessage.text}</span>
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
        <section className="grid gap-4 sm:gap-6 lg:grid-cols-12">
          {/* Pet Character Card (Bright & warm in Light mode, sleek in Dark mode) */}
          <div className="flex flex-col justify-between rounded-md border border-line bg-surface p-4 text-foreground shadow-xs sm:p-8 lg:col-span-6">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center rounded-xs bg-primary-soft px-3 py-1 text-[11px] font-bold text-primary">
                LEVEL {String(pet?.level ?? 1).padStart(2, "0")} ·{" "}
                {pet?.name ?? stageMeta.stageLabel}
              </span>
              <span className="text-xs font-semibold text-muted">
                다음 진화까지 {remainingExp} XP
              </span>
            </div>

            <div className="my-4 flex flex-col items-center text-center sm:my-6">
              <div className="relative h-36 w-36 overflow-hidden rounded-xl border border-line/80 bg-[#FFF7ED] shadow-xs sm:h-44 sm:w-44">
                <PetStageIcon
                  characterType={pet?.characterType}
                  className="h-full w-full"
                />
              </div>
              <h2 className="mt-4 text-xl font-black text-foreground tracking-tight">
                {stageMeta.quote}
              </h2>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-muted">
                {isAlreadyCheckedInToday
                  ? `오늘(${todayIso}) 데이트 만남 인증을 완료했어요! 아래 미션으로 경험치를 더 선물해 보세요.`
                  : "연인과 가까이 있을 때 함께 켜두면 바로 오늘의 만남을 인증할 수 있어요."}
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

              {/* Friendly Couple Proximity Verification Card */}
              {coupleStatus === "CONNECTED" && !isAlreadyCheckedInToday ? (
                <div className="space-y-3 rounded-md border border-line/80 bg-surface-subtle/55 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-foreground">
                      <Radio
                        className={`h-3.5 w-3.5 ${
                          meetStatus?.isProximityVerified
                            ? "text-emerald-500"
                            : isTrackingProximity
                              ? "animate-pulse text-primary"
                              : "text-primary"
                        }`}
                      />
                      <span>
                        {meetStatus?.isProximityVerified
                          ? "오늘 만남 확인 완료!"
                          : "지금 함께 만나고 있나요?"}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {meetStatus?.distanceMeters !== null &&
                        meetStatus?.distanceMeters !== undefined && (
                          <span
                            className={`rounded-xs px-2 py-0.5 text-[10px] font-bold ${
                              meetStatus.withinRange
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            }`}
                          >
                            약 {Math.round(meetStatus.distanceMeters)}m 거리
                          </span>
                        )}
                      {meetStatus?.isProximityVerified ? (
                        <span className="rounded-xs bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300">
                          인증 준비 완료
                        </span>
                      ) : isTrackingProximity ? (
                        <span className="rounded-xs bg-primary-soft px-2 py-0.5 text-[10px] font-bold text-primary">
                          서로 확인 대기 중
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-muted">
                    {meetStatus?.statusMessage ??
                      "연인과 함께 있을 때 켜두면 가까이 있는지 확인하고 바로 만남을 인증할 수 있어요."}
                  </p>

                  {!meetStatus?.isProximityVerified && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      {isTrackingProximity ? (
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="inline-flex items-center gap-1.5 rounded-sm bg-primary-soft px-3 py-1.5 text-[11px] font-bold text-primary">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            <span>
                              {isPingingLocation
                                ? "가까이 있는지 확인 중..."
                                : `함께 있는 중 · ${secondsUntilNextPing}초 뒤 재확인`}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={handleStopProximityTracking}
                            className="inline-flex items-center gap-1 rounded-sm px-2 py-1 text-[11px] font-semibold text-muted transition-colors hover:text-foreground"
                          >
                            <Square className="h-2.5 w-2.5" />
                            <span>잠시 멈추기</span>
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={handleStartProximityTracking}
                          className="inline-flex items-center gap-1.5 rounded-sm bg-surface-dark px-3.5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90"
                        >
                          <LocateFixed className="h-3.5 w-3.5 text-amber-300" />
                          <span>함께 있어요 켜기</span>
                        </button>
                      )}
                    </div>
                  )}

                  {geoError && (
                    <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                      {geoError}
                    </p>
                  )}

                  <p className="text-[10px] text-muted/85">
                    ※ 현재 위치는 가까운지 확인하는 데만 잠깐 사용되며 어디에도 저장되지 않아요.
                  </p>
                </div>
              ) : coupleStatus !== "CONNECTED" ? (
                <div className="rounded-sm bg-surface-subtle/60 px-3.5 py-2.5 text-xs text-muted">
                  우측 초대 코드로 연인과 연결하면 함께 있는 시간을 확인하고 만남 인증을 받을 수 있어요.
                </div>
              ) : null}

              <button
                type="button"
                disabled={
                  isCheckingIn ||
                  isAlreadyCheckedInToday ||
                  coupleStatus !== "CONNECTED" ||
                  !meetStatus?.isProximityVerified
                }
                onClick={() => void handleCheckInToday()}
                className="flex w-full items-center justify-center gap-2 rounded-sm bg-primary py-3.5 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-muted"
              >
                {isCheckingIn ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isAlreadyCheckedInToday ? (
                  <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                ) : !meetStatus?.isProximityVerified ? (
                  <Lock className="h-4 w-4" />
                ) : null}
                <span>
                  {isAlreadyCheckedInToday
                    ? "오늘의 만남 인증 완료"
                    : coupleStatus !== "CONNECTED"
                      ? "커플 연결 후 이용할 수 있어요"
                      : meetStatus?.isProximityVerified
                        ? "오늘의 만남 인증하고 +20 XP 받기"
                        : "연인과 가까이 있음 확인 후 인증하기"}
                </span>
              </button>
            </div>
          </div>

          {/* Right Stacked Bento Cards */}
          <div className="flex flex-col gap-4 sm:gap-6 lg:col-span-6">
            {/* Couple Status or Invite & Connect Ticket */}
            <article className="rounded-md border border-line bg-surface p-4 shadow-xs sm:p-6">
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
                          ? `${connectedSummary.startedDate}부터 함께 · 공유 일기 및 공유 코스 함께 수정 활성`
                          : "공유 일기장과 공유 코스 함께 수정을 이용할 수 있어요."}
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
            <article className="flex-1 rounded-md border border-line bg-surface p-4 shadow-xs sm:p-6">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-extrabold text-foreground">
                    오늘의 데이트 미션
                  </h3>
                  <p className="mt-0.5 text-[11px] text-muted">
                    함께 보낸 시간이나 데이트 기록이 확인되면 보상을 받을 수 있어요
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
                {missions.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted">
                    연인과 커플 연결 완료 시 오늘의 검증 미션이 배정됩니다.
                  </p>
                ) : (
                  missions.map((mission) => {
                    const isBusy = completingMissionId === mission.missionLogId;
                    const isProximityMission =
                      mission.missionCode === "PROXIMITY_MEET_1MIN" ||
                      mission.missionCode === "PROXIMITY_WALK_3MIN";
                    const shortcutHref =
                      mission.missionCode === "SHARED_COURSE_TODAY"
                        ? "/courses/new?scope=SHARED"
                        : mission.missionCode === "SHARED_DIARY_TODAY" ||
                            mission.missionCode === "SHARED_DIARY_PHOTO_TODAY"
                          ? "/diaries"
                          : null;

                    return (
                      <div
                        key={mission.missionLogId}
                        className={`flex flex-col gap-2.5 px-2 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
                          mission.isCompleted ? "opacity-75" : ""
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          {mission.isCompleted ? (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                          ) : mission.isEligible ? (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                          ) : (
                            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted/50" />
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
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded-xs px-2 py-0.5 text-[10px] font-bold ${
                                  mission.isCompleted
                                    ? "bg-surface-subtle text-muted"
                                    : mission.isEligible
                                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                      : "bg-surface-subtle text-muted"
                                }`}
                              >
                                {mission.progressText}
                              </span>
                              {!mission.isCompleted &&
                                !mission.isEligible &&
                                (isProximityMission && !isTrackingProximity ? (
                                  <button
                                    type="button"
                                    onClick={handleStartProximityTracking}
                                    className="text-[11px] font-bold text-primary hover:underline"
                                  >
                                    {mission.actionHint ?? "1분 근접 확인 켜기"} →
                                  </button>
                                ) : shortcutHref ? (
                                  <Link
                                    href={shortcutHref}
                                    className="text-[11px] font-bold text-primary hover:underline"
                                  >
                                    {mission.actionHint ?? "바로 가기"} →
                                  </Link>
                                ) : null)}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0 self-end sm:self-center">
                          {mission.isCompleted ? (
                            <span className="inline-flex items-center gap-1 rounded-xs bg-emerald-500/15 px-2.5 py-1 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                              <Check className="h-3 w-3" />
                              <span>성공 · +{mission.rewardExp} XP</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={!mission.isEligible || isBusy}
                              onClick={() => void handleCompleteMission(mission)}
                              className={`inline-flex items-center gap-1 rounded-sm px-3 py-1.5 text-[11px] font-extrabold transition-colors ${
                                mission.isEligible
                                  ? "bg-primary text-white shadow-2xs hover:bg-primary-hover"
                                  : "cursor-not-allowed bg-surface-subtle text-muted"
                              }`}
                            >
                              {isBusy && (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              )}
                              <span>
                                {mission.isEligible
                                  ? `달성! +${mission.rewardExp} XP`
                                  : `진행 전 · +${mission.rewardExp} XP`}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </article>
          </div>
        </section>
      )}
    </div>
  );
}
