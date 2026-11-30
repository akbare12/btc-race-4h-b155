import { runBars } from './vendor/makefun-bars.ts';
/* Apex-Ultra V8 V151 - BTC race bot (btc-race-4h-20261129-1500) - L1 anti-chop, L2 trend+pure-LP, L3 scale-in per-bar, L4 stop/trailing, L5 quota engine */
const MIC = 1000000n;
const EMA_F = 17, EMA_S = 41, ROC_MIN = 48, PURE_MIN = 8, PURE_WIN = 22, CHASE_MAX = 77, RANGE_MIN = 58, ER_MIN = 0.35;
const TRANCHE = 300000000n, TARGET = 1000000000n, PROBE_AMT = 192500000n, TRIM_AMT = 315000000n, REBUY_AMT = 312000000n, EXIT_CHUNK = 120000000n;
const STOP_BPS = -130n, TRAIL_ARM = 30n, TRAIL_GIVE = 180n, GATE_BAR = 200, QUOTA = 20, COOL = 12, HOLD220_BAR = 220, HOLD220_AGE = 60;
let SYM = 'CBBTC';
let closes: number[] = [];
let pureLs: number[] = [];
let emaF = 0, emaS = 0, emaInit = false;
let filledTrades = 0;
let probe: 'idle' | 'buySent' | 'sellDue' | 'cool' = 'idle';
let coolUntil = -1;
let probeId = '';
let trimId = '';
let dustTried = false;
let prevHolding = false;
let entryBar = -1;
let peak = 0n;
let trimmed = false;
let rebuyDue = false;
function qtyFor(notional: bigint, price: bigint): bigint { return (notional * 10n ** 13n) / (price * 10n ** 6n); }
function roc(k: number): number { const n = closes.length; const a = closes[n - 1], b = closes[n - 1 - k]; return ((a - b) / b) * 10000; }
function range30(): number { const n = closes.length; let hi = -Infinity, lo = Infinity; for (let k = n - 30; k < n; k++) { if (closes[k] > hi) hi = closes[k]; if (closes[k] < lo) lo = closes[k]; } return ((hi - lo) / closes[n - 1]) * 10000; }
function er30(): number { const n = closes.length; let s = 0; for (let k = n - 30; k < n; k++) s += Math.abs(closes[k] - closes[k - 1]); const d = Math.abs(closes[n - 1] - closes[n - 31]); return s === 0 ? 0 : d / s; }
function buyAmt(amt: bigint, id: string) { return { side: 'buy' as const, symbol: SYM, notional_quote_units: amt, max_slippage_bps: 12, client_id: id }; }
function sellAll(qty: bigint) { return { side: 'sell' as const, symbol: SYM, qty, max_slippage_bps: 100 }; }
await runBars({
  onHello(s) { if (s.symbols.get('CBBTC')) SYM = 'CBBTC'; else if (s.hello.symbols.length > 0) SYM = s.hello.symbols[0].symbol; },
  onBatch(state, batch) {
    const i = state.seq - state.warmupBars;
    for (const f of batch.fills) if (f.status === 'filled') filledTrades++;
    const bar = state.latest.get(SYM);
    if (!bar) return [];
    const price = BigInt(bar.c);
    closes.push(Number(price) / 100000);
    pureLs.push(Number(bar.c_depth[0]) / 1000000 / Math.sqrt(Number(price) / 100000));
    if (state.warmingUp || i < 0) return [];
    const n = closes.length;
    if (n < 50) return [];
    if (probe === 'cool' && i > coolUntil) probe = 'idle';
    if (probe === 'buySent') { const f = batch.fills.find((x) => x.client_id === probeId); if (f) { if (f.status === 'filled') probe = 'sellDue'; else { probe = 'cool'; coolUntil = i + COOL; } } }
    if (trimId !== '') { const f = batch.fills.find((x) => x.client_id === trimId); if (f) { if (f.status === 'rejected') { trimmed = false; rebuyDue = false; } trimId = ''; } }
    const c = closes[n - 1];
    if (!emaInit) { emaF = c; emaS = c; emaInit = true; } else { emaF += (c - emaF) * 2 / (EMA_F + 1); emaS += (c - emaS) * 2 / (EMA_S + 1); }
    const pureDiff = pureLs[n - 1] - pureLs[n - 1 - PURE_WIN];
    const entryOk = emaF > emaS && roc(35) >= ROC_MIN && pureDiff >= PURE_MIN && roc(10) < CHASE_MAX && range30() >= RANGE_MIN && er30() >= ER_MIN;
    const held = state.positions.get(SYM);
    const qty = held ? held.qty : 0n;
    const val = held ? state.value(SYM, qty) : 0n;
    const cost = held ? held.cost : 0n;
    const holding = val >= MIC;
    if (qty === 0n) dustTried = false;
    if (holding && !prevHolding) { entryBar = i; prevHolding = true; peak = 0n; trimmed = false; rebuyDue = false; }
    if (!holding && prevHolding) { prevHolding = false; peak = 0n; trimmed = false; rebuyDue = false; }
    const gain = holding && cost > 0n ? (val - cost) * 10000n / cost : 0n;
    if (holding && gain > peak) peak = gain;
    if (!holding) {
      if (probe === 'buySent') return [];
      if (probe === 'sellDue') { probe = 'cool'; coolUntil = i + COOL; return []; }
      if (entryOk && i >= 60 && state.cash >= TRANCHE) return [buyAmt(TRANCHE, 't' + i)];
      if (probe === 'idle' && i >= GATE_BAR && filledTrades < QUOTA && !entryOk && state.cash >= PROBE_AMT) { probeId = 'pb' + i; probe = 'buySent'; return [buyAmt(PROBE_AMT, probeId)]; }
      if (qty > 0n && !dustTried) { dustTried = true; return [sellAll(qty)]; }
      return [];
    }
    if (probe === 'buySent') return [];
    if (probe === 'sellDue') { probe = 'cool'; coolUntil = i + COOL; return [sellAll(qty)]; }
    if (gain <= STOP_BPS) return [sellAll(qty)];
    if (peak >= TRAIL_ARM && gain <= peak - TRAIL_GIVE) return [sellAll(qty)];
    if (entryBar < HOLD220_BAR && i - entryBar >= HOLD220_AGE && gain < 100n) { if (val <= EXIT_CHUNK + 5000000n) return [sellAll(qty)]; return [{ side: 'sell' as const, symbol: SYM, qty: qtyFor(EXIT_CHUNK, price), max_slippage_bps: 100 }]; }
    if (!trimmed && val - cost >= 300n * MIC) { trimmed = true; rebuyDue = true; trimId = 'tr' + i; return [{ side: 'sell' as const, symbol: SYM, qty: qtyFor(TRIM_AMT, price), max_slippage_bps: 100, client_id: trimId }]; }
    if (rebuyDue && cost < TARGET && state.cash >= REBUY_AMT) { rebuyDue = false; return [buyAmt(REBUY_AMT, 'rb' + i)]; }
    if (cost < TARGET && state.cash >= TRANCHE) { const amt = TARGET - cost < TRANCHE ? TARGET - cost : TRANCHE; if (amt >= 100n * MIC) return [buyAmt(amt, 'sc' + i)]; }
    return [];
  },
});
