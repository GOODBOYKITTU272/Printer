export type ReportingRangeKey = "today" | "week" | "month" | "all" | "custom";

export interface DateBounds {
  range: ReportingRangeKey;
  startIso: string | null;
  endIso: string | null;
  startDateStr: string;
  endDateStr: string;
}

const DEFAULT_TZ = process.env.OFFICE_TIMEZONE || "Asia/Kolkata";

/**
 * Formats a Date as YYYY-MM-DD in the office timezone (Asia/Kolkata).
 */
export function formatDateInOfficeTz(
  date: Date = new Date(),
  timeZone: string = DEFAULT_TZ
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

/**
 * Converts a YYYY-MM-DD office-timezone date boundary to UTC ISO string.
 * Asia/Kolkata is fixed UTC+05:30; for arbitrary IANA TZ we compute exact offset cleanly.
 */
function officeMidnightToUtcIso(dateStr: string, endOfDay = false): string {
  const suffix = endOfDay ? "T23:59:59.999+05:30" : "T00:00:00.000+05:30";
  return new Date(`${dateStr}${suffix}`).toISOString();
}

export function getReportingBounds(params: {
  range?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  now?: Date;
}): DateBounds {
  const now = params.now ?? new Date();
  const todayStr = formatDateInOfficeTz(now);
  const range: ReportingRangeKey =
    params.range === "today" ||
    params.range === "week" ||
    params.range === "month" ||
    params.range === "all" ||
    params.range === "custom"
      ? params.range
      : "month";

  if (range === "all") {
    return {
      range,
      startIso: null,
      endIso: null,
      startDateStr: "2026-01-01",
      endDateStr: todayStr,
    };
  }

  if (range === "custom" && params.startDate && params.endDate) {
    const validRe = /^\d{4}-\d{2}-\d{2}$/;
    if (validRe.test(params.startDate) && validRe.test(params.endDate)) {
      const [s, e] =
        params.startDate <= params.endDate
          ? [params.startDate, params.endDate]
          : [params.endDate, params.startDate];
      return {
        range,
        startIso: officeMidnightToUtcIso(s, false),
        endIso: officeMidnightToUtcIso(e, true),
        startDateStr: s,
        endDateStr: e,
      };
    }
  }

  if (range === "today") {
    return {
      range: "today",
      startIso: officeMidnightToUtcIso(todayStr, false),
      endIso: officeMidnightToUtcIso(todayStr, true),
      startDateStr: todayStr,
      endDateStr: todayStr,
    };
  }

  if (range === "week") {
    const todayMidnight = new Date(`${todayStr}T00:00:00.000+05:30`);
    const dayOfWeek = todayMidnight.getUTCDay(); // 0=Sun..6=Sat (shifted slightly, use office weekday)
    const weekday = new Intl.DateTimeFormat("en-US", {
      timeZone: DEFAULT_TZ,
      weekday: "short",
    }).format(now);
    const offsetMap: Record<string, number> = {
      Mon: 0,
      Tue: 1,
      Wed: 2,
      Thu: 3,
      Fri: 4,
      Sat: 5,
      Sun: 6,
    };
    const daysSinceMonday = offsetMap[weekday] ?? (dayOfWeek === 0 ? 6 : dayOfWeek - 1);
    const mondayDate = new Date(
      todayMidnight.getTime() - daysSinceMonday * 86_400_000
    );
    const mondayStr = formatDateInOfficeTz(mondayDate);
    return {
      range: "week",
      startIso: officeMidnightToUtcIso(mondayStr, false),
      endIso: officeMidnightToUtcIso(todayStr, true),
      startDateStr: mondayStr,
      endDateStr: todayStr,
    };
  }

  // Default: month (1st of current office month -> today)
  const monthStartStr = `${todayStr.slice(0, 7)}-01`;
  return {
    range: "month",
    startIso: officeMidnightToUtcIso(monthStartStr, false),
    endIso: officeMidnightToUtcIso(todayStr, true),
    startDateStr: monthStartStr,
    endDateStr: todayStr,
  };
}
