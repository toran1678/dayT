export { readFileAsCompressedDataUrl } from "@/shared/lib/image-upload";

const SEOUL_TODAY_FORMATTER = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function getTodayIso(): string {
  return SEOUL_TODAY_FORMATTER.format(new Date());
}

export function formatDiaryDateDisplay(dateStr: string): string {
  try {
    const [y, m, d] = dateStr.split("-").map(Number);
    if (!y || !m || !d) return dateStr;
    const date = new Date(y, m - 1, d);
    const dayNames = ["일", "월", "화", "수", "목", "금", "토"];
    const dayOfWeek = dayNames[date.getDay()];
    return `${y}. ${String(m).padStart(2, "0")}. ${String(d).padStart(2, "0")} (${dayOfWeek})`;
  } catch {
    return dateStr;
  }
}

