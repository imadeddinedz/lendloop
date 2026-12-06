"use client";

import Link from "next/link";
import { SignUp } from "@clerk/nextjs";
import { useRuntimeConfig } from "@/components/Providers";

export default function SignUpPage() {
  const { configured, missingVars } = useRuntimeConfig();

  if (!configured) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-amber-200 bg-white p-6 text-sm text-slate-700 shadow-xs">
        <h1 className="text-lg font-semibold text-slate-900">
          Clerk Auth Not Configured
        </h1>
        <p className="mt-2">
          Configure {missingVars.join(", ")} in <code>.env.local</code> to enable
          registration.
        </p>
        <Link
          href="/"
          className="mt-4 inline-block font-medium text-teal-700 hover:underline"
        >
          &larr; Return to Public Catalog
        </Link>
      </div>
    );
  }

  return (
    <div className="flex justify-center py-6">
      <SignUp />
    </div>
  );
}
