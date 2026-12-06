import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { buildMinimizedLoanWebhookPayload } from "./lib/domain";
import { signCanonicalPayload, toOpaqueRecipientRef } from "./lib/security";

export const dispatchLoanEvent = internalAction({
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
    const context = await ctx.runQuery(
      internal.loans.getInternalDispatchContext,
      {
        loanId: args.loanId,
        eventType: args.eventType,
        actorUserId: args.actorUserId,
      },
    );
    if (!context) {
      return { delivered: false, reason: "loan_not_found" };
    }

    const eventId = `evt_${args.eventType}_${args.loanId}`;
    const webhookUrl = process.env.N8N_LOAN_WEBHOOK_URL?.trim();
    const secret = process.env.N8N_WEBHOOK_HMAC_SECRET?.trim();

    if (!webhookUrl || !secret) {
      await ctx.runMutation(internal.loans.recordAutomationReceiptInternal, {
        loanId: args.loanId,
        eventType: "notification_failed",
        idempotencyKey: `fail:${eventId}`,
        status: "failed",
        summary: "Outbound webhook skipped: N8N_LOAN_WEBHOOK_URL or HMAC secret unset",
        channel: "webhook",
      });
      return { delivered: false, reason: "webhook_not_configured" };
    }

    const recipientRef = await toOpaqueRecipientRef(context.recipientUserId);
    const payload = buildMinimizedLoanWebhookPayload({
      eventId,
      eventType: args.eventType,
      loanId: context.loanId,
      toolName: context.toolName,
      status: context.status,
      dueDate: context.dueDate,
      recipientRef,
    });

    const rawBody = JSON.stringify(payload);
    const signed = await signCanonicalPayload({ rawBody, secret });

    try {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...signed.headers,
        },
        body: rawBody,
      });

      if (!response.ok) {
        await ctx.runMutation(internal.loans.recordAutomationReceiptInternal, {
          loanId: args.loanId,
          eventType: "notification_failed",
          idempotencyKey: `fail:${eventId}:${response.status}`,
          status: "failed",
          summary: `Webhook returned HTTP ${response.status}`,
          channel: "webhook",
        });
        return { delivered: false, status: response.status };
      }

      await ctx.runMutation(internal.loans.recordAutomationReceiptInternal, {
        loanId: args.loanId,
        eventType: "notification_sent",
        idempotencyKey: `dispatch:${eventId}`,
        status: "delivered",
        summary: `Notification dispatched (${args.eventType})`,
        channel: "webhook",
      });

      return { delivered: true, eventId };
    } catch {
      await ctx.runMutation(internal.loans.recordAutomationReceiptInternal, {
        loanId: args.loanId,
        eventType: "notification_failed",
        idempotencyKey: `fail:${eventId}:network`,
        status: "failed",
        summary: "Webhook request failed due to network error",
        channel: "webhook",
      });
      return { delivered: false, reason: "network_error" };
    }
  },
});
