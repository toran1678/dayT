"use client";

import Image from "next/image";
import Link from "next/link";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  Compass,
  Database,
  Download,
  HeartHandshake,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  Palette,
  Save,
  ShieldCheck,
  Sun,
  Trash2,
  Unlink,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { ProfileAvatarField } from "@/features/auth/ProfileAvatarField";
import { formatDateThemeLabel } from "@/features/courses/course-theme-labels";
import {
  BudgetDirectInput,
  RadiusRangeControl,
  RegionAutocompleteInput,
} from "@/features/courses/CoursePreferenceControls";
import {
  DATE_THEMES,
  DATE_THEME_ICONS,
  DATE_TIME_SLOTS,
  DEFAULT_USER_DATE_PREFERENCES,
  FOOD_CATEGORIES,
  getDatePreferencesServerSnapshot,
  loadDatePreferences,
  saveDatePreferences,
  subscribeDatePreferences,
  type UserDatePreferences,
} from "@/features/courses/date-preferences";
import {
  clearDraftPlaces,
  useDraftPlaces,
} from "@/features/places/draft-course-storage";
import { useTheme, type Theme } from "@/features/theme/ThemeContext";
import {
  disconnectCoupleApi,
  fetchMyCoupleSummaryApi,
} from "@/features/together/together-api";
import { ApiError } from "@/shared/api/client";
import type {
  CoupleSummary,
  UserSummary,
  UserUpdateRequest,
} from "@/shared/api/types";
import { isValidImageSrc } from "@/shared/lib/image-upload";

const emptySubscribe = () => () => {};

type SettingsSectionId =
  | "profile"
  | "appearance"
  | "preferences"
  | "couple"
  | "notifications"
  | "data";

interface SettingsMenuItem {
  id: SettingsSectionId;
  label: string;
  shortLabel: string;
  description: string;
  icon: LucideIcon;
  isPreview?: boolean;
}

interface SettingsMenuGroup {
  title: string;
  items: SettingsMenuItem[];
}

const SETTINGS_GROUPS: SettingsMenuGroup[] = [
  {
    title: "계정 및 화면",
    items: [
      {
        id: "profile",
        label: "내 프로필 설정",
        shortLabel: "프로필",
        description: "닉네임, 프로필 이미지 및 연동 계정",
        icon: UserRound,
      },
      {
        id: "appearance",
        label: "화면 · 테마 설정",
        shortLabel: "화면 · 테마",
        description: "화이트·다크 모드 및 인터페이스 표시",
        icon: Palette,
      },
    ],
  },
  {
    title: "서비스 환경설정",
    items: [
      {
        id: "preferences",
        label: "데이트 기본 취향",
        shortLabel: "기본 취향",
        description: "기본 지역, 반경, 테마·식사, 예산 및 시간대",
        icon: Compass,
      },
      {
        id: "couple",
        label: "커플 · 공개 범위",
        shortLabel: "커플 · 공개",
        description: "커플 연결 해제, 30일 보관 및 공유 설정",
        icon: HeartHandshake,
      },
      {
        id: "notifications",
        label: "알림 · 리마인더",
        shortLabel: "알림",
        description: "데이트 일정, 공동편집 및 축제 소식",
        icon: Bell,
        isPreview: true,
      },
      {
        id: "data",
        label: "데이터 · 관리",
        shortLabel: "데이터",
        description: "임시 코스 초안 정리 및 세션 관리",
        icon: Database,
      },
    ],
  },
];

const ALL_MENU_ITEMS: SettingsMenuItem[] = SETTINGS_GROUPS.flatMap(
  (group) => group.items,
);

interface ThemeOptionItem {
  id: Theme;
  label: string;
  shortLabel: string;
  description: string;
  icon: LucideIcon;
}

const THEME_OPTIONS: ThemeOptionItem[] = [
  {
    id: "light",
    label: "화이트 모드",
    shortLabel: "화이트",
    description: "따뜻하고 정갈한 크림 화이트 캔버스",
    icon: Sun,
  },
  {
    id: "dark",
    label: "다크 모드",
    shortLabel: "다크",
    description: "눈의 피로를 줄여주는 차콜 다크 캔버스",
    icon: Moon,
  },
  {
    id: "system",
    label: "시스템 설정",
    shortLabel: "시스템",
    description: "기기의 OS 화면 모드에 자동 맞춤",
    icon: Monitor,
  },
];

