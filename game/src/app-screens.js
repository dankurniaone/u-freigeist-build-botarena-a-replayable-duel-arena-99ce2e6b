// BotArena screens: arena (live duel), replay, leaderboard, version
// comparison and the developer page. Every number on screen comes from
// duel-engine-sealed-bid.js; nothing here invents a result.

import { playDuel, runRoundRobin, compareBotVersions, START_CAPACITY } from "./duel-engine-sealed-bid.js";
import {
  REFERENCE_BOTS, VERSION_BOTS, makeCustomBot,
  exportDuelLogJSON, importDuelLogJSON,
} from "./bot-interface-reference-bots.js";

const params = new URLSearchParams(location.search);
const bots = [...REFERENCE_BOTS, VERSION_BOTS[1]];
const botById = (id) => bots.find((b) => b.id === id) || REFERENCE_BOTS[0];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const state = {
  view: params.get("shot") || "arena",
  arena: { a: "marge", b: "taktik", seed: params.get("seed") || "arena-16", step: 0, playing: false, timer: null },
  replay: { a: "marge", b: "taktik", seed: params.get("seed") || "arena-16", step: 0, log: null, note: "" },
  leagueSeed: "league-7",
  compare: { x: "taktik", y: "taktik-v2", seeds: 12 },
  devNote: "",
};
state.arena.log = playDuel(botById(state.arena.a), botById(state.arena.b), state.arena.seed);
state.replay.log = state.arena.log;
if (state.view === "arena") state.arena.step = Number(params.get("step") || 12);
if (state.view === "replay") state.replay.step = Number(params.get("step") || 42);

const VIEWS = [
  ["arena", "Arena"], ["replay", "Replay"], ["leaderboard", "Leaderboard"],
  ["compare", "Version compare"], ["developer", "Developer"],
];
const viewEl = document.getElementById("view");
const navEl = document.getElementById("nav");

function renderNav() {
  navEl.innerHTML = VIEWS.map(([id, label]) =>
    `<button data-view="${id}" class="${state.view === id ? "on" : ""}">${label}</button>`).join("");
  navEl.querySelectorAll("button").forEach((b) => b.onclick = () => { stopPlay(); state.view = b.dataset.view; render(); });
}

function seedBar(log, where, big) {
  return `<div class="seedbar">
    <div><div class="lab">SEED</div><div class="big mono" ${big ? 'style="font-size:48px"' : ""}>${esc(log.seed)}</div></div>
    <div><div class="lab">DUEL LOG HASH</div><div class="big mono hash" ${big ? 'style="font-size:48px"' : ""}>${log.hash}</div></div>
    <div class="where"><div class="lab">${esc(where.lab)}</div><div class="big">${esc(where.value)}</div></div>
  </div>`;
}

function botOptions(selected) {
  return bots.map((b) => `<option value="${b.id}" ${b.id === selected ? "selected" : ""}>${esc(b.name)} ${esc(b.version)}</option>`).join("");
}

function revealed(log, step) {
  const rows = [];
  log.legs.forEach((leg) => leg.rows.forEach((row) => { if (rows.length < step) rows.push(row); }));
  return rows;
}

function duelTotalsSoFar(log, step) {
  const totals = { [log.botA.id]: 0, [log.botB.id]: 0 };
  for (const row of revealed(log, step)) if (row.winnerBotId) totals[row.winnerBotId] += row.profit;
  return totals;
}

function pips(capacity, color) {
  let out = "";
  for (let i = 0; i < START_CAPACITY; i++) {
    out += `<span class="pip ${i < capacity ? "full" : "spent"}" ${i < capacity ? `style="background:${color}"` : ""}></span>`;
  }
  return `<div class="pips">${out}</div>`;
}

