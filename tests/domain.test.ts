import { describe, expect, it } from "vitest";
import {
  buildLoanEventIdempotencyKey,
  buildMinimizedLoanWebhookPayload,
  buildOverdueReminderIdempotencyKey,
  canDecideLoan,
  canDeleteTool,
  canEditOwnTool,
  canTransitionLoanStatus,
  canViewLoan,
  parseIsoDateStrict,
  rangesOverlap,
  resolveEffectiveRole,
  sanitizePublicTool,
  validateBorrowEligibility,
  validateDateRange,
} from "../src/lib/domain";

describe("Date validation & calendar overlap checks", () => {
  it("parses strict ISO dates and rejects invalid calendar dates", () => {
    expect(parseIsoDateStrict("2024-02-29")).not.toBeNull();
    expect(parseIsoDateStrict("2026-02-29")).toBeNull();
    expect(parseIsoDateStrict("2026-02-30")).toBeNull();
    expect(parseIsoDateStrict("12/06/2026")).toBeNull();
  });

  it("enforces start bounds, end >= start, and 90-day maximum span", () => {
    expect(
      validateDateRange({
        startDate: "2026-12-05",
        endDate: "2026-12-08",
        minStartDate: "2026-12-06",
      }),
    ).toEqual({ ok: false, error: "Start date cannot be earlier than 2026-12-06" });

    expect(
      validateDateRange({
        startDate: "2026-12-10",
        endDate: "2026-12-09",
      }),
    ).toEqual({ ok: false, error: "End date must be on or after start date" });

    expect(
      validateDateRange({
        startDate: "2026-01-01",
        endDate: "2026-06-01",
      }),
    ).toEqual({ ok: false, error: "Loan duration cannot exceed 90 days" });

    expect(
      validateDateRange({
        startDate: "2026-12-06",
        endDate: "2026-12-10",
        minStartDate: "2026-12-06",
      }),
    ).toEqual({ ok: true });
  });

  it("detects inclusive date overlaps correctly", () => {
    expect(
      rangesOverlap("2026-12-10", "2026-12-12", "2026-12-12", "2026-12-15"),
    ).toBe(true);
    expect(
      rangesOverlap("2026-12-10", "2026-12-11", "2026-12-12", "2026-12-15"),
    ).toBe(false);
  });
});

describe("Loan eligibility & state machine transitions", () => {
  it("prevents self-borrowing, borrowed-tool requests, and overlapping dates", () => {
    expect(
      validateBorrowEligibility({
        ownerId: "u1",
        borrowerId: "u1",
        toolStatus: "available",
        startDate: "2026-12-10",
        endDate: "2026-12-11",
        existingApprovedLoans: [],
        todayIso: "2026-12-06",
      }),
    ).toEqual({ ok: false, error: "You cannot request to borrow your own tool" });

    expect(
      validateBorrowEligibility({
        ownerId: "u1",
        borrowerId: "u2",
        toolStatus: "borrowed",
        startDate: "2026-12-10",
        endDate: "2026-12-11",
        existingApprovedLoans: [],
        todayIso: "2026-12-06",
      }),
    ).toEqual({
      ok: false,
      error: "Tool is currently unavailable for borrowing",
    });

    expect(
      validateBorrowEligibility({
        ownerId: "u1",
        borrowerId: "u2",
        toolStatus: "available",
        startDate: "2026-12-10",
        endDate: "2026-12-14",
        existingApprovedLoans: [
          { startDate: "2026-12-12", endDate: "2026-12-16" },
        ],
        todayIso: "2026-12-06",
      }),
    ).toEqual({
      ok: false,
      error: "Selected dates overlap an existing approved loan",
    });

    expect(
      validateBorrowEligibility({
        ownerId: "u1",
        borrowerId: "u2",
        toolStatus: "available",
        startDate: "2026-12-17",
        endDate: "2026-12-19",
        existingApprovedLoans: [
          { startDate: "2026-12-12", endDate: "2026-12-16" },
        ],
        todayIso: "2026-12-06",
      }),
    ).toEqual({ ok: true });
  });

  it("enforces valid loan status transitions only", () => {
    expect(canTransitionLoanStatus("pending", "approved")).toBe(true);
    expect(canTransitionLoanStatus("pending", "declined")).toBe(true);
    expect(canTransitionLoanStatus("pending", "returned")).toBe(false);
    expect(canTransitionLoanStatus("approved", "returned")).toBe(true);
    expect(canTransitionLoanStatus("approved", "declined")).toBe(false);
    expect(canTransitionLoanStatus("declined", "approved")).toBe(false);
    expect(canTransitionLoanStatus("returned", "approved")).toBe(false);
  });
});

