"use client";

import Link from "next/link";
import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { Wrench } from "lucide-react";
import { useRuntimeConfig } from "./Providers";

export function Navbar() {
  const { configured } = useRuntimeConfig();

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2 font-semibold text-slate-900 hover:text-teal-700"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-white">
              <Wrench className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>LendLoop</span>
          </Link>
          <nav aria-label="Primary" className="flex items-center gap-4 text-sm">
            <Link
              href="/"
              className="font-medium text-slate-600 hover:text-slate-900"
            >
              Public Catalog
            </Link>
            <Link
              href="/dashboard"
              className="font-medium text-slate-600 hover:text-slate-900"
            >
              Workspace
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {configured ? (
            <>
              <Show when="signed-out">
                <SignInButton mode="modal">
                  <button
                    type="button"
                    className="rounded-lg bg-teal-700 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-teal-800"
                  >
                    Sign in
                  </button>
                </SignInButton>
                <Link
                  href="/sign-up"
                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  Create account
                </Link>
              </Show>
              <Show when="signed-in">
                <Link
                  href="/dashboard"
                  className="rounded-lg border border-teal-700 px-3 py-1.5 text-sm font-medium text-teal-800 transition hover:bg-teal-50"
                >
                  Open Dashboard
                </Link>
                <UserButton />
              </Show>
            </>
          ) : (
            <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
              Auth &amp; Convex env setup pending
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
