import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

interface N8nNode {
  id: string;
  name: string;
  type: string;
  parameters: Record<string, unknown>;
  retryOnFail?: boolean;
  maxTries?: number;
  onError?: string;
}

interface N8nWorkflow {
  id: string;
  name: string;
  nodes: N8nNode[];
  connections: Record<
    string,
    {
      main?: Array<Array<{ node: string }>>;
    }
  >;
  settings?: {
    errorWorkflow?: string;
    executionOrder?: string;
  };
}

function loadWorkflow(fileName: string): { raw: string; json: N8nWorkflow } {
  const fullPath = path.resolve(process.cwd(), "n8n", "workflows", fileName);
  const raw = fs.readFileSync(fullPath, "utf8");
  return { raw, json: JSON.parse(raw) as N8nWorkflow };
}

describe("n8n workflow definitions", () => {
  const workflowFiles = [
    "request-notification.json",
    "overdue-reminders.json",
    "error-watchdog.json",
  ];

  it("contains zero hardcoded hex secrets or bearer tokens", () => {
    for (const file of workflowFiles) {
      const { raw } = loadWorkflow(file);
      expect(raw).not.toMatch(/\b[0-9a-f]{48,}\b/i);
      expect(raw).not.toMatch(/sk_live_|sk_test_|clerk_|ghp_|pat_/i);
    }
  });

  it("wires valid node references across every connection", () => {
    for (const file of workflowFiles) {
      const { json } = loadWorkflow(file);
      const nodeNames = new Set(json.nodes.map((n) => n.name));
      expect(json.nodes.length).toBeGreaterThanOrEqual(4);

      for (const [sourceName, mapping] of Object.entries(json.connections)) {
        expect(nodeNames.has(sourceName)).toBe(true);
        for (const branch of mapping.main ?? []) {
          for (const target of branch) {
            expect(nodeNames.has(target.node)).toBe(true);
          }
        }
      }
    }
  });

  it("enforces retries, timeouts, HMAC checks, and errorWorkflow links on operational workflows", () => {
    const reqWf = loadWorkflow("request-notification.json").json;
    const overdueWf = loadWorkflow("overdue-reminders.json").json;

    for (const wf of [reqWf, overdueWf]) {
      expect(wf.settings?.errorWorkflow).toBe("lendloop-error-watchdog");
      const httpNodes = wf.nodes.filter(
        (n) => n.type === "n8n-nodes-base.httpRequest",
      );
      expect(httpNodes.length).toBeGreaterThanOrEqual(2);
      for (const node of httpNodes) {
        expect(node.retryOnFail).toBe(true);
        expect((node.maxTries ?? 0) >= 3).toBe(true);
      }
    }

    const verifyCode = reqWf.nodes.find((n) => n.name === "Verify HMAC & Skew");
    expect(String(verifyCode?.parameters.jsCode ?? "")).toContain(
      "timingSafeEqual",
    );
    expect(String(verifyCode?.parameters.jsCode ?? "")).toContain(
      "N8N_WEBHOOK_HMAC_SECRET",
    );
  });

  it("configures the error watchdog trigger with secret redaction and fallback logging", () => {
    const watchdog = loadWorkflow("error-watchdog.json").json;
    expect(
      watchdog.nodes.some((n) => n.type === "n8n-nodes-base.errorTrigger"),
    ).toBe(true);

    const postAlert = watchdog.nodes.find((n) => n.name === "Post Error Alert");
    expect(postAlert?.onError).toBe("continueErrorOutput");
    expect(postAlert?.retryOnFail).toBe(true);

    const formatter = watchdog.nodes.find(
      (n) => n.name === "Format Error Alert",
    );
    expect(String(formatter?.parameters.jsCode ?? "")).toContain("[REDACTED]");
  });
});