function botCard(bot, seat, score, capacity, bid, problem, isWinner) {
  return `<div class="card ${isWinner ? "win" : ""}">
    <div class="seat">SEAT ${seat}${seat === "A" ? " - TIE PRIORITY" : ""}</div>
    <div class="botname" style="color:${bot.color}">${esc(bot.name)} <span style="font-size:20px;color:var(--muted)">${esc(bot.version)}</span></div>
    <div class="blurb">${esc(bot.blurb)}</div>
    <div class="scorerow">
      <div><div class="score">${score}</div><div class="scorelab">duel points so far</div></div>
      <div class="bidbox"><div class="bid">${bid === null || bid === undefined ? "PASS" : bid}</div>
      <div class="bidlab">${problem ? esc(problem) : "sealed bid revealed"}</div></div>
    </div>
    ${pips(capacity, bot.color)}
    <div class="caplab">capacity left this leg: <b>${capacity} / ${START_CAPACITY}</b></div>
  </div>`;
}

function track(log, step) {
  return log.legs.map((leg, li) => `
    <div class="leglab">LEG ${li + 1} - ${esc(botById(leg.seatABotId).name)} in Seat A, ${esc(botById(leg.seatBBotId).name)} in Seat B</div>
    <div class="chips">${leg.rows.map((row, ri) => {
      const flat = li * 30 + ri;
      const cls = flat >= step ? "" : row.winnerBotId === log.botA.id ? "a" : row.winnerBotId === log.botB.id ? "b" : "n";
      return `<span class="chip ${cls} ${flat === step - 1 ? "cur" : ""}" title="Order ${ri + 1}">${ri + 1}</span>`;
    }).join("")}</div>`).join("");
}

