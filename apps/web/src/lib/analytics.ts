import {
  calculateEstimatedCostPaise,
  calculatePhysicalSheets,
  DEFAULT_COST_RATES,
  type CostRates,
} from "./print-cost.ts";
import {
  formatDateInOfficeTz,
  type DateBounds,
} from "./reporting-period.ts";
import type { EmployeeRole, PrintJobRecord } from "../types/print.ts";

export interface EmployeeMeta {
  email: string;
  name: string;
  role: EmployeeRole;
  designation: string;
}

export interface VolumeBucket {
  label: string;
  bwPages: number;
  colorPages: number;
  totalPages: number;
}

export interface EmployeeUsageRow {
  email: string;
  name: string;
  role: EmployeeRole;
  designation: string;
  jobs: number;
  bwPages: number;
  colorPages: number;
  totalPages: number;
  sheetsUsed: number;
  estimatedCostPaise: number;
  lastPrintAt: string | null;
}

export interface AnalyticsSummary {
  kpis: {
    totalPages: number;
    completedJobs: number;
    totalJobs: number;
    failedJobs: number;
    rejectedJobs: number;
    bwPages: number;
    colorPages: number;
    sheetsUsed: number;
    paperSaved: number;
    estimatedCostPaise: number;
    activeEmployees: number;
  };
  volumeBuckets: VolumeBucket[];
  topConsumers: EmployeeUsageRow[];
  printerBreakdown: {
    hp: { pages: number; jobs: number };
    epson: { pages: number; jobs: number };
  };
  peakPeriodLabel: string;
}

const OFFICE_TZ = process.env.OFFICE_TIMEZONE || "Asia/Kolkata";

function getOfficeHourLabel(iso: string): string {
  const hr = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: OFFICE_TZ,
      hour: "numeric",
      hour12: false,
    }).format(new Date(iso))
  );
  const h = hr === 24 ? 0 : hr;
  const suffix = h >= 12 ? "PM" : "AM";
  const display = h % 12 === 0 ? 12 : h % 12;
  return `${display} ${suffix}`;
}

export function buildAnalyticsSummary(params: {
  jobs: PrintJobRecord[];
  employees: EmployeeMeta[];
  bounds: DateBounds;
  rates?: CostRates;
}): AnalyticsSummary {
  const rates = params.rates ?? DEFAULT_COST_RATES;
  const empMap = new Map(
    params.employees.map((e) => [e.email.toLowerCase(), e])
  );

  // Filter jobs within bounds (completed_at for completed, created_at otherwise)
  const inRangeJobs = params.jobs.filter((job) => {
    if (job.status === "draft") return false;
    const ts = job.completed_at || job.created_at;
    if (params.bounds.startIso && ts < params.bounds.startIso) return false;
    if (params.bounds.endIso && ts > params.bounds.endIso) return false;
    return true;
  });

  const completed = inRangeJobs.filter((j) => j.status === "completed");
  const failedJobs = inRangeJobs.filter((j) => j.status === "failed").length;
  const rejectedJobs = inRangeJobs.filter((j) => j.status === "rejected").length;

  let totalPages = 0;
  let bwPages = 0;
  let colorPages = 0;
  let sheetsUsed = 0;
  let estimatedCostPaise = 0;
  const hpStats = { pages: 0, jobs: 0 };
  const epsonStats = { pages: 0, jobs: 0 };

  const usageByEmail = new Map<string, EmployeeUsageRow>();
  const bucketMap = new Map<string, VolumeBucket>();

  for (const job of completed) {
    const pages = job.total_print_pages;
    const sheets =
      job.sheet_count ??
      calculatePhysicalSheets({
        selectedPageCount: job.selected_page_count,
        copies: job.copies,
        sides: job.sides,
      });
    const cost =
      job.estimated_cost_paise ??
      calculateEstimatedCostPaise({
        totalPrintPages: pages,
        sheetCount: sheets,
        colorMode: job.color_mode,
        rates,
      });

    totalPages += pages;
    sheetsUsed += sheets;
    estimatedCostPaise += cost;

    if (job.color_mode === "color") {
      colorPages += pages;
    } else {
      bwPages += pages;
    }

    if (job.target_printer === "epson_l8050") {
      epsonStats.pages += pages;
      epsonStats.jobs += 1;
    } else {
      hpStats.pages += pages;
      hpStats.jobs += 1;
    }

    const emailKey = job.employee_email.toLowerCase();
    const meta = empMap.get(emailKey);
    const existing = usageByEmail.get(emailKey) ?? {
      email: emailKey,
      name: meta?.name || job.employee_name || emailKey,
      role: meta?.role || "user",
      designation: meta?.designation || "Employee",
      jobs: 0,
      bwPages: 0,
      colorPages: 0,
      totalPages: 0,
      sheetsUsed: 0,
      estimatedCostPaise: 0,
      lastPrintAt: null,
    };

    existing.jobs += 1;
    existing.totalPages += pages;
    existing.sheetsUsed += sheets;
    existing.estimatedCostPaise += cost;
    if (job.color_mode === "color") existing.colorPages += pages;
    else existing.bwPages += pages;

    const ts = job.completed_at || job.created_at;
    if (!existing.lastPrintAt || ts > existing.lastPrintAt) {
      existing.lastPrintAt = ts;
    }
    usageByEmail.set(emailKey, existing);

    const bucketTs = job.completed_at || job.created_at;
    let bucketLabel: string;
    if (params.bounds.range === "today") {
      bucketLabel = getOfficeHourLabel(bucketTs);
    } else if (params.bounds.range === "all") {
      bucketLabel = formatDateInOfficeTz(new Date(bucketTs)).slice(0, 7);
    } else {
      bucketLabel = formatDateInOfficeTz(new Date(bucketTs)).slice(5); // MM-DD
    }

    const bucket = bucketMap.get(bucketLabel) ?? {
      label: bucketLabel,
      bwPages: 0,
      colorPages: 0,
      totalPages: 0,
    };
    if (job.color_mode === "color") bucket.colorPages += pages;
    else bucket.bwPages += pages;
    bucket.totalPages += pages;
    bucketMap.set(bucketLabel, bucket);
  }

  const volumeBuckets = Array.from(bucketMap.values());
  const topConsumers = Array.from(usageByEmail.values()).sort(
    (a, b) => b.totalPages - a.totalPages || b.jobs - a.jobs
  );

  const peakBucket = volumeBuckets.reduce<VolumeBucket | null>(
    (best, curr) => (!best || curr.totalPages > best.totalPages ? curr : best),
    null
  );

  return {
    kpis: {
      totalPages,
      completedJobs: completed.length,
      totalJobs: inRangeJobs.length,
      failedJobs,
      rejectedJobs,
      bwPages,
      colorPages,
      sheetsUsed,
      paperSaved: Math.max(0, totalPages - sheetsUsed),
      estimatedCostPaise,
      activeEmployees: usageByEmail.size,
    },
    volumeBuckets,
    topConsumers,
    printerBreakdown: {
      hp: hpStats,
      epson: epsonStats,
    },
    peakPeriodLabel: peakBucket ? peakBucket.label : "No prints yet",
  };
}
