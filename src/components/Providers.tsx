"use client";

import React, { createContext, useContext, useMemo } from "react";
import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";

export interface RuntimeConfigState {
  configured: boolean;
  missingVars: string[];
}

const RuntimeConfigContext = createContext<RuntimeConfigState>({
  configured: false,
  missingVars: [],
});

export function useRuntimeConfig(): RuntimeConfigState {
  return useContext(RuntimeConfigContext);
}

function isConfiguredUrl(value: string | undefined): value is string {
  if (!value) {
    return false;
  }
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed.includes("replace-with-") ||
    trimmed.includes("replace_with_")
  ) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isConfiguredKey(value: string | undefined): value is string {
  if (!value) {
    return false;
  }
  const trimmed = value.trim();
  return (
    trimmed.length > 0 &&
    !trimmed.startsWith("replace_with_") &&
    !trimmed.includes("replace-with-")
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  const clerkKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;

  const missingVars = useMemo(() => {
    const missing: string[] = [];
    if (!isConfiguredKey(clerkKey)) {
      missing.push("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY");
    }
    if (!isConfiguredUrl(convexUrl)) {
      missing.push("NEXT_PUBLIC_CONVEX_URL");
    }
    return missing;
  }, [clerkKey, convexUrl]);

  const configured = missingVars.length === 0;

  const convexClient = useMemo(() => {
    if (!configured || !isConfiguredUrl(convexUrl)) {
      return null;
    }
    return new ConvexReactClient(convexUrl);
  }, [configured, convexUrl]);

  if (!configured || !convexClient || !clerkKey) {
    return (
      <RuntimeConfigContext.Provider value={{ configured: false, missingVars }}>
        {children}
      </RuntimeConfigContext.Provider>
    );
  }

  return (
    <RuntimeConfigContext.Provider value={{ configured: true, missingVars: [] }}>
      <ClerkProvider publishableKey={clerkKey}>
        <ConvexProviderWithClerk client={convexClient} useAuth={useAuth}>
          {children}
        </ConvexProviderWithClerk>
      </ClerkProvider>
    </RuntimeConfigContext.Provider>
  );
}
