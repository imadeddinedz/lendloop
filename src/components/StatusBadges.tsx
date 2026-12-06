import {
  CATEGORY_LABELS,
  type LoanStatus,
  type ToolCategory,
  type ToolCondition,
  type ToolStatus,
} from "@/lib/domain";

export function ToolCategoryBadge({ category }: { category: ToolCategory }) {
  return (
    <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
      {CATEGORY_LABELS[category] ?? category}
    </span>
  );
}

export function ToolStatusBadge({ status }: { status: ToolStatus }) {
  const isAvailable = status === "available";
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        isAvailable
          ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
          : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
      }`}
    >
      {isAvailable ? "Available" : "Borrowed"}
    </span>
  );
}

export function ToolConditionBadge({ condition }: { condition: ToolCondition }) {
  const labels: Record<ToolCondition, string> = {
    new: "Like New",
    good: "Good",
    fair: "Fair",
  };
  return (
    <span className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600">
      Condition: {labels[condition]}
    </span>
  );
}

export function LoanStatusBadge({ status }: { status: LoanStatus }) {
  const styles: Record<LoanStatus, string> = {
    pending: "bg-sky-50 text-sky-700 ring-sky-200",
    approved: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    declined: "bg-rose-50 text-rose-700 ring-rose-200",
    returned: "bg-slate-100 text-slate-700 ring-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ring-1 ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function TrustedLenderBadge() {
  return (
    <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800 ring-1 ring-teal-200">
      Trusted Lender
    </span>
  );
}

export function extractConvexErrorMessage(error: unknown): string {
  if (error && typeof error === "object" && "data" in error) {
    const data = (error as { data?: unknown }).data;
    if (typeof data === "string" && data.trim().length > 0) {
      return data;
    }
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return "Request failed. Please try again.";
}
