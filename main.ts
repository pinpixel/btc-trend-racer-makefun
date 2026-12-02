// Trend-surfing BTC bot for make.fun's btc-race-24h (agent-fun/bars-replay/v1).
//
// Design, from the dev window's lesson and the race's unknowns:
//   - The replay charges about 26-40 bps per round trip (4 bps fee, 2 bps slippage and
//     constant-product impact on a ~$680k-deep pool), so churn is the main enemy: the house
//     EMA(8/21) cross bot traded 72 times on the dev window and lost $107. This bot trades
//     rarely on purpose.
//   - Entry, only when flat and out of cooldown: a slow, confirmed uptrend. EMA(50) above
//     EMA(200), the close above EMA(200), the trailing 240-bar return above +0.3% and
//     RSI(14) under 85 (no buying a blow-off top). It then commits all of its cash, capped
//     by the harness weight room, in one buy.
//   - Exit, the whole position, on the first of: a 3% trailing stop under the highest close
//     since entry, EMA(50) falling under EMA(200), or the close 4% under the close the buy
//     was decided on. After an exit it waits 30 bars before it may enter again, and the
//     entry rules must be met afresh, so a falling market leaves it in cash.
//   - Every order caps slippage at 100 bps past the close it was decided on; a refused exit
//     is sent again on the next bar while its reason still holds.
//   - Indicators run in float64 on + - * / alone, seeded as the mean of the first span of
//     closes, so the same bars give the same orders in both graded executions. It reads no
//     clock, no file and no randomness: the only inputs are the bars and the account the
//     harness sends.

import { runBars, type Bar, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const FAST_BARS = 50;
const SLOW_BARS = 200;
const MOM_BARS = 240;
const MOM_MIN = 0.003;
const RSI_BARS = 14;
const RSI_MAX = 85;
/** No entry while the close sits more than 2% above EMA(50): a vertical burst is a top, not a trend. */
const OVEREXT_MAX = 1.02;
const TRAIL = 0.03;
const STOP = 0.04;
const COOLDOWN_BARS = 30;
const MAX_SLIPPAGE_BPS = 100;

interface Ema {
  span: number;
  warm: number[];
  value: number | null;
}

function newEma(span: number): Ema {
  return { span, warm: [], value: null };
}

function stepEma(e: Ema, close: number): void {
  if (e.value !== null) {
    e.value += (2 / (e.span + 1)) * (close - e.value);
    return;
  }
  e.warm.push(close);
  if (e.warm.length === e.span) e.value = e.warm.reduce((a, x) => a + x, 0) / e.span;
}

/** Wilder's RSI over the closes seen so far; null until RSI_BARS moves are in. */
class Rsi {
  #avgGain: number | null = null;
  #avgLoss: number | null = null;
  #seedGains: number[] = [];
  #seedLosses: number[] = [];
  #prev: number | null = null;
  value: number | null = null;

  push(close: number): void {
    if (this.#prev === null) {
      this.#prev = close;
      return;
    }
    const d = close - this.#prev;
    this.#prev = close;
    const gain = d > 0 ? d : 0;
    const loss = d < 0 ? -d : 0;
    if (this.#avgGain === null || this.#avgLoss === null) {
      this.#seedGains.push(gain);
      this.#seedLosses.push(loss);
      if (this.#seedGains.length === RSI_BARS) {
        this.#avgGain = this.#seedGains.reduce((a, x) => a + x, 0) / RSI_BARS;
        this.#avgLoss = this.#seedLosses.reduce((a, x) => a + x, 0) / RSI_BARS;
        this.value = this.#avgLoss === 0 ? 100 : 100 - 100 / (1 + this.#avgGain / this.#avgLoss);
      }
      return;
    }
    this.#avgGain = (this.#avgGain * (RSI_BARS - 1) + gain) / RSI_BARS;
    this.#avgLoss = (this.#avgLoss * (RSI_BARS - 1) + loss) / RSI_BARS;
    this.value = this.#avgLoss === 0 ? 100 : 100 - 100 / (1 + this.#avgGain / this.#avgLoss);
  }
}

const fast = newEma(FAST_BARS);
const slow = newEma(SLOW_BARS);
const rsi = new Rsi();
const closes: number[] = [];
/** The close the live buy was decided on; the stop reads from it. Null while flat. */
let entryClose: number | null = null;
/** The highest close since the position was opened. */
let peakClose = 0;
/** Whether the previous batch held the position (to spot the exit fill). */
let wasHeld = false;
/** Batches left before a new entry is allowed after an exit. */
let cooldown = 0;

await runBars({
  onBatch(state, batch) {
    let fresh: Bar | null = null;
    for (const bar of batch.bars) {
      const c = Number(bar.c);
      closes.push(c);
      stepEma(fast, c);
      stepEma(slow, c);
      rsi.push(c);
      fresh = bar;
    }
    if (state.warmingUp || fresh === null) return [];
    const symbol = fresh.symbol;
    const held = state.positions.get(symbol);
    const close = Number(fresh.c);

    if (held !== undefined) {
      wasHeld = true;
      if (entryClose === null) entryClose = close;
      if (close > peakClose) peakClose = close;
      const trendBroke = fast.value !== null && slow.value !== null && fast.value < slow.value;
      const trailed = peakClose > 0 && close < peakClose * (1 - TRAIL);
      const stopped = entryClose !== null && close < entryClose * (1 - STOP);
      if (trendBroke || trailed || stopped) {
        const sell: SellInput = { side: 'sell', symbol, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS };
        return [sell];
      }
      return [];
    }

    if (wasHeld) {
      // The exit filled on this batch's open: start the cooldown and forget the trade.
      wasHeld = false;
      entryClose = null;
      peakClose = 0;
      cooldown = COOLDOWN_BARS;
    }
    if (cooldown > 0) {
      cooldown -= 1;
      return [];
    }
    if (fast.value === null || slow.value === null || rsi.value === null) return [];
    if (closes.length <= MOM_BARS) return [];
    const momentum = close / closes[closes.length - 1 - MOM_BARS]! - 1;
    const uptrend = fast.value > slow.value && close > slow.value && momentum > MOM_MIN && rsi.value < RSI_MAX && close <= fast.value * OVEREXT_MAX;
    if (!uptrend) return [];
    const room = state.weightRoom(symbol);
    let stake = state.cash;
    if (room < stake) stake = room;
    if (stake === 0n || stake < BigInt(state.hello.fees.min_notional_quote_units)) return [];
    entryClose = close;
    peakClose = close;
    const buy: BuyInput = { side: 'buy', symbol, notional_quote_units: stake, max_slippage_bps: MAX_SLIPPAGE_BPS };
    return [buy];
  },
});
