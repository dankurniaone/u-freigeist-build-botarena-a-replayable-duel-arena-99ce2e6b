// Sealed-bid duel engine. Pure and deterministic: no Date, no Math.random.
// Rules: 30 orders, size 1-5, ceiling 8-28, cost 3 per unit, 24 capacity
// per bot per leg, lowest valid bid wins, equal bids go to Seat A (fixed),
// winner earns bid minus cost. The sequence is played twice, seats swapped.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY_SEAT = "A";

export function hashSeedText(text) {
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0) * 4294967296 + (h1 >>> 0);
}

export function seededRandom(seedText) {
  let state = hashSeedText(String(seedText)) % 4294967296;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrders(seed) {
  const rng = seededRandom("orders:" + seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i,
      size: 1 + Math.floor(rng() * 5),
      ceiling: 8 + Math.floor(rng() * 21),
    });
  }
  return orders;
}

export function bidProblem(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return "passed";
  if (!Number.isInteger(bid)) return "not an integer bid";
  if (capacityLeft < order.size) return "not enough capacity";
  if (bid <= COST_PER_UNIT * order.size) return "at or below cost " + COST_PER_UNIT * order.size;
  if (bid > order.ceiling) return "above ceiling " + order.ceiling;
  return null;
}

function playLeg(orders, seatABot, seatBBot, seed, legNumber) {
  const players = [
    { seat: "A", bot: seatABot, capacity: START_CAPACITY, score: 0, won: 0 },
    { seat: "B", bot: seatBBot, capacity: START_CAPACITY, score: 0, won: 0 },
  ];
  const bidders = players.map((p) => p.bot.create(seed, p.seat, legNumber));
  const rows = [];
  for (const order of orders) {
    const cost = COST_PER_UNIT * order.size;
    const bids = players.map((p, i) =>
      bidders[i]({
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost,
        myCapacity: p.capacity,
        myScore: p.score,
        seat: p.seat,
      }),
    );
    const problems = bids.map((bid, i) => bidProblem(bid, order, players[i].capacity));
    const valid = problems.map((p) => p === null);
    let winner = null;
    let reason;
    if (valid[0] && valid[1]) {
      if (bids[0] < bids[1]) { winner = 0; reason = "Lower bid wins: " + bids[0] + " beats " + bids[1] + "."; }
      else if (bids[1] < bids[0]) { winner = 1; reason = "Lower bid wins: " + bids[1] + " beats " + bids[0] + "."; }
      else { winner = 0; reason = "Equal bids " + bids[0] + ": fixed Seat A priority decides."; }
    } else if (valid[0] || valid[1]) {
      winner = valid[0] ? 0 : 1;
      const loser = 1 - winner;
      reason = "Only valid bid. Seat " + players[loser].seat + " " + problems[loser] + ".";
    } else if (order.ceiling <= cost) {
      reason = "No valid bid exists: ceiling " + order.ceiling + " is at or below cost " + cost + ". Order goes to nobody.";
    } else {
      reason = "No valid bid: Seat A " + problems[0] + ", Seat B " + problems[1] + ". Order goes to nobody.";
    }
    let profit = 0;
    if (winner !== null) {
      profit = bids[winner] - cost;
      players[winner].capacity -= order.size;
      players[winner].score += profit;
      players[winner].won += 1;
    }
    rows.push({
      leg: legNumber,
      orderIndex: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost,
      bidA: bids[0] ?? null,
      bidB: bids[1] ?? null,
      problemA: problems[0],
      problemB: problems[1],
      winnerSeat: winner === null ? null : players[winner].seat,
      winnerBotId: winner === null ? null : players[winner].bot.id,
      profit,
      capacityA: players[0].capacity,
      capacityB: players[1].capacity,
      scoreA: players[0].score,
      scoreB: players[1].score,
      reason,
    });
  }
  return {
    leg: legNumber,
    seatABotId: seatABot.id,
    seatBBotId: seatBBot.id,
    rows,
    scoreA: players[0].score,
    scoreB: players[1].score,
    capacityA: players[0].capacity,
    capacityB: players[1].capacity,
  };
}

