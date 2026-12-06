import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { getTodayIsoUtc, parseIsoDateStrict } from "./lib/domain";
import {
  DEFAULT_MAX_SKEW_SECONDS,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  verifyCanonicalSignature,
} from "./lib/security";

const http = httpRouter();

function getMaxSkewSeconds(): number {
  const raw = process.env.LENDLOOP_HMAC_MAX_SKEW_SECONDS;
  if (!raw) {
    return DEFAULT_MAX_SKEW_SECONDS;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0
    ? Math.floor(parsed)
    : DEFAULT_MAX_SKEW_SECONDS;
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

async function authorizeHmacRequest(request: Request, rawBody: string) {
  const signatureHeader = request.headers.get(SIGNATURE_HEADER);
  const timestampHeader = request.headers.get(TIMESTAMP_HEADER);
  const secret = process.env.N8N_WEBHOOK_HMAC_SECRET;

  const verification = await verifyCanonicalSignature({
    rawBody,
    signatureHeader,
    timestampHeader,
    secret,
    maxSkewSeconds: getMaxSkewSeconds(),
  });

  if (!verification.ok) {
    const status = verification.reason === "missing_secret" ? 503 : 401;
    return {
      authorized: false as const,
      response: jsonResponse(
        {
          error:
            verification.reason === "missing_secret"
              ? "service_unavailable"
              : "unauthorized",
          reason: verification.reason,
        },
        status,
      ),
    };
  }

  return { authorized: true as const };
}

http.route({
  path: "/n8n/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const auth = await authorizeHmacRequest(request, "");
    if (!auth.authorized) {
      return auth.response;
    }

    const url = new URL(request.url);
    const asOfParam = url.searchParams.get("asOfDate");
    const asOfDate = asOfParam ?? getTodayIsoUtc();
    if (!parseIsoDateStrict(asOfDate)) {
      return jsonResponse(
        {
          error: "validation_error",
          message: "asOfDate must be a valid YYYY-MM-DD date",
        },
        400,
      );
    }

    const loans = await ctx.runQuery(internal.loans.listOverdueLoansInternal, {
      asOfDate,
    });

    return jsonResponse(
      {
        asOfDate,
        count: loans.length,
        loans,
      },
      200,
    );
  }),
});

http.route({
  path: "/n8n/reminder-receipt",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const rawBody = await request.text();
    const auth = await authorizeHmacRequest(request, rawBody);
    if (!auth.authorized) {
      return auth.response;
    }

    let parsed: Record<string, unknown>;
    try {
      const value = JSON.parse(rawBody);
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        return jsonResponse(
          { error: "validation_error", message: "Request body must be JSON object" },
          400,
        );
      }
      parsed = value as Record<string, unknown>;
    } catch {
      return jsonResponse(
        { error: "validation_error", message: "Malformed JSON body" },
        400,
      );
    }

    const loanId = typeof parsed.loanId === "string" ? parsed.loanId.trim() : "";
    const eventTypeRaw =
      typeof parsed.eventType === "string" ? parsed.eventType.trim() : "";
    const idempotencyKey =
      typeof parsed.idempotencyKey === "string"
        ? parsed.idempotencyKey.trim()
        : "";
    const reminderDate =
      typeof parsed.reminderDate === "string"
        ? parsed.reminderDate.trim()
        : undefined;
    const summary =
      typeof parsed.summary === "string" && parsed.summary.trim().length > 0
        ? parsed.summary.trim()
        : "Notification receipt recorded";
    const channel =
      typeof parsed.channel === "string" ? parsed.channel.trim() : "webhook";

    if (!loanId || !idempotencyKey) {
      return jsonResponse(
        {
          error: "validation_error",
          message: "loanId and idempotencyKey are required",
        },
        400,
      );
    }

    if (
      eventTypeRaw !== "notification_sent" &&
      eventTypeRaw !== "overdue_reminder_sent" &&
      eventTypeRaw !== "notification_failed"
    ) {
      return jsonResponse(
        {
          error: "validation_error",
          message:
            "eventType must be notification_sent, overdue_reminder_sent, or notification_failed",
        },
        400,
      );
    }

    if (reminderDate && !parseIsoDateStrict(reminderDate)) {
      return jsonResponse(
        {
          error: "validation_error",
          message: "reminderDate must be a valid YYYY-MM-DD date",
        },
        400,
      );
    }

    const result = await ctx.runMutation(
      internal.loans.recordAutomationReceiptInternal,
      {
        loanId,
        eventType: eventTypeRaw,
        idempotencyKey,
        reminderDate,
        status: eventTypeRaw === "notification_failed" ? "failed" : "delivered",
        summary,
        channel,
      },
    );

    if (!result.ok) {
      const status = result.reason === "loan_not_found" ? 404 : 400;
      return jsonResponse({ error: result.reason }, status);
    }

    return jsonResponse(
      {
        ok: true,
        duplicate: result.duplicate,
        eventId: result.eventId,
      },
      200,
    );
  }),
});

export default http;
