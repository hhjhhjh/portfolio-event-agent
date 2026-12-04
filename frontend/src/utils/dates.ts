// Date-only trading days must never pass through the browser's local timezone.
export function displayDate(value: string | null | undefined): string {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value.replaceAll("-", ".")
    : "미제공";
}

export function displayEastern(value: string | null | undefined): string {
  if (!value || !/(?:Z|[+-]\d{2}:\d{2})$/.test(value))
    return "접수 시각 미확인";
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "접수 시각 미확인";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (key: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === key)?.value;
  return `${get("year")}.${get("month")}.${get("day")} ${get("hour")}:${get("minute")}:${get("second")} ET`;
}
