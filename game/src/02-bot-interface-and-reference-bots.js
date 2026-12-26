// Bot interface and the six reference bots.
//
// A bot is a plain object:
//   { id, name, version, color, blurb, create(seed, seat, leg) }
// create() returns a bid function. It receives only visible state:
//   { orderIndex, ordersLeft, size, ceiling, cost,
//     myCapacity, myScore, seat }
// and returns an integer bid, or null to pass. It never sees the
// opponent's bid, capacity or score. The engine checks validity:
// bid > cost, bid <= ceiling, capacity >= size.
//
// Pricing note: the lowest valid bid wins and earns bid - cost, so every
// bot is really choosing a margin over cost. Bid too fat and you lose the
// order; bid too thin and you win orders that barely pay for the capacity
// they burn. The reference bots are six answers to that trade-off.

import { rngFromSeed } from './01-sealed-bid-duel-engine.js';

export function defineBot({ id, name, version = 'v1', color, blurb, bid }) {
  return {
    id, name, version, color, blurb,
    create(seed, seat, leg) {
      const ctx = { seed, seat, leg, rand: rngFromSeed(`bot:${id}:${seed}:${seat}:${leg}`) };
      return (state) => bid(state, ctx);
    },
  };
}

export const REFERENCE_BOTS = [
  defineBot({
    id: 'taktik', name: 'Taktik', version: 'v1', color: '#22d3ee',
    blurb: 'Adaptive: prices capacity against orders left, keener early, dearer when capacity runs scarce.',
    bid(state) {
      const headroom = state.ceiling - state.cost;
      if (state.myCapacity < state.size || headroom < 1) return null;
      if (state.size >= 4 && headroom <= 2) return null; // worst duds only
      // Margin per capacity unit, set by capacity pressure: capacity
      // stranded near the end is worthless, so bid thin to spend it;
      // scarce capacity early must be paid for.
      const ordersLeft = state.ordersLeft + 1;
      const pressure = state.myCapacity / Math.max(1, ordersLeft * 0.85);
      const rate = pressure > 1.25 ? 1.08 : pressure > 0.8 ? 1.4 : 1.65;
      let margin = Math.max(1, Math.round(rate * state.size));
      if (margin > headroom) margin = headroom >= 2 ? headroom : 0;
      if (margin < 1) return null;
      return state.cost + margin;
    },
  }),
  defineBot({
    id: 'kalkul', name: 'Kalkül', version: 'v1', color: '#a78bfa',
    blurb: 'Pricing model: a rate card that charges more as capacity gets scarce, passes dud orders, and keeps a reserve for the tail.',
    bid(state) {
      const headroom = state.ceiling - state.cost;
      if (state.myCapacity < state.size || headroom < 1) return null;
      const ordersLeft = state.ordersLeft + 1;
      // Capacity is the real budget: 24 units for 30 orders. The old
      // flat 1.1 rate won the early orders keenly, hit capacity 0
      // around order 16, and passed the rest of the leg. Now the card
      // prices scarcity instead. Dud orders (headroom under 1 per
      // capacity unit) are passed while there is still a tail to
      // save for, and spending into the reserve takes a rich order.
      if (headroom < state.size && ordersLeft > 6) return null;
      const stranded = ordersLeft <= 8 && state.myCapacity >= ordersLeft;
      const reserve = ordersLeft > 10 ? 6 : ordersLeft > 5 ? 3 : 0;
      if (!stranded && state.myCapacity - state.size < reserve && headroom < state.size * 1.8) return null;
      // Rate card by capacity pace: keen while capacity is plentiful,
      // dearer as it thins out, cheapest of all when capacity would
      // otherwise be stranded unused at the end of the leg.
      const pace = state.myCapacity / ordersLeft;
      const rate = stranded ? 0.6 : pace < 0.55 ? 1.35 : pace < 0.75 ? 1.1 : 0.9;
      let margin = Math.max(1, Math.round(rate * state.size));
      if (margin > headroom) {
        // Late and holding more capacity than orders: take the whole
        // headroom rather than let the capacity expire worthless.
        if (ordersLeft <= 5 && state.myCapacity > ordersLeft) margin = headroom;
        else return null;
      }
      return state.cost + margin;
    },
  }),
  defineBot({
    id: 'marge', name: 'Marge', version: 'v1', color: '#fbbf24',
    blurb: 'Margin first: only rich orders (headroom 5+), priced dear but never above 2.55 margin per capacity unit. Thin orders go to whoever wants them.',
    bid(state) {
      const headroom = state.ceiling - state.cost;
      if (state.myCapacity < state.size || headroom < 5) return null;
      // Only rich orders, priced dear but never above 2.55 per unit:
      // past that the order is not worth the capacity it locks up.
      const margin = Math.min(headroom - 1, Math.round(2.55 * state.size));
      return state.cost + margin;
    },
  }),
  defineBot({
    id: 'abwart', name: 'Abwart', version: 'v1', color: '#34d399',
    blurb: 'Patient: only bids when the headroom is rich, then asks a firm price. Wakes up late if capacity is stranded.',
    bid(state) {
      const headroom = state.ceiling - state.cost;
      if (state.myCapacity < state.size) return null;
      const late = state.ordersLeft < 8 && state.myCapacity > state.ordersLeft * 1.5;
      if (headroom < (late ? 3 : 5)) return null;
      const cap = Math.round((late ? 1.35 : 1.75) * state.size);
      const margin = Math.min(cap, Math.max(2, Math.ceil(headroom * (late ? 0.5 : 0.72))));
      if (margin > headroom) return null;
      return state.cost + margin;
    },
  }),
  defineBot({
    id: 'sprint', name: 'Sprint', version: 'v1', color: '#fb7185',
    blurb: 'Volume: about 1 point of margin per capacity unit, skips size-5 orders. Wins early and often, earns thin, burns capacity fast.',
    bid(state) {
      const headroom = state.ceiling - state.cost;
      if (state.myCapacity < state.size || headroom < 1 || state.size >= 5) return null;
      const margin = Math.min(headroom, state.size + (state.size >= 3 ? 1 : 0));
      return state.cost + margin;
    },
  }),
  defineBot({
    id: 'zufall-fix', name: 'Zufall-fix', version: 'v1', color: '#94a3b8',
    blurb: 'Seeded random margin. Same seed, same bids, so its duels replay exactly. No strategy beyond that.',
    bid(state, ctx) {
      const headroom = state.ceiling - state.cost;
      if (state.myCapacity < state.size || headroom < 1) return null;
      if (ctx.rand() < 0.12) return null;
      const rate = 0.5 + ctx.rand() * 1.85;
      const margin = Math.max(1, Math.round(rate * state.size));
      if (margin > headroom) return null;
      return state.cost + margin;
    },
  }),
];

