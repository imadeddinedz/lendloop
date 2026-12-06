"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { Id } from "../../convex/_generated/dataModel";
import { api } from "../../convex/_generated/api";
import {
  extractConvexErrorMessage,
  LoanStatusBadge,
  ToolStatusBadge,
  TrustedLenderBadge,
} from "./StatusBadges";

export function AdminPanelSection() {
  const lenders = useQuery(api.admin.listLenders, {});
  const allLoans = useQuery(api.admin.listAllLoans, {});
  const allTools = useQuery(api.tools.listAuthenticatedCatalog, {});

  const toggleTrusted = useMutation(api.admin.toggleTrustedLender);
  const removeListing = useMutation(api.admin.removeListingAsAdmin);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleToggleTrusted(userId: Id<"users">, current: boolean) {
    setBusyKey(`trust:${userId}`);
    setErrorMsg(null);
    try {
      await toggleTrusted({ userId, trustedLender: !current });
    } catch (err) {
      setErrorMsg(extractConvexErrorMessage(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRemoveTool(toolId: Id<"tools">) {
    setBusyKey(`remove:${toolId}`);
    setErrorMsg(null);
    try {
      await removeListing({ toolId });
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

      <section aria-labelledby="admin-lenders-heading" className="space-y-3">
        <h2
          id="admin-lenders-heading"
          className="text-lg font-semibold text-slate-900"
        >
          Community Members &amp; Trusted Lender Badges
        </h2>
        {lenders === undefined ? (
          <p className="text-sm text-slate-500">Loading members...</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Member</th>
                  <th className="px-4 py-3 font-semibold">Role</th>
                  <th className="px-4 py-3 font-semibold">Listings</th>
                  <th className="px-4 py-3 font-semibold">Trust Badge</th>
                  <th className="px-4 py-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lenders.map((member) => (
                  <tr key={member._id}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {member.displayName}
                    </td>
                    <td className="px-4 py-3 capitalize text-slate-600">
                      {member.role}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {member.listingCount}
                    </td>
                    <td className="px-4 py-3">
                      {member.trustedLender ? (
                        <TrustedLenderBadge />
                      ) : (
                        <span className="text-xs text-slate-500">Standard</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        disabled={busyKey === `trust:${member._id}`}
                        onClick={() =>
                          void handleToggleTrusted(
                            member._id as Id<"users">,
                            member.trustedLender,
                          )
                        }
                        className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {member.trustedLender
                          ? "Revoke Trusted"
                          : "Grant Trusted"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="admin-moderation-heading" className="space-y-3">
        <h2
          id="admin-moderation-heading"
          className="text-lg font-semibold text-slate-900"
        >
          Catalog Moderation
        </h2>
        {allTools === undefined ? (
          <p className="text-sm text-slate-500">Loading listings...</p>
        ) : allTools.length === 0 ? (
          <p className="text-sm text-slate-600">No catalog items present.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {allTools.map((tool) => (
              <div
                key={tool._id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"
              >
                <div>
                  <p className="font-semibold text-slate-900">{tool.name}</p>
                  <p className="text-xs text-slate-600">
                    Owner: {tool.ownerDisplayName}
                  </p>
                  <div className="mt-1">
                    <ToolStatusBadge status={tool.status} />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyKey === `remove:${tool._id}`}
                  onClick={() => void handleRemoveTool(tool._id)}
                  className="rounded-md border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="admin-loans-heading" className="space-y-3">
        <h2
          id="admin-loans-heading"
          className="text-lg font-semibold text-slate-900"
        >
          All Community Loans
        </h2>
        {allLoans === undefined ? (
          <p className="text-sm text-slate-500">Loading loan ledger...</p>
        ) : allLoans.length === 0 ? (
          <p className="text-sm text-slate-600">No loans recorded yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Tool</th>
                  <th className="px-4 py-3 font-semibold">Owner</th>
                  <th className="px-4 py-3 font-semibold">Borrower</th>
                  <th className="px-4 py-3 font-semibold">Dates</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Events</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allLoans.map((loan) => (
                  <tr key={loan._id}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {loan.toolName}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {loan.ownerDisplayName}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {loan.borrowerDisplayName}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {loan.startDate} &rarr; {loan.endDate}
                    </td>
                    <td className="px-4 py-3">
                      <LoanStatusBadge status={loan.status} />
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {loan.automationEventCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