export function shortLogHash(canonicalText) {
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (let i = 0; i < canonicalText.length; i++) {
    h ^= BigInt(canonicalText.charCodeAt(i));
    h = (h * prime) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, "0").slice(0, 12);
}

export function playDuel(botA, botB, seed) {
  const cleanSeed = String(seed).trim() || "arena-1";
  const orders = generateOrders(cleanSeed);
  const legs = [
    playLeg(orders, botA, botB, cleanSeed, 1),
    playLeg(orders, botB, botA, cleanSeed, 2),
  ];
  const totalA = legs[0].scoreA + legs[1].scoreB;
  const totalB = legs[0].scoreB + legs[1].scoreA;
  const log = {
    format: "botarena-duel-log/v1",
    seed: cleanSeed,
    botA: { id: botA.id, name: botA.name, version: botA.version },
    botB: { id: botB.id, name: botB.name, version: botB.version },
    rules: { orders: ORDERS_PER_DUEL, startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT, tiePrioritySeat: TIE_PRIORITY_SEAT },
    orders,
    legs,
    totals: { [botA.id]: totalA, [botB.id]: totalB },
    winnerBotId: totalA === totalB ? null : totalA > totalB ? botA.id : botB.id,
  };
  log.hash = shortLogHash(JSON.stringify(log));
  return log;
}

export function runRoundRobin(bots, baseSeed) {
  const table = new Map(bots.map((b) => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      // Each pair meets in both seat orders, on its own seed.
      for (const [home, away, tag] of [[bots[i], bots[j], "home"], [bots[j], bots[i], "away"]]) {
        const log = playDuel(home, away, baseSeed + ":" + bots[i].id + "-vs-" + bots[j].id + ":" + tag);
        duels.push(log);
        const h = table.get(home.id);
        const a = table.get(away.id);
        h.played++; a.played++;
        h.scoreSum += log.totals[home.id];
        a.scoreSum += log.totals[away.id];
        if (log.winnerBotId === null) {
          h.draws++; a.draws++; h.points += 1; a.points += 1;
        } else if (log.winnerBotId === home.id) {
          h.wins++; a.losses++; h.points += 3;
        } else {
          a.wins++; h.losses++; a.points += 3;
        }
      }
    }
  }
  const rows = [...table.values()].sort((x, y) =>
    y.points - x.points || y.scoreSum / y.played - x.scoreSum / x.played || x.bot.name.localeCompare(y.bot.name));
  return { rows, duels };
}

export function compareBotVersions(versionX, versionY, opponents, seeds) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  let winsX = 0;
  let winsY = 0;
  let draws = 0;
  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    for (const seed of seeds) {
      const duelX = playDuel(versionX, opponent, seed);
      const duelY = playDuel(versionY, opponent, seed);
      scoreX += duelX.totals[versionX.id];
      scoreY += duelY.totals[versionY.id];
      if (duelX.winnerBotId === versionX.id) winsX++;
      if (duelY.winnerBotId === versionY.id) winsY++;
      if (duelX.winnerBotId === null) draws++;
      for (let leg = 0; leg < 2; leg++) {
        for (let r = 0; r < ORDERS_PER_DUEL; r++) {
          const rx = duelX.legs[leg].rows[r];
          const ry = duelY.legs[leg].rows[r];
          // In leg 2 the compared bot sits in Seat B in both duels.
          const bidX = leg === 0 ? rx.bidA : rx.bidB;
          const bidY = leg === 0 ? ry.bidA : ry.bidB;
          const wonX = rx.winnerBotId === versionX.id;
          const wonY = ry.winnerBotId === versionY.id;
          if (bidX !== bidY || wonX !== wonY) {
            changedOrders.push({
              opponent: opponent.name, seed, leg: leg + 1, orderIndex: r,
              size: rx.size, ceiling: rx.ceiling, bidX, bidY, wonX, wonY,
              profitX: wonX ? rx.profit : 0, profitY: wonY ? ry.profit : 0,
            });
          }
        }
      }
    }
    totalX += scoreX;
    totalY += scoreY;
    perOpponent.push({ opponent, scoreX, scoreY, diff: scoreY - scoreX });
  }
  return { perOpponent, changedOrders, totalX, totalY, diff: totalY - totalX, winsX, winsY, draws, duelCount: opponents.length * seeds.length };
}