export const TAKTIK_V2 = defineBot({
  id: 'taktik-v2', name: 'Taktik', version: 'v2', color: '#22d3ee',
  blurb: 'Taktik v2: size-aware pricing. Small orders are cheap to serve so it bids keener; big orders must pay for the capacity they lock up.',
  bid(state) {
    const headroom = state.ceiling - state.cost;
    if (state.myCapacity < state.size || headroom < 1) return null;
    // v2 fixes v1's two leaks: it passes big dud orders instead of
    // spending scarce capacity at ceiling margin, and charges a little
    // more per unit while capacity is still scarce.
    if (state.size >= 3 && headroom < state.size) return null;
    const ordersLeft = state.ordersLeft + 1;
    const pressure = state.myCapacity / Math.max(1, ordersLeft * 0.85);
    let rate = pressure > 1.25 ? 1.08 : pressure > 0.8 ? 1.4 : 1.65; // same card as v1; the fix is selection, not price
    if (state.size >= 4) rate += 0.06;
    let margin = Math.max(1, Math.round(rate * state.size));
    if (margin > headroom) margin = headroom >= 2 ? headroom : 0;
    if (margin < 1) return null;
    return state.cost + margin;
  },
});

export function botById(id, extraBots = []) {
  return [...REFERENCE_BOTS, TAKTIK_V2, ...extraBots].find((b) => b.id === id) ?? REFERENCE_BOTS[0];
}
