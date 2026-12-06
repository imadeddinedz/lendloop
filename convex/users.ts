import { mutation, query } from "./_generated/server";
import {
  deriveDisplayName,
  ensureAuthenticatedUser,
  requireAuth,
} from "./lib/auth";

export const ensureCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const { user, identity } = await ensureAuthenticatedUser(ctx);
    const nextDisplayName = deriveDisplayName(identity);
    if (nextDisplayName !== user.displayName) {
      await ctx.db.patch(user._id, {
        displayName: nextDisplayName,
        updatedAt: Date.now(),
      });
    }
    return {
      _id: user._id,
      displayName: nextDisplayName,
      role: user.role,
      trustedLender: user.trustedLender,
    };
  },
});

export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    const auth = await requireAuth(ctx);
    if (!auth.userRecord) {
      return {
        _id: null,
        displayName: deriveDisplayName(auth.identity),
        role: auth.role,
        trustedLender: false,
      };
    }
    return {
      _id: auth.userRecord._id,
      displayName: auth.userRecord.displayName,
      role: auth.role,
      trustedLender: auth.userRecord.trustedLender,
    };
  },
});
