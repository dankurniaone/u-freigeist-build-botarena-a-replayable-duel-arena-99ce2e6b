// BotArena app screens: Arena, Replay, Leaderboard, Compare, Developer.
// Every number on every screen comes from the real engine in
// 01-sealed-bid-duel-engine.js. Nothing is mocked for display.

import { runSealedBidDuel } from './01-sealed-bid-duel-engine.js';
import { REFERENCE_BOTS, TAKTIK_V2, defineBot } from './02-bot-interface-and-reference-bots.js';
import { runRoundRobinLeaderboard, compareBotVersionsOnSameSeeds } from './03-leaderboard-and-version-compare.js';
import { exportDuelLogJson, importDuelLogJson } from './04-duel-log-export-import.js';

const params = new URLSearchParams(location.search);
const state = {
  screen: params.get('shot') || params.get('screen') || 'arena',
  seed: params.get('seed') || 'arena-510',
  botAId: params.get('a') || 'taktik',
  botBId: params.get('b') || 'kalkul',
  step: clampStep(Number(params.get('step') ?? 18)),
  playing: false,
  timer: null,
  leagueSeed: params.get('league') || 'league-6',
  customBots: [],
  importedLog: null,
  devStatus: '',
  devStatusKind: '',
};
let leagueCache = null;
let compareCache = null;

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function clampStep(n) { return Math.max(0, Math.min(59, Number.isFinite(n) ? Math.floor(n) : 0)); }
function allBots() { return [...REFERENCE_BOTS, TAKTIK_V2, ...state.customBots]; }
function botById(id) { return allBots().find((b) => b.id === id) || REFERENCE_BOTS[0]; }
function duelLog() { return runSealedBidDuel({ seed: state.seed, botA: botById(state.botAId), botB: botById(state.botBId) }); }
function seatBot(log, legIdx, seat) {
  const id = seat === 'A' ? log.legs[legIdx].seatA : log.legs[legIdx].seatB;
  const found = allBots().find((b) => b.id === id);
  if (found) return found;
  const desc = log.bots.find((b) => b.id === id) || { name: id, version: '' };
  return { id, name: desc.name, version: desc.version, color: seat === 'A' ? '#22d3ee' : '#fb7185', blurb: '' };
}
function entryAt(log, step) {
  const legIdx = step < 30 ? 0 : 1;
  return { legIdx, entry: log.legs[legIdx].entries[step % 30] };
}
function runningTotals(log, step) {
  const { legIdx, entry } = entryAt(log, step);
  const botA = seatBot(log, 0, 'A');
  const botB = seatBot(log, 0, 'B');
  if (legIdx === 0) return { [botA.id]: entry.scoreAAfter, [botB.id]: entry.scoreBAfter };
  return {
    [botA.id]: log.legs[0].scoreA + entry.scoreBAfter,
    [botB.id]: log.legs[0].scoreB + entry.scoreAAfter,
  };
}

function robotSvg(bot, mood) {
  const eye = mood === 'pass'
    ? '<path d="M38 44 l10 10 M48 44 l-10 10 M72 44 l10 10 M82 44 l-10 10" stroke="#0b1020" stroke-width="4" stroke-linecap="round"/>'
    : '<circle cx="43" cy="49" r="6" fill="#0b1020"/><circle cx="77" cy="49" r="6" fill="#0b1020"/>';
  return `<svg width="108" height="97" viewBox="0 0 120 108" role="img" aria-label="${esc(bot.name)} robot">
    <line x1="60" y1="6" x2="60" y2="22" stroke="${bot.color}" stroke-width="5" stroke-linecap="round"/>
    <circle cx="60" cy="7" r="6" fill="${bot.color}"/>
    <rect x="18" y="22" width="84" height="56" rx="16" fill="${bot.color}"/>
    <rect x="28" y="33" width="64" height="34" rx="11" fill="#eaf6ff"/>
    ${eye}
    <path d="M48 62 q12 ${mood === 'win' ? '9' : '2'} 24 0" stroke="#0b1020" stroke-width="4" fill="none" stroke-linecap="round"/>
    <rect x="4" y="42" width="12" height="26" rx="6" fill="${bot.color}" opacity=".75"/>
    <rect x="104" y="42" width="12" height="26" rx="6" fill="${bot.color}" opacity=".75"/>
    <rect x="34" y="82" width="52" height="20" rx="9" fill="#1a2547" stroke="${bot.color}" stroke-width="3"/>
    <circle cx="60" cy="92" r="5.5" fill="${bot.color}"/>
  </svg>`;
}

