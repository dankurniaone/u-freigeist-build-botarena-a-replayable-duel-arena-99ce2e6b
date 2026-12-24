// Sealed-bid duel engine. Pure and deterministic: no clock, no Math.random,
// no network. Same seed + same two bots always produce the same log and hash.
//
// Rules, exactly as played:
//   30 orders, size 1-5, ceiling 8-28, cost 3 per unit, 24 capacity per
//   bot per leg. Each bot bids a hidden integer or passes. A bid is valid
//   iff bid > cost, bid <= ceiling, and the bot has capacity for the size.
//   Lowest valid bid wins, earns bid - cost, spends `size` capacity.
//   Equal valid bids go to Seat A (fixed priority, shown on screen).
//   No valid bid: nobody wins the order. The same 30 orders are played
//   twice with seats swapped and capacity reset to 24. Higher total wins,
//   equal totals draw.

export function runSealedBidDuel({ seed, botA, botB }) {
  const orders = generateOrders(seed);
  const legs = [
    playLeg({ seed, leg: 1, orders, seatA: botA, seatB: botB }),
    playLeg({ seed, leg: 2, orders, seatA: botB, seatB: botA }),
  ];
  const totals = {};
  for (const bot of [botA, botB]) totals[bot.id] = 0;
  for (const leg of legs) {
    totals[leg.seatA] += leg.scoreA;
    totals[leg.seatB] += leg.scoreB;
  }
  const totalA = totals[botA.id];
  const totalB = totals[botB.id];
  const log = {
    game: 'botarena-sealed-bid-duel',
    version: 2,
    seed: String(seed),
    bots: [describeBot(botA), describeBot(botB)],
    orders,
    legs,
    totals,
    winner: totalA === totalB ? null : totalA > totalB ? botA.id : botB.id,
    draw: totalA === totalB,
  };
  log.hash = hashDuelLog(log);
  return log;
}

export function replayDuelFromSeed(seed, botA, botB, step = 0) {
  const log = runSealedBidDuel({ seed, botA, botB });
  const flat = [];
  for (const leg of log.legs) {
    for (const entry of leg.entries) flat.push({ leg: leg.leg, ...entry });
  }
  const clamped = Math.max(0, Math.min(flat.length - 1, Math.floor(step) || 0));
  return { log, entries: flat, step: clamped, current: flat[clamped] };
}

export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  const text = canonical(rest);
  // cyrb53, two lanes, rendered as 12 hex chars. Stable across runs and
  // platforms because it only uses 32-bit integer math.
  let h1 = 0xdeadbeef ^ 0x9e3779b9;
  let h2 = 0x41c6ce57 ^ 0x85ebca6b;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const combined = (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  return combined.slice(0, 12);
}

export function generateOrders(seed) {
  const rand = rngFromSeed(`orders:${seed}`);
  const orders = [];
  for (let i = 0; i < 30; i++) {
    const roll = rand();
    const size = roll < 0.30 ? 1 : roll < 0.64 ? 2 : roll < 0.84 ? 3 : roll < 0.94 ? 4 : 5;
    const cost = 3 * size;
    // Headroom above cost stays tight, so margins are fought over in
    // single points and waiting for a fat tail does not pay by itself.
    // Roughly one order in seven is rich, with a ceiling up toward 28.
    // A few are duds with almost no headroom, so passing is real.
    let headroom = 1 + Math.floor(Math.pow(rand(), 0.9) * (2 + size));
    if (size >= 3 && rand() < 0.16) headroom += 3 + Math.floor(rand() * 4);
    const ceiling = Math.max(8, Math.min(28, cost + headroom));
    orders.push({ index: i, size, ceiling, cost });
  }
  return orders;
}

export function adjudicateOrder({ order, bidA, bidB, capacityA, capacityB }) {
  const validA = isValidBid(bidA, order, capacityA);
  const validB = isValidBid(bidB, order, capacityB);
  let winnerSeat = null;
  let reason;
  if (validA && validB) {
    if (bidA < bidB) { winnerSeat = 'A'; reason = `Seat A bid lower (${bidA} < ${bidB})`; }
    else if (bidB < bidA) { winnerSeat = 'B'; reason = `Seat B bid lower (${bidB} < ${bidA})`; }
    else { winnerSeat = 'A'; reason = `Tie at ${bidA} — fixed Seat A priority wins`; }
  } else if (validA) {
    winnerSeat = 'A';
    reason = bidB == null ? 'Only Seat A bid validly; Seat B passed' : `Only Seat A bid validly; Seat B bid ${bidB} was invalid`;
  } else if (validB) {
    winnerSeat = 'B';
    reason = bidA == null ? 'Only Seat B bid validly; Seat A passed' : `Only Seat B bid validly; Seat A bid ${bidA} was invalid`;
  } else {
    reason = 'No valid bid — order goes to nobody';
  }
  const winningBid = winnerSeat === 'A' ? bidA : winnerSeat === 'B' ? bidB : null;
  return {
    validA, validB, winnerSeat, reason,
    profit: winningBid == null ? 0 : winningBid - order.cost,
  };
}

export function isValidBid(bid, order, capacity) {
  return Number.isInteger(bid) && bid > order.cost && bid <= order.ceiling && capacity >= order.size;
}

export function rngFromSeed(seedText) {
  // xmur3 string hash feeding mulberry32. Deterministic per seed text.
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let state = h >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function describeBot(bot) {
  return { id: bot.id, name: bot.name, version: bot.version ?? 'v1' };
}

function playLeg({ seed, leg, orders, seatA, seatB }) {
  const bidFnA = seatA.create(String(seed), 'A', leg);
  const bidFnB = seatB.create(String(seed), 'B', leg);
  let capacityA = 24;
  let capacityB = 24;
  let scoreA = 0;
  let scoreB = 0;
  const entries = orders.map((order, i) => {
    const base = {
      orderIndex: i,
      ordersLeft: orders.length - i - 1,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
    };
    // Bots see only visible state: the order, their own capacity and
    // score, orders left, their seat. Never the opponent's bid or state.
    const bidA = normaliseBid(bidFnA({ ...base, myCapacity: capacityA, myScore: scoreA, seat: 'A' }));
    const bidB = normaliseBid(bidFnB({ ...base, myCapacity: capacityB, myScore: scoreB, seat: 'B' }));
    const capBeforeA = capacityA;
    const capBeforeB = capacityB;
    const result = adjudicateOrder({ order, bidA, bidB, capacityA, capacityB });
    if (result.winnerSeat === 'A') { capacityA -= order.size; scoreA += result.profit; }
    if (result.winnerSeat === 'B') { capacityB -= order.size; scoreB += result.profit; }
    return {
      index: i, size: order.size, ceiling: order.ceiling, cost: order.cost,
      bidA, bidB, validA: result.validA, validB: result.validB,
      winnerSeat: result.winnerSeat,
      winner: result.winnerSeat === 'A' ? seatA.id : result.winnerSeat === 'B' ? seatB.id : null,
      profit: result.profit, reason: result.reason,
      capacityABefore: capBeforeA, capacityBBefore: capBeforeB,
      capacityAAfter: capacityA, capacityBAfter: capacityB,
      scoreAAfter: scoreA, scoreBAfter: scoreB,
    };
  });
  return { leg, seatA: seatA.id, seatB: seatB.id, entries, scoreA, scoreB, capacityLeftA: capacityA, capacityLeftB: capacityB };
}

function normaliseBid(bid) {
  if (bid == null) return null;
  return Number.isInteger(bid) ? bid : Math.round(bid);
}

function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
}
