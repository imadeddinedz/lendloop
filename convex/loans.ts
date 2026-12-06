import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type QueryCtx,
} from "./_generated/server";
import { ensureAuthenticatedUser, requireAuth } from "./lib/auth";
import {
  buildLoanEventIdempotencyKey,
  buildOverdueReminderIdempotencyKey,
  canDecideLoan,
  canTransitionLoanStatus,
  getTodayIsoUtc,
  parseIsoDateStrict,
  rangesOverlap,
  validateBorrowEligibility,
  type LoanEventType,
} from "./lib/domain";
import { toOpaqueRecipientRef } from "./lib/security";

async function loadRecentAutomationEvents(
  ctx: QueryCtx,
  loanId: Id<"loans">,
) {
  const events = await ctx.db
    .query("automationEvents")
    .withIndex("by_loanId", (q) => q.eq("loanId", loanId))
    .collect();

  return events
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 5)
    .map((event) => ({
      _id: event._id,
      eventType: event.eventType,
      status: event.status,
      summary: event.summary,
      reminderDate: event.reminderDate ?? null,
      createdAt: event.createdAt,
    }));
}

export const listMyRequests = query({
  args: {},
  handler: async (ctx) => {
    const auth = await requireAuth(ctx);
    if (!auth.userRecord) {
      return [];
    }
    const borrowerId = auth.userRecord._id;
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrowerId", (q) => q.eq("borrowerId", borrowerId))
      .collect();

    return await Promise.all(
      loans
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(async (loan) => {
          const [tool, owner, automationActivity] = await Promise.all([
            ctx.db.get(loan.toolId),
            ctx.db.get(loan.ownerId),
            loadRecentAutomationEvents(ctx, loan._id),
          ]);
          return {
            _id: loan._id,
            toolId: loan.toolId,
            toolName: tool?.name ?? loan.toolNameSnapshot ?? "Removed tool",
            toolCategory: tool?.category ?? "other",
            ownerDisplayName: owner?.displayName ?? "Community Member",
            ownerTrustedLender: owner?.trustedLender ?? false,
            startDate: loan.startDate,
            endDate: loan.endDate,
            status: loan.status,
            note: loan.note ?? null,
            createdAt: loan.createdAt,
            updatedAt: loan.updatedAt,
            automationActivity,
          };
        }),
    );
  },
});

export const listIncomingRequests = query({
  args: {},
  handler: async (ctx) => {
    const auth = await requireAuth(ctx);
    if (!auth.userRecord) {
      return [];
    }
    const ownerId = auth.userRecord._id;
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
      .collect();

    return await Promise.all(
      loans
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(async (loan) => {
          const [tool, borrower, automationActivity] = await Promise.all([
            ctx.db.get(loan.toolId),
            ctx.db.get(loan.borrowerId),
            loadRecentAutomationEvents(ctx, loan._id),
          ]);
          return {
            _id: loan._id,
            toolId: loan.toolId,
            toolName: tool?.name ?? loan.toolNameSnapshot ?? "Removed tool",
            toolCategory: tool?.category ?? "other",
            borrowerDisplayName: borrower?.displayName ?? "Community Member",
            startDate: loan.startDate,
            endDate: loan.endDate,
            status: loan.status,
            note: loan.note ?? null,
            createdAt: loan.createdAt,
            updatedAt: loan.updatedAt,
            automationActivity,
          };
        }),
    );
  },
});

export const requestLoan = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await ensureAuthenticatedUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new ConvexError("Tool not found");
    }

    const existingLoans = await ctx.db
      .query("loans")
      .withIndex("by_toolId", (q) => q.eq("toolId", tool._id))
      .collect();

    const approvedLoans = existingLoans.filter((l) => l.status === "approved");
    const todayIso = getTodayIsoUtc();
    const eligibility = validateBorrowEligibility({
      ownerId: tool.ownerId,
      borrowerId: user._id,
      toolStatus: tool.status,
      startDate: args.startDate,
      endDate: args.endDate,
      existingApprovedLoans: approvedLoans,
      todayIso,
    });
    if (!eligibility.ok) {
      throw new ConvexError(eligibility.error);
    }

    const duplicatePending = existingLoans.some(
      (loan) =>
        loan.borrowerId === user._id &&
        loan.status === "pending" &&
        rangesOverlap(
          args.startDate,
          args.endDate,
          loan.startDate,
          loan.endDate,
        ),
    );
    if (duplicatePending) {
      throw new ConvexError(
        "You already have a pending request for overlapping dates on this tool",
      );
    }

    const sanitizedNote = args.note?.trim().slice(0, 300);
    const now = Date.now();
    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      toolNameSnapshot: tool.name,
      ownerId: tool.ownerId,
      borrowerId: user._id,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      note: sanitizedNote && sanitizedNote.length > 0 ? sanitizedNote : undefined,
      createdAt: now,
      updatedAt: now,
    });

    const eventType: LoanEventType = "loan_requested";
    await ctx.db.insert("automationEvents", {
      loanId,
      eventType,
      idempotencyKey: buildLoanEventIdempotencyKey(eventType, loanId),
      status: "queued",
      summary: "Loan request queued for notification",
      channel: "webhook",
      createdAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.notifications.dispatchLoanEvent, {
      loanId,
      eventType: "requested",
      actorUserId: user._id,
    });

    return loanId;
  },
});

