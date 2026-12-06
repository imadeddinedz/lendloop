import { ConvexError } from "convex/values";
import type { UserIdentity } from "convex/server";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { resolveEffectiveRole, type UserRole } from "./domain";

export interface AuthSession {
  identity: UserIdentity;
  clerkId: string;
  role: UserRole;
  userRecord: Doc<"users"> | null;
}

export interface EnsuredAuthSession extends AuthSession {
  user: Doc<"users">;
}

function readIdentityRole(identity: UserIdentity): unknown {
  const record = identity as Record<string, unknown>;
  if (typeof record.role === "string") {
    return record.role;
  }
  const publicMeta = record.publicMetadata as Record<string, unknown> | undefined;
  if (publicMeta && typeof publicMeta.role === "string") {
    return publicMeta.role;
  }
  const metadata = record.metadata as Record<string, unknown> | undefined;
  if (metadata && typeof metadata.role === "string") {
    return metadata.role;
  }
  return undefined;
}

export function deriveDisplayName(identity: UserIdentity): string {
  const candidate =
    identity.name?.trim() ||
    identity.givenName?.trim() ||
    identity.nickname?.trim();
  if (candidate && candidate.length > 0) {
    return candidate.slice(0, 64);
  }
  return "Community Member";
}

export async function requireAuth(
  ctx: QueryCtx | MutationCtx,
): Promise<AuthSession> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError("Unauthorized: authentication required");
  }
  const userRecord = await ctx.db
    .query("users")
    .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
    .unique();

  const role = resolveEffectiveRole(
    userRecord?.role,
    readIdentityRole(identity),
  );

  return {
    identity,
    clerkId: identity.subject,
    role,
    userRecord,
  };
}

export async function ensureAuthenticatedUser(
  ctx: MutationCtx,
): Promise<EnsuredAuthSession> {
  const auth = await requireAuth(ctx);
  if (auth.userRecord) {
    return { ...auth, user: auth.userRecord };
  }

  const now = Date.now();
  const displayName = deriveDisplayName(auth.identity);
  const newUserId = await ctx.db.insert("users", {
    clerkId: auth.clerkId,
    displayName,
    role: auth.role,
    trustedLender: false,
    createdAt: now,
    updatedAt: now,
  });

  const created = await ctx.db.get(newUserId);
  if (!created) {
    throw new ConvexError("Failed to provision user profile");
  }
  return {
    ...auth,
    userRecord: created,
    user: created,
  };
}

export async function requireAdmin(
  ctx: QueryCtx | MutationCtx,
): Promise<AuthSession> {
  const auth = await requireAuth(ctx);
  if (auth.role !== "admin") {
    throw new ConvexError("Forbidden: admin role required");
  }
  return auth;
}