function invalidWhy(bid, entry, capacityBefore) {
  if (bid == null) return capacityBefore < entry.size ? `cannot bid: capacity ${capacityBefore} < size ${entry.size}` : 'passed';
  if (bid <= entry.cost) return `invalid: bid ${bid} is not above cost ${entry.cost}`;
  if (bid > entry.ceiling) return `invalid: bid ${bid} is above ceiling ${entry.ceiling}`;
  if (capacityBefore < entry.size) return `invalid: capacity ${capacityBefore} < size ${entry.size}`;
  return 'valid';
}

function whyText(log, legIdx, entry) {
  const a = seatBot(log, legIdx, 'A');
  const b = seatBot(log, legIdx, 'B');
  const winner = entry.winnerSeat === 'A' ? a : entry.winnerSeat === 'B' ? b : null;
  if (!winner) {
    return {
      title: 'No valid bid — nobody wins this order',
      sub: `Seat A ${a.name}: ${invalidWhy(entry.bidA, entry, entry.capacityABefore)}. Seat B ${b.name}: ${invalidWhy(entry.bidB, entry, entry.capacityBBefore)}.`,
    };
  }
  const loser = winner === a ? b : a;
  const loserBid = winner === a ? entry.bidB : entry.bidA;
  const loserCap = winner === a ? entry.capacityBBefore : entry.capacityABefore;
  const winBid = winner === a ? entry.bidA : entry.bidB;
  if (entry.validA && entry.validB && entry.bidA === entry.bidB) {
    return {
      title: `Tie ${entry.bidA}–${entry.bidB} → Seat A ${a.name} wins +${entry.profit}`,
      sub: `Fixed Seat A priority decides ties. Leg 2 swaps seats, so ${b.name} holds it there. Profit = bid − cost = ${winBid} − ${entry.cost}.`,
    };
  }
  if (entry.validA && entry.validB) {
    return {
      title: `${winner.name} wins +${entry.profit} — bid ${winBid} beats ${loserBid}`,
      sub: `Lowest valid bid wins. Profit = bid − cost = ${winBid} − ${entry.cost}, and ${winner.name} spends ${entry.size} capacity.`,
    };
  }
  return {
    title: `${winner.name} wins +${entry.profit} — only valid bid`,
    sub: `Seat ${winner === a ? 'A' : 'B'} bid ${winBid}. ${loser.name} ${invalidWhy(loserBid, entry, loserCap)}. Profit = ${winBid} − ${entry.cost}.`,
  };
}

/* ---------------- Arena ---------------- */

function botCard(log, legIdx, seat, entry, totals) {
  const bot = seatBot(log, legIdx, seat);
  const isWinner = entry.winnerSeat === seat;
  const bid = seat === 'A' ? entry.bidA : entry.bidB;
  const valid = seat === 'A' ? entry.validA : entry.validB;
  const capAfter = seat === 'A' ? entry.capacityAAfter : entry.capacityBAfter;
  const capBefore = seat === 'A' ? entry.capacityABefore : entry.capacityBBefore;
  const legScore = seat === 'A' ? entry.scoreAAfter : entry.scoreBAfter;
  const mood = bid == null ? 'pass' : isWinner ? 'win' : 'lose';
  const bidNote = bid == null
    ? invalidWhy(null, entry, capBefore)
    : !valid ? invalidWhy(bid, entry, capBefore)
    : isWinner ? `valid · earns +${entry.profit}`
    : entry.validA && entry.validB && entry.bidA === entry.bidB ? 'valid · lost the tie to Seat A' : 'valid · outbid';
  return `<div class="panel bot-card ${isWinner ? 'winner' : 'loser'}" style="--bot:${bot.color}">
    <span class="seat-badge">SEAT ${seat}${legIdx === 1 ? ' · SWAPPED' : ''}</span>
    ${robotSvg(bot, mood)}
    <div class="bot-name">${esc(bot.name)}</div>
    <div class="bot-ver">${esc(bot.version || 'v1')} · ${esc(bot.blurb.split(':')[0].split('.')[0])}</div>
    <div class="score-row"><span class="score-num">${totals[bot.id]}</span><span class="score-lab">TOTAL<br>SCORE</span></div>
    <div class="cap-bar">${Array.from({ length: 24 }, (_, i) => `<i class="${i < capAfter ? 'on' : ''}"></i>`).join('')}</div>
    <div class="cap-text">capacity <b>${capAfter}</b> / 24 left · leg score <b>${legScore}</b></div>
    <div class="bid-box revealed">
      <div class="bid-lab">SEALED BID REVEALED</div>
      <div class="bid-num">${bid == null ? 'PASS' : bid}</div>
      <div class="cap-text">${esc(bidNote)}</div>
    </div>
  </div>`;
}

