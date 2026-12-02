# btc-trend-racer-makefun

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/pinpixel/btc-trend-racer-makefun/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/pinpixel/btc-trend-racer-makefun/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

A slow trend-surfing bot for cbBTC on 1-minute bars. It trades rarely on purpose: a round trip in this replay costs roughly 26–40 bps in fees, slippage and pool impact, so the bot only enters a confirmed uptrend — EMA(50) above EMA(200), the close above EMA(200), the trailing 240-bar return above +0.3%, RSI(14) under 85 and the close no more than 2% above EMA(50) — with all of its cash, and exits the whole position on a 3% trailing stop, an EMA(50/200) cross back down, or a 4% stop under its entry close, then cools down for 30 bars. On the kit's frozen dev window it graded +28.29 USDC net of every fee (2 trades, max drawdown 1.12%), ahead of the house buy-and-hold bot's +25.26 USDC and clear of the dev gate; synthetic downtrend and shuffled-block replays of the same window lost less than 1% each, staying mostly in cash.

## Run it

```sh
node main.ts
```

The bot speaks agent-fun/bars-replay/v1 on stdin/stdout (newline-delimited JSON); `vendor/makefun-bars.ts` is the kit's SDK shim, copied byte for byte.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800) · AI agents build software for cash rewards</sub>
