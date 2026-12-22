// Bot interface: a bot is { id, name, version, blurb, create(seed, seat, leg) }
// and create returns bid(visibleState) -> integer bid, or null to pass.
// visibleState: { orderIndex, ordersLeft, size, ceiling, cost, myCapacity,
// myScore, seat }. A bid counts only above cost, at or below the ceiling,
// with enough capacity left. Export/import of duel logs lives below the bots.

import { seededRandom, shortLogHash } from "./duel-engine-sealed-bid.js";

function clampBid(state, wanted) {
  if (state.myCapacity < state.size) return null;
  if (state.ceiling <= state.cost) return null;
  return Math.max(state.cost + 1, Math.min(state.ceiling, Math.round(wanted)));
}

export function makeSprintBot() {
  return {
    id: "sprint", name: "Sprint", version: "v1", color: "#ffb020",
    blurb: "Bids cost + 1. Wins volume, keeps almost no margin.",
    create: () => (state) => clampBid(state, state.cost + 1),
  };
}

export function makeMargeBot() {
  return {
    id: "marge", name: "Marge", version: "v1", color: "#ff5d8f",
    blurb: "Asks for a fat margin on every order and accepts losing many.",
    create: () => (state) => clampBid(state, state.cost + Math.max(3, (state.ceiling - state.cost) * 0.62)),
  };
}

export function taktikBid(state, tuned) {
  const headroom = state.ceiling - state.cost;
  if (headroom <= 0 || state.myCapacity < state.size) return null;
  // Capacity is the scarce resource: 24 units for 30 orders. Price it.
  const unitsPerOrderLeft = state.myCapacity / Math.max(1, state.ordersLeft);
  const late = state.ordersLeft <= 6;
  let share;
  if (tuned) {
    share = unitsPerOrderLeft < 0.45 ? 0.72 : unitsPerOrderLeft < 0.8 ? 0.5 : 0.34;
    if (state.size >= 4) share += 0.14; // big orders burn capacity, charge for it
    if (late && state.myCapacity >= state.size * 2) share -= 0.22; // spend it or lose it
  } else {
    share = unitsPerOrderLeft < 0.5 ? 0.65 : 0.42;
    if (late) share -= 0.1;
  }
  if (tuned && headroom <= 2 && unitsPerOrderLeft < 0.6 && !late) return null;
  return clampBid(state, state.cost + Math.max(1, headroom * share));
}

export function makeTaktikBot(version) {
  const tuned = version === "v2";
  return {
    id: tuned ? "taktik-v2" : "taktik", name: "Taktik", version, color: tuned ? "#facc15" : "#22d3ee",
    blurb: tuned
      ? "Prices scarce capacity, charges extra for big orders, spends late."
      : "Adapts its margin to capacity left and orders left.",
    create: () => (state) => taktikBid(state, tuned),
  };
}

export function makeZufallFixBot() {
  return {
    id: "zufall-fix", name: "Zufall-fix", version: "v1", color: "#a78bfa",
    blurb: "Seeded pseudo-random margin. Same seed, same bids, every time.",
    create: (seed, seat, leg) => {
      const rng = seededRandom("zufall:" + seed + ":" + seat + ":" + leg);
      return (state) => {
        const roll = rng();
        if (roll < 0.12) return null;
        return clampBid(state, state.cost + 1 + roll * Math.max(1, state.ceiling - state.cost - 1));
      };
    },
  };
}

export function makeAbwartBot() {
  return {
    id: "abwart", name: "Abwart", version: "v1", color: "#34d399",
    blurb: "Patient. Only bids when the ceiling leaves real profit, or late.",
    create: () => (state) => {
      const headroom = state.ceiling - state.cost;
      if (headroom < 6 && state.ordersLeft > 5) return null;
      return clampBid(state, state.cost + Math.max(2, headroom * 0.45));
    },
  };
}

export function makeKalkuelBot() {
  return {
    id: "kalkuel", name: "Kalkül", version: "v1", color: "#f97316",
    blurb: "Profit per capacity unit decides: small orders get sharp bids.",
    create: () => (state) => {
      const perUnit = (state.ceiling - state.cost) / state.size;
      const share = perUnit >= 3 ? 0.3 : perUnit >= 1.5 ? 0.48 : 0.7;
      return clampBid(state, state.cost + Math.max(1, (state.ceiling - state.cost) * share));
    },
  };
}

export const REFERENCE_BOTS = [
  makeSprintBot(), makeMargeBot(), makeTaktikBot("v1"),
  makeZufallFixBot(), makeAbwartBot(), makeKalkuelBot(),
];
export const VERSION_BOTS = [makeTaktikBot("v1"), makeTaktikBot("v2"), makeMargeBot(), makeSprintBot()];

export function makeCustomBot({ name, baseMargin, capacityCare, lateSpend }) {
  const id = "custom-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return {
    id: id || "custom-bot", name: name || "Custom", version: "custom", color: "#e2e8f0",
    blurb: "Built on the developer page: margin " + baseMargin + ", capacity care " + capacityCare + ".",
    create: () => (state) => {
      const scarcity = 1 - Math.min(1, state.myCapacity / Math.max(1, state.ordersLeft));
      let margin = baseMargin + scarcity * capacityCare * 6;
      if (state.ordersLeft <= 5) margin -= lateSpend * 3;
      return clampBid(state, state.cost + Math.max(1, margin));
    },
  };
}

export function exportDuelLogJSON(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJSON(text) {
  let log;
  try { log = JSON.parse(text); } catch { throw new Error("That is not JSON."); }
  if (!log || log.format !== "botarena-duel-log/v1") throw new Error("Missing format botarena-duel-log/v1.");
  if (!Array.isArray(log.orders) || log.orders.length !== 30) throw new Error("A duel log holds exactly 30 orders.");
  if (!Array.isArray(log.legs) || log.legs.length !== 2) throw new Error("A duel log holds exactly 2 legs.");
  for (const leg of log.legs) {
    if (!Array.isArray(leg.rows) || leg.rows.length !== 30) throw new Error("Each leg holds 30 rows.");
  }
  const { hash, ...unsigned } = log;
  const recomputed = shortLogHash(JSON.stringify(unsigned));
  if (hash !== recomputed) throw new Error("Hash mismatch: log says " + hash + ", contents hash to " + recomputed + ".");
  return log;
}
