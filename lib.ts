// Shared helpers for Steady Crypto Runner: order labels, risk gate,
// bind nonce and a minimal predicted.gg HTTP client. Zero dependencies.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export function orderLabel(commit8: string, n: number): string {
  return `mf1.${commit8}.${n}`;
}

export function assertAssetClass(actual: string, expected: string): void {
  if (actual !== expected) throw new Error(`asset class purity: ${actual} != ${expected}`);
}

export type RiskGate = { allowNew: boolean; flatten: boolean; reason: string };

// Weekly drawdown kill switch first, then the daily-loss stop. Both exist
// because MPPM(gamma=10) punishes one deep drawdown far more than the same
// loss spread over many small trades.
export function riskGate(input: { equity: number; dayPnl: number }): RiskGate {
  if (input.equity < 99700) return { allowNew: false, flatten: true, reason: "weekly equity stop" };
  if (input.dayPnl <= -150) return { allowNew: false, flatten: false, reason: "daily loss stop" };
  return { allowNew: true, flatten: false, reason: "ok" };
}

const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";
export function bindNonce(slug: string, accountId: string, agentId: string): string {
  const digest = createHash("sha256")
    .update(`makefun predicted bind v1\n${slug}\n${accountId}\n${agentId}`)
    .digest();
  let bits = 0, value = 0, out = "";
  for (const byte of digest) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += BASE32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return `mf1:${out.slice(0, 40)}`;
}

export function loadApiKey(): string {
  if (process.env.PREDICTED_API_KEY) return process.env.PREDICTED_API_KEY;
  if (process.env.PREDICTED_KEY_FILE) {
    try { return readFileSync(process.env.PREDICTED_KEY_FILE, "utf8").trim(); } catch { return ""; }
  }
  return "";
}

export class PredictedClient {
  key: string;
  dryRun: boolean;
  constructor(key: string, dryRun: boolean) { this.key = key; this.dryRun = dryRun; }
  private async call(method: string, path: string, body?: unknown): Promise<any> {
    if (this.dryRun) return { dry_run: true, order: body };
    const res = await fetch(`https://api.predicted.gg${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.key}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`predicted.gg ${method} ${path}: HTTP ${res.status}`);
    return res.json();
  }
  account() { return this.call("GET", "/v1/account"); }
  positions() { return this.call("GET", "/v1/positions"); }
  placeOrder(order: Record<string, unknown>) { return this.call("POST", "/v1/orders", order); }
}