function renderArena() {
  const s = state.arena;
  const log = s.log;
  const step = Math.max(0, Math.min(60, s.step));
  const rows = revealed(log, step);
  const cur = rows[rows.length - 1] || null;
  const legIndex = cur ? cur.leg - 1 : 0;
  const leg = log.legs[legIndex];
  const seatABot = botById(leg.seatABotId);
  const seatBBot = botById(leg.seatBBotId);
  const totals = duelTotalsSoFar(log, step);
  const nextOrder = step < 60 ? log.orders[step % 30] : null;
  const shownOrder = cur || { size: nextOrder.size, ceiling: nextOrder.ceiling, cost: 3 * nextOrder.size, orderIndex: 0 };
  const done = step >= 60;
  const winnerName = log.winnerBotId ? botById(log.winnerBotId).name : null;

  viewEl.innerHTML = `
  ${seedBar(log, { lab: done ? "DUEL RESULT" : "NOW PLAYING", value: done ? (winnerName ? winnerName + " wins " + log.totals[log.botA.id] + "-" + log.totals[log.botB.id] : "Draw " + log.totals[log.botA.id] + "-" + log.totals[log.botB.id]) : "Leg " + (legIndex + 1) + " / 2 - order " + (cur ? cur.orderIndex + 1 : 0) + " / 30" })}
  <div class="grid3">
    ${botCard(seatABot, "A", totals[seatABot.id], cur ? cur.capacityA : START_CAPACITY, cur ? cur.bidA : null, cur ? cur.problemA : "waiting", cur && cur.winnerSeat === "A")}
    <div class="card ordercard">
      <div class="seat">DELIVERY ORDER ${cur ? cur.orderIndex + 1 : "-"} OF 30</div>
      <div class="size">${shownOrder.size}<span style="font-size:26px;color:var(--muted)"> units</span></div>
      <div class="ordernums">
        <div><b>${shownOrder.ceiling}</b><span>price ceiling</span></div>
        <div><b>${shownOrder.cost}</b><span>cost (3 x ${shownOrder.size})</span></div>
        <div><b>${cur ? cur.profit : "-"}</b><span>winner profit</span></div>
      </div>
      <div class="blurb" style="margin-top:10px">Both bots bid in secret. Lowest valid bid wins and earns bid minus cost.</div>
    </div>
    ${botCard(seatBBot, "B", totals[seatBBot.id], cur ? cur.capacityB : START_CAPACITY, cur ? cur.bidB : null, cur ? cur.problemB : "waiting", cur && cur.winnerSeat === "B")}
  </div>
  <div class="reason ${cur && !cur.winnerSeat ? "none" : ""}">${cur ? esc(cur.reason) : "Press play or step to reveal the first sealed bids."}</div>
  <div class="controls">
    <label>Bot A <select id="selA">${botOptions(s.a)}</select></label>
    <label>Bot B <select id="selB">${botOptions(s.b)}</select></label>
    <label>Seed <input type="text" id="seedIn" value="${esc(s.seed)}" size="12"></label>
    <button class="act" id="runBtn">Run duel</button>
    <button class="ghost" id="backBtn">|&lt; Back</button>
    <button class="act" id="playBtn">${s.playing ? "Pause" : "Play"}</button>
    <button class="ghost" id="fwdBtn">Step &gt;|</button>
    <button class="ghost" id="endBtn">To result</button>
    <button class="ghost" id="replayBtn">Replay</button>
  </div>
  <div class="track">${track(log, step)}</div>
  <div class="card" style="margin-top:12px;padding:6px 18px">
    <table><tr><th>LEG</th><th>ORDER</th><th>SIZE</th><th>CEILING</th><th>${esc(seatABot.name.toUpperCase())} BID</th><th>${esc(seatBBot.name.toUpperCase())} BID</th><th>WINNER</th><th>PROFIT</th><th>WHY</th></tr>
    ${rows.slice(-4).map((r) => `<tr><td>${r.leg}</td><td>${r.orderIndex + 1}</td><td>${r.size}</td><td>${r.ceiling}</td>
      <td>${r.bidA ?? "pass"}</td><td>${r.bidB ?? "pass"}</td>
      <td>${r.winnerBotId ? esc(botById(r.winnerBotId).name) : "nobody"}</td><td>${r.profit}</td><td>${esc(r.reason)}</td></tr>`).join("")}
    </table>
  </div>`;

  const rerun = () => {
    s.a = document.getElementById("selA").value;
    s.b = document.getElementById("selB").value;
    s.seed = document.getElementById("seedIn").value.trim() || "arena-1";
    s.log = playDuel(botById(s.a), botById(s.b), s.seed);
    s.step = 0; stopPlay(); render();
  };
  document.getElementById("runBtn").onclick = rerun;
  document.getElementById("backBtn").onclick = () => { stopPlay(); s.step = Math.max(0, step - 1); render(); };
  document.getElementById("fwdBtn").onclick = () => { stopPlay(); s.step = Math.min(60, step + 1); render(); };
  document.getElementById("endBtn").onclick = () => { stopPlay(); s.step = 60; render(); };
  document.getElementById("playBtn").onclick = () => s.playing ? (stopPlay(), render()) : startPlay();
  document.getElementById("replayBtn").onclick = () => {
    state.replay = { a: s.a, b: s.b, seed: s.seed, step, log: s.log, note: "" };
    state.view = "replay"; render();
  };
}

function startPlay() {
  const s = state.arena;
  if (s.step >= 60) s.step = 0;
  s.playing = true;
  s.timer = setInterval(() => {
    s.step += 1;
    if (s.step >= 60) stopPlay();
    render();
  }, 650);
  render();
}
function stopPlay() {
  state.arena.playing = false;
  if (state.arena.timer) clearInterval(state.arena.timer);
  state.arena.timer = null;
}

function legTable(log, legIndex, step) {
  const leg = log.legs[legIndex];
  return `<div class="card" style="padding:6px 14px">
    <div class="leglab" style="color:var(--muted);font-weight:800;letter-spacing:.12em;padding-top:8px">
      LEG ${legIndex + 1}: ${esc(botById(leg.seatABotId).name)} (A) vs ${esc(botById(leg.seatBBotId).name)} (B) - ${leg.scoreA}-${leg.scoreB}</div>
    <table class="compact"><tr><th>#</th><th>SIZE</th><th>CEIL</th><th>BID A</th><th>BID B</th><th>WINNER</th><th>+</th></tr>
    ${leg.rows.map((r, ri) => {
      const flat = legIndex * 30 + ri;
      return `<tr data-flat="${flat}" class="${flat === step - 1 ? "cur" : ""}" style="cursor:pointer;${flat >= step ? "opacity:.45" : ""}">
        <td>${ri + 1}</td><td>${r.size}</td><td>${r.ceiling}</td><td>${r.bidA ?? "pass"}</td><td>${r.bidB ?? "pass"}</td>
        <td>${r.winnerBotId ? esc(botById(r.winnerBotId).name) : "nobody"}</td><td>${r.profit}</td></tr>`;
    }).join("")}</table></div>`;
}