export const approveLoan = mutation({
  args: {
    loanId: v.id("loans"),
  },
  handler: async (ctx, args) => {
    const { user } = await ensureAuthenticatedUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new ConvexError("Loan request not found");
    }
    if (!canDecideLoan({ actorId: user._id, ownerId: loan.ownerId })) {
      throw new ConvexError("Forbidden: only the tool owner can approve loans");
    }
    if (!canTransitionLoanStatus(loan.status, "approved")) {
      throw new ConvexError(
        `Invalid state transition from "${loan.status}" to "approved"`,
      );
    }

    const tool = await ctx.db.get(loan.toolId);
    if (!tool) {
      throw new ConvexError("Associated tool no longer exists");
    }
    if (tool.status !== "available") {
      throw new ConvexError("Tool is not currently available for approval");
    }

    const toolLoans = await ctx.db
      .query("loans")
      .withIndex("by_toolId", (q) => q.eq("toolId", tool._id))
      .collect();
    const overlapsApproved = toolLoans.some(
      (other) =>
        other._id !== loan._id &&
        other.status === "approved" &&
        rangesOverlap(
          loan.startDate,
          loan.endDate,
          other.startDate,
          other.endDate,
        ),
    );
    if (overlapsApproved) {
      throw new ConvexError(
        "Cannot approve: dates overlap another active approved loan",
      );
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "approved",
      approvedAt: now,
      updatedAt: now,
    });
    await ctx.db.patch(tool._id, {
      status: "borrowed",
      updatedAt: now,
    });

    const eventType: LoanEventType = "loan_approved";
    await ctx.db.insert("automationEvents", {
      loanId: loan._id,
      eventType,
      idempotencyKey: buildLoanEventIdempotencyKey(eventType, loan._id),
      status: "queued",
      summary: "Approval queued for notification",
      channel: "webhook",
      createdAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.notifications.dispatchLoanEvent, {
      loanId: loan._id,
      eventType: "approved",
      actorUserId: user._id,
    });

    return { ok: true };
  },
});

export const declineLoan = mutation({
  args: {
    loanId: v.id("loans"),
  },
  handler: async (ctx, args) => {
    const { user } = await ensureAuthenticatedUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new ConvexError("Loan request not found");
    }
    if (!canDecideLoan({ actorId: user._id, ownerId: loan.ownerId })) {
      throw new ConvexError("Forbidden: only the tool owner can decline loans");
    }
    if (!canTransitionLoanStatus(loan.status, "declined")) {
      throw new ConvexError(
        `Invalid state transition from "${loan.status}" to "declined"`,
      );
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "declined",
      updatedAt: now,
    });

    const eventType: LoanEventType = "loan_declined";
    await ctx.db.insert("automationEvents", {
      loanId: loan._id,
      eventType,
      idempotencyKey: buildLoanEventIdempotencyKey(eventType, loan._id),
      status: "queued",
      summary: "Decline notice queued for notification",
      channel: "webhook",
      createdAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.notifications.dispatchLoanEvent, {
      loanId: loan._id,
      eventType: "declined",
      actorUserId: user._id,
    });

    return { ok: true };
  },
});

export const markLoanReturned = mutation({
  args: {
    loanId: v.id("loans"),
  },
  handler: async (ctx, args) => {
    const { user } = await ensureAuthenticatedUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new ConvexError("Loan record not found");
    }
    if (!canDecideLoan({ actorId: user._id, ownerId: loan.ownerId })) {
      throw new ConvexError(
        "Forbidden: only the tool owner can mark a loan returned",
      );
    }
    if (!canTransitionLoanStatus(loan.status, "returned")) {
      throw new ConvexError(
        `Invalid state transition from "${loan.status}" to "returned"`,
      );
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "returned",
      returnedAt: now,
      updatedAt: now,
    });

    const tool = await ctx.db.get(loan.toolId);
    if (tool) {
      await ctx.db.patch(tool._id, {
        status: "available",
        updatedAt: now,
      });
    }

    const eventType: LoanEventType = "loan_returned";
    await ctx.db.insert("automationEvents", {
      loanId: loan._id,
      eventType,
      idempotencyKey: buildLoanEventIdempotencyKey(eventType, loan._id),
      status: "queued",
      summary: "Return confirmation queued for notification",
      channel: "webhook",
      createdAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.notifications.dispatchLoanEvent, {
      loanId: loan._id,
      eventType: "returned",
      actorUserId: user._id,
    });

    return { ok: true };
  },
});

