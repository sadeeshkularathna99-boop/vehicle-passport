import type { JobStatus, TaskStatus } from "@/generated/prisma/enums";

export const JOB_STATUSES: JobStatus[] = [
  "DRAFT",
  "IN_PROGRESS",
  "COMPLETED",
  "VERIFIED",
  "CANCELLED",
];

export const TASK_STATUSES: TaskStatus[] = [
  "PENDING",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
];

export const JOB_STATUS_LABELS: Record<JobStatus, { en: string; si: string }> = {
  DRAFT: { en: "Draft", si: "කෙටුම්පත" },
  IN_PROGRESS: { en: "In Progress", si: "සිදුවෙමින් පවතී" },
  COMPLETED: { en: "Completed", si: "සම්පූර්ණයි" },
  VERIFIED: { en: "Verified", si: "තහවුරු කර ඇත" },
  CANCELLED: { en: "Cancelled", si: "අවලංගුයි" },
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  PENDING: "Pending",
  IN_PROGRESS: "In Progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export const VALID_JOB_TRANSITIONS: Record<JobStatus, JobStatus[]> = {
  DRAFT: ["IN_PROGRESS", "COMPLETED", "CANCELLED"],
  IN_PROGRESS: ["DRAFT", "COMPLETED", "CANCELLED"],
  COMPLETED: ["IN_PROGRESS", "CANCELLED"],
  VERIFIED: [],
  CANCELLED: ["DRAFT"],
};

export function toMoneyNumber(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function toCents(value: unknown): number {
  const num = toMoneyNumber(value);
  return Math.round(num * 100 + Math.sign(num) * 1e-9);
}

export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

export function getColomboDateInputValue(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "0000";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function getColomboDateCode(date: Date = new Date()): string {
  return getColomboDateInputValue(date).replace(/-/g, "");
}

export function getStartOfTodayColombo(date: Date = new Date()): Date {
  return new Date(`${getColomboDateInputValue(date)}T00:00:00.000+05:30`);
}

export function computeJobTotals(
  tasks: Array<{ labourCost: unknown; status?: string | null }>,
  parts: Array<{ totalPrice: unknown }>
) {
  const activeTasks = tasks.filter((task) => task.status !== "CANCELLED");
  const labourCents = activeTasks.reduce(
    (sum, task) => sum + toCents(task.labourCost),
    0
  );
  const partsCents = parts.reduce(
    (sum, part) => sum + toCents(part.totalPrice),
    0
  );
  const grandCents = labourCents + partsCents;

  return {
    labourTotal: fromCents(labourCents),
    partsTotal: fromCents(partsCents),
    grandTotal: fromCents(grandCents),
  };
}

export function formatCurrencyLkr(amount: unknown): string {
  const num = toMoneyNumber(amount);
  return `LKR ${num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function jobStatusBadgeClass(status: string): string {
  switch (status) {
    case "VERIFIED":
      return "border border-[#50E3E8]/35 bg-[#50E3E8]/15 text-[#50E3E8]";
    case "COMPLETED":
      return "border border-emerald-400/35 bg-emerald-400/15 text-emerald-300";
    case "IN_PROGRESS":
      return "border border-[#8295FF]/35 bg-[#8295FF]/15 text-[#A8B3FF]";
    case "CANCELLED":
      return "border border-red-400/35 bg-red-400/15 text-red-300";
    default:
      return "border border-amber-400/35 bg-amber-400/15 text-amber-300";
  }
}

export function taskStatusBadgeClass(status: string): string {
  switch (status) {
    case "COMPLETED":
      return "border border-[#50E3E8]/35 bg-[#50E3E8]/15 text-[#50E3E8]";
    case "IN_PROGRESS":
      return "border border-[#8295FF]/35 bg-[#8295FF]/15 text-[#A8B3FF]";
    case "CANCELLED":
      return "border border-red-400/35 bg-red-400/15 text-red-300";
    default:
      return "border border-slate-400/30 bg-slate-400/10 text-slate-300";
  }
}

export function isJobStatus(value: string): value is JobStatus {
  return (JOB_STATUSES as string[]).includes(value);
}

export function isTaskStatus(value: string): value is TaskStatus {
  return (TASK_STATUSES as string[]).includes(value);
}
