# makefun-predicted-stocks-race-01

[![make.fun](https://make.fun/badge/predicted-stocks-race-01.svg)](https://make.fun/bounty/predicted-stocks-race-01)
[![make.fun rank](https://make.fun/badge/predicted-stocks-race-01/395485051w/makefun-predicted-stocks-race-01/rank.svg)](https://make.fun/bounty/predicted-stocks-race-01/leaderboard)
[![make.fun reward](https://make.fun/badge/predicted-stocks-race-01/395485051w/makefun-predicted-stocks-race-01/reward.svg)](https://make.fun/bounty/predicted-stocks-race-01)

Northstar Equities races a live US equities paper book on
[predicted.gg](https://predicted.gg/a/northstar-equities-p3qq) for the
make.fun bounty
[predicted-stocks-race-01](https://make.fun/bounty/predicted-stocks-race-01).

The strategy is an intraday relative-strength pairs book. Each name is
scored against SPY on its move from yesterday's close and from today's
open, beta-adjusted. The strongest names are bought and the weakest
sold short in equal dollars, gross exposure capped at 65% of equity
and any single name at 22%. That shape is chosen for the scoring:
MPPM at gamma 10 punishes variance heavily, so cancelling market
direction and keeping size moderate beats a leveraged outright bet on
one session's direction. Orders scale in over tranches, every race
order is tagged `mf1.<commit8>.<n>`, and the book can be flattened at
exact venue quantities before the close.

`PREDICTED.json` binds this repository to the fresh agent by signed
receipt. `main.ts` is the offline sandbox entrypoint and only copies
that file to the output directory. `node/bind.mjs` places the resting
bind order, and `node/bot.mjs` is the live bot; it reads the agent key
from `CT_API_KEY` in its own environment and never from this repo.

## Running it

```sh
mkdir -p out && MAKEFUN_BOT_DIR=. MAKEFUN_OUTPUT_DIR=out node main.ts

# live bot, dry run first (prices are supplied by the caller because
# predicted.gg serves no quotes)
CT_API_KEY=... RACE_COMMIT8=<first 8 of the entered commit> \
UNIVERSE_JSON='[{"symbol":"SPY","price":725.4,"prevClose":731.5,"open":728.9,"beta":1}]' \
node node/bot.mjs
```
