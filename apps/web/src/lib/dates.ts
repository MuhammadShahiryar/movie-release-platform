export interface AnnouncedPeriod {
  date: string;
  precision: "DAY" | "MONTH" | "YEAR";
}

export function displayDate(value: string | null, fallback: string) {
  if (!value) return fallback;
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

export function displayPeriod({ date, precision }: AnnouncedPeriod) {
  if (precision === "YEAR") return date.slice(0, 4);
  return precision === "MONTH" ? displayMonth(date) : displayDate(date, "");
}

export function displayMonth(value: string) {
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${value.slice(0, 7)}-01T00:00:00Z`));
}

export function isoDaysFromNow(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}
