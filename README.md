# BotArena

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/dankurniaone/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/dankurniaone/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Entry for the make.fun bounty [Build BotArena: a replayable duel arena for autonomous bots](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).

Two bots bid in secret on 30 delivery orders. Each order has a size of 1 to 5 and a ceiling of 8 to 28. Cost is 3 points per size unit, and each bot starts a leg with 24 capacity. A bid counts when it is above cost, at or below the ceiling, and the bot still has capacity for the size. The lowest valid bid wins. The winner earns bid minus cost and spends capacity equal to the size. Equal valid bids go to Seat A. That priority never changes, and the screens say so where it matters. If neither bid is valid, nobody gets the order. Leg 2 plays the same 30 orders with the seats swapped and capacity back at 24, so each bot holds Seat A once. Higher total wins. Equal totals draw.

## Open it

```sh
node serve.ts
```

Then open http://localhost:8080. The app is static files under `game/`, so any static file server works too. It makes no network requests, loads no external fonts, and needs no build step.

## Screens

Arena shows one order at a time on a stage: both robots, the order size, ceiling and cost, both sealed bids revealed, who won and why, running score, capacity left, and a 30-cell timeline for each leg. Pick either bot, type a seed, then play, pause, or step forward and back.

Replay opens a duel from its seed. Seed and log hash sit in large type, the why panel explains the current order, and the leg totals add up on screen: leg 1 final plus leg 2 running equals the running total.

Leaderboard runs a round-robin of the six built-in bots, 8 seeds per pair, 120 duels in total. Every duel already plays both seat orders. A win is worth 3 league points, a draw 1. The table shows played, won, drawn, lost, points, average score and win rate, with a head-to-head grid next to it. Change the league seed and the table recomputes.

Compare runs Taktik v1 and v2 against the same three opponents on the same 8 seeds each. It shows both totals, the delta, how many of the 1,440 orders changed winner or profit, per-opponent bars drawn from zero, and the orders with the biggest swing. On the built-in seeds v2 scores 1,409 to v1's 1,319.

Developer explains the bot interface, builds a simple bot from a name, a margin rate and a minimum headroom, and exports or imports a full duel log as JSON.

The built-in bots price the same trade-off six ways. Taktik adapts its margin per capacity unit to how much capacity it holds against the orders left. Kalkül prices from a rate card that charges more as its capacity gets scarce, passes dud orders, and keeps a reserve for the late orders instead of burning out early. Marge only takes rich orders and prices them dear. Abwart waits for rich orders too, then wakes up late if capacity would otherwise go to waste. Sprint bids about 1 point of margin per unit and wins early and often, then runs dry. Zufall-fix bids a seeded random rate, so its duels still replay exactly.

## Bot interface

A bot is a plain JavaScript object. `create(seed, seat, leg)` returns a bid function. The function receives only visible state and returns an integer bid, or `null` to pass. It never sees the opponent's bid, capacity or score.

```js
export const myBot = {
  id: "my-bot", name: "MyBot", version: "v1", color: "#f472b6",
  blurb: "Bids cost + 2 when the order can pay it.",
  create(seed, seat, leg) {
    return (state) => {
      // state: { orderIndex, ordersLeft, size, ceiling,
      //          cost, myCapacity, myScore, seat }
      if (state.myCapacity < state.size) return null;
      if (state.ceiling <= state.cost + 1) return null;
      return state.cost + 2;
    };
  },
};
```

To add a bot in code, define it in `game/src/02-bot-interface-and-reference-bots.js` with `defineBot` and add it to `REFERENCE_BOTS`. It then appears in the Arena and Replay bot lists and in the leaderboard. The Developer tab builder needs no code.

## Determinism and logs

The engine in `game/src/01-sealed-bid-duel-engine.js` is pure. Orders and Zufall-fix bids come from a seeded generator. Nothing reads the clock or `Math.random`. The same seed and the same two bots always produce the same log, and `hashDuelLog` gives that log a 12 character hash. The replay screen shows seed and hash in large type. Export writes the log as JSON through `exportDuelLogJson`. Import runs `importDuelLogJson`, which recomputes the hash from the contents, checks that leg totals add up from the orders, and refuses a log that was edited after export.

Code layout, in reading order:

- `game/src/01-sealed-bid-duel-engine.js` runs duels, replays from a seed, hashes logs.
- `game/src/02-bot-interface-and-reference-bots.js` defines the bot interface and the six reference bots, plus Taktik v2.
- `game/src/03-leaderboard-and-version-compare.js` runs the round-robin and the version comparison.
- `game/src/04-duel-log-export-import.js` exports and imports duel logs as JSON.
- `game/src/05-app-screens.js` renders the five screens. Every number comes from the engine.

## Entry program

`main.ts` is the make.fun entry program. It copies `game/` and `screenshots/` into the output directory and writes `dossier.json` with the vendored library in `vendor/makefun-game.ts`, unchanged. To run it locally:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Node 22 or newer. No third-party libraries. MIT license, see `LICENSE`.