export const getInternalDispatchContext = internalQuery({
  args: {
    loanId: v.id("loans"),
    eventType: v.union(
      v.literal("requested"),
      v.literal("approved"),
      v.literal("declined"),
      v.literal("returned"),
    ),
    actorUserId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      return null;
    }

    const expectedActorId =
      args.eventType === "requested" ? loan.borrowerId : loan.ownerId;
    if (args.actorUserId !== expectedActorId) {
      throw new ConvexError(
        "Forbidden: actor not authorized to dispatch loan event",
      );
    }

    const tool = await ctx.db.get(loan.toolId);
    const recipientUserId =
      args.eventType === "requested" ? loan.ownerId : loan.borrowerId;

    return {
      loanId: loan._id,
      toolName: tool?.name ?? loan.toolNameSnapshot ?? "LendLoop Tool",
      status: loan.status,
      dueDate: loan.endDate,
      recipientUserId,
    };
  },
});

export const listOverdueLoansInternal = internalQuery({
  args: {
    asOfDate: v.string(),
  },
  handler: async (ctx, args) => {
    const asOfDt = parseIsoDateStrict(args.asOfDate);
    if (!asOfDt) {
      throw new ConvexError("Invalid asOfDate format");
    }

    const approvedLoans = await ctx.db
      .query("loans")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .collect();

    const overdue = approvedLoans.filter((loan) => loan.endDate < args.asOfDate);

    return await Promise.all(
      overdue.map(async (loan) => {
        const tool = await ctx.db.get(loan.toolId);
        const endDt = parseIsoDateStrict(loan.endDate);
        const daysOverdue = endDt
          ? Math.max(
              1,
              Math.round(
                (asOfDt.getTime() - endDt.getTime()) / (24 * 60 * 60 * 1000),
              ),
            )
          : 1;
        return {
          loanId: loan._id,
          toolName: tool?.name ?? loan.toolNameSnapshot ?? "Borrowed Tool",
          dueDate: loan.endDate,
          daysOverdue,
          recipientRef: await toOpaqueRecipientRef(loan.borrowerId),
          reminderDate: args.asOfDate,
          idempotencyKey: buildOverdueReminderIdempotencyKey(
            loan._id,
            args.asOfDate,
          ),
        };
      }),
    );
  },
});

export const recordAutomationReceiptInternal = internalMutation({
  args: {
    loanId: v.string(),
    eventType: v.union(
      v.literal("notification_sent"),
      v.literal("overdue_reminder_sent"),
      v.literal("notification_failed"),
    ),
    idempotencyKey: v.string(),
    reminderDate: v.optional(v.string()),
    status: v.union(v.literal("delivered"), v.literal("failed")),
    summary: v.string(),
    channel: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const normalizedLoanId = ctx.db.normalizeId("loans", args.loanId);
    if (!normalizedLoanId) {
      return {
        ok: false as const,
        reason: "loan_not_found" as const,
      };
    }

    const loan = await ctx.db.get(normalizedLoanId);
    if (!loan) {
      return {
        ok: false as const,
        reason: "loan_not_found" as const,
      };
    }

    const effectiveKey =
      args.eventType === "overdue_reminder_sent" && args.reminderDate
        ? buildOverdueReminderIdempotencyKey(
            normalizedLoanId,
            args.reminderDate,
          )
        : args.idempotencyKey.trim();

    if (effectiveKey.length === 0) {
      return {
        ok: false as const,
        reason: "missing_idempotency_key" as const,
      };
    }

    const existingByKey = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotencyKey", (q) =>
        q.eq("idempotencyKey", effectiveKey),
      )
      .first();

    if (existingByKey) {
      return {
        ok: true as const,
        duplicate: true as const,
        eventId: existingByKey._id,
      };
    }

    if (args.eventType === "overdue_reminder_sent" && args.reminderDate) {
      const loanEvents = await ctx.db
        .query("automationEvents")
        .withIndex("by_loanId", (q) => q.eq("loanId", normalizedLoanId))
        .collect();
      const existingReminder = loanEvents.find(
        (ev) =>
          ev.eventType === "overdue_reminder_sent" &&
          ev.reminderDate === args.reminderDate,
      );
      if (existingReminder) {
        return {
          ok: true as const,
          duplicate: true as const,
          eventId: existingReminder._id,
        };
      }
    }

    const safeSummary = args.summary.trim().slice(0, 200) || "Automation event";
    const eventId = await ctx.db.insert("automationEvents", {
      loanId: normalizedLoanId,
      eventType: args.eventType,
      idempotencyKey: effectiveKey,
      reminderDate: args.reminderDate,
      status: args.status,
      summary: safeSummary,
      channel: args.channel?.trim().slice(0, 40),
      createdAt: Date.now(),
    });

    return {
      ok: true as const,
      duplicate: false as const,
      eventId,
    };
  },
});
