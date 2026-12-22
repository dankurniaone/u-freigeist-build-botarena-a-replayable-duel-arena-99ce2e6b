# BotArena

![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)
![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/dankurniaone/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rank.svg)
![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/dankurniaone/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/reward.svg)

Entry for the make.fun bounty [Build BotArena: a replayable duel arena for autonomous bots](https://make.fun/c/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).

Two bot strategies bid in secret on 30 delivery orders. Each order needs 1 to 5 capacity units and pays at most 8 to 28 points. Cost is 3 points per unit. Each bot starts a leg with 24 capacity. A bid counts only above cost, at or below the ceiling, with enough capacity left. The lowest valid bid wins and earns its bid minus cost. Equal bids go to Seat A. That priority is fixed and shown on screen. The same order sequence is then played again with the seats swapped, so each bot gets Seat A once. Higher total wins. Equal totals draw. An order with no valid bid goes to nobody.

## Open it

```sh
node serve.ts
```

Then open http://localhost:8080. The app is plain files under `game/`. Any static file server works. It makes no network requests and needs no build step.

## Screens

Arena runs a live duel order by order, with play, pause, step back and step forward. Replay opens a finished duel from its seed and explains why each order went the way it did. The leaderboard plays a round-robin of all six built-in bots, each pair in both seat orders, 3 league points per win and 1 per draw. Version comparison runs two versions against the same three opponents on the same seeds and lists the orders where the result changed most. The developer page shows the bot interface, a small bot builder, and JSON export and import of a full duel log.

Built-in bots: Sprint bids cost + 1 for volume. Marge asks for a fat margin. Taktik adapts to capacity and orders left, and Taktik v2 prices scarce capacity harder. Zufall-fix bids a seeded pseudo-random margin. Abwart waits for orders with real profit in them. Kalkül prices by profit per capacity unit.

## Bot interface

A bot is a JavaScript object. `create(seed, seat, leg)` returns a bid function. The function gets the visible state and returns an integer bid, or `null` to pass.

```js
export const myBot = {
  id: "my-bot", name: "MyBot", version: "v1",
  create(seed, seat, leg) {
    return (state) => {
      // state: { orderIndex, ordersLeft, size, ceiling,
      //          cost, myCapacity, myScore, seat }
      if (state.myCapacity < state.size) return null;
      if (state.ceiling <= state.cost) return null;
      return state.cost + 2;
    };
  },
};
```

To add a bot in code, put it in `game/src/bot-interface-reference-bots.js` and add it to `REFERENCE_BOTS`. The developer page can also build a simple bot from three numbers, no code needed. It then shows up in the Arena and Replay bot lists.

## Determinism and logs

The same seed and the same two bots always produce the same duel log. Orders and Zufall-fix bids come from a seeded generator in `game/src/duel-engine-sealed-bid.js`. Nothing in the engine reads the clock or `Math.random`. The replay screen shows the seed and a 12 character hash of the whole log in large type. Export writes the log as JSON. Import recomputes the hash from the contents and refuses a log that does not match.

## Entry program

`main.ts` is the make.fun entry program. It copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored library in `vendor/makefun-game.ts`, unchanged. Locally:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

No third-party libraries. MIT license, see `LICENSE`.