function ThemePreviewSwatch({ mode }: { mode: Theme }) {
  if (mode === "light") {
    return (
      <div
        aria-hidden="true"
        className="flex h-9 w-12 shrink-0 flex-col justify-between overflow-hidden rounded-sm border border-[#e4e4e7] bg-[#fafafa] p-1.5"
      >
        <div className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-[#df5435]" />
          <span className="h-1 w-4 rounded-full bg-[#18181b]/20" />
        </div>
        <div className="h-3 w-full rounded-xs border border-[#e4e4e7] bg-[#ffffff]" />
      </div>
    );
  }

  if (mode === "dark") {
    return (
      <div
        aria-hidden="true"
        className="flex h-9 w-12 shrink-0 flex-col justify-between overflow-hidden rounded-sm border border-[#27272a] bg-[#0f0f11] p-1.5"
      >
        <div className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-[#e65d3e]" />
          <span className="h-1 w-4 rounded-full bg-[#f4f4f5]/30" />
        </div>
        <div className="h-3 w-full rounded-xs border border-[#27272a] bg-[#18181b]" />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="grid h-9 w-12 shrink-0 grid-cols-2 overflow-hidden rounded-sm border border-line"
    >
      <div className="flex flex-col justify-between bg-[#fafafa] p-1">
        <span className="h-1.5 w-1.5 rounded-full bg-[#df5435]" />
        <div className="h-3 rounded-xs border border-[#e4e4e7] bg-[#ffffff]" />
      </div>
      <div className="flex flex-col justify-between bg-[#0f0f11] p-1">
        <span className="h-1.5 w-1.5 rounded-full bg-[#e65d3e]" />
        <div className="h-3 rounded-xs border border-[#27272a] bg-[#18181b]" />
      </div>
    </div>
  );
}

interface SettingToggleRowProps {
  title: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
  badgeText?: string;
}

function SettingToggleRow({
  title,
  description,
  checked,
  onToggle,
  badgeText,
}: SettingToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line/70 py-3.5 last:border-b-0">
      <div className="min-w-0 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-foreground sm:text-sm">
            {title}
          </span>
          {badgeText && (
            <span className="rounded-xs bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold text-muted">
              {badgeText}
            </span>
          )}
        </div>
        <p className="text-xs leading-relaxed text-muted">{description}</p>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={onToggle}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-200 ${
          checked
            ? "border-primary bg-primary"
            : "border-line bg-surface-subtle"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform duration-200 ${
            checked ? "translate-x-5.5" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}

function PreviewNoticeBanner({ text }: { text: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-l-2 border-primary bg-surface-subtle/65 px-3.5 py-2.5 text-xs text-muted">
      <span>{text}</span>
      <span className="shrink-0 rounded-xs bg-primary-soft px-2 py-0.5 text-[10px] font-bold text-primary">
        향후 연동 예정
      </span>
    </div>
  );
}

function SectionCard({
  title,
  description,
  rightNode,
  children,
}: {
  title: string;
  description: string;
  rightNode?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-md border border-line bg-surface p-5 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line/70 pb-4">
        <div>
          <h2 className="text-base font-black tracking-tight text-foreground">
            {title}
          </h2>
          <p className="mt-0.5 text-xs text-muted">{description}</p>
        </div>
        {rightNode}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

interface ProfileEditFormProps {
  user: UserSummary;
  updateProfile: (payload: UserUpdateRequest) => Promise<UserSummary>;
  logout: () => Promise<void>;
}

function ProfileEditForm({ user, updateProfile, logout }: ProfileEditFormProps) {
  const [nickname, setNickname] = useState(user.nickname);
  const [profileImageUrl, setProfileImageUrl] = useState(
    user.profileImageUrl ?? "",
  );
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const trimmedAvatarUrl = profileImageUrl.trim();
  const canShowAvatarImage =
    Boolean(trimmedAvatarUrl) &&
    isValidImageSrc(trimmedAvatarUrl) &&
    failedImageUrl !== trimmedAvatarUrl;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmedNickname = nickname.trim();
    if (!trimmedNickname) return;

    setErrorMessage(null);
    setSavedNotice(false);
    setIsSaving(true);

    try {
      await updateProfile({
        nickname: trimmedNickname,
        profileImageUrl: trimmedAvatarUrl || null,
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

  async function handleLogoutClick() {
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Account Summary Strip */}
      <div className="flex flex-wrap items-center gap-4 rounded-sm border border-line bg-surface-subtle/60 p-4">
        <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-line bg-primary-soft text-primary">
          {canShowAvatarImage ? (
            <Image
              src={trimmedAvatarUrl}
              alt={`${nickname.trim() || user.nickname} 프로필`}
              fill
              unoptimized
              referrerPolicy="no-referrer"
              onError={() => setFailedImageUrl(trimmedAvatarUrl)}
              className="object-cover"
            />
          ) : (
            <span className="text-lg font-black">
              {(nickname.trim() || user.nickname).slice(0, 1) || (
                <UserRound className="h-6 w-6" />
              )}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-base font-black text-foreground">
              {nickname.trim() || user.nickname}
            </h3>
            <span className="rounded-xs border border-line bg-surface px-2.5 py-0.5 text-[10px] font-extrabold text-muted">
              {user.oauthProvider}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span className="truncate">{user.email ?? "이메일 미등록"}</span>
            <span className="inline-flex items-center gap-1 font-semibold text-foreground/80">
              {user.coupleId ? (
                <>
                  <HeartHandshake className="h-3.5 w-3.5 text-primary" />
                  <span>커플 #{user.coupleId} 연결됨</span>
                </>
              ) : (
                <>
                  <UserRound className="h-3.5 w-3.5 text-muted" />
                  <span>솔로 모드</span>
                </>
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Edit Profile Form */}
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="settings-profile-nickname"
              className="block text-xs font-bold text-foreground"
            >
              닉네임
            </label>
            <span className="text-[11px] font-medium text-muted">
              {nickname.length}/50
            </span>
          </div>
          <input
            id="settings-profile-nickname"
            type="text"
            required
            maxLength={50}
            value={nickname}
            onChange={(e) => {
              setNickname(e.target.value);
              setSavedNotice(false);
            }}
            placeholder="표시할 닉네임을 입력하세요"
            className="mt-1.5 w-full rounded-sm border border-line bg-background px-3.5 py-2.5 text-sm font-semibold text-foreground outline-none transition-colors focus:border-primary"
          />
        </div>

        <ProfileAvatarField
          inputId="settings-profile-image-file"
          value={profileImageUrl}
          onChange={(nextValue) => {
            setProfileImageUrl(nextValue);
            setFailedImageUrl(null);
            setSavedNotice(false);
          }}
          onError={setErrorMessage}
        />

        {errorMessage && (
          <p className="rounded-sm border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-600 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400">
            {errorMessage}
          </p>
        )}

        {savedNotice && (
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-primary">
            <Check className="h-3.5 w-3.5" />
            <span>프로필 변경사항이 저장되었습니다.</span>
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-4">
          <button
            type="button"
            disabled={isLoggingOut || isSaving}
            onClick={() => void handleLogoutClick()}
            className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-background px-4 py-2.5 text-xs font-bold text-muted transition-colors hover:border-red-300 hover:text-red-600 disabled:opacity-50 dark:hover:border-red-800/70 dark:hover:text-red-400"
          >
            {isLoggingOut ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <LogOut className="h-3.5 w-3.5" />
            )}
            <span>로그아웃</span>
          </button>

          <button
            type="submit"
            disabled={isSaving || isLoggingOut || !nickname.trim()}
            className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-5 py-2.5 text-xs font-extrabold text-white shadow-2xs transition-colors hover:bg-primary-hover disabled:opacity-50"
          >
            {isSaving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>변경사항 저장</span>
          </button>
        </div>
      </form>
    </div>
  );
}

interface DatePreferencesEditorProps {
  initialPrefs: UserDatePreferences;
}

function DatePreferencesEditor({ initialPrefs }: DatePreferencesEditorProps) {
  const [draft, setDraft] = useState<UserDatePreferences>(initialPrefs);
  const [savedNotice, setSavedNotice] = useState(false);

  function handleSave() {
    saveDatePreferences(draft);
    setSavedNotice(true);
  }

  function handleResetDefaults() {
    setDraft(DEFAULT_USER_DATE_PREFERENCES);
    saveDatePreferences(DEFAULT_USER_DATE_PREFERENCES);
    setSavedNotice(true);
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <span className="block text-xs font-extrabold text-foreground">
          기본 출발 지역 · 지하철역
        </span>
        <RegionAutocompleteInput
          value={draft.regionKeyword}
          onChangeValue={(val) => {
            setDraft((prev) => ({
              ...prev,
              regionKeyword: val,
              regionCoords: null,
            }));
            setSavedNotice(false);
          }}
          onSelectRegion={(opt) => {
            setDraft((prev) => ({
              ...prev,
              regionKeyword: opt.fullName,
              regionCoords:
                opt.latitude != null && opt.longitude != null
                  ? { lat: opt.latitude, lng: opt.longitude }
                  : null,
              radiusKm:
                typeof opt.recommendedRadiusMeters === "number"
                  ? Math.min(
                      10,
                      Math.max(
                        0.5,
                        Math.round((opt.recommendedRadiusMeters / 1000) * 2) / 2,
                      ),
                    )
                  : prev.radiusKm,
            }));
            setSavedNotice(false);
          }}
          onClear={() => {
            setDraft((prev) => ({
              ...prev,
              regionKeyword: "",
              regionCoords: null,
            }));
            setSavedNotice(false);
          }}
          placeholder="자주 만나는 지역이나 지하철역 검색 (비워둘 수 있음)"
        />
        <p className="text-[11px] text-muted">
          자동완성에서 지역·역을 선택하면 좌표와 적정 탐색 반경까지 함께 기본값으로 저장됩니다.
        </p>
      </div>

      <div className="border-t border-line/70 pt-5">
        <RadiusRangeControl
          id="settings-radius-slider"
          label="기본 탐색 반경"
          radiusKm={draft.radiusKm}
          onChange={(nextKm) => {
            setDraft((prev) => ({ ...prev, radiusKm: nextKm }));
            setSavedNotice(false);
          }}
        />
      </div>

      <div className="space-y-2 border-t border-line/70 pt-5">
        <span className="block text-xs font-extrabold text-foreground">
          기본 데이트 테마 (복수 선택)
        </span>
        <div className="flex flex-wrap gap-1.5">
          {DATE_THEMES.map((theme) => {
            const active = draft.themes.includes(theme);
            const ThemeIcon = DATE_THEME_ICONS[theme];
            return (
              <button
                key={theme}
                type="button"
                onClick={() => {
                  setDraft((prev) => ({
                    ...prev,
                    themes: prev.themes.includes(theme)
                      ? prev.themes.filter((t) => t !== theme)
                      : [...prev.themes, theme],
                  }));
                  setSavedNotice(false);
                }}
                className={`inline-flex items-center gap-1.5 rounded-sm border border-solid px-3 py-1.5 text-xs font-bold transition-colors ${
                  active
                    ? "border-primary bg-primary text-white"
                    : "border-line bg-background text-muted hover:border-foreground/30 hover:text-foreground"
                }`}
              >
                <ThemeIcon className="h-3.5 w-3.5 shrink-0" />
                <span>{formatDateThemeLabel(theme)}</span>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-muted">
          설정한 테마는 AI 맞춤 데이트 코스 설계 창을 열 때 기본 선택 상태로 적용됩니다.
        </p>
      </div>

      <div className="space-y-2 border-t border-line/70 pt-5">
        <span className="block text-xs font-extrabold text-foreground">
          선호하는 식사 메뉴 (선택)
        </span>
        <div className="flex flex-wrap gap-1.5">
          {FOOD_CATEGORIES.map((food) => {
            const active = draft.foodCategories.includes(food);
            return (
              <button
                key={food}
                type="button"
                onClick={() => {
                  setDraft((prev) => ({
                    ...prev,
                    foodCategories: prev.foodCategories.includes(food)
                      ? prev.foodCategories.filter((f) => f !== food)
                      : [...prev.foodCategories, food],
                  }));
                  setSavedNotice(false);
                }}
                className={`rounded-sm px-3 py-1 text-xs font-bold transition-colors ${
                  active
                    ? "border border-surface-dark bg-surface-dark text-white"
                    : "border border-line bg-background text-muted hover:text-foreground"
                }`}
              >
                {food}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-muted">
          AI 맞춤 코스 설계에서 &apos;음식점&apos; 또는 &apos;어디든&apos; 테마를 선택할 때 이 식사 메뉴가 자동으로 선택됩니다.
        </p>
      </div>

      <div className="border-t border-line/70 pt-5">
        <BudgetDirectInput
          id="settings-budget-input"
          label="기본 1인 하루 총 예산"
          budget={draft.budgetPerPerson}
          onChange={(nextBudget) => {
            setDraft((prev) => ({ ...prev, budgetPerPerson: nextBudget }));
            setSavedNotice(false);
          }}
        />
      </div>

      <div className="space-y-2 border-t border-line/70 pt-5">
        <span className="block text-xs font-extrabold text-foreground">
          선호 코스 시간대
        </span>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {DATE_TIME_SLOTS.map((slot) => {
            const active = draft.timeSlot === slot.code;
            return (
              <button
                key={slot.code}
                type="button"
                onClick={() => {
                  setDraft((prev) => ({ ...prev, timeSlot: slot.code }));
                  setSavedNotice(false);
                }}
                className={`rounded-sm px-3 py-2.5 text-xs font-bold transition-colors ${
                  active
                    ? "bg-primary-soft text-primary ring-1 ring-primary/35"
                    : "bg-surface-subtle/70 text-muted hover:bg-line/50 hover:text-foreground"
                }`}
              >
                {slot.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-4">
        <div className="flex items-center gap-3">
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary">
              <Check className="h-3.5 w-3.5" />
              <span>저장되었습니다. AI 맞춤 코스 설계 시 자동으로 반영됩니다.</span>
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="rounded-sm border border-line bg-surface px-3.5 py-2 text-xs font-bold text-muted transition-colors hover:text-foreground"
          >
            기본값 초기화
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-4 py-2 text-xs font-extrabold text-white transition-colors hover:bg-primary-hover"
          >
            <Save className="h-3.5 w-3.5" />
            <span>취향 설정 저장</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function SettingsClientView() {
  const {
    user,
    isInitializing,
    updateProfile,
    refreshProfile,
    logout,
    openLoginModal,
    authenticatedFetch,
  } = useAuth();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const draftPlaces = useDraftPlaces();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [activeSection, setActiveSection] =
    useState<SettingsSectionId>("profile");

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("section");
    if (
      param === "profile" ||
      param === "appearance" ||
      param === "preferences" ||
      param === "couple" ||
      param === "notifications" ||
      param === "data"
    ) {
      queueMicrotask(() => setActiveSection(param));
    }
  }, []);

  const [coupleSummary, setCoupleSummary] = useState<CoupleSummary | null>(null);
  const [coupleLoadFailed, setCoupleLoadFailed] = useState(false);
  const [isLoadingCouple, setIsLoadingCouple] = useState(false);
  const [isConfirmingDisconnect, setIsConfirmingDisconnect] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [coupleActionNotice, setCoupleActionNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (isInitializing || !user) return;
    let active = true;
    queueMicrotask(() => {
      if (active) setIsLoadingCouple(true);
    });
    void fetchMyCoupleSummaryApi(authenticatedFetch)
      .then((summary) => {
        if (active) {
          setCoupleSummary(summary);
          setCoupleLoadFailed(false);
        }
      })
      .catch(() => {
        if (active) setCoupleLoadFailed(true);
      })
      .finally(() => {
        if (active) setIsLoadingCouple(false);
      });
    return () => {
      active = false;
    };
  }, [isInitializing, user, authenticatedFetch]);

  async function handleDisconnectCouple() {
    setIsDisconnecting(true);
    setCoupleActionNotice(null);
    try {
      const updated = await disconnectCoupleApi(authenticatedFetch);
      setCoupleSummary(updated);
      setIsConfirmingDisconnect(false);
      await refreshProfile();
      setCoupleActionNotice({
        type: "success",
        text: "커플 연결이 해제되었습니다. 함께 작성한 공유 일기는 30일간 보관된 후 영구 삭제되며, 그전에 다시 연결하면 그대로 복구됩니다.",
      });
    } catch (err) {
      setCoupleActionNotice({
        type: "error",
        text:
          err instanceof ApiError
            ? err.message
            : "커플 연결 해제 중 오류가 발생했습니다.",
      });
    } finally {
      setIsDisconnecting(false);
    }
  }

  const savedDatePrefs = useSyncExternalStore(
    subscribeDatePreferences,
    loadDatePreferences,
    getDatePreferencesServerSnapshot,
  );

  // Appearance dummy sub-options
  const [autoNightMap, setAutoNightMap] = useState(true);
  const [distanceUnit, setDistanceUnit] = useState<"walk" | "meter">("walk");
  const [compactTimeline, setCompactTimeline] = useState(false);

  // Couple & privacy dummy state
  const [autoShareCouple, setAutoShareCouple] = useState(true);
  const [showCostOnShareLink, setShowCostOnShareLink] = useState(true);
  const [showHeaderPetBadge, setShowHeaderPetBadge] = useState(true);
  const [diaryVisibility, setDiaryVisibility] = useState<"couple" | "private">(
    "couple",
  );

  // Notification dummy state
  const [notifyDateReminder, setNotifyDateReminder] = useState(true);
  const [notifyPartnerCollab, setNotifyPartnerCollab] = useState(true);
  const [notifyPetMission, setNotifyPetMission] = useState(true);
  const [notifyFestivalNews, setNotifyFestivalNews] = useState(false);

  // Data management feedback state
  const [draftClearedNotice, setDraftClearedNotice] = useState(false);
  const [exportPreviewNotice, setExportPreviewNotice] = useState(false);

  function handleClearDrafts() {
    clearDraftPlaces();
    setDraftClearedNotice(true);
  }

  return (
    <div className="space-y-6">
      {/* Editorial Header */}
      <header>
        <div className="flex items-center gap-2 text-xs font-bold tracking-widest text-primary uppercase">
          <span className="h-0.5 w-5 bg-primary" />
          <span>PREFERENCES & ACCOUNT</span>
        </div>
        <h1 className="mt-2 text-2xl leading-snug font-black tracking-tight text-foreground sm:text-3xl">
          개인 설정
        </h1>
        <p className="mt-1 text-xs font-medium text-muted sm:text-sm">
          계정 프로필, 화면 테마 및 데이트 기본 환경설정을 한곳에서 관리하세요.
        </p>
      </header>

      {/* Mobile 2-Column Bento Category Selector (< lg) */}
      <nav
        aria-label="설정 카테고리 메뉴"
        className="rounded-md border border-line bg-surface p-3 shadow-xs lg:hidden"
      >
        <div className="grid grid-cols-2 gap-2">
          {ALL_MENU_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`relative flex items-center gap-2.5 rounded-sm border p-3 text-left transition-all ${
                  isActive
                    ? "border-primary bg-primary-soft/60 text-foreground shadow-2xs"
                    : "border-line bg-surface-subtle/45 text-muted hover:border-foreground/30 hover:text-foreground"
                }`}
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border transition-colors ${
                    isActive
                      ? "border-primary/25 bg-surface text-primary"
                      : "border-line/70 bg-surface text-muted"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-extrabold text-foreground sm:text-sm">
                      {item.shortLabel}
                    </span>
                    {isActive && (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-muted">
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </nav>

      {/* 12-Column Responsive Settings Workspace */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Left Sidebar Navigation & Quick Theme Switcher */}
        <aside className="space-y-4 lg:col-span-4 xl:col-span-3">
          {/* Account Mini Card */}
          <div className="rounded-md border border-line bg-surface p-4 shadow-xs">
            {isInitializing ? (
              <div className="flex items-center gap-3 py-1">
                <div className="flex h-10 w-10 items-center justify-center rounded-sm bg-surface-subtle">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-bold text-foreground">
                    계정 확인 중...
                  </p>
                  <p className="text-[11px] text-muted">잠시만 기다려 주세요</p>
                </div>
              </div>
            ) : user ? (
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm bg-primary-soft text-sm font-black text-primary">
                  {user.nickname.slice(0, 1)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-black text-foreground">
                      {user.nickname}
                    </p>
                    <span className="rounded-xs bg-surface-subtle px-1.5 py-0.5 text-[9px] font-bold text-muted">
                      {user.oauthProvider}
                    </span>
                  </div>
                  <p className="truncate text-[11px] text-muted">
                    {user.email ?? "이메일 미등록"}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-surface-subtle text-muted">
                    <UserRound className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-black text-foreground">
                      게스트 모드
                    </p>
                    <p className="truncate text-[11px] text-muted">
                      테마 설정은 즉시 적용됩니다
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={openLoginModal}
                  className="shrink-0 rounded-sm bg-primary px-3 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-primary-hover"
                >
                  로그인
                </button>
              </div>
            )}
          </div>

          {/* Desktop Grouped Vertical Navigation */}
          <nav
            aria-label="설정 섹션"
            className="hidden space-y-4 rounded-md border border-line bg-surface p-3 shadow-xs lg:block"
          >
            {SETTINGS_GROUPS.map((group) => (
              <div key={group.title} className="space-y-1">
                <p className="px-2.5 pb-1 text-[10px] font-extrabold tracking-wider text-muted uppercase">
                  {group.title}
                </p>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveSection(item.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-sm px-3 py-2.5 text-left transition-colors ${
                        isActive
                          ? "bg-primary-soft/75 text-foreground"
                          : "text-muted hover:bg-surface-subtle hover:text-foreground"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            isActive ? "text-primary" : "text-muted"
                          }`}
                        />
                        <span
                          className={`truncate text-xs ${
                            isActive ? "font-extrabold" : "font-semibold"
                          }`}
                        >
                          {item.label}
                        </span>
                      </span>
                      {item.isPreview && (
                        <span className="shrink-0 rounded-xs border border-line bg-surface px-1.5 py-0.5 text-[9px] font-bold text-muted">
                          준비중
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Quick Theme Switcher (Always Accessible Across Sections) */}
          <div className="rounded-md border border-line bg-surface p-3.5 shadow-xs">
            <div className="flex items-center justify-between px-0.5 pb-2.5">
              <span className="text-[11px] font-extrabold text-foreground">
                빠른 화면 모드
              </span>
              {mounted && (
                <span className="text-[10px] font-semibold text-primary">
                  {resolvedTheme === "dark" ? "다크 적용" : "화이트 적용"}
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-sm border border-line bg-surface-subtle p-1">
              {THEME_OPTIONS.map((option) => {
                const Icon = option.icon;
                const isSelected = mounted && theme === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setTheme(option.id)}
                    aria-pressed={isSelected}
                    className={`flex items-center justify-center gap-1.5 rounded-xs py-2 text-xs font-bold transition-all ${
                      isSelected
                        ? "bg-surface text-foreground shadow-2xs border border-line/70"
                        : "text-muted hover:text-foreground"
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 ${
                        isSelected ? "text-primary" : "text-muted"
                      }`}
                    />
                    <span>{option.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Right Detail Panel */}
        <div className="space-y-5 lg:col-span-8 xl:col-span-9">
          {activeSection === "profile" && (
            <>
              <SectionCard
                title="내 프로필 설정"
                description="코스·커플 스페이스·일기장에 표시되는 내 계정 정보를 관리합니다."
              >
                {isInitializing ? (
                  <div className="flex min-h-52 flex-col items-center justify-center rounded-sm border border-line/70 bg-surface-subtle/40 p-8">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                    <p className="mt-2.5 text-xs font-bold text-muted">
                      프로필 정보를 불러오고 있어요...
                    </p>
                  </div>
                ) : !user ? (
                  <div className="rounded-sm border border-line bg-surface-subtle/50 p-8 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-sm border border-line bg-surface text-primary shadow-2xs">
                      <UserRound className="h-5 w-5" />
                    </div>
                    <h3 className="mt-3.5 text-sm font-black text-foreground">
                      로그인 후 내 프로필을 설정할 수 있어요
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      소셜 로그인으로 내 데이트 코스를 보관하고 닉네임과 프로필 이미지를 자유롭게 관리해 보세요.
                    </p>
                    <button
                      type="button"
                      onClick={openLoginModal}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-sm bg-primary px-5 py-2.5 text-xs font-extrabold text-white shadow-2xs transition-colors hover:bg-primary-hover"
                    >
                      <UserRound className="h-3.5 w-3.5" />
                      <span>소셜 로그인으로 시작하기</span>
                    </button>
                  </div>
                ) : (
                  <ProfileEditForm
                    key={user.id}
                    user={user}
                    updateProfile={updateProfile}
                    logout={logout}
                  />
                )}
              </SectionCard>

              {/* Connected Account & Security Preview */}
              <SectionCard
                title="연동된 소셜 계정 및 보안"
                description="계정 인증 제공자와 현재 세션 상태를 확인합니다."
                rightNode={
                  <span className="inline-flex items-center gap-1 rounded-xs bg-surface-subtle px-2.5 py-1 text-[10px] font-bold text-muted">
                    <ShieldCheck className="h-3 w-3 text-primary" />
                    <span>보안 상태 정상</span>
                  </span>
                }
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-sm bg-surface-subtle/60 p-4">
                    <p className="text-[11px] font-bold text-muted">
                      연동된 OAuth 인증
                    </p>
                    <p className="mt-1 text-sm font-black text-foreground">
                      {user ? `${user.oauthProvider} 계정 연동됨` : "미연동 (게스트)"}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {user
                        ? "안전한 토큰 기반 자동 갱신 세션이 활성화되어 있습니다."
                        : "카카오 또는 구글 계정으로 3초 만에 연동할 수 있습니다."}
                    </p>
                  </div>
                  <div className="rounded-sm bg-surface-subtle/60 p-4">
                    <p className="text-[11px] font-bold text-muted">
                      최근 접속 환경
                    </p>
                    <p className="mt-1 text-sm font-black text-foreground">
                      웹 브라우저 · 서울, KR
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      다기기 로그인 기록 및 세션 관리는 향후 업데이트에서 확장됩니다.
                    </p>
                  </div>
                </div>
              </SectionCard>
            </>
          )}

          {activeSection === "appearance" && (
            <>
              <SectionCard
                title="화면 스타일"
                description="시간대와 주변 환경에 맞춰 눈이 편안한 테마를 선택하세요."
                rightNode={
                  mounted ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-xs bg-surface-subtle px-2.5 py-1 text-[11px] font-bold text-foreground">
                      {resolvedTheme === "dark" ? (
                        <>
                          <Moon className="h-3 w-3 text-primary" />
                          <span>다크 모드 적용 중</span>
                        </>
                      ) : (
                        <>
                          <Sun className="h-3 w-3 text-primary" />
                          <span>화이트 모드 적용 중</span>
                        </>
                      )}
                    </span>
                  ) : null
                }
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {THEME_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const isSelected = mounted && theme === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setTheme(option.id)}
                        aria-pressed={isSelected}
                        className={`flex flex-col justify-between gap-3 rounded-sm border p-4 text-left transition-all ${
                          isSelected
                            ? "border-primary bg-primary-soft/50 shadow-2xs"
                            : "border-line bg-surface-subtle/45 hover:border-foreground/30"
                        }`}
                      >
                        <div className="flex w-full items-start justify-between gap-2">
                          <ThemePreviewSwatch mode={option.id} />
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                              isSelected
                                ? "border-primary bg-primary text-white"
                                : "border-line bg-surface text-transparent"
                            }`}
                          >
                            <Check className="h-3 w-3 stroke-[2.5]" />
                          </span>
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <Icon
                              className={`h-3.5 w-3.5 shrink-0 ${
                                isSelected ? "text-primary" : "text-muted"
                              }`}
                            />
                            <span className="text-xs font-extrabold text-foreground">
                              {option.label}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] leading-relaxed text-muted">
                            {option.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </SectionCard>

              <SectionCard
                title="지도 및 인터페이스 표시 옵션"
                description="탐색 지도와 타임라인에 표시되는 세부 스타일을 조정합니다."
              >
                <div className="space-y-3">
                  <PreviewNoticeBanner text="아래 인터페이스 세부 표시 옵션은 현재 미리보기 UI로 제공되며, 향후 계정 설정 저장과 연동됩니다." />

                  <SettingToggleRow
                    title="다크 모드 시 지도 야경 테마 자동 연동"
                    description="화면을 다크 모드로 전환하면 코스 지도를 미드나잇 야경 스타일로 맞춥니다."
                    checked={autoNightMap}
                    onToggle={() => setAutoNightMap((prev) => !prev)}
                  />

                  <SettingToggleRow
                    title="컴팩트 타임라인 카드 뷰"
                    description="코스 메이커와 보관함 카드의 여백을 줄여 한 화면에 더 많은 경유지를 표시합니다."
                    checked={compactTimeline}
                    onToggle={() => setCompactTimeline((prev) => !prev)}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-3.5">
                    <div>
                      <p className="text-xs font-bold text-foreground sm:text-sm">
                        경유지 간 이동 거리 표시 단위
                      </p>
                      <p className="text-xs text-muted">
                        동선 타임라인에 우선 표시할 이동 기준을 고릅니다.
                      </p>
                    </div>
                    <div className="inline-flex rounded-sm bg-surface-subtle p-1">
                      <button
                        type="button"
                        onClick={() => setDistanceUnit("walk")}
                        className={`rounded-xs px-3 py-1 text-xs font-bold transition-colors ${
                          distanceUnit === "walk"
                            ? "bg-primary text-white"
                            : "text-muted hover:text-foreground"
                        }`}
                      >
                        도보 시간 우선 (분)
                      </button>
                      <button
                        type="button"
                        onClick={() => setDistanceUnit("meter")}
                        className={`rounded-xs px-3 py-1 text-xs font-bold transition-colors ${
                          distanceUnit === "meter"
                            ? "bg-primary text-white"
                            : "text-muted hover:text-foreground"
                        }`}
                      >
                        거리 우선 (m·km)
                      </button>
                    </div>
                  </div>
                </div>
              </SectionCard>
            </>
          )}

          {activeSection === "preferences" && (
            <SectionCard
              title="데이트 기본 취향"
              description="설정한 취향은 AI 맞춤 데이트 코스 설계 시 기본값으로 자동 반영됩니다."
            >
              <DatePreferencesEditor
                key={mounted ? "hydrated" : "ssr"}
                initialPrefs={savedDatePrefs}
              />
            </SectionCard>
          )}

          {activeSection === "couple" && (
            <div className="space-y-6">
              <SectionCard
                title="커플 연결 관리"
                description="연결된 연인 상태를 확인하거나 연결을 해제할 수 있습니다."
              >
                {!user ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm bg-surface-subtle/60 p-4 text-xs">
                    <span className="font-semibold text-muted">
                      로그인 후 커플 연결 상태를 확인하고 관리할 수 있습니다.
                    </span>
                    <button
                      type="button"
                      onClick={openLoginModal}
                      className="rounded-sm bg-primary px-4 py-2 font-extrabold text-white"
                    >
                      로그인하기
                    </button>
                  </div>
                ) : isLoadingCouple ? (
                  <div className="flex items-center gap-2 py-4 text-xs font-semibold text-muted">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    <span>커플 연결 정보를 불러오고 있어요...</span>
                  </div>
                ) : coupleLoadFailed && user.coupleId ? (
                  <div className="rounded-sm border border-red-200 bg-red-50/70 p-4 text-xs font-semibold text-red-600 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400">
                    커플 연결 정보(커플 #{user.coupleId})를 불러오지 못했습니다. 백엔드 서버가 최신 버전으로 실행 중인지 확인해 주세요.
                  </div>
                ) : coupleSummary?.status === "CONNECTED" ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-line bg-surface-subtle/60 p-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-black text-white">
                          {(coupleSummary.partnerNickname ?? "연").slice(0, 1)}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-black text-foreground">
                              {coupleSummary.partnerNickname
                                ? `${coupleSummary.partnerNickname}님과 연결됨`
                                : "커플 연결 중"}
                            </p>
                            <span className="rounded-xs bg-primary-soft px-2 py-0.5 text-[10px] font-extrabold text-primary">
                              CONNECTED
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-muted">
                            {coupleSummary.startedDate
                              ? `함께 시작한 날: ${coupleSummary.startedDate}`
                              : "공유 일기장 및 코스 공동 편집이 활성화되어 있습니다."}
                          </p>
                        </div>
                      </div>

                      {!isConfirmingDisconnect && (
                        <button
                          type="button"
                          onClick={() => {
                            setCoupleActionNotice(null);
                            setIsConfirmingDisconnect(true);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-sm border border-red-300/70 bg-background px-3.5 py-2 text-xs font-bold text-red-600 transition-colors hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/30"
                        >
                          <Unlink className="h-3.5 w-3.5" />
                          <span>커플 연결 해제</span>
                        </button>
                      )}
                    </div>

                    {isConfirmingDisconnect && (
                      <div className="space-y-3 rounded-sm border border-red-300/70 bg-red-50/70 p-4 dark:border-red-900/60 dark:bg-red-950/25">
                        <div className="flex items-start gap-2.5">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                          <div className="space-y-1 text-xs leading-relaxed">
                            <p className="font-extrabold text-red-700 dark:text-red-300">
                              정말 커플 연결을 해제하시겠어요?
                            </p>
                            <p className="text-red-700/85 dark:text-red-300/85">
                              연결을 해제하면 커플 스페이스 및 공유 코스 협업이 중단되며, 함께 작성한 <strong>공유 일기는 30일 후 영구 삭제</strong>됩니다. 30일 이내에 같은 상대와 다시 연결하면 삭제되지 않고 복구되며, <strong>개인 일기는 그대로 유지</strong>됩니다.
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={isDisconnecting}
                            onClick={() => setIsConfirmingDisconnect(false)}
                            className="rounded-sm border border-line bg-surface px-3.5 py-1.5 text-xs font-bold text-foreground hover:bg-surface-subtle"
                          >
                            유지하기
                          </button>
                          <button
                            type="button"
                            disabled={isDisconnecting}
                            onClick={() => void handleDisconnectCouple()}
                            className="inline-flex items-center gap-1.5 rounded-sm bg-red-600 px-4 py-1.5 text-xs font-extrabold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
                          >
                            {isDisconnecting && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            )}
                            <span>연결 해제 확정</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm bg-surface-subtle/60 p-4">
                      <div>
                        <p className="text-sm font-extrabold text-foreground">
                          현재 연결된 연인이 없습니다
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          우리 둘의 스페이스에서 초대 코드를 공유해 연인과 연결할 수 있습니다.
                        </p>
                      </div>
                      <Link
                        href="/together"
                        className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-3.5 py-2 text-xs font-extrabold text-white hover:bg-primary-hover"
                      >
                        <span>커플 연결하러 가기</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    {coupleSummary?.pendingReconnectPartnerNickname &&
                      coupleSummary?.pendingReconnectPurgeAt && (
                        <div className="rounded-sm border border-primary/25 bg-primary-soft/50 px-4 py-3 text-xs leading-relaxed text-foreground">
                          <p className="font-extrabold text-primary">
                            이전 커플 공유 일기 30일 보관 중
                          </p>
                          <p className="mt-0.5 text-muted">
                            {coupleSummary.pendingReconnectPartnerNickname}님과 함께 작성했던 공유 일기는{" "}
                            <strong className="text-foreground">
                              {new Intl.DateTimeFormat("ko-KR", {
                                timeZone: "Asia/Seoul",
                                year: "numeric",
                                month: "long",
                                day: "numeric",
                              }).format(new Date(coupleSummary.pendingReconnectPurgeAt))}
                            </strong>
                            에 영구 삭제될 예정입니다. 그전에 다시 연결하면 삭제되지 않고 복구됩니다.
                          </p>
                        </div>
                      )}
                  </div>
                )}

                {coupleActionNotice && (
                  <p
                    className={`mt-4 rounded-sm border px-3.5 py-2.5 text-xs font-bold ${
                      coupleActionNotice.type === "success"
                        ? "border-primary/30 bg-primary-soft/55 text-foreground"
                        : "border-red-200 bg-red-50 text-red-600 dark:border-red-900/50 dark:bg-red-950/35 dark:text-red-400"
                    }`}
                  >
                    {coupleActionNotice.text}
                  </p>
                )}
              </SectionCard>

              <SectionCard
                title="커플 · 공개 범위 옵션"
                description="연인과의 코스 공유 방식과 디데이·일기장 노출 범위를 설정합니다."
              >
                <div className="space-y-3">
                  <PreviewNoticeBanner text="아래 세부 공개 범위 옵션은 현재 미리보기 UI로 제공되며 향후 확장 연동됩니다." />

                  <SettingToggleRow
                    title="새 코스 작성 시 커플 스페이스 자동 공유"
                    description="커플로 연결된 상태에서 새로운 코스를 저장할 때 기본값으로 파트너에게 함께 노출합니다."
                    checked={autoShareCouple}
                    onToggle={() => setAutoShareCouple((prev) => !prev)}
                  />

                  <SettingToggleRow
                    title="공유 패스 링크에 예상 비용 노출"
                    description="카카오톡이나 URL로 코스를 공유할 때 2인 예상 예산 요약 정보를 함께 표시합니다."
                    checked={showCostOnShareLink}
                    onToggle={() => setShowCostOnShareLink((prev) => !prev)}
                  />

                  <SettingToggleRow
                    title="상단 헤더에 커플 펫 레벨 및 만남 횟수 배지 표시"
                    description="화면 상단에 현재 커플 펫 레벨과 만남 일수 퀵 배지를 표시합니다."
                    checked={showHeaderPetBadge}
                    onToggle={() => setShowHeaderPetBadge((prev) => !prev)}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-3.5">
                    <div>
                      <p className="text-xs font-bold text-foreground sm:text-sm">
                        데이트 일기장 기본 공개 범위
                      </p>
                      <p className="text-xs text-muted">
                        일기 작성 시 개인 일기 / 공유 일기를 직접 선택할 수 있습니다.
                      </p>
                    </div>
                    <div className="inline-flex rounded-sm bg-surface-subtle p-1">
                      <button
                        type="button"
                        onClick={() => setDiaryVisibility("couple")}
                        className={`rounded-xs px-3 py-1 text-xs font-bold transition-colors ${
                          diaryVisibility === "couple"
                            ? "bg-primary text-white"
                            : "text-muted hover:text-foreground"
                        }`}
                      >
                        우리 커플만 보기
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiaryVisibility("private")}
                        className={`rounded-xs px-3 py-1 text-xs font-bold transition-colors ${
                          diaryVisibility === "private"
                            ? "bg-primary text-white"
                            : "text-muted hover:text-foreground"
                        }`}
                      >
                        작성자만 보기
                      </button>
                    </div>
                  </div>
                </div>
              </SectionCard>
            </div>
          )}

          {activeSection === "notifications" && (
            <SectionCard
              title="알림 · 리마인더"
              description="데이트 예정일과 커플 활동 소식을 받을 알림 채널을 관리합니다."
            >
              <div className="space-y-3">
                <PreviewNoticeBanner text="알림 수신 설정은 추후 푸시/웹 알림 인프라 연동 시 그대로 반영될 예정입니다." />

                <SettingToggleRow
                  title="데이트 예정일 D-1 코스 리마인더 알림"
                  description="저장한 코스의 데이트 예정일 하루 전에 동선과 예상 일정을 요약해 알려드립니다."
                  checked={notifyDateReminder}
                  onToggle={() => setNotifyDateReminder((prev) => !prev)}
                />

                <SettingToggleRow
                  title="연인의 실시간 코스 공동편집 및 일기 등록 알림"
                  description="파트너가 함께 만드는 코스를 수정하거나 새 데이트 일기를 남기면 알림을 받습니다."
                  checked={notifyPartnerCollab}
                  onToggle={() => setNotifyPartnerCollab((prev) => !prev)}
                />

                <SettingToggleRow
                  title="커플 펫 오늘의 만남 인증 & 데일리 미션 알림"
                  description="하루 한 번 만남 인증과 데일리 미션 경험치 보상을 놓치지 않도록 알려줍니다."
                  checked={notifyPetMission}
                  onToggle={() => setNotifyPetMission((prev) => !prev)}
                />

                <SettingToggleRow
                  title="관심 지역 주말 행사·축제 및 팝업스토어 큐레이션"
                  description="자주 탐색하는 상권 주변의 신규 전시와 주말 페스티벌 정보를 받아봅니다."
                  checked={notifyFestivalNews}
                  onToggle={() => setNotifyFestivalNews((prev) => !prev)}
                />
              </div>
            </SectionCard>
          )}

          {activeSection === "data" && (
            <SectionCard
              title="데이터 · 관리"
              description="브라우저에 임시 저장된 코스 초안을 정리하거나 계정을 관리합니다."
            >
              <div className="divide-y divide-line/70">
                {/* Real Local Draft Cache Reset */}
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-foreground sm:text-sm">
                        임시 담은 코스(Draft) 캐시 초기화
                      </span>
                      <span className="rounded-xs bg-primary-soft px-2 py-0.5 text-[10px] font-bold text-primary">
                        {draftPlaces.length}곳 저장됨
                      </span>
                    </div>
                    <p className="text-xs text-muted">
                      데이트 탐색 화면에서 장바구니처럼 담아둔 미저장 경유지 목록을 비웁니다.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={draftPlaces.length === 0}
                    onClick={handleClearDrafts}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-line bg-surface px-3.5 py-2 text-xs font-bold text-foreground transition-colors hover:border-red-300 hover:text-red-600 disabled:opacity-45 dark:hover:border-red-800/70 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>임시 초안 비우기</span>
                  </button>
                </div>

                {draftClearedNotice && (
                  <p className="inline-flex w-full items-center gap-1.5 py-3 text-xs font-bold text-primary">
                    <Check className="h-3.5 w-3.5" />
                    <span>브라우저에 저장된 임시 코스 초안을 모두 비웠습니다.</span>
                  </p>
                )}

                {/* Dummy Data Export Preview */}
                <div className="flex flex-wrap items-center justify-between gap-4 py-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-foreground sm:text-sm">
                        내 데이트 코스 & 일기 데이터 내보내기
                      </span>
                      <span className="rounded-xs bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold text-muted">
                        향후 지원
                      </span>
                    </div>
                    <p className="text-xs text-muted">
                      보관함의 모든 코스(KML)와 커플 일기장 기록을 JSON/ZIP 아카이브로 백업합니다.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExportPreviewNotice(true)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-line bg-surface px-3.5 py-2 text-xs font-bold text-foreground transition-colors hover:bg-surface-subtle"
                  >
                    <Download className="h-3.5 w-3.5 text-primary" />
                    <span>데이터 아카이브 요청</span>
                  </button>
                </div>

                {exportPreviewNotice && (
                  <p className="border-l-2 border-primary bg-surface-subtle px-3.5 py-2.5 text-xs font-semibold text-muted">
                    데이터 아카이브 전체 내보내기는 추후 정식 지원 예정입니다. 개별 코스의 KML 내보내기는 코스 상세 페이지에서 바로 이용할 수 있습니다.
                  </p>
                )}

                {/* Logged-in Account Logout */}
                {user && (
                  <div className="flex flex-wrap items-center justify-between gap-4 pt-4">
                    <div>
                      <p className="text-xs font-bold text-foreground sm:text-sm">
                        현재 계정 로그아웃
                      </p>
                      <p className="text-xs text-muted">
                        현재 브라우저에서 {user.nickname} 계정의 인증 세션을 종료합니다.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void logout()}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface px-4 py-2 text-xs font-bold text-muted transition-colors hover:border-red-300 hover:text-red-600 dark:hover:border-red-800/70 dark:hover:text-red-400"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>로그아웃</span>
                    </button>
                  </div>
                )}
              </div>
            </SectionCard>
          )}
        </div>
      </div>

      {/* Service Info & Legal Links (Primary access on mobile, also available here on desktop) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-4 text-xs text-muted">
        <span>© 2026 DayT</span>
        <div className="flex items-center gap-4">
          <Link href="/terms" className="font-medium hover:text-foreground">
            이용약관
          </Link>
          <Link href="/privacy" className="font-semibold hover:text-primary">
            개인정보처리방침
          </Link>
        </div>
      </div>
    </div>
  );
}
