import { describe, expect, it } from "vitest";
import {
  computeCanonicalHmacHex,
  constantTimeEqual,
  SIGNATURE_HEADER,
  signCanonicalPayload,
  TIMESTAMP_HEADER,
  toOpaqueRecipientRef,
  verifyCanonicalSignature,
} from "../src/lib/hmac";

const TEST_SECRET =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("LendLoop bidirectional webhook HMAC security", () => {
  it("signs and verifies a canonical timestamp.rawBody payload", async () => {
    const rawBody = JSON.stringify({
      loanId: "loan_123",
      eventType: "overdue_reminder_sent",
    });
    const nowSec = 1_765_000_000;

    const signed = await signCanonicalPayload({
      rawBody,
      secret: TEST_SECRET,
      timestampSeconds: nowSec,
    });

    expect(signed.headers[SIGNATURE_HEADER]).toBe(signed.signature);
    expect(signed.headers[TIMESTAMP_HEADER]).toBe(String(nowSec));

    const verified = await verifyCanonicalSignature({
      rawBody,
      signatureHeader: signed.signature,
      timestampHeader: signed.timestamp,
      secret: TEST_SECRET,
      nowSeconds: nowSec + 45,
      maxSkewSeconds: 300,
    });

    expect(verified).toEqual({ ok: true, timestamp: nowSec });
  });

  it("rejects body tampering", async () => {
    const rawBody = JSON.stringify({ loanId: "loan_1", status: "approved" });
    const nowSec = 1_765_000_000;
    const signed = await signCanonicalPayload({
      rawBody,
      secret: TEST_SECRET,
      timestampSeconds: nowSec,
    });

    const verified = await verifyCanonicalSignature({
      rawBody: JSON.stringify({ loanId: "loan_2", status: "approved" }),
      signatureHeader: signed.signature,
      timestampHeader: signed.timestamp,
      secret: TEST_SECRET,
      nowSeconds: nowSec,
    });

    expect(verified).toEqual({ ok: false, reason: "signature_mismatch" });
  });

  it("rejects stale or future-dated timestamps outside the replay window", async () => {
    const rawBody = "{}";
    const nowSec = 1_765_000_000;
    const signed = await signCanonicalPayload({
      rawBody,
      secret: TEST_SECRET,
      timestampSeconds: nowSec,
    });

    const stale = await verifyCanonicalSignature({
      rawBody,
      signatureHeader: signed.signature,
      timestampHeader: signed.timestamp,
      secret: TEST_SECRET,
      nowSeconds: nowSec + 301,
      maxSkewSeconds: 300,
    });
    expect(stale).toEqual({ ok: false, reason: "timestamp_out_of_window" });

    const future = await verifyCanonicalSignature({
      rawBody,
      signatureHeader: signed.signature,
      timestampHeader: signed.timestamp,
      secret: TEST_SECRET,
      nowSeconds: nowSec - 301,
      maxSkewSeconds: 300,
    });
    expect(future).toEqual({ ok: false, reason: "timestamp_out_of_window" });
  });

  it("rejects missing secret, missing headers, malformed timestamp, and invalid hex format", async () => {
    expect(
      await verifyCanonicalSignature({
        rawBody: "{}",
        signatureHeader: "abc",
        timestampHeader: "123",
        secret: "   ",
      }),
    ).toEqual({ ok: false, reason: "missing_secret" });

    expect(
      await verifyCanonicalSignature({
        rawBody: "{}",
        signatureHeader: "",
        timestampHeader: "123",
        secret: TEST_SECRET,
      }),
    ).toEqual({ ok: false, reason: "missing_headers" });

    expect(
      await verifyCanonicalSignature({
        rawBody: "{}",
        signatureHeader: "a".repeat(64),
        timestampHeader: "not-a-timestamp",
        secret: TEST_SECRET,
      }),
    ).toEqual({ ok: false, reason: "invalid_timestamp" });

    expect(
      await verifyCanonicalSignature({
        rawBody: "{}",
        signatureHeader: "not-hex",
        timestampHeader: "1765000000",
        secret: TEST_SECRET,
        nowSeconds: 1_765_000_000,
      }),
    ).toEqual({ ok: false, reason: "invalid_signature_format" });
  });

  it("compares digests in constant time", () => {
    expect(constantTimeEqual("abc123", "abc123")).toBe(true);
    expect(constantTimeEqual("abc123", "abc124")).toBe(false);
    expect(constantTimeEqual("abc123", "abc12")).toBe(false);
  });

  it("produces canonical lowercase hex HMACs", async () => {
    const digest = await computeCanonicalHmacHex(
      "1765000000",
      '{"ping":true}',
      TEST_SECRET,
    );
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
  });

  it("derives opaque non-PII recipient references", async () => {
    const refA = await toOpaqueRecipientRef("user_2abcXYZ");
    const refB = await toOpaqueRecipientRef("user_2abcXYZ");
    const refC = await toOpaqueRecipientRef("user_9different");

    expect(refA).toMatch(/^usr_[0-9a-f]{12}$/);
    expect(refA).toBe(refB);
    expect(refA).not.toBe(refC);
    expect(refA).not.toContain("2abcXYZ");
  });
});
