// Duel log export and import as JSON, guarded by the log hash.
// Import recomputes the hash from the contents and refuses a log whose
// numbers were edited after export. It also checks the totals add up
// from the leg entries, so a re-hashed forgery still has to be a
// self-consistent duel.

import { hashDuelLog } from './01-sealed-bid-duel-engine.js';

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    throw new Error('Import refused: that is not valid JSON.');
  }
  if (!log || log.game !== 'botarena-sealed-bid-duel' || !Array.isArray(log.legs) || log.legs.length !== 2) {
    throw new Error('Import refused: not a BotArena duel log (needs game tag and 2 legs).');
  }
  if (typeof log.hash !== 'string' || hashDuelLog(log) !== log.hash) {
    throw new Error('Import refused: hash mismatch. The log was edited after export.');
  }
  for (const leg of log.legs) {
    if (!Array.isArray(leg.entries) || leg.entries.length !== 30) {
      throw new Error(`Import refused: leg ${leg.leg} does not hold 30 orders.`);
    }
    let scoreA = 0;
    let scoreB = 0;
    for (const entry of leg.entries) {
      if (entry.winnerSeat === 'A') scoreA += entry.profit;
      if (entry.winnerSeat === 'B') scoreB += entry.profit;
    }
    if (scoreA !== leg.scoreA || scoreB !== leg.scoreB) {
      throw new Error(`Import refused: leg ${leg.leg} totals do not add up from its orders.`);
    }
  }
  return log;
}
