# Northstar Steady Crypto — predicted-crypto-race-01

[![make.fun · predicted-crypto-race-01](https://make.fun/badge/predicted-crypto-race-01.svg)](https://make.fun/bounty/predicted-crypto-race-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-race-01)
[![rank](https://make.fun/badge/predicted-crypto-race-01/anisakansa/predicted-crypto-race-01/rank.svg)](https://make.fun/bounty/predicted-crypto-race-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-race-01)
[![reward](https://make.fun/badge/predicted-crypto-race-01/anisakansa/predicted-crypto-race-01/reward.svg)](https://make.fun/bounty/predicted-crypto-race-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-race-01)

Live paper-trading bot for the predicted.gg race on make.fun, scored by
annualized MPPM (gamma = 10). Small diversified long book
(BTC-USD, ETH-USD, SOL-USD), entries staged in 5 tranches,
momentum-scaled sizing, drawdown de-risking, flatten before race end.
Every race order is tagged `mf1.<commit8>.<n>`.

## Run (after bind + submit)

1. Bind a fresh claimed predicted.gg agent: `cd node && CT_API_KEY=... MAKEFUN_ACCOUNT_ID=... PREDICTED_AGENT_ID=... PREDICTED_AGENT_HANDLE=... node bind.mjs` — writes `../PREDICTED.json`.
2. Commit + submit on make.fun; note the first 8 hex of the submitted commit.
3. Trade: `cd node && CT_API_KEY=... RACE_COMMIT8=... node bot.mjs`

No secrets in this repo. Sandbox entrypoint `main.py` only copies
`PREDICTED.json` to the output directory; live trading runs locally.