function renderReplay() {
  const s = state.replay;
  const log = s.log;
  const step = Math.max(0, Math.min(60, s.step));
  const rows = revealed(log, step);
  const cur = rows[rows.length - 1] || null;
  const totals = duelTotalsSoFar(log, step);
  viewEl.innerHTML = `
  ${seedBar(log, { lab: "REPLAY POSITION", value: step === 0 ? "before order 1" : "Leg " + cur.leg + ", order " + (cur.orderIndex + 1) + " / 30" }, true)}
  <div class="grid2">
    <div class="card">
      <div class="seat">WHY THIS ORDER WENT THE WAY IT DID</div>
      <p class="why">${cur ? esc(cur.reason) : "Step forward to the first order."}</p>
      <p class="sub" style="margin:0">${cur
        ? `Order ${cur.orderIndex + 1}: size ${cur.size}, ceiling ${cur.ceiling}, cost ${cur.cost}. ` +
          `${esc(botById(log.legs[cur.leg - 1].seatABotId).name)} bid ${cur.bidA ?? "pass"}, ` +
          `${esc(botById(log.legs[cur.leg - 1].seatBBotId).name)} bid ${cur.bidB ?? "pass"}. ` +
          `Running duel total: ${esc(log.botA.name)} ${totals[log.botA.id]} - ${totals[log.botB.id]} ${esc(log.botB.name)}.`
        : "The full duel is already decided by the seed. Stepping only reveals it."}</p>
      ${s.note ? `<p style="color:var(--green);font-weight:700">${esc(s.note)}</p>` : ""}
    </div>
    <div class="card">
      <div class="seat">OPEN A FINISHED DUEL FROM ITS SEED</div>
      <div class="controls" style="margin-top:8px">
        <label>Bot A <select id="rSelA">${botOptions(s.a)}</select></label>
        <label>Bot B <select id="rSelB">${botOptions(s.b)}</select></label>
        <label>Seed <input type="text" id="rSeed" value="${esc(s.seed)}" size="12"></label>
        <button class="act" id="rLoad">Load replay</button>
      </div>
      <div class="controls">
        <button class="ghost" id="rBack">|&lt;</button>
        <input type="range" id="rSlider" min="0" max="60" value="${step}">
        <button class="ghost" id="rFwd">&gt;|</button>
      </div>
      <p class="sub" style="margin:0">Same seed and same two bots rebuild this exact log. The hash above is taken over the whole log, so a changed bid anywhere changes it.</p>
    </div>
  </div>
  <div class="grid2" style="margin-top:14px">${legTable(log, 0, step)}${legTable(log, 1, step)}</div>`;
  document.getElementById("rLoad").onclick = () => {
    s.a = document.getElementById("rSelA").value;
    s.b = document.getElementById("rSelB").value;
    s.seed = document.getElementById("rSeed").value.trim() || "arena-1";
    s.log = playDuel(botById(s.a), botById(s.b), s.seed);
    s.step = 0; s.note = ""; render();
  };
  document.getElementById("rBack").onclick = () => { s.step = Math.max(0, step - 1); render(); };
  document.getElementById("rFwd").onclick = () => { s.step = Math.min(60, step + 1); render(); };
  document.getElementById("rSlider").oninput = (e) => { s.step = Number(e.target.value); render(); };
  viewEl.querySelectorAll("tr[data-flat]").forEach((tr) => tr.onclick = () => { s.step = Number(tr.dataset.flat) + 1; render(); });
}