function timelineRow(log, legIdx, step) {
  const leg = log.legs[legIdx];
  const cells = leg.entries.map((e, i) => {
    const flat = legIdx * 30 + i;
    const winnerBot = e.winner ? seatBot(log, legIdx, e.winnerSeat) : null;
    const cls = ['tl-cell', winnerBot ? 'won' : '', flat > step ? 'future' : '', flat === step ? 'current' : ''].join(' ');
    const style = winnerBot ? `style="background:${winnerBot.color}"` : '';
    return `<button class="${cls}" ${style} data-goto="${flat}" title="Leg ${legIdx + 1} order ${i + 1}: ${winnerBot ? `${esc(winnerBot.name)} +${e.profit}` : 'nobody'}">${i + 1}</button>`;
  }).join('');
  const a = seatBot(log, legIdx, 'A');
  const b = seatBot(log, legIdx, 'B');
  return `<div class="tl-row"><div class="tl-lab">LEG ${legIdx + 1} · ${esc(a.name)} A</div><div class="tl-cells">${cells}</div><div class="tl-lab" style="width:auto">${leg.scoreA}–${leg.scoreB}</div></div>`;
}

function renderArena() {
  const log = duelLog();
  const { legIdx, entry } = entryAt(log, state.step);
  const totals = runningTotals(log, state.step);
  const why = whyText(log, legIdx, entry);
  const finalNote = state.step === 59
    ? ` Final: ${seatBot(log, 0, 'A').name} ${log.totals[log.legs[0].seatA]} – ${log.totals[log.legs[0].seatB]} ${seatBot(log, 0, 'B').name}${log.draw ? ' · draw' : ''}.`
    : '';
  const options = (selected) => allBots().map((b) =>
    `<option value="${b.id}" ${b.id === selected ? 'selected' : ''}>${esc(b.name)} ${esc(b.version || 'v1')}</option>`).join('');
  $('#screen-arena').innerHTML = `
    <div class="rules-line"><b>30 orders</b> · size 1–5 · ceiling 8–28 · cost 3/unit · <b>24 capacity</b>/leg · lowest <b>valid</b> bid wins (cost &lt; bid ≤ ceiling) · <b>tie → Seat A</b> · leg 2 seats swap</div>
    <div class="stage">
      ${botCard(log, legIdx, 'A', entry, totals)}
      <div class="panel center-stage">
        <div class="leg-order">LEG ${legIdx + 1} OF 2 · ORDER <b>${entry.index + 1}</b> / 30</div>
        <div class="order-stats">
          <div class="ostat"><div class="v">${entry.size}</div><div class="k">SIZE</div></div>
          <div class="ostat"><div class="v">${entry.ceiling}</div><div class="k">CEILING</div></div>
          <div class="ostat"><div class="v">${entry.cost}</div><div class="k">COST 3×${entry.size}</div></div>
        </div>
        <div class="size-slots">${Array.from({ length: 5 }, (_, i) => `<i class="${i < entry.size ? 'on' : ''}"></i>`).join('')}</div>
        <div class="vs-line"><b>${entry.bidA ?? 'PASS'}</b> &nbsp;VS&nbsp; <b>${entry.bidB ?? 'PASS'}</b></div>
        <div class="stake-line">headroom = ceiling − cost = <b>${entry.ceiling - entry.cost}</b> · winner spends <b>${entry.size} capacity</b></div>
        <div class="winner-banner ${entry.winnerSeat ? '' : 'neutral'}">${esc(why.title)}
          <small>${esc(why.sub + finalNote)}</small></div>
      </div>
      ${botCard(log, legIdx, 'B', entry, totals)}
    </div>
    <div class="panel timeline">${timelineRow(log, 0, state.step)}${timelineRow(log, 1, state.step)}</div>
    <div class="panel controls">
      <label class="ctl">BOT A (LEG 1 SEAT A)<select id="sel-a">${options(state.botAId)}</select></label>
      <label class="ctl">BOT B<select id="sel-b">${options(state.botBId)}</select></label>
      <label class="ctl">SEED<input type="text" id="seed-input" value="${esc(state.seed)}" size="13"></label>
      <button class="btn primary" id="btn-new">Run duel</button>
      <div class="spacer"></div>
      <button class="btn" id="btn-prev" aria-label="Step back">◀ Step</button>
      <button class="btn" id="btn-play">${state.playing ? '❚❚ Pause' : '▶ Play'}</button>
      <button class="btn" id="btn-next" aria-label="Step forward">Step ▶</button>
      <input type="range" id="step-range" min="0" max="59" value="${state.step}" aria-label="Duel step">
    </div>`;
  $('#head-chip').innerHTML = `seed <b class="mono">${esc(log.seed)}</b> · log hash <b class="mono">${log.hash}</b>`;
  $('#sel-a').onchange = (e) => { state.botAId = e.target.value; state.step = 0; renderAll(); };
  $('#sel-b').onchange = (e) => { state.botBId = e.target.value; state.step = 0; renderAll(); };
  $('#btn-new').onclick = () => { state.seed = $('#seed-input').value.trim() || 'arena-510'; state.step = 0; state.importedLog = null; renderAll(); };
  $('#btn-prev').onclick = () => setStep(state.step - 1);
  $('#btn-next').onclick = () => setStep(state.step + 1);
  $('#btn-play').onclick = togglePlay;
  $('#step-range').oninput = (e) => setStep(Number(e.target.value), false);
  document.querySelectorAll('[data-goto]').forEach((el) => { el.onclick = () => setStep(Number(el.dataset.goto)); });
}

