import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";

export const listAllLoans = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").collect();

    return await Promise.all(
      loans
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(async (loan) => {
          const [tool, owner, borrower, events] = await Promise.all([
            ctx.db.get(loan.toolId),
            ctx.db.get(loan.ownerId),
            ctx.db.get(loan.borrowerId),
            ctx.db
              .query("automationEvents")
              .withIndex("by_loanId", (q) => q.eq("loanId", loan._id))
              .collect(),
          ]);

          return {
            _id: loan._id,
            toolId: loan.toolId,
            toolName: tool?.name ?? loan.toolNameSnapshot ?? "Removed tool",
            ownerDisplayName: owner?.displayName ?? "Community Member",
            ownerTrustedLender: owner?.trustedLender ?? false,
            borrowerDisplayName: borrower?.displayName ?? "Community Member",
            startDate: loan.startDate,
            endDate: loan.endDate,
            status: loan.status,
            automationEventCount: events.length,
            createdAt: loan.createdAt,
            updatedAt: loan.updatedAt,
          };
        }),
    );
  },
});

export const listLenders = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").collect();
    return await Promise.all(
      users
        .sort((a, b) => a.createdAt - b.createdAt)
        .map(async (u) => {
          const tools = await ctx.db
            .query("tools")
            .withIndex("by_ownerId", (q) => q.eq("ownerId", u._id))
            .collect();
          return {
            _id: u._id,
            displayName: u.displayName,
            role: u.role,
            trustedLender: u.trustedLender,
            listingCount: tools.length,
            createdAt: u.createdAt,
          };
        }),
    );
  },
});

export const toggleTrustedLender = mutation({
  args: {
    userId: v.id("users"),
    trustedLender: v.boolean(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const target = await ctx.db.get(args.userId);
    if (!target) {
      throw new ConvexError("User not found");
    }
    await ctx.db.patch(target._id, {
      trustedLender: args.trustedLender,
      updatedAt: Date.now(),
    });
    return { ok: true, trustedLender: args.trustedLender };
  },
});

export const removeListingAsAdmin = mutation({
  args: {
    toolId: v.id("tools"),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new ConvexError("Tool not found");
    }

    const loans = await ctx.db
      .query("loans")
      .withIndex("by_toolId", (q) => q.eq("toolId", tool._id))
      .collect();
    if (loans.some((loan) => loan.status === "approved")) {
      throw new ConvexError(
        "Cannot remove a listing while an approved loan is active",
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
