import { test } from "node:test";
import assert from "node:assert/strict";
import { orderLabel, riskGate, bindNonce, assertAssetClass } from "../lib.ts";
import { perpExit, perpNotional, perpSignal } from "../strategy.ts";

test("order label carries the commit tag", () => {
  assert.equal(orderLabel("8af6b29f", 3), "mf1.8af6b29f.3");
});

test("risk gate tiers", () => {
  assert.equal(riskGate({ equity: 100000, dayPnl: 0 }).reason, "ok");
  assert.equal(riskGate({ equity: 100000, dayPnl: -200 }).allowNew, false);
  assert.equal(riskGate({ equity: 99600, dayPnl: 0 }).flatten, true);
});

test("bind nonce format is deterministic", () => {
  const a = bindNonce("predicted-crypto-week-02", "acct", "agent");
  assert.match(a, /^mf1:[a-z2-7]{40}$/);
  assert.equal(a, bindNonce("predicted-crypto-week-02", "acct", "agent"));
});

test("asset class purity is enforced", () => {
  assert.throws(() => assertAssetClass("fx", "crypto"));
});

test("perp exit stop, take profit and max hold", () => {
  assert.match(perpExit(100, "buy", 99, 0, 1000) ?? "", /stop/);
  assert.match(perpExit(100, "buy", 101.5, 0, 1000) ?? "", /take/);
  assert.match(perpExit(100, "sell", 100, 0, 25 * 3600_000) ?? "", /max hold/);
  assert.equal(perpExit(100, "buy", 100.2, 0, 1000), null);
});

test("notional is capped", () => {
  assert.equal(perpNotional(100000), 4000);
  assert.equal(perpNotional(1000000), 5000);
  assert.equal(perpNotional(1000), 500);
});

test("signal needs enough candles", () => {
  assert.equal(perpSignal([{ t: 0, o: 1, h: 1, l: 1, c: 1 }]).side, null);
});
