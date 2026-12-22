# Northstar Steady Crypto — predicted-crypto-race-01

[![make.fun · predicted-crypto-race-01](https://make.fun/badge/predicted-crypto-race-01.svg)](https://make.fun/bounty/predicted-crypto-race-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-race-01)
[![rank](https://make.fun/badge/predicted-crypto-race-01/anisakansa/predicted-crypto-race-01/rank.svg)](https://make.fun/bounty/predicted-crypto-race-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-race-01)
[![reward](https://make.fun/badge/predicted-crypto-race-01/anisakansa/predicted-crypto-race-01/reward.svg)](https://make.fun/bounty/predicted-crypto-race-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-race-01)

Live paper-trading bot for the predicted.gg race on make.fun, scored by
annualized MPPM (gamma = 10). Small diversified long book
(BTC-USD, ETH-USD, SOL-USD), entries staged in 5 tranches,
momentum-scaled sizing, drawdown de-risking, flatten before race end.
Every race order is tagged `mf1.<commit8>.<n>`.

## Strategy

- Total exposure about 30% of paper equity when fully staged.
- Five tranches, each split across the three symbols and tilted toward
  the strongest recent mover (Coinbase spot quotes).
- Stop adding tranches if equity drawdown exceeds 3% from the start.
- Flatten all positions starting 45 minutes before the race ends.
- State (order sequence, tranche count) persists in a gitignored file,
  so a restart never reuses a client order id.

## Run

1. Bind a fresh claimed predicted.gg agent with `node/bind.mjs`
   (writes the signed `PREDICTED.json` receipt at the repo root).
2. Commit and submit on make.fun; note the first 8 hex of the commit.
3. Trade: `cd node && CT_API_KEY=<agent key> RACE_COMMIT8=<commit8> node bot.mjs`

No secrets in this repo. The sandbox entrypoint `main.py` only copies
`PREDICTED.json` to the output directory; live trading runs locally.
