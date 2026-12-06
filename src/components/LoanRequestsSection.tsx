"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { Id } from "../../convex/_generated/dataModel";
import { api } from "../../convex/_generated/api";
import {
  extractConvexErrorMessage,
  LoanStatusBadge,
  ToolCategoryBadge,
  TrustedLenderBadge,
} from "./StatusBadges";

interface AutomationActivityItem {
  _id: string;
  eventType: string;
  status: string;
  summary: string;
  reminderDate: string | null;
  createdAt: number;
}

function AutomationActivityList({
  events,
}: {
  events: AutomationActivityItem[];
}) {
  if (events.length === 0) {
    return null;
  }
  return (
    <div className="mt-3 rounded-lg bg-slate-50 p-3">
      <p className="text-xs font-semibold text-slate-700">
        Automation Activity
      </p>
      <ul className="mt-1.5 space-y-1">
        {events.map((ev) => (
          <li
            key={ev._id}
            className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
          >
            <span>
              <span className="font-mono text-[11px] text-slate-800">
                {ev.eventType}
              </span>{" "}
              &mdash; {ev.summary}
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                ev.status === "delivered"
                  ? "bg-emerald-100 text-emerald-800"
                  : ev.status === "failed"
                    ? "bg-rose-100 text-rose-800"
                    : "bg-slate-200 text-slate-700"
              }`}
            >
              {ev.status}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LoanRequestsSection() {
  const incoming = useQuery(api.loans.listIncomingRequests, {});
  const outgoing = useQuery(api.loans.listMyRequests, {});

  const approveLoan = useMutation(api.loans.approveLoan);
  const declineLoan = useMutation(api.loans.declineLoan);
  const markReturned = useMutation(api.loans.markLoanReturned);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function runAction(
    key: string,
    fn: () => Promise<unknown>,
  ) {
    setBusyKey(key);
    setErrorMsg(null);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(extractConvexErrorMessage(err));
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-8">
      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800"
        >
          {errorMsg}
        </div>
      )}

      <section aria-labelledby="incoming-loans-heading" className="space-y-3">
        <div>
          <h2
            id="incoming-loans-heading"
            className="text-lg font-semibold text-slate-900"
          >
            Incoming Requests on Your Tools
          </h2>
          <p className="text-xs text-slate-600">
            Approve, decline, or mark active loans as returned. State transitions
            dispatch signed webhooks to n8n.
          </p>
        </div>

        {incoming === undefined ? (
          <p className="text-sm text-slate-500">Loading incoming requests...</p>
        ) : incoming.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
            No incoming borrow requests yet.
          </p>
        ) : (
          <div className="space-y-3">
            {incoming.map((loan) => (
              <article
                key={loan._id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-slate-900">
                        {loan.toolName}
                      </h3>
                      <ToolCategoryBadge category={loan.toolCategory} />
                      <LoanStatusBadge status={loan.status} />
                    </div>
                    <p className="text-xs text-slate-600">
                      Borrower: <strong>{loan.borrowerDisplayName}</strong>{" "}
                      &middot; Window: {loan.startDate} &rarr; {loan.endDate}
                    </p>
                    {loan.note && (
                      <p className="text-xs italic text-slate-600">
                        &ldquo;{loan.note}&rdquo;
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {loan.status === "pending" && (
                      <>
                        <button
                          type="button"
                          disabled={busyKey === `approve:${loan._id}`}
                          onClick={() =>
                            void runAction(`approve:${loan._id}`, () =>
                              approveLoan({ loanId: loan._id as Id<"loans"> }),
                            )
                          }
                          className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `decline:${loan._id}`}
                          onClick={() =>
                            void runAction(`decline:${loan._id}`, () =>
                              declineLoan({ loanId: loan._id as Id<"loans"> }),
                            )
                          }
                          className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          Decline
                        </button>
                      </>
                    )}
                    {loan.status === "approved" && (
                      <button
                        type="button"
                        disabled={busyKey === `return:${loan._id}`}
                        onClick={() =>
                          void runAction(`return:${loan._id}`, () =>
                            markReturned({ loanId: loan._id as Id<"loans"> }),
                          )
                        }
                        className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        Mark Returned
                      </button>
                    )}
                  </div>
                </div>
                <AutomationActivityList events={loan.automationActivity} />
              </article>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="outgoing-loans-heading" className="space-y-3">
        <div>
          <h2
            id="outgoing-loans-heading"
            className="text-lg font-semibold text-slate-900"
          >
            Your Borrow Requests
          </h2>
          <p className="text-xs text-slate-600">
            Track lender responses and n8n webhook/overdue-reminder receipts.
          </p>
        </div>

        {outgoing === undefined ? (
          <p className="text-sm text-slate-500">Loading your requests...</p>
        ) : outgoing.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
            You have not requested any tools yet.
          </p>
        ) : (
          <div className="space-y-3">
            {outgoing.map((loan) => (
              <article
                key={loan._id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-slate-900">
                        {loan.toolName}
                      </h3>
                      <ToolCategoryBadge category={loan.toolCategory} />
                      <LoanStatusBadge status={loan.status} />
                      {loan.ownerTrustedLender && <TrustedLenderBadge />}
                    </div>
                    <p className="text-xs text-slate-600">
                      Lender: <strong>{loan.ownerDisplayName}</strong> &middot;
                      Dates: {loan.startDate} &rarr; {loan.endDate}
                    </p>
                  </div>
                </div>
                <AutomationActivityList events={loan.automationActivity} />
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