function setStep(n, rerender = true) {
  state.step = clampStep(n);
  if (state.step >= 59) stopPlay();
  if (rerender) { renderArena(); renderReplay(); }
  else { renderArena(); renderReplay(); }
}
function stopPlay() {
  state.playing = false;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}
function togglePlay() {
  if (state.playing) { stopPlay(); renderArena(); return; }
  if (state.step >= 59) state.step = 0;
  state.playing = true;
  state.timer = setInterval(() => setStep(state.step + 1), 950);
  renderArena();
}

/* ---------------- Replay ---------------- */

function renderReplay() {
  const log = state.importedLog || duelLog();
  const step = state.importedLog ? clampStep(state.step) : state.step;
  const { legIdx, entry } = entryAt(log, step);
  const why = whyText(log, legIdx, entry);
  const botA = seatBot(log, 0, 'A');
  const botB = seatBot(log, 0, 'B');
  const totals = runningTotals(log, step);
  const leg1A = legIdx === 0 ? entry.scoreAAfter : log.legs[0].scoreA;
  const leg1B = legIdx === 0 ? entry.scoreBAfter : log.legs[0].scoreB;
  const leg2A = legIdx === 1 ? entry.scoreBAfter : 0;
  const leg2B = legIdx === 1 ? entry.scoreAAfter : 0;
  const seatA = seatBot(log, legIdx, 'A');
  const seatB = seatBot(log, legIdx, 'B');
  const start = Math.max(0, Math.min(19, entry.index - 5));
  const rows = log.legs[legIdx].entries.slice(start, start + 11).map((e) => {
    const winnerBot = e.winner ? seatBot(log, legIdx, e.winnerSeat) : null;
    return `<tr class="${e.index === entry.index ? 'current-row' : ''}">
      <td>${e.index + 1}</td><td>${e.size} / ${e.ceiling}</td><td>${e.cost}</td>
      <td>${e.bidA ?? 'pass'}${e.bidA != null && !e.validA ? ' ✗' : ''}</td>
      <td>${e.bidB ?? 'pass'}${e.bidB != null && !e.validB ? ' ✗' : ''}</td>
      <td>${winnerBot ? `<span class="dot" style="background:${winnerBot.color}"></span>${esc(winnerBot.name)}` : 'nobody'}</td>
      <td>${e.profit ? '+' + e.profit : '0'}</td>
      <td>${e.capacityAAfter} / ${e.capacityBAfter}</td>
      <td>${e.scoreAAfter}–${e.scoreBAfter}</td></tr>`;
  }).join('');
  $('#screen-replay').innerHTML = `
    <div class="replay-grid">
      <div class="panel replay-left">
        <div class="kicker">REPLAY FROM SEED</div>
        <div class="big-seed mono">${esc(log.seed)}</div>
        <div class="big-hash mono">#${log.hash}</div>
        <div class="replay-vs"><span class="dot" style="background:${botA.color}"></span>${esc(botA.name)} ${esc(botA.version || '')}
          vs <span class="dot" style="background:${botB.color}"></span>${esc(botB.name)} ${esc(botB.version || '')}
          · leg ${legIdx + 1}, order ${entry.index + 1}/30</div>
        <div class="why-panel">
          <div class="why-title">WHY THIS ORDER WENT THIS WAY</div>
          <div class="why-text">${esc(why.title)}</div>
          <div class="why-sub">${esc(why.sub)} Size ${entry.size}, ceiling ${entry.ceiling}, cost ${entry.cost}.
            Capacity after: Seat A ${entry.capacityAAfter}, Seat B ${entry.capacityBAfter}.</div>
        </div>
        <div class="determinism">Same seed + same bots → <b>identical log, identical hash</b>, every run.
          Final score <b>${esc(botA.name)} ${log.totals[botA.id]} – ${log.totals[botB.id]} ${esc(botB.name)}</b>${log.draw ? ' (draw)' : ''}.
          Leg 2 replays the same 30 orders with seats swapped and capacity reset to 24.</div>
        <div class="replay-controls">
          <label class="ctl">OPEN SEED<input type="text" id="replay-seed" value="${esc(state.seed)}" size="13"></label>
          <button class="btn primary" id="btn-open-seed">Open replay</button>
          <button class="btn" id="btn-replay-prev">◀</button>
          <button class="btn" id="btn-replay-next">▶</button>
          <input type="range" id="replay-range" min="0" max="59" value="${step}" aria-label="Replay step" style="width:150px">
        </div>
      </div>
      <div>
        <div class="reconcile">
          <div class="panel rec-box"><div class="k">LEG 1 ${legIdx === 1 ? 'FINAL' : 'RUNNING'} · ${esc(botA.name)}–${esc(botB.name)}</div>
            <div class="v">${leg1A} – ${leg1B}</div></div>
          <div class="rec-op">+</div>
          <div class="panel rec-box"><div class="k">LEG 2 ${legIdx === 1 ? 'RUNNING' : 'NOT STARTED'} · SEATS SWAPPED</div>
            <div class="v">${leg2A} – ${leg2B}</div></div>
          <div class="rec-op">=</div>
          <div class="panel rec-box total"><div class="k">RUNNING TOTAL</div>
            <div class="v">${totals[botA.id]} – ${totals[botB.id]}</div></div>
        </div>
        <div class="panel replay-table">
          <h3>Leg ${legIdx + 1} orders ${start + 1}–${start + 11} · Seat A ${esc(seatA.name)} · Seat B ${esc(seatB.name)}</h3>
          <table><thead><tr><th>#</th><th>SIZE / CEIL</th><th>COST</th>
            <th>${esc(seatA.name.toUpperCase())} BID</th><th>${esc(seatB.name.toUpperCase())} BID</th>
            <th>WINNER</th><th>PROFIT</th><th>CAP A/B LEFT</th><th>LEG A–B</th></tr></thead>
          <tbody>${rows}</tbody></table>
        </div>
      </div>
    </div>`;
  $('#btn-open-seed').onclick = () => {
    state.seed = $('#replay-seed').value.trim() || 'arena-510';
    state.importedLog = null; state.step = 0; renderAll();
  };
  $('#btn-replay-prev').onclick = () => setStep(step - 1);
  $('#btn-replay-next').onclick = () => setStep(step + 1);
  $('#replay-range').oninput = (e) => setStep(Number(e.target.value));
}

