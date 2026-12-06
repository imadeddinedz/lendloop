import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { ensureAuthenticatedUser, requireAuth } from "./lib/auth";
import {
  canDeleteTool,
  canEditOwnTool,
  sanitizePublicTool,
  type PublicToolView,
} from "./lib/domain";

const categoryValidator = v.union(
  v.literal("power-tools"),
  v.literal("garden"),
  v.literal("kitchen"),
  v.literal("camping"),
  v.literal("electronics"),
  v.literal("other"),
);

const conditionValidator = v.union(
  v.literal("new"),
  v.literal("good"),
  v.literal("fair"),
);

function normalizeToolText(
  value: string,
  field: string,
  minLen: number,
  maxLen: number,
): string {
  const trimmed = value.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    throw new ConvexError(
      `${field} must be between ${minLen} and ${maxLen} characters`,
    );
  }
  return trimmed;
}

/**
 * Intentionally unauthenticated public query.
 * Strictly strips owner identity, userId, email, borrower details, descriptions,
 * conditions, and internal timestamps — returning ONLY {_id, name, category, status}.
 */
export const listPublicCatalog = query({
  args: {
    category: v.optional(categoryValidator),
  },
  handler: async (ctx, args): Promise<PublicToolView[]> => {
    const rows = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", args.category!))
          .collect()
      : await ctx.db.query("tools").collect();

    return rows
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((tool) =>
        sanitizePublicTool({
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          status: tool.status,
        }),
      );
  },
});

export const listAuthenticatedCatalog = query({
  args: {
    category: v.optional(categoryValidator),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuth(ctx);
    const rows = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", args.category!))
          .collect()
      : await ctx.db.query("tools").collect();

    const ownerCache = new Map<
      string,
      { displayName: string; trustedLender: boolean }
    >();

    const enriched = await Promise.all(
      rows
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(async (tool) => {
          let ownerMeta = ownerCache.get(tool.ownerId);
          if (!ownerMeta) {
            const owner = await ctx.db.get(tool.ownerId);
            ownerMeta = {
              displayName: owner?.displayName ?? "Community Member",
              trustedLender: owner?.trustedLender ?? false,
            };
            ownerCache.set(tool.ownerId, ownerMeta);
          }

          return {
            _id: tool._id,
            name: tool.name,
            category: tool.category,
            condition: tool.condition,
            description: tool.description,
            status: tool.status,
            ownerDisplayName: ownerMeta.displayName,
            trustedLender: ownerMeta.trustedLender,
            isOwnedByViewer: auth.userRecord
              ? tool.ownerId === auth.userRecord._id
              : false,
            createdAt: tool.createdAt,
          };
        }),
    );

    return enriched;
  },
});

export const listMyListings = query({
  args: {},
  handler: async (ctx) => {
    const auth = await requireAuth(ctx);
    if (!auth.userRecord) {
      return [];
    }
    const viewerId = auth.userRecord._id;
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", viewerId))
      .collect();

    return await Promise.all(
      tools
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(async (tool) => {
          const loans = await ctx.db
            .query("loans")
            .withIndex("by_toolId", (q) => q.eq("toolId", tool._id))
            .collect();
          return {
            _id: tool._id,
            name: tool.name,
            category: tool.category,
            condition: tool.condition,
            description: tool.description,
            status: tool.status,
            createdAt: tool.createdAt,
            updatedAt: tool.updatedAt,
            pendingLoansCount: loans.filter((l) => l.status === "pending")
              .length,
            activeLoansCount: loans.filter((l) => l.status === "approved")
              .length,
          };
        }),
    );
  },
});

export const createTool = mutation({
  args: {
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await ensureAuthenticatedUser(ctx);
    const name = normalizeToolText(args.name, "Tool name", 2, 100);
    const description = normalizeToolText(
      args.description,
      "Description",
      5,
      1000,
    );
    const now = Date.now();
    return await ctx.db.insert("tools", {
      name,
      category: args.category,
      condition: args.condition,
      description,
      status: "available",
      ownerId: user._id,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const updateTool = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await ensureAuthenticatedUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new ConvexError("Tool not found");
    }
    if (!canEditOwnTool({ actorId: user._id, ownerId: tool.ownerId })) {
      throw new ConvexError("Forbidden: only the tool owner can edit this listing");
    }
    const name = normalizeToolText(args.name, "Tool name", 2, 100);
    const description = normalizeToolText(
      args.description,
      "Description",
      5,
      1000,
    );
    await ctx.db.patch(tool._id, {
      name,
      category: args.category,
      condition: args.condition,
      description,
      updatedAt: Date.now(),
    });
    return { ok: true };
  },
});

export const toggleToolAvailability = mutation({
  args: {
    toolId: v.id("tools"),
  },
  handler: async (ctx, args) => {
    const { user } = await ensureAuthenticatedUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new ConvexError("Tool not found");
    }
    if (!canEditOwnTool({ actorId: user._id, ownerId: tool.ownerId })) {
      throw new ConvexError(
        "Forbidden: only the tool owner can toggle availability",
      );
    }
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_toolId", (q) => q.eq("toolId", tool._id))
      .collect();
    if (loans.some((loan) => loan.status === "approved")) {
      throw new ConvexError(
        "Cannot toggle availability while an approved loan is active; mark it returned first",
      );
    }
    const nextStatus = tool.status === "available" ? "borrowed" : "available";
    await ctx.db.patch(tool._id, {
      status: nextStatus,
      updatedAt: Date.now(),
    });
    return { status: nextStatus };
  },
});

export const deleteTool = mutation({
  args: {
    toolId: v.id("tools"),
  },
  handler: async (ctx, args) => {
    const { user, role } = await ensureAuthenticatedUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new ConvexError("Tool not found");
    }
    if (
      !canDeleteTool({
        actorId: user._id,
        actorRole: role,
        ownerId: tool.ownerId,
      })
    ) {
      throw new ConvexError("Forbidden: not authorized to delete this listing");
    }
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_toolId", (q) => q.eq("toolId", tool._id))
      .collect();
    if (loans.some((loan) => loan.status === "approved")) {
      throw new ConvexError(
        "Cannot delete listing while an approved loan is active",
      );
    }
    const now = Date.now();
    for (const loan of loans) {
      if (loan.status === "pending") {
        await ctx.db.patch(loan._id, {
          status: "declined",
          updatedAt: now,
        });
      }
    }
    await ctx.db.delete(tool._id);
    return { ok: true };
  },
});
