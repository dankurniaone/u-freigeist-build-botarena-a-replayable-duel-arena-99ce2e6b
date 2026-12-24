// Round-robin leaderboard and bot version comparison.
// Both run the real engine; nothing here is sampled or mocked.

import { runSealedBidDuel } from './01-sealed-bid-duel-engine.js';

export function runRoundRobinLeaderboard(bots, { leagueSeed = 'league-1', seedsPerPair = 6 } = {}) {
  const table = new Map(bots.map((b) => [b.id, {
    id: b.id, name: b.name, version: b.version, color: b.color,
    played: 0, won: 0, drawn: 0, lost: 0, points: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  const headToHead = {};
  for (const a of bots) {
    headToHead[a.id] = {};
    for (const b of bots) headToHead[a.id][b.id] = a.id === b.id ? null : { won: 0, drawn: 0, lost: 0, scoreFor: 0, scoreAgainst: 0 };
  }
  const matches = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      const a = bots[i];
      const b = bots[j];
      for (let s = 0; s < seedsPerPair; s++) {
        // Each duel already plays both seat orders (leg 2 swaps seats),
        // and alternate seeds also swap who starts in Seat A, so no bot
        // keeps the tie priority across the pair.
        const seed = `${leagueSeed}-${a.id}-vs-${b.id}-${s}`;
        const log = s % 2 === 0
          ? runSealedBidDuel({ seed, botA: a, botB: b })
          : runSealedBidDuel({ seed, botA: b, botB: a });
        const scoreA = log.totals[a.id];
        const scoreB = log.totals[b.id];
        record(table.get(a.id), scoreA, scoreB);
        record(table.get(b.id), scoreB, scoreA);
        recordHead(headToHead[a.id][b.id], scoreA, scoreB);
        recordHead(headToHead[b.id][a.id], scoreB, scoreA);
        matches.push({ seed, a: a.id, b: b.id, scoreA, scoreB, hash: log.hash });
      }
    }
  }
  const rows = [...table.values()].map((row) => ({
    ...row,
    avgScore: row.played ? row.scoreFor / row.played : 0,
    diff: row.scoreFor - row.scoreAgainst,
  })).sort((x, y) => y.points - x.points || y.diff - x.diff || y.avgScore - x.avgScore);
  return { leagueSeed, seedsPerPair, rows, headToHead, matches };
}

export function compareBotVersionsOnSameSeeds({ versionX, versionY, opponents, seeds }) {
  const perOpponent = [];
  const changed = [];
  let totalOrders = 0;
  let totalX = 0;
  let totalY = 0;
  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    let oppVsX = 0;
    let oppVsY = 0;
    for (const seed of seeds) {
      const logX = runSealedBidDuel({ seed, botA: versionX, botB: opponent });
      const logY = runSealedBidDuel({ seed, botA: versionY, botB: opponent });
      scoreX += logX.totals[versionX.id];
      scoreY += logY.totals[versionY.id];
      oppVsX += logX.totals[opponent.id];
      oppVsY += logY.totals[opponent.id];
      for (let leg = 0; leg < 2; leg++) {
        for (let i = 0; i < 30; i++) {
          totalOrders += 1;
          const ex = logX.legs[leg].entries[i];
          const ey = logY.legs[leg].entries[i];
          // Profit earned by the version under test on this order, in
          // whichever seat it sat that leg.
          const profitX = ex.winner === versionX.id ? ex.profit : 0;
          const profitY = ey.winner === versionY.id ? ey.profit : 0;
          const bidX = leg === 0 ? ex.bidA : ex.bidB;
          const bidY = leg === 0 ? ey.bidA : ey.bidB;
          if (ex.winner !== ey.winner || profitX !== profitY) {
            changed.push({
              seed, leg: leg + 1, order: i + 1, opponent: opponent.name,
              size: ex.size, ceiling: ex.ceiling, bidX, bidY,
              profitX, profitY, swing: profitY - profitX,
            });
          }
        }
      }
    }
    totalX += scoreX;
    totalY += scoreY;
    perOpponent.push({
      opponent: opponent.name, opponentId: opponent.id, color: opponent.color,
      scoreX, scoreY, oppVsX, oppVsY, duels: seeds.length,
    });
  }
  changed.sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing));
  return {
    versionX: { id: versionX.id, name: versionX.name, version: versionX.version },
    versionY: { id: versionY.id, name: versionY.name, version: versionY.version },
    seeds, perOpponent, totalX, totalY, delta: totalY - totalX,
    changedCount: changed.length, totalOrders, changed,
  };
}

function record(row, scoreFor, scoreAgainst) {
  row.played += 1;
  row.scoreFor += scoreFor;
  row.scoreAgainst += scoreAgainst;
  if (scoreFor > scoreAgainst) { row.won += 1; row.points += 3; }
  else if (scoreFor === scoreAgainst) { row.drawn += 1; row.points += 1; }
  else row.lost += 1;
}

function recordHead(cell, scoreFor, scoreAgainst) {
  cell.scoreFor += scoreFor;
  cell.scoreAgainst += scoreAgainst;
  if (scoreFor > scoreAgainst) cell.won += 1;
  else if (scoreFor === scoreAgainst) cell.drawn += 1;
  else cell.lost += 1;
}
