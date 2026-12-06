"use client";

import { useState } from "react";
import Link from "next/link";
import { Show, SignInButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { Lock, ShieldCheck, Wrench } from "lucide-react";
import { api } from "../../convex/_generated/api";
import { CATEGORY_LABELS, TOOL_CATEGORIES, type ToolCategory } from "@/lib/domain";
import { useRuntimeConfig } from "./Providers";
import { ToolCategoryBadge, ToolStatusBadge } from "./StatusBadges";

function LivePublicCatalog({
  selectedCategory,
}: {
  selectedCategory: ToolCategory | "all";
}) {
  const tools = useQuery(api.tools.listPublicCatalog, {
    category: selectedCategory === "all" ? undefined : selectedCategory,
  });

  if (tools === undefined) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3].map((slot) => (
          <div
            key={slot}
            className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white p-5"
          />
        ))}
      </div>
    );
  }

  if (tools.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
        <p className="text-sm font-medium text-slate-700">
          No tools found in this category yet.
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Sign in to list neighborhood gear or switch filters above.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {tools.map((tool) => (
        <article
          key={tool._id}
          className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-teal-300"
        >
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900">{tool.name}</h3>
            <ToolStatusBadge status={tool.status} />
          </div>
          <div className="mt-4 flex items-center justify-between">
            <ToolCategoryBadge category={tool.category} />
            <span className="text-xs text-slate-500">
              Sign in for details &amp; booking
            </span>
          </div>
        </article>
      ))}
    </div>
  );
}

export function PublicDirectoryView() {
  const { configured, missingVars } = useRuntimeConfig();
  const [selectedCategory, setSelectedCategory] = useState<ToolCategory | "all">(
    "all",
  );

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Privacy-Minimized Public Board
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Borrow neighborhood tools without buying dust collectors.
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
              Browse available tools by category and status. For member safety,
              unauthenticated visitors see{" "}
              <strong className="font-semibold text-slate-800">
                strictly tool name, category, and availability
              </strong>{" "}
              — lender profiles, descriptions, and date reservations unlock once
              you sign in.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {configured ? (
              <>
                <Show when="signed-out">
                  <SignInButton mode="modal">
                    <button
                      type="button"
                      className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800"
                    >
                      Sign in to Borrow or Lend
                    </button>
                  </SignInButton>
                </Show>
                <Show when="signed-in">
                  <Link
                    href="/dashboard"
                    className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800"
                  >
                    <Wrench className="h-4 w-4" aria-hidden="true" />
                    Go to Workspace
                  </Link>
                </Show>
              </>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                <p className="flex items-center gap-1.5 font-semibold">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Environment Configuration Needed
                </p>
                <p className="mt-1">
                  Copy <code>.env.example</code> to <code>.env.local</code> and
                  set: {missingVars.join(", ")}.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="public-catalog-heading" className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <h2
            id="public-catalog-heading"
            className="text-lg font-semibold text-slate-900"
          >
            Public Tool Directory
          </h2>
          <div
            role="group"
            aria-label="Filter tools by category"
            className="flex flex-wrap gap-2"
          >
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                selectedCategory === "all"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              All
            </button>
            {TOOL_CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  selectedCategory === category
                    ? "bg-slate-900 text-white"
                    : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                {CATEGORY_LABELS[category]}
              </button>
            ))}
          </div>
        </div>

        {configured ? (
          <LivePublicCatalog selectedCategory={selectedCategory} />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            <p className="font-medium text-slate-900">
              Live Convex catalog inactive in offline mode
            </p>
            <p className="mt-1">
              Once <code>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> and{" "}
              <code>NEXT_PUBLIC_CONVEX_URL</code> are configured and{" "}
              <code>npx convex dev</code> is running, this view subscribes live to{" "}
              <code>api.tools.listPublicCatalog</code>.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