/* ---------------- Leaderboard ---------------- */

function renderLeaderboard() {
  if (!leagueCache || leagueCache.leagueSeed !== state.leagueSeed) {
    leagueCache = runRoundRobinLeaderboard(REFERENCE_BOTS, { leagueSeed: state.leagueSeed, seedsPerPair: 8 });
  }
  const lb = leagueCache;
  const podiumOrder = [lb.rows[1], lb.rows[0], lb.rows[2]];
  const places = ['2ND', '1ST', '3RD'];
  const podium = podiumOrder.map((r, i) => `
    <div class="pod ${i === 1 ? 'first' : ''}" style="--bot:${r.color}">
      <div class="place">${places[i]}</div>
      <div class="pname"><span class="dot" style="background:${r.color}"></span>${esc(r.name)}</div>
      <div class="ppts">${r.points}<small> PTS</small></div>
      <div class="pmeta">${r.won}W ${r.drawn}D ${r.lost}L · avg ${r.avgScore.toFixed(1)}</div>
    </div>`).join('');
  const tableRows = lb.rows.map((r, i) => `<tr>
    <td>${i + 1}</td>
    <td class="botcell"><span class="dot" style="background:${r.color}"></span>${esc(r.name)}</td>
    <td>${r.played}</td><td>${r.won}</td><td>${r.drawn}</td><td>${r.lost}</td>
    <td><b>${r.points}</b></td><td>${r.avgScore.toFixed(1)}</td><td>${Math.round(r.won / r.played * 100)}%</td></tr>`).join('');
  const short = { taktik: 'TAK', kalkul: 'KAL', marge: 'MAR', abwart: 'ABW', sprint: 'SPR', 'zufall-fix': 'ZUF' };
  const heatHead = REFERENCE_BOTS.map((b) => `<th>${short[b.id]}</th>`).join('');
  const heatRows = REFERENCE_BOTS.map((rowBot) => {
    const cells = REFERENCE_BOTS.map((colBot) => {
      const cell = lb.headToHead[rowBot.id][colBot.id];
      if (!cell) return '<td class="cell" style="background:#1a2547;color:#64748b">—</td>';
      const bg = cell.won >= 6 ? '#14532d' : cell.won >= 4 ? '#134e4a' : cell.won === 3 ? '#713f12' : '#5b1a24';
      return `<td class="cell" style="background:${bg}">${cell.won}-${cell.drawn}-${cell.lost}</td>`;
    }).join('');
    return `<tr><td class="rowlab"><span class="dot" style="background:${rowBot.color}"></span>${esc(rowBot.name)}</td>${cells}</tr>`;
  }).join('');
  const top = lb.rows[0];
  const bottom = lb.rows[lb.rows.length - 1];
  $('#screen-leaderboard').innerHTML = `
    <div class="lb-grid">
      <div class="panel lb-left">
        <h2 class="screen-title">Round-robin leaderboard</h2>
        <div class="method-line">6 bots · <b>8 seeds per pair</b> · every duel plays <b>both seat orders</b> ·
          win <b>3 pts</b>, draw <b>1 pt</b> · league seed <b class="mono">${esc(lb.leagueSeed)}</b> · 120 duels, all replayable</div>
        <div class="podium">${podium}</div>
        <table class="data-table"><thead><tr><th>#</th><th>BOT</th><th>P</th><th>W</th><th>D</th><th>L</th><th>PTS</th><th>AVG SCORE</th><th>WIN %</th></tr></thead>
        <tbody>${tableRows}</tbody></table>
      </div>
      <div class="panel heat">
        <h3 class="card-title">Head-to-head (row bot W-D-L vs column, 8 duels)</h3>
        <table><thead><tr><th></th>${heatHead}</tr></thead><tbody>${heatRows}</tbody></table>
        <div class="heat-note"><b>${esc(top.name)}</b> tops the league on points; points reward winning duels,
          avg score rewards scoring, so a bot can outscore the leader and still trail it.
          <b>${esc(bottom.name)}</b> still wins ${bottom.won} of ${bottom.played}: every pricing idea here
          takes some seeds. Change the league seed and the whole table recomputes from the engine.</div>
        <div class="builder-row">
          <label class="ctl">LEAGUE SEED<input type="text" id="league-seed" value="${esc(state.leagueSeed)}" size="13"></label>
          <button class="btn primary" id="btn-league">Re-run league</button>
        </div>
      </div>
    </div>`;
  $('#btn-league').onclick = () => {
    state.leagueSeed = $('#league-seed').value.trim() || 'league-6';
    leagueCache = null; renderLeaderboard();
  };
}