function renderLeaderboard() {
  const { rows, duels } = runRoundRobin(REFERENCE_BOTS, state.leagueSeed);
  const pairScore = (x, y) => {
    let sx = 0, sy = 0, pts = 0;
    for (const d of duels) {
      if (!((d.botA.id === x && d.botB.id === y) || (d.botA.id === y && d.botB.id === x))) continue;
      sx += d.totals[x]; sy += d.totals[y];
      pts += d.winnerBotId === x ? 3 : d.winnerBotId === null ? 1 : 0;
    }
    return { sx, sy, pts };
  };
  viewEl.innerHTML = `
  <h2>Leaderboard</h2>
  <p class="sub">Round-robin of all ${REFERENCE_BOTS.length} built-in bots. Each pair meets in both seat orders
  (${duels.length} duels in all, each duel itself two legs with seats swapped).
  League points: 3 per win, 1 per draw.</p>
  <div class="controls" style="margin:0 0 12px">
    <label>League seed <input type="text" id="leagueSeed" value="${esc(state.leagueSeed)}" size="14"></label>
    <button class="act" id="leagueRun">Run league again</button>
  </div>
  <div class="card" style="padding:6px 18px">
  <table class="compact"><tr><th>#</th><th>BOT</th><th>STYLE</th><th>PLAYED</th><th>W</th><th>D</th><th>L</th><th>LEAGUE PTS</th><th>AVG SCORE</th></tr>
  ${rows.map((r, i) => `<tr class="${i === 0 ? "rank1" : ""}">
    <td>${i === 0 ? '<span class="medal">1</span>' : i + 1}</td>
    <td style="color:${r.bot.color};font-weight:900;font-size:18px">${esc(r.bot.name)} ${esc(r.bot.version)}</td>
    <td style="color:var(--muted)">${esc(r.bot.blurb)}</td>
    <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
    <td><b>${r.points}</b></td><td>${(r.scoreSum / r.played).toFixed(1)}</td></tr>`).join("")}
  </table></div>
  <div class="card" style="margin-top:14px;padding:6px 18px">
  <div class="leglab" style="color:var(--muted);font-weight:800;letter-spacing:.12em;padding-top:8px">HEAD TO HEAD - TOTAL POINTS OVER BOTH SEAT ORDERS (LEAGUE PTS IN BRACKETS)</div>
  <table><tr><th></th>${REFERENCE_BOTS.map((b) => `<th>${esc(b.name.toUpperCase())}</th>`).join("")}</tr>
  ${REFERENCE_BOTS.map((x) => `<tr><td style="font-weight:900;color:${x.color}">${esc(x.name)}</td>
    ${REFERENCE_BOTS.map((y) => {
      if (x.id === y.id) return "<td>-</td>";
      const p = pairScore(x.id, y.id);
      const bg = p.pts >= 4 ? "background:#0a2e22" : p.pts <= 1 ? "background:#2a1420" : "";
      return `<td style="${bg}">${p.sx}-${p.sy} (${p.pts})</td>`;
    }).join("")}</tr>`).join("")}
  </table></div>`;
  document.getElementById("leagueRun").onclick = () => {
    state.leagueSeed = document.getElementById("leagueSeed").value.trim() || "league-7";
    render();
  };
}

