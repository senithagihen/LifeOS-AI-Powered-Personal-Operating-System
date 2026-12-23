export function formatLocalDateInTimezone(timezone: string, offsetDays = 0): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + offsetDays);
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(dt);
  } catch {
    return dt.toISOString().slice(0, 10);
  }
}

export function getGreetingForTimezone(timezone: string): string {
  try {
    const hourStr = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone || "UTC",
      hour: "numeric",
      hour12: false,
    }).format(new Date());
    const hour = Number(hourStr);
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  } catch {
    return "Welcome back";
  }
}

export function getDayBoundsIso(dateInput: string): { startAt: string; endAt: string } {
  const [y, m, d] = dateInput.split("-").map(Number);
  const start = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1, 0, 0, 0, 0);
  const end = new Date(start);
  end.setHours(23, 59, 59, 999);
  return { startAt: start.toISOString(), endAt: end.toISOString() };
}

export function buildWeekDates(anchorDate: string): string[] {
  const [y, m, d] = anchorDate.split("-").map(Number);
  const anchor = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1);
  const dow = anchor.getDay();
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(anchor);
  monday.setDate(anchor.getDate() + diffToMon);
  return Array.from({ length: 7 }, (_, i) => {
    const dt = new Date(monday);
    dt.setDate(monday.getDate() + i);
    const yr = dt.getFullYear();
    const mo = String(dt.getMonth() + 1).padStart(2, "0");
    const dy = String(dt.getDate()).padStart(2, "0");
    return `${yr}-${mo}-${dy}`;
  });
}

export function formatTimeRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const fmt: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
  return `${start.toLocaleTimeString([], fmt)} – ${end.toLocaleTimeString([], fmt)}`;
}