/* ---------------- Compare + Developer ---------------- */

function devPanelHtml(compact) {
  return `<div class="panel dev-panel">
    <div class="kicker">DEVELOPER</div>
    <h2>Add your own bot</h2>
    <div class="code"><span class="cm">// create(seed, seat, leg) -&gt; bid function</span>
<span class="kw">create</span>(seed, seat, leg) {
  <span class="kw">return</span> (visibleState) =&gt;
    integerBid | <span class="kw">null</span>; <span class="cm">// null = pass</span>
}
<span class="cm">// visibleState: { orderIndex, ordersLeft,
//   size, ceiling, cost, myCapacity,
//   myScore, seat }
// Never the opponent's bid or capacity.
// Valid iff cost &lt; bid ≤ ceiling and
// myCapacity ≥ size. Lowest valid wins.</span></div>
    <div class="dev-points">Logs export as JSON with <b>exportDuelLogJson</b> and come back through
      <b>importDuelLogJson</b>, which recomputes the hash and <b>refuses edited logs</b>.
      ${compact ? 'The Developer tab has a no-code bot builder plus export / import.' : ''}</div>
    ${compact ? '<div class="dev-actions"><button class="btn primary" id="btn-goto-dev">Open Developer tab</button></div>' : ''}
  </div>`;
}

