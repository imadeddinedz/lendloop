export const SIGNATURE_HEADER = "X-LendLoop-Signature";
export const TIMESTAMP_HEADER = "X-LendLoop-Timestamp";
export const DEFAULT_MAX_SKEW_SECONDS = 300;

export type SignatureFailureReason =
  | "missing_secret"
  | "missing_headers"
  | "invalid_timestamp"
  | "timestamp_out_of_window"
  | "invalid_signature_format"
  | "signature_mismatch";

export type SignatureVerificationResult =
  | { ok: true; timestamp: number }
  | { ok: false; reason: SignatureFailureReason };

const textEncoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

/**
 * Constant-time equality comparison for ASCII strings (e.g. hex HMAC digests).
 * Evaluates every position up to the max length so length mismatches also
 * execute in fixed work per character without early-return short-circuiting.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    const codeA = i < a.length ? a.charCodeAt(i) : 0;
    const codeB = i < b.length ? b.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

/**
 * Computes HMAC-SHA256 hex digest over `${timestamp}.${rawBody}` using Web Crypto
 * so the exact same implementation runs in Convex V8 isolates and Node.js.
 */
export async function computeCanonicalHmacHex(
  timestamp: string | number,
  rawBody: string,
  secret: string,
): Promise<string> {
  if (!secret || secret.trim().length === 0) {
    throw new Error("HMAC secret must be a non-empty string");
  }
  const canonicalPayload = `${String(timestamp)}.${rawBody}`;
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signatureBuffer = await globalThis.crypto.subtle.sign(
    "HMAC",
    key,
    textEncoder.encode(canonicalPayload),
  );
  return bytesToHex(new Uint8Array(signatureBuffer));
}

export async function signCanonicalPayload(params: {
  rawBody: string;
  secret: string;
  timestampSeconds?: number;
}): Promise<{
  timestamp: string;
  signature: string;
  headers: Record<string, string>;
}> {
  const ts =
    params.timestampSeconds !== undefined
      ? Math.floor(params.timestampSeconds)
      : Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || ts < 0) {
    throw new Error("Timestamp must be a non-negative finite epoch second value");
  }
  const timestamp = String(ts);
  const signature = await computeCanonicalHmacHex(
    timestamp,
    params.rawBody,
    params.secret,
  );
  return {
    timestamp,
    signature,
    headers: {
      [SIGNATURE_HEADER]: signature,
      [TIMESTAMP_HEADER]: timestamp,
    },
  };
}

export async function verifyCanonicalSignature(params: {
  rawBody: string;
  signatureHeader: string | null | undefined;
  timestampHeader: string | null | undefined;
  secret: string | null | undefined;
  nowSeconds?: number;
  maxSkewSeconds?: number;
}): Promise<SignatureVerificationResult> {
  const secret = params.secret?.trim() ?? "";
  if (secret.length === 0) {
    return { ok: false, reason: "missing_secret" };
  }

  const rawSig = params.signatureHeader?.trim() ?? "";
  const rawTs = params.timestampHeader?.trim() ?? "";
  if (rawSig.length === 0 || rawTs.length === 0) {
    return { ok: false, reason: "missing_headers" };
  }

  if (!/^\d+$/.test(rawTs)) {
    return { ok: false, reason: "invalid_timestamp" };
  }
  const parsedTs = Number(rawTs);
  if (!Number.isSafeInteger(parsedTs) || parsedTs < 0) {
    return { ok: false, reason: "invalid_timestamp" };
  }

  const nowSeconds =
    params.nowSeconds !== undefined
      ? Math.floor(params.nowSeconds)
      : Math.floor(Date.now() / 1000);
  const maxSkewSeconds =
    params.maxSkewSeconds !== undefined
      ? Math.max(0, Math.floor(params.maxSkewSeconds))
      : DEFAULT_MAX_SKEW_SECONDS;

  if (Math.abs(nowSeconds - parsedTs) > maxSkewSeconds) {
    return { ok: false, reason: "timestamp_out_of_window" };
  }

  const normalizedSig = rawSig.toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalizedSig)) {
    return { ok: false, reason: "invalid_signature_format" };
  }

  const expectedSig = await computeCanonicalHmacHex(
    rawTs,
    params.rawBody,
    secret,
  );

  if (!constantTimeEqual(normalizedSig, expectedSig)) {
    return { ok: false, reason: "signature_mismatch" };
  }

  return { ok: true, timestamp: parsedTs };
}

/**
 * Generates an opaque, non-PII recipient reference derived via SHA-256 so outbound
 * automation payloads never expose email addresses, names, or raw Clerk IDs.
 */
export async function toOpaqueRecipientRef(userId: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    textEncoder.encode(`lendloop:recipient:${userId}`),
  );
  const hex = bytesToHex(new Uint8Array(digest));
  return `usr_${hex.slice(0, 12)}`;
}
