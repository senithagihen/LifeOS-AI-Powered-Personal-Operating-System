export function formatLocalDate(date: Date, timeZone: string): string {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return formatter.format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function getLocalDayBoundsUtc(
  timeZone: string,
  referenceDate: Date = new Date(),
): { startUtc: Date; endUtc: Date; localDate: string } {
  const localDate = formatLocalDate(referenceDate, timeZone);
  const startUtc = localDateStartToUtc(localDate, timeZone);
  const nextDate = addDaysToLocalDate(localDate, 1);
  const endUtc = localDateStartToUtc(nextDate, timeZone);
  return { startUtc, endUtc, localDate };
}

export function addDaysToLocalDate(localDate: string, days: number): string {
  const date = new Date(`${localDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function localDateStartToUtc(localDate: string, timeZone: string): Date {
  const parts = localDate.split("-").map(Number);
  const year = parts[0] ?? 1970;
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;
  const utcGuess = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));

  try {
    const tzString = utcGuess.toLocaleString("en-US", { timeZone });
    const tzDate = new Date(tzString);
    const utcDate = new Date(utcGuess.toLocaleString("en-US", { timeZone: "UTC" }));
    const offsetMs = utcDate.getTime() - tzDate.getTime();
    return new Date(utcGuess.getTime() + offsetMs);
  } catch {
    return utcGuess;
  }
}
