# LendLoop — Community Tool Lending Platform

**LendLoop** is a privacy-first neighborhood tool lending application built with **Next.js App Router**, **Clerk**, **Convex**, **TypeScript**, and self-hosted **n8n** workflows.

## Architecture Overview

```
Browser (Next.js 15 App Router + Tailwind v4)
   │
   ├── Unauthenticated (/) ──▶ convex/tools.ts:listPublicCatalog
   │                           Strict projection: {_id, name, category, status}
   │
   └── Authenticated (/dashboard, Clerk JWT)
          ├── convex/tools.ts      (Catalog + Owner CRUD)
          ├── convex/loans.ts      (Request -> Approve/Decline -> Return + overlap check)
          ├── convex/admin.ts      (Admin RBAC: Trusted Lender toggle, loan audit, moderation)
          └── convex/notifications.ts
                 │  Signed HTTP POST (X-LendLoop-Timestamp + X-LendLoop-Signature)
                 ▼
            n8n Workflows (Docker Compose + Postgres)
                 ├── request-notification.json  (Verify HMAC -> Notify -> Signed receipt back to Convex)
                 ├── overdue-reminders.json     (Daily cron -> Signed GET /n8n/overdue-loans -> Notify -> Signed idempotent receipt)
                 └── error-watchdog.json        (Error Trigger -> Secret redaction -> Alert sink + stderr fallback)
```

## Security, Privacy & Integrity Decisions

1. **Zero Public Data Leakage (`sanitizePublicTool`):**
   Unauthenticated queries execute `api.tools.listPublicCatalog`, which projects strictly `{ _id, name, category, status }` server-side — stripping owner IDs, display names, conditions, descriptions, and borrower history.
2. **Authoritative Server-Side RBAC & Transition Guardrails:**
   All role, ownership, self-borrow prevention, inclusive date-overlap validation, and loan status transitions (`pending -> approved | declined`, `approved -> returned`) are enforced inside Convex mutations (`convex/lib/auth.ts`, `convex/lib/domain.ts`), never trusted from client state.
3. **Bidirectional HMAC-SHA256 + 300s Replay Window:**
   Both Convex (`convex/http.ts`, `convex/notifications.ts`) and n8n Code nodes verify canonical `${timestamp}.${rawBody}` HMAC-SHA256 signatures in constant time and reject stale or replayed timestamps outside `LENDLOOP_HMAC_MAX_SKEW_SECONDS` (default `300s`).
4. **PII-Minimized Outbound Automation Payloads:**
   Webhook and overdue-reminder payloads replace emails, names, and raw Clerk IDs with opaque deterministic SHA-256 references (`usr_<hex12>` via `toOpaqueRecipientRef`).
5. **Idempotent Reminder & Receipt Delivery:**
   Overdue reminders deduplicate via deterministic `overdue:<loanId>:<YYYY-MM-DD>` keys (`automationEvents.by_idempotencyKey`), preventing duplicate messages across scheduled retries.
6. **Zero Hardcoded Secrets:**
   n8n workflows read runtime secrets strictly via `$env.*` (`N8N_WEBHOOK_HMAC_SECRET`, `CONVEX_SITE_URL`, `NOTIFY_WEBHOOK_URL`, `ERROR_ALERT_WEBHOOK_URL`). `error-watchdog.json` redacts accidental bearer tokens or long hex digests before posting alerts.

## Local Setup

### 1. Install Dependencies & Generate Convex Stubs

```bash
npm install
npm run codegen
```

> `npm run codegen` keeps `convex/_generated/*` compilable offline; run `npx convex dev` against your live Convex deployment to generate live deployment types.

### 2. Configure Environment Variables

Copy `.env.example` into `.env.local` (for Next.js) and `.env` (for Docker Compose / n8n):

```bash
cp .env.example .env.local
cp .env.example .env
```

Generate cryptographic keys:

```bash
openssl rand -hex 32   # -> N8N_WEBHOOK_HMAC_SECRET (match in Convex env + .env)
openssl rand -hex 24   # -> N8N_ENCRYPTION_KEY
```

Required variables:
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_JWT_ISSUER_DOMAIN`
- `NEXT_PUBLIC_CONVEX_URL`, `CONVEX_SITE_URL`
- `N8N_WEBHOOK_HMAC_SECRET`, `N8N_LOAN_WEBHOOK_URL`
- `N8N_ENCRYPTION_KEY`, `NOTIFY_WEBHOOK_URL`, `ERROR_ALERT_WEBHOOK_URL`

Set server secrets in Convex deployment settings:
```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN "https://your-clerk-issuer.clerk.accounts.dev"
npx convex env set N8N_WEBHOOK_HMAC_SECRET "<your-64-char-hex-secret>"
npx convex env set N8N_LOAN_WEBHOOK_URL "http://localhost:5678/webhook/lendloop-loan-event"
```

### 3. Run Self-Hosted n8n (Docker Compose)

```bash
docker compose up -d
```

Open `http://localhost:5678`, import the three workflow files from `n8n/workflows/`, activate them, and confirm the error workflow links to `lendloop-error-watchdog`.

### 4. Run Next.js + Convex Development Servers

```bash
npx convex dev
npm run dev
```

## Verification Commands

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

## Production & Healthcare Hardening Notes

When adapting this pattern for regulated or higher-sensitivity workloads:
- **Network Isolation & mTLS / Reverse Proxy:** Terminate TLS at Caddy/NGINX/Cloudflare Tunnel, restrict n8n UI/webhook ingress to private VPC CIDRs or Convex egress allowlists, and never expose Docker n8n ports unencrypted on the public internet.
- **Database Encryption & Audit Trails:** Persist immutable append-only audit records with actor IDs, correlation IDs, and retention policies; never log sensitive domain attributes or secrets in workflow execution histories (`saveExecutionProgress: false` for sensitive payloads).
- **Per-Key Rotation & Dead-Letter Queues:** Support dual active HMAC secrets during key rotation (`v1`/`v2` headers) and route failed webhook deliveries (`Respond 502` / `notification_failed`) to an alerted dead-letter queue for manual replay.
- **Clerk Org / Custom Claims & Session Hardening:** Enforce short-lived Clerk JWT templates (`convex` claim), multi-factor authentication on admin roles, and Next.js `clerkMiddleware` edge route protection alongside Convex server checks.
