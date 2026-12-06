"use client";

import { useEffect, useRef, useState } from "react";
import { SignInButton } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { AdminPanelSection } from "./AdminPanelSection";
import { CatalogBorrowSection } from "./CatalogBorrowSection";
import { LoanRequestsSection } from "./LoanRequestsSection";
import { MyListingsSection } from "./MyListingsSection";
import { useRuntimeConfig } from "./Providers";
import { extractConvexErrorMessage, TrustedLenderBadge } from "./StatusBadges";

type WorkspaceTab = "catalog" | "listings" | "loans" | "admin";

function AuthenticatedWorkspace() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const ensureCurrentUser = useMutation(api.users.ensureCurrentUser);
  const currentUser = useQuery(
    api.users.getCurrentUser,
    isAuthenticated ? {} : "skip",
  );

  const [tab, setTab] = useState<WorkspaceTab>("catalog");
  const [provisionError, setProvisionError] = useState<string | null>(null);
  const provisionedRef = useRef(false);

  useEffect(() => {
    if (!isAuthenticated) {
      provisionedRef.current = false;
      return;
    }
    if (provisionedRef.current) {
      return;
    }
    provisionedRef.current = true;
    void ensureCurrentUser({}).catch((err) => {
      provisionedRef.current = false;
      setProvisionError(extractConvexErrorMessage(err));
    });
  }, [ensureCurrentUser, isAuthenticated]);

  if (isLoading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
        Verifying session with Clerk and Convex...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
        <h1 className="text-xl font-bold text-slate-900">
          Sign in to access your LendLoop Workspace
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          List neighborhood tools, submit borrow date requests, approve incoming
          loans, and view automated n8n notification activity.
        </p>
        <div className="mt-5">
          <SignInButton mode="modal">
            <button
              type="button"
              className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Sign in with Clerk
            </button>
          </SignInButton>
        </div>
      </div>
    );
  }

  const isAdmin = currentUser?.role === "admin";
  const tabs: Array<{ id: WorkspaceTab; label: string }> = [
    { id: "catalog", label: "Borrow Catalog" },
    { id: "listings", label: "My Listings" },
    { id: "loans", label: "Loan Requests & Activity" },
  ];
  if (isAdmin) {
    tabs.push({ id: "admin", label: "Admin Panel" });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Member Workspace
          </h1>
          <p className="text-xs text-slate-600">
            Signed in as{" "}
            <strong className="text-slate-900">
              {currentUser?.displayName ?? "Community Member"}
            </strong>{" "}
            ({currentUser?.role ?? "user"})
          </p>
        </div>
        {currentUser?.trustedLender && <TrustedLenderBadge />}
      </div>

      {provisionError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800"
        >
          {provisionError}
        </div>
      )}

      <div
        role="tablist"
        aria-label="Workspace sections"
        className="flex flex-wrap gap-2 border-b border-slate-200 pb-3"
      >
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              tab === item.id
                ? "bg-slate-900 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "catalog" && <CatalogBorrowSection />}
      {tab === "listings" && <MyListingsSection />}
      {tab === "loans" && <LoanRequestsSection />}
      {tab === "admin" && isAdmin && <AdminPanelSection />}
    </div>
  );
}

export function DashboardWorkspace() {
  const { configured, missingVars } = useRuntimeConfig();

  if (!configured) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-amber-200 bg-white p-6 text-sm text-slate-700 shadow-xs">
        <h1 className="text-lg font-semibold text-slate-900">
          Configure Clerk &amp; Convex to Unlock the Workspace
        </h1>
        <p className="mt-2">
          Missing or placeholder environment variables:{" "}
          <code>{missingVars.join(", ")}</code>.
        </p>
        <p className="mt-2 text-xs text-slate-600">
          Follow the setup instructions in <code>README.md</code> and{" "}
          <code>.env.example</code>.
        </p>
      </div>
    );
  }

  return <AuthenticatedWorkspace />;
}