function renderCompare() {
  if (!compareCache) {
    const opponents = REFERENCE_BOTS.filter((b) => ['kalkul', 'marge', 'sprint'].includes(b.id));
    const seeds = Array.from({ length: 8 }, (_, i) => `compare-${i + 1}`);
    compareCache = compareBotVersionsOnSameSeeds({ versionX: REFERENCE_BOTS[0], versionY: TAKTIK_V2, opponents, seeds });
  }
  const cmp = compareCache;
  const scaleMax = Math.ceil(Math.max(...cmp.perOpponent.flatMap((p) => [p.scoreX, p.scoreY])) * 1.06 / 50) * 50;
  const bars = cmp.perOpponent.map((p) => `
    <div class="bar-row">
      <div class="opp"><span class="dot" style="background:${p.color}"></span>${esc(p.opponent)}</div>
      <div class="bars">
        <div class="bar-track"><div class="bar-fill v1" style="width:${(p.scoreX / scaleMax * 100).toFixed(1)}%"></div></div>
        <div class="bar-track"><div class="bar-fill v2" style="width:${(p.scoreY / scaleMax * 100).toFixed(1)}%"></div></div>
      </div>
      <div class="bar-vals">v1 <b>${p.scoreX}</b><br>v2 <b>${p.scoreY}</b> (${p.scoreY - p.scoreX >= 0 ? '+' : ''}${p.scoreY - p.scoreX})</div>
    </div>`).join('');
  const changedRows = cmp.changed.slice(0, 4).map((c) => `<tr>
    <td class="mono">${esc(c.seed)}</td><td>L${c.leg} #${c.order}</td><td>${c.size} / ${c.ceiling}</td>
    <td>${c.bidX ?? 'pass'} → +${c.profitX}</td><td>${c.bidY ?? 'pass'} → +${c.profitY}</td>
    <td><b>${c.swing > 0 ? '+' : ''}${c.swing}</b></td></tr>`).join('');
  $('#screen-compare').innerHTML = `
    <div class="cmp-grid">
      <div class="panel cmp-left">
        <h2 class="screen-title">Version compare: Taktik v1 → v2</h2>
        <div class="method-line">Same <b>3 opponents</b> (Kalkül, Marge, Sprint) · same <b>8 seeds</b> each ·
          <b>24 duels per version</b> · v2 passes big dud orders v1 used to buy, so capacity survives for richer orders</div>
        <div class="totals-row">
          <div class="total-box"><div class="k">TAKTIK v1 TOTAL</div><div class="v">${cmp.totalX}</div><div class="sub">avg ${(cmp.totalX / 24).toFixed(1)} / duel</div></div>
          <div class="total-box"><div class="k">TAKTIK v2 TOTAL</div><div class="v">${cmp.totalY}</div><div class="sub">avg ${(cmp.totalY / 24).toFixed(1)} / duel</div></div>
          <div class="total-box delta"><div class="k">DELTA v2 − v1</div><div class="v">${cmp.delta >= 0 ? '+' : ''}${cmp.delta}</div><div class="sub">${cmp.delta >= 0 ? '+' : ''}${(cmp.delta / 24).toFixed(1)} per duel, same seeds</div></div>
        </div>
        <div class="changed-line"><b>${cmp.changedCount.toLocaleString('en-US')} of ${cmp.totalOrders.toLocaleString('en-US')} orders</b>
          (${Math.round(cmp.changedCount / cmp.totalOrders * 100)}%) changed winner or profit.
          One different bid moves capacity timing, so later orders cascade.</div>
        ${bars}
        <div class="axis-note">Per-opponent totals over 8 duels · bars start at 0 · scale 0–${scaleMax} · grey = v1, cyan = v2</div>
        <h3 class="card-title">Biggest changed orders</h3>
        <table class="data-table"><thead><tr><th>SEED</th><th>LEG / ORDER</th><th>SIZE / CEIL</th><th>v1 BID → PROFIT</th><th>v2 BID → PROFIT</th><th>SWING</th></tr></thead>
        <tbody>${changedRows}</tbody></table>
      </div>
      <div>${devPanelHtml(true)}</div>
    </div>`;
  const goto = $('#btn-goto-dev');
  if (goto) goto.onclick = () => showScreen('developer');
}

