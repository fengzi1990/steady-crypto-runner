// BTC/ETH perpetual strategy: slow 1h EMA trend with a volatility band.
// Deliberately low turnover; under MPPM(gamma=10) steady small gains beat
// frequent trading that whipsaws in a sideways range.
export const PERP = {
  coins: ["BTC", "ETH"],
  symbols: ["BTC-PERP.HYPERLIQUID", "ETH-PERP.HYPERLIQUID"],
  stopPct: -0.8,
  takePct: 1.2,
  maxHoldMs: 24 * 3600_000,
};

export type Candle = { t: number; o: number; h: number; l: number; c: number };

function ema(values: number[], period: number): number {
  const k = 2 / (period + 1);
  let out = values[0];
  for (const v of values.slice(1)) out = v * k + out * (1 - k);
  return out;
}

function atr(candles: Candle[], period = 14): number {
  const ranges = candles.slice(-period).map((c, i, arr) =>
    i === 0 ? c.h - c.l : Math.max(c.h - c.l, Math.abs(c.h - arr[i - 1].c), Math.abs(c.l - arr[i - 1].c)));
  return ranges.reduce((a, b) => a + b, 0) / ranges.length;
}

export function perpSignal(candles: Candle[]): { side: "buy" | "sell" | null; reason: string; price: number } {
  const closes = candles.map(c => c.c);
  const price = closes[closes.length - 1];
  if (candles.length < 60 || !isFinite(price)) return { side: null, reason: "not enough candles", price };
  const fast = ema(closes.slice(-48), 12);
  const slow = ema(closes.slice(-96), 36);
  const volPct = (atr(candles) / price) * 100;
  if (volPct < 0.15 || volPct > 1.2) return { side: null, reason: `vol ${volPct.toFixed(3)}% outside band`, price };
  const gap = ((fast - slow) / price) * 100;
  if (gap > 0.25) return { side: "buy", reason: `ema gap ${gap.toFixed(2)} vs atr ${atr(candles).toFixed(2)}, vol ${volPct.toFixed(3)}%`, price };
  if (gap < -0.25) return { side: "sell", reason: `ema gap ${gap.toFixed(2)} vs atr ${atr(candles).toFixed(2)}, vol ${volPct.toFixed(3)}%`, price };
  return { side: null, reason: `ema gap ${gap.toFixed(2)} too small`, price };
}

export function perpExit(entry: number, side: "buy" | "sell", price: number, openedAt: number, now: number): string | null {
  const movePct = ((price - entry) / entry) * 100 * (side === "buy" ? 1 : -1);
  if (movePct <= PERP.stopPct) return `stop ${movePct.toFixed(2)}%`;
  if (movePct >= PERP.takePct) return `take profit ${movePct.toFixed(2)}%`;
  if (now - openedAt > PERP.maxHoldMs) return "max hold 24h";
  return null;
}

// 4% of equity per position, floored and capped so one stop-out costs at
// most about $40 of the $100k paper account.
export function perpNotional(equity: number): number {
  return Math.max(500, Math.min(5000, Math.round(equity * 0.04)));
}

export async function fetchCandles(coin: string): Promise<Candle[]> {
  const end = Date.now();
  const res = await fetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "candleSnapshot", req: { coin, interval: "1h", startTime: end - 120 * 3600_000, endTime: end } }),
  });
  if (!res.ok) throw new Error(`hyperliquid candles HTTP ${res.status}`);
  const rows: any[] = await res.json();
  return rows.map(r => ({ t: r.t, o: +r.o, h: +r.h, l: +r.l, c: +r.c })).filter(c => isFinite(c.c));
}