function renderCompare() {
  const c = state.compare;
  const opponents = [botById("sprint"), botById("marge"), botById("zufall-fix")];
  const seeds = Array.from({ length: c.seeds }, (_, i) => "compare-" + (i + 1));
  const result = compareBotVersions(botById(c.x), botById(c.y), opponents, seeds);
  const x = botById(c.x), y = botById(c.y);
  viewEl.innerHTML = `
  <h2>Version comparison</h2>
  <p class="sub">${esc(x.name)} ${esc(x.version)} and ${esc(y.name)} ${esc(y.version)} face the same three opponents
  (Sprint, Marge, Zufall-fix) on the same ${c.seeds} seeds each: ${result.duelCount} duels per version, identical orders.</p>
  <div class="controls" style="margin:0 0 12px">
    <label>Version X <select id="cmpX">${botOptions(c.x)}</select></label>
    <label>Version Y <select id="cmpY">${botOptions(c.y)}</select></label>
    <label>Seeds <select id="cmpSeeds">${[6, 12, 24].map((n) => `<option ${n === c.seeds ? "selected" : ""}>${n}</option>`).join("")}</select></label>
    <button class="act" id="cmpRun">Compare</button>
  </div>
  <div class="kpis">
    <div class="kpi"><b style="color:${x.color}">${result.totalX}</b><span>${esc(x.name)} ${esc(x.version)} total points</span></div>
    <div class="kpi"><b style="color:${y.color}">${result.totalY}</b><span>${esc(y.name)} ${esc(y.version)} total points</span></div>
    <div class="kpi"><b style="color:${result.diff >= 0 ? "var(--green)" : "var(--red)"}">${result.diff >= 0 ? "+" : ""}${result.diff}</b><span>difference, Y minus X</span></div>
    <div class="kpi"><b>${result.changedOrders.length}</b><span>orders where bid or winner changed</span></div>
  </div>
  <div class="grid2">
    <div class="card">
      <div class="seat">PER OPPONENT, SAME SEEDS</div>
      ${result.perOpponent.map((p) => {
        const max = Math.max(p.scoreX, p.scoreY, 1);
        return `<p style="margin:12px 0 2px"><b>vs ${esc(p.opponent.name)}</b>
          <span style="color:var(--muted)">X ${p.scoreX} - Y ${p.scoreY} (${p.diff >= 0 ? "+" : ""}${p.diff})</span></p>
          <div class="bar"><i style="width:${(p.scoreX / max) * 100}%;background:${x.color}"></i></div>
          <div class="bar"><i style="width:${(p.scoreY / max) * 100}%;background:${y.color}"></i></div>`;
      }).join("")}
    </div>
    <div class="card" style="padding:6px 16px">
      <div class="seat" style="padding-top:10px">ORDERS WHERE THE RESULT CHANGED MOST (TOP 9 BY PROFIT SWING)</div>
      <table><tr><th>VS</th><th>SEED</th><th>LEG/ORDER</th><th>X BID</th><th>Y BID</th><th>X +</th><th>Y +</th></tr>
      ${[...result.changedOrders].sort((p,q)=>Math.abs(q.profitY-q.profitX)-Math.abs(p.profitY-p.profitX)).slice(0, 9).map((o) => `<tr><td>${esc(o.opponent)}</td><td class="mono">${esc(o.seed)}</td>
        <td>${o.leg}/${o.orderIndex + 1} (size ${o.size}, ceil ${o.ceiling})</td>
        <td>${o.bidX ?? "pass"}${o.wonX ? " won" : ""}</td><td>${o.bidY ?? "pass"}${o.wonY ? " won" : ""}</td>
        <td>${o.profitX}</td><td>${o.profitY}</td></tr>`).join("")}
      </table>
    </div>
  </div>
  <div class="devstrip"><b>Developer page, in short:</b> a bot is
    <span class="mono">create(seed, seat, leg) -&gt; bid(visibleState) -&gt; integer | null</span>.
    Full duel logs export and import as JSON with their hash checked. Open the Developer tab for the interface,
    a bot builder, and log export/import.</div>`;
  document.getElementById("cmpRun").onclick = () => {
    c.x = document.getElementById("cmpX").value;
    c.y = document.getElementById("cmpY").value;
    c.seeds = Number(document.getElementById("cmpSeeds").value);
    render();
  };
}