describe("RBAC authorization & data minimization", () => {
  it("resolves effective roles safely without trusting unknown strings", () => {
    expect(resolveEffectiveRole("admin", "user")).toBe("admin");
    expect(resolveEffectiveRole("user", "admin")).toBe("user");
    expect(resolveEffectiveRole(undefined, "admin")).toBe("admin");
    expect(resolveEffectiveRole(undefined, "superadmin")).toBe("user");
    expect(resolveEffectiveRole(undefined, undefined)).toBe("user");
  });

  it("enforces ownership and admin moderation guards", () => {
    expect(canEditOwnTool({ actorId: "u1", ownerId: "u1" })).toBe(true);
    expect(canEditOwnTool({ actorId: "u2", ownerId: "u1" })).toBe(false);

    expect(
      canDeleteTool({ actorId: "u2", actorRole: "user", ownerId: "u1" }),
    ).toBe(false);
    expect(
      canDeleteTool({ actorId: "u2", actorRole: "admin", ownerId: "u1" }),
    ).toBe(true);

    expect(canDecideLoan({ actorId: "owner1", ownerId: "owner1" })).toBe(true);
    expect(canDecideLoan({ actorId: "other", ownerId: "owner1" })).toBe(false);

    expect(
      canViewLoan({
        actorId: "stranger",
        actorRole: "user",
        ownerId: "o1",
        borrowerId: "b1",
      }),
    ).toBe(false);
    expect(
      canViewLoan({
        actorId: "b1",
        actorRole: "user",
        ownerId: "o1",
        borrowerId: "b1",
      }),
    ).toBe(true);
  });

  it("whitelists strictly _id, name, category, and status for public visitors", () => {
    const sanitized = sanitizePublicTool({
      _id: "tool_1",
      name: "Torque Wrench",
      category: "power-tools",
      status: "available",
      condition: "good",
      description: "Secret garage address inside",
      ownerId: "user_secret_123",
      createdAt: 123456,
      updatedAt: 123457,
    });

    expect(Object.keys(sanitized).sort()).toEqual([
      "_id",
      "category",
      "name",
      "status",
    ]);
    expect(sanitized).toEqual({
      _id: "tool_1",
      name: "Torque Wrench",
      category: "power-tools",
      status: "available",
    });
  });

  it("generates deterministic idempotency keys and minimized webhook payloads", () => {
    expect(buildOverdueReminderIdempotencyKey("loan_42", "2026-12-06")).toBe(
      "overdue:loan_42:2026-12-06",
    );
    expect(buildLoanEventIdempotencyKey("loan_approved", "loan_42")).toBe(
      "event:loan_approved:loan_42",
    );

    const payload = buildMinimizedLoanWebhookPayload({
      eventId: "evt_1",
      eventType: "approved",
      loanId: "loan_42",
      toolName: "Rotary Hammer",
      status: "approved",
      dueDate: "2026-12-10",
      recipientRef: "usr_a1b2c3d4e5f6",
    });
    expect(Object.keys(payload).sort()).toEqual([
      "dueDate",
      "eventId",
      "eventType",
      "loanId",
      "recipientRef",
      "status",
      "toolName",
    ]);
  });
});
