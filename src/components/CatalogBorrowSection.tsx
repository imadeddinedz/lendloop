"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { Id } from "../../convex/_generated/dataModel";
import { api } from "../../convex/_generated/api";
import {
  CATEGORY_LABELS,
  getTodayIsoUtc,
  TOOL_CATEGORIES,
  type ToolCategory,
} from "@/lib/domain";
import {
  extractConvexErrorMessage,
  ToolCategoryBadge,
  ToolConditionBadge,
  ToolStatusBadge,
  TrustedLenderBadge,
} from "./StatusBadges";

export function CatalogBorrowSection() {
  const [categoryFilter, setCategoryFilter] = useState<ToolCategory | "all">(
    "all",
  );
  const [activeToolId, setActiveToolId] = useState<Id<"tools"> | null>(null);
  const [startDate, setStartDate] = useState<string>(() => getTodayIsoUtc());
  const [endDate, setEndDate] = useState<string>(() => getTodayIsoUtc());
  const [note, setNote] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    kind: "error" | "success";
    text: string;
  } | null>(null);

  const tools = useQuery(api.tools.listAuthenticatedCatalog, {
    category: categoryFilter === "all" ? undefined : categoryFilter,
  });
  const requestLoan = useMutation(api.loans.requestLoan);

  async function handleRequestSubmit(e: React.FormEvent, toolId: Id<"tools">) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await requestLoan({
        toolId,
        startDate,
        endDate,
        note: note.trim() ? note.trim() : undefined,
      });
      setActiveToolId(null);
      setNote("");
      setFeedback({
        kind: "success",
        text: "Loan request sent. Webhook notification queued automatically.",
      });
    } catch (err) {
      setFeedback({
        kind: "error",
        text: extractConvexErrorMessage(err),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="member-catalog-heading" className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2
            id="member-catalog-heading"
            className="text-lg font-semibold text-slate-900"
          >
            Member Tool Catalog
          </h2>
          <p className="text-xs text-slate-600">
            Authenticated members see lender reputation, tool condition, and can
            request date ranges.
          </p>
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-700">
          <span className="font-medium">Category:</span>
          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as ToolCategory | "all")
            }
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800"
          >
            <option value="all">All categories</option>
            {TOOL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-lg border px-4 py-2.5 text-sm ${
            feedback.kind === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {tools === undefined ? (
        <p className="text-sm text-slate-500">Loading catalog...</p>
      ) : tools.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          No tools listed in this category yet. Switch to My Listings to add the
          first one.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {tools.map((tool) => {
            const isBorrowOpen = activeToolId === tool._id;
            const canBorrow =
              !tool.isOwnedByViewer && tool.status === "available";
            return (
              <article
                key={tool._id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-semibold text-slate-900">
                      {tool.name}
                    </h3>
                    <ToolStatusBadge status={tool.status} />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <ToolCategoryBadge category={tool.category} />
                    <ToolConditionBadge condition={tool.condition} />
                    {tool.trustedLender && <TrustedLenderBadge />}
                  </div>

                  <p className="text-sm leading-relaxed text-slate-600">
                    {tool.description}
                  </p>

                  <p className="text-xs text-slate-500">
                    Owner: <strong className="text-slate-700">{tool.ownerDisplayName}</strong>
                    {tool.isOwnedByViewer ? " (You)" : ""}
                  </p>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3">
                  {tool.isOwnedByViewer ? (
                    <span className="text-xs font-medium text-slate-500">
                      Manage this tool in My Listings
                    </span>
                  ) : tool.status !== "available" ? (
                    <span className="text-xs font-medium text-amber-700">
                      Currently borrowed — check back after return
                    </span>
                  ) : !isBorrowOpen ? (
                    <button
                      type="button"
                      disabled={!canBorrow}
                      onClick={() => {
                        setActiveToolId(tool._id);
                        setFeedback(null);
                      }}
                      className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-50"
                    >
                      Request Borrow Dates
                    </button>
                  ) : (
                    <form
                      onSubmit={(e) => void handleRequestSubmit(e, tool._id)}
                      className="space-y-3 rounded-lg bg-slate-50 p-3"
                    >
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-xs font-medium text-slate-700">
                          Start date
                          <input
                            type="date"
                            required
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                        </label>
                        <label className="text-xs font-medium text-slate-700">
                          Return date
                          <input
                            type="date"
                            required
                            value={endDate}
                            onChange={(e) => setEndDate(e.target.value)}
                            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                        </label>
                      </div>
                      <label className="block text-xs font-medium text-slate-700">
                        Pickup note (optional)
                        <input
                          type="text"
                          maxLength={300}
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder="Weekend fence repair, careful handling"
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={busy}
                          className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                        >
                          {busy ? "Sending..." : "Submit Request"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveToolId(null)}
                          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
