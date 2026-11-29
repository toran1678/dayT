import {
  Coffee,
  Compass,
  Palette,
  PartyPopper,
  Ticket,
  Trees,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import type {
  DateTheme,
  DateTimeSlot,
  FoodCategory,
} from "@/shared/api/types";

export interface UserDatePreferences {
  regionKeyword: string;
  regionCoords: { lat: number; lng: number } | null;
  radiusKm: number;
  themes: DateTheme[];
  foodCategories: FoodCategory[];
  budgetPerPerson: number | null;
  timeSlot: DateTimeSlot;
}

export const DATE_THEMES: DateTheme[] = [
  "감성 카페",
  "맛집 투어",
  "전시·문화",
  "액티비티",
  "산책·야외",
  "어디든",
  "행사·축제",
];

export const DATE_THEME_ICONS: Record<DateTheme, LucideIcon> = {
  "감성 카페": Coffee,
  "맛집 투어": UtensilsCrossed,
  "전시·문화": Palette,
  "액티비티": Ticket,
  "산책·야외": Trees,
  "어디든": Compass,
  "행사·축제": PartyPopper,
};

export const FOOD_CATEGORIES: FoodCategory[] = [
  "일식",
  "양식",
  "한식",
  "고기",
  "중식",
  "치킨",
  "분식",
  "기타",
];

export const DATE_TIME_SLOTS: { code: DateTimeSlot; label: string }[] = [
  { code: "HALF_DAY", label: "반나절 (2~3곳)" },
  { code: "ALL_DAY", label: "종일 (4~5곳)" },
  { code: "EVENING", label: "저녁 무드 (2~3곳)" },
];

export const DEFAULT_USER_DATE_PREFERENCES: UserDatePreferences = {
  regionKeyword: "",
  regionCoords: null,
  radiusKm: 2.5,
  themes: ["감성 카페", "전시·문화"],
  foodCategories: [],
  budgetPerPerson: 50000,
  timeSlot: "HALF_DAY",
};

const STORAGE_KEY = "dayt_date_preferences_v1";
const PREFS_EVENT = "dayt:date-preferences-updated";

let cachedRaw: string | null | undefined;
let cachedParsed: UserDatePreferences = DEFAULT_USER_DATE_PREFERENCES;

function sanitizePreferences(raw: unknown): UserDatePreferences {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_USER_DATE_PREFERENCES;
  }
  const obj = raw as Record<string, unknown>;

  const regionKeyword =
    typeof obj.regionKeyword === "string" ? obj.regionKeyword : "";

  let regionCoords: { lat: number; lng: number } | null = null;
  if (
    obj.regionCoords &&
    typeof obj.regionCoords === "object" &&
    typeof (obj.regionCoords as { lat?: unknown }).lat === "number" &&
    typeof (obj.regionCoords as { lng?: unknown }).lng === "number"
  ) {
    const coords = obj.regionCoords as { lat: number; lng: number };
    if (Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
      regionCoords = { lat: coords.lat, lng: coords.lng };
    }
  }

  const rawRadius =
    typeof obj.radiusKm === "number" && Number.isFinite(obj.radiusKm)
      ? obj.radiusKm
      : DEFAULT_USER_DATE_PREFERENCES.radiusKm;
  const radiusKm = Math.min(10, Math.max(0.5, Math.round(rawRadius * 2) / 2));

  const validThemeSet = new Set<string>(DATE_THEMES);
  const themes = Array.isArray(obj.themes)
    ? obj.themes.filter(
        (t): t is DateTheme => typeof t === "string" && validThemeSet.has(t),
      )
    : DEFAULT_USER_DATE_PREFERENCES.themes;

  const validFoodSet = new Set<string>(FOOD_CATEGORIES);
  const foodCategories = Array.isArray(obj.foodCategories)
    ? obj.foodCategories.filter(
        (f): f is FoodCategory => typeof f === "string" && validFoodSet.has(f),
      )
    : [];

  let budgetPerPerson: number | null =
    DEFAULT_USER_DATE_PREFERENCES.budgetPerPerson;
  if (obj.budgetPerPerson === null) {
    budgetPerPerson = null;
  } else if (
    typeof obj.budgetPerPerson === "number" &&
    Number.isFinite(obj.budgetPerPerson) &&
    obj.budgetPerPerson >= 0
  ) {
    budgetPerPerson = Math.round(obj.budgetPerPerson);
  }

  const validTimeSlotSet = new Set<string>(DATE_TIME_SLOTS.map((s) => s.code));
  const timeSlot =
    typeof obj.timeSlot === "string" && validTimeSlotSet.has(obj.timeSlot)
      ? (obj.timeSlot as DateTimeSlot)
      : DEFAULT_USER_DATE_PREFERENCES.timeSlot;

  return {
    regionKeyword,
    regionCoords,
    radiusKm,
    themes,
    foodCategories,
    budgetPerPerson,
    timeSlot,
  };
}

export function loadDatePreferences(): UserDatePreferences {
  if (typeof window === "undefined") {
    return DEFAULT_USER_DATE_PREFERENCES;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) {
      return cachedParsed;
    }
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = DEFAULT_USER_DATE_PREFERENCES;
      return cachedParsed;
    }
    cachedParsed = sanitizePreferences(JSON.parse(raw));
    return cachedParsed;
  } catch {
    return DEFAULT_USER_DATE_PREFERENCES;
  }
}

export function saveDatePreferences(prefs: UserDatePreferences): void {
  if (typeof window === "undefined") return;
  const sanitized = sanitizePreferences(prefs);
  const serialized = JSON.stringify(sanitized);
  cachedRaw = serialized;
  cachedParsed = sanitized;
  try {
    window.localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    // Ignore storage quota errors
  }
  window.dispatchEvent(new Event(PREFS_EVENT));
}

export function subscribeDatePreferences(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => callback();
  window.addEventListener(PREFS_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(PREFS_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

export function getDatePreferencesServerSnapshot(): UserDatePreferences {
  return DEFAULT_USER_DATE_PREFERENCES;
}