function renderDeveloper() {
  const log = state.importedLog || duelLog();
  const botList = allBots().map((b) =>
    `<div class="dev-points"><span class="dot" style="background:${b.color}"></span><b>${esc(b.name)} ${esc(b.version || 'v1')}</b> — ${esc(b.blurb)}</div>`).join('');
  $('#screen-developer').innerHTML = `
    <div class="dev-grid">
      <div>
        ${devPanelHtml(false)}
        <div class="panel dev-panel" style="margin-top:16px">
          <h2>No-code bot builder</h2>
          <div class="dev-points">Pick a margin rate and a minimum headroom. Your bot joins the Arena and Replay bot lists at once.</div>
          <div class="builder-row">
            <label class="ctl">BOT NAME<input type="text" id="custom-name" value="MyBot" size="12"></label>
            <label class="ctl">MARGIN / UNIT<input type="number" id="custom-rate" value="1.25" step="0.05" min="0.2" max="4" style="width:105px"></label>
            <label class="ctl">MIN HEADROOM<input type="number" id="custom-head" value="2" step="1" min="1" max="12" style="width:105px"></label>
            <button class="btn primary" id="btn-add-bot">Add bot</button>
          </div>
          <div style="margin-top:13px">${botList}</div>
        </div>
      </div>
      <div class="panel dev-panel">
        <div class="kicker">DUEL LOG JSON</div>
        <h2>Export / import</h2>
        <div class="dev-points">Current duel: seed <b class="mono">${esc(log.seed)}</b>, hash <b class="mono">${log.hash}</b>,
          final <b>${log.totals[log.legs[0].seatA]} – ${log.totals[log.legs[0].seatB]}</b>.
          Import recomputes the hash from the contents and checks leg totals add up. Edited logs are refused.</div>
        <div class="dev-actions">
          <button class="btn primary" id="btn-export">Export log JSON</button>
          <button class="btn" id="btn-download">Download .json</button>
          <button class="btn" id="btn-import">Import from box</button>
        </div>
        <textarea id="log-box" placeholder="Exported duel log JSON appears here. Paste a log here to import it." aria-label="Duel log JSON"></textarea>
        <div class="status-line ${state.devStatusKind}" id="dev-status">${esc(state.devStatus)}</div>
      </div>
    </div>`;
  $('#btn-add-bot').onclick = () => {
    const name = $('#custom-name').value.trim() || 'MyBot';
    const rate = Math.max(0.2, Math.min(4, Number($('#custom-rate').value) || 1.25));
    const minHead = Math.max(1, Math.min(12, Math.floor(Number($('#custom-head').value) || 2)));
    const id = `custom-${state.customBots.length + 1}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    state.customBots.push(defineBot({
      id, name, version: 'custom', color: '#f472b6',
      blurb: `Custom bot: ${rate} margin per unit, needs headroom ${minHead}+.`,
      bid(state_) {
        const headroom = state_.ceiling - state_.cost;
        if (state_.myCapacity < state_.size || headroom < minHead) return null;
        const margin = Math.max(1, Math.round(rate * state_.size));
        return margin > headroom ? null : state_.cost + margin;
      },
    }));
    state.devStatus = `${name} added. Pick it in the Arena bot lists.`;
    state.devStatusKind = 'ok';
    renderAll();
  };
  $('#btn-export').onclick = () => {
    $('#log-box').value = exportDuelLogJson(state.importedLog || duelLog());
    state.devStatus = 'Log exported into the box, hash included.';
    state.devStatusKind = 'ok';
    $('#dev-status').textContent = state.devStatus;
    $('#dev-status').className = 'status-line ok';
  };
  $('#btn-download').onclick = () => {
    const blob = new Blob([exportDuelLogJson(state.importedLog || duelLog())], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `botarena-${(state.importedLog || duelLog()).seed}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  $('#btn-import').onclick = () => {
    try {
      const imported = importDuelLogJson($('#log-box').value);
      state.importedLog = imported;
      state.step = 0;
      state.devStatus = `Import accepted: seed ${imported.seed}, hash ${imported.hash} verified. Open the Replay tab to step through it.`;
      state.devStatusKind = 'ok';
    } catch (err) {
      state.devStatus = err.message;
      state.devStatusKind = 'err';
    }
    renderDeveloper();
    renderReplay();
  };
}

/* ---------------- Shell ---------------- */

function showScreen(name) {
  state.screen = name;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.screen === name));
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${name}`));
}
function renderAll() {
  renderArena();
  renderReplay();
  renderLeaderboard();
  renderCompare();
  renderDeveloper();
  showScreen(state.screen);
}
document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => showScreen(b.dataset.screen); });
renderAll();
