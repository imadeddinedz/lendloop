export const TOOL_CATEGORIES = [
  "power-tools",
  "garden",
  "kitchen",
  "camping",
  "electronics",
  "other",
] as const;

export type ToolCategory = (typeof TOOL_CATEGORIES)[number];

export const TOOL_CONDITIONS = ["new", "good", "fair"] as const;
export type ToolCondition = (typeof TOOL_CONDITIONS)[number];

export const TOOL_STATUSES = ["available", "borrowed"] as const;
export type ToolStatus = (typeof TOOL_STATUSES)[number];

export const LOAN_STATUSES = [
  "pending",
  "approved",
  "declined",
  "returned",
] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];

export const USER_ROLES = ["user", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const LOAN_EVENT_TYPES = [
  "loan_requested",
  "loan_approved",
  "loan_declined",
  "loan_returned",
  "notification_sent",
  "overdue_reminder_sent",
  "notification_failed",
] as const;
export type LoanEventType = (typeof LOAN_EVENT_TYPES)[number];

export const CATEGORY_LABELS: Record<ToolCategory, string> = {
  "power-tools": "Power Tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  electronics: "Electronics",
  other: "Other",
};

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_LOAN_SPAN_DAYS = 90;

export function parseIsoDateStrict(isoDate: string): Date | null {
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return dt;
}

export function getTodayIsoUtc(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function validateDateRange(params: {
  startDate: string;
  endDate: string;
  minStartDate?: string;
}): { ok: true } | { ok: false; error: string } {
  const start = parseIsoDateStrict(params.startDate);
  const end = parseIsoDateStrict(params.endDate);
  if (!start || !end) {
    return { ok: false, error: "Dates must use valid YYYY-MM-DD format" };
  }
  if (params.minStartDate) {
    const minStart = parseIsoDateStrict(params.minStartDate);
    if (minStart && start.getTime() < minStart.getTime()) {
      return {
        ok: false,
        error: `Start date cannot be earlier than ${params.minStartDate}`,
      };
    }
  }
  if (end.getTime() < start.getTime()) {
    return { ok: false, error: "End date must be on or after start date" };
  }
  const spanDays = Math.round(
    (end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000),
  );
  if (spanDays > MAX_LOAN_SPAN_DAYS) {
    return {
      ok: false,
      error: `Loan duration cannot exceed ${MAX_LOAN_SPAN_DAYS} days`,
    };
  }
  return { ok: true };
}

export function rangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

const ALLOWED_LOAN_TRANSITIONS: Record<LoanStatus, readonly LoanStatus[]> = {
  pending: ["approved", "declined"],
  approved: ["returned"],
  declined: [],
  returned: [],
};

export function canTransitionLoanStatus(
  current: LoanStatus,
  next: LoanStatus,
): boolean {
  return ALLOWED_LOAN_TRANSITIONS[current].includes(next);
}

export function validateBorrowEligibility(params: {
  ownerId: string;
  borrowerId: string;
  toolStatus: ToolStatus;
  startDate: string;
  endDate: string;
  existingApprovedLoans: ReadonlyArray<{ startDate: string; endDate: string }>;
  todayIso?: string;
}): { ok: true } | { ok: false; error: string } {
  if (params.ownerId === params.borrowerId) {
    return { ok: false, error: "You cannot request to borrow your own tool" };
  }
  if (params.toolStatus !== "available") {
    return { ok: false, error: "Tool is currently unavailable for borrowing" };
  }
  const dateCheck = validateDateRange({
    startDate: params.startDate,
    endDate: params.endDate,
    minStartDate: params.todayIso,
  });
  if (!dateCheck.ok) {
    return dateCheck;
  }
  const overlapsExisting = params.existingApprovedLoans.some((loan) =>
    rangesOverlap(
      params.startDate,
      params.endDate,
      loan.startDate,
      loan.endDate,
    ),
  );
  if (overlapsExisting) {
    return {
      ok: false,
      error: "Selected dates overlap an existing approved loan",
    };
  }
  return { ok: true };
}

export function resolveEffectiveRole(
  dbRole: UserRole | undefined,
  identityRole: unknown,
): UserRole {
  if (dbRole === "admin" || dbRole === "user") {
    return dbRole;
  }
  return identityRole === "admin" ? "admin" : "user";
}

export function canEditOwnTool(params: {
  actorId: string;
  ownerId: string;
}): boolean {
  return params.actorId === params.ownerId;
}

export function canDeleteTool(params: {
  actorId: string;
  actorRole: UserRole;
  ownerId: string;
}): boolean {
  return params.actorRole === "admin" || params.actorId === params.ownerId;
}

export function canDecideLoan(params: {
  actorId: string;
  ownerId: string;
}): boolean {
  return params.actorId === params.ownerId;
}

export function canViewLoan(params: {
  actorId: string;
  actorRole: UserRole;
  ownerId: string;
  borrowerId: string;
}): boolean {
  return (
    params.actorRole === "admin" ||
    params.actorId === params.ownerId ||
    params.actorId === params.borrowerId
  );
}

export interface RawToolRecord {
  _id: string;
  name: string;
  category: ToolCategory;
  status: ToolStatus;
  condition?: ToolCondition;
  description?: string;
  ownerId?: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface PublicToolView {
  _id: string;
  name: string;
  category: ToolCategory;
  status: ToolStatus;
}

/**
 * Server-side data minimization projection for unauthenticated public queries.
 * Whitelists strictly `_id`, `name`, `category`, and `status`.
 */
export function sanitizePublicTool(tool: RawToolRecord): PublicToolView {
  return {
    _id: tool._id,
    name: tool.name,
    category: tool.category,
    status: tool.status,
  };
}

export function buildOverdueReminderIdempotencyKey(
  loanId: string,
  reminderDate: string,
): string {
  return `overdue:${loanId}:${reminderDate}`;
}

export function buildLoanEventIdempotencyKey(
  eventType: LoanEventType,
  loanId: string,
): string {
  return `event:${eventType}:${loanId}`;
}

export interface MinimizedLoanWebhookPayload {
  eventId: string;
  eventType: "requested" | "approved" | "declined" | "returned";
  loanId: string;
  toolName: string;
  status: LoanStatus;
  dueDate: string;
  recipientRef: string;
}

export function buildMinimizedLoanWebhookPayload(params: {
  eventId: string;
  eventType: "requested" | "approved" | "declined" | "returned";
  loanId: string;
  toolName: string;
  status: LoanStatus;
  dueDate: string;
  recipientRef: string;
}): MinimizedLoanWebhookPayload {
  return {
    eventId: params.eventId,
    eventType: params.eventType,
    loanId: params.loanId,
    toolName: params.toolName,
    status: params.status,
    dueDate: params.dueDate,
    recipientRef: params.recipientRef,
  };
}