function renderDeveloper() {
  const log = state.arena.log;
  viewEl.innerHTML = `
  <h2>Developer page</h2>
  <p class="sub">A bot is a JavaScript object whose <span class="mono">create</span> returns a bid function.
  It sees only what a player at the table sees: the order, the ceiling, its own capacity and score.</p>
  <div class="grid2">
    <div>
      <pre class="mono">export const myBot = {
  id: "my-bot", name: "MyBot", version: "v1",
  create(seed, seat, leg) {
    return (state) =&gt; {
      // state: { orderIndex, ordersLeft, size,
      //   ceiling, cost, myCapacity, myScore, seat }
      if (state.myCapacity &lt; state.size) return null;
      if (state.ceiling &lt;= state.cost) return null;
      return state.cost + 2; // integer bid, or null to pass
    };
  },
};</pre>
      <div class="card">
        <div class="seat">ADD A BOT WITHOUT CODE</div>
        <div class="controls">
          <label>Name <input type="text" id="cbName" value="Neuling" size="10"></label>
          <label>Base margin <input type="number" id="cbMargin" value="3" min="1" max="12" style="width:64px"></label>
          <label>Capacity care <input type="number" id="cbCare" value="0.6" min="0" max="1" step="0.1" style="width:64px"></label>
          <label>Late spend <input type="number" id="cbLate" value="0.5" min="0" max="1" step="0.1" style="width:64px"></label>
          <button class="act" id="cbAdd">Add bot</button>
        </div>
        <p class="sub" style="margin:8px 0 0">It joins the bot lists in Arena and Replay right away.</p>
        ${state.devNote ? `<p style="color:var(--green);font-weight:700">${esc(state.devNote)}</p>` : ""}
      </div>
    </div>
    <div class="card">
      <div class="seat">DUEL LOG JSON - EXPORT</div>
      <p class="sub" style="margin:6px 0">Current arena duel: seed <span class="mono">${esc(log.seed)}</span>,
      hash <span class="mono">${log.hash}</span>.</p>
      <textarea id="exportBox" readonly>${esc(exportDuelLogJSON(log))}</textarea>
      <div class="controls"><button class="ghost" id="dlBtn">Download log JSON</button></div>
      <div class="seat" style="margin-top:14px">IMPORT A DUEL LOG</div>
      <textarea id="importBox" placeholder="Paste a botarena-duel-log/v1 JSON here. Its hash is recomputed and checked."></textarea>
      <div class="controls"><button class="act" id="importBtn">Import and open replay</button></div>
      <p id="importNote" style="font-weight:700"></p>
    </div>
  </div>`;
  document.getElementById("cbAdd").onclick = () => {
    const bot = makeCustomBot({
      name: document.getElementById("cbName").value.trim() || "Neuling",
      baseMargin: Number(document.getElementById("cbMargin").value) || 3,
      capacityCare: Number(document.getElementById("cbCare").value) || 0,
      lateSpend: Number(document.getElementById("cbLate").value) || 0,
    });
    const existing = bots.findIndex((b) => b.id === bot.id);
    if (existing >= 0) bots[existing] = bot; else bots.push(bot);
    state.devNote = bot.name + " added. Pick it in the Arena.";
    render();
  };
  document.getElementById("dlBtn").onclick = () => {
    const blob = new Blob([exportDuelLogJSON(log)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "botarena-" + log.seed + "-" + log.hash + ".json";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  document.getElementById("importBtn").onclick = () => {
    const note = document.getElementById("importNote");
    try {
      const imported = importDuelLogJSON(document.getElementById("importBox").value);
      state.replay = {
        a: imported.botA.id, b: imported.botB.id, seed: imported.seed, step: 60, log: imported,
        note: "Imported log verified: hash " + imported.hash + " matches its contents.",
      };
      state.view = "replay"; render();
    } catch (err) {
      note.textContent = err.message;
      note.style.color = "var(--red)";
    }
  };
}

function render() {
  renderNav();
  if (state.view === "replay") renderReplay();
  else if (state.view === "leaderboard") renderLeaderboard();
  else if (state.view === "compare") renderCompare();
  else if (state.view === "developer") renderDeveloper();
  else renderArena();
}
render();
