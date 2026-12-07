/* Onepiecedle — Grid Speedrun.
 * Same grids as the Grid game (makeGrid in gridgame.js), but the goal is to fill all 9 cells as fast as possible.
 * Unlimited guesses; each wrong guess adds a 5-second penalty. About 1 in 4 grids hides one hard cell with only 1–2 answers. */
(() => {
  "use strict";
  const A = window.OPDLE_API, GEN = window.OPDLE_GRIDGEN;
  if (!A || !GEN) return;
  const { load, save, esc, norm, dayNumber, todayKey, settings, avatar } = A;
  const ID = "speed", SEED = 913131, PENALTY = 5000;
  const view = document.getElementById("speed-view");
  const $ = id => document.getElementById("speed-" + id);
  view.innerHTML = `
    <section class="panel grid-panel">
      <div class="grid-top"><span>⏱️ <b id="speed-time">0:00.0</b></span><span class="muted" id="speed-info"></span></div>
      <div id="speed-start-wrap" class="speed-start"><button class="btn" id="speed-start">Start!</button>
        <p class="muted">The grid is hidden until you start. Wrong guesses add 5 seconds.</p></div>
      <div class="dgrid hidden" id="speed-board"></div>
      <div class="btn-row"><button class="link-btn hidden" id="speed-giveup">Give up</button></div>
    </section>`;

  let mode = load(ID + ":mode", "daily") === "endless" ? "endless" : "daily";
  let game = null, tick = null;
  // game = { key, grid, picks, start (ms) | null, end | null, penalties, done, gaveUp }
  function rngSeed(m) { return m === "daily" ? SEED + dayNumber() * 104729 : Math.floor(Math.random() * 1e9); }
  function newGame(m) {
    mode = m; save(ID + ":mode", m);
    const key = m === "daily" ? `${ID}:daily:${todayKey()}:${settings.spoiler}` : ID + ":endless:current";
    const saved = load(key, null);
    if (saved && saved.grid && (m === "daily" || (saved.spoiler === settings.spoiler && !saved.done))) game = { ...saved, key };
    else {
      const seed = rngSeed(m);
      const hard = ((seed * 2654435761) >>> 0) % 4 === 0;          // ~1 in 4 grids get a hidden hard cell
      const grid = (hard && GEN.makeGrid({ seed, min: 3, hardCell: true })) || GEN.makeGrid({ seed, min: 3 });
      game = { key, grid, picks: [[null, null, null], [null, null, null], [null, null, null]], start: null, end: null, penalties: 0, done: false, gaveUp: false };
      persist();
    }
    render();
  }
  function persist() { const { key, ...rest } = game; save(game.key, { ...rest, spoiler: settings.spoiler }); }
  const filled = () => game.picks.flat().filter(Boolean).length;
  const elapsed = () => game.start ? ((game.end || Date.now()) - game.start) + game.penalties * PENALTY : 0;
  const fmt = ms => { const s = ms / 1000; return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`; };

  function render() {
    if (!A.isActive(ID)) return;
    document.querySelectorAll(".mode").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
    document.getElementById("intro-title").textContent = mode === "daily" ? "Today's Speedrun!" : "Endless Speedrun!";
    document.getElementById("intro-sub").textContent = "Fill the whole grid as fast as you can. Any valid answer counts, so go for the obvious picks!";
    document.getElementById("spoiler-pill").textContent = A.spoilerPillText();
    document.getElementById("yesterday").innerHTML = "";
    const g = game.grid;
    if (!g) { $("board").innerHTML = `<p class="muted">Couldn't build a grid at this spoiler level.</p>`; return; }
    const started = !!game.start;
    $("start-wrap").classList.toggle("hidden", started);
    $("board").classList.toggle("hidden", !started);
    $("giveup").classList.toggle("hidden", !started || game.done);
    $("info").textContent = game.done ? (game.gaveUp ? "Gave up" : `Done! ${game.penalties} penalt${game.penalties === 1 ? "y" : "ies"}`) : `${filled()}/9 · ${game.penalties} penalt${game.penalties === 1 ? "y" : "ies"}`;
    let html = `<div class="dg-corner">⏱️</div>` + g.cols.map(c => `<div class="dg-head">${esc(c.label)}</div>`).join("");
    g.rows.forEach((r, i) => {
      html += `<div class="dg-head row">${esc(r.label)}</div>`;
      g.cols.forEach((c, j) => {
        const n = game.picks[i][j];
        html += n ? `<button class="dg-cell done" data-cell="${i},${j}">${avatar(n)}<span class="dg-name">${esc(n)}</span></button>`
          : `<button class="dg-cell ${game.done ? "missed" : ""}" data-cell="${i},${j}">${game.done ? `<span class="dg-name">${g.cells[i][j].length} answer${g.cells[i][j].length === 1 ? "" : "s"}</span><span class="dg-pct">tap to see</span>` : "+"}</button>`;
      });
    });
    $("board").innerHTML = html;
    $("time").textContent = fmt(elapsed());
    clearInterval(tick);
    if (started && !game.done) tick = setInterval(() => { if (A.isActive(ID)) $("time").textContent = fmt(elapsed()); }, 100);
    A.renderStreak(false, { mode, key: `stats:${ID}:daily` });
  }

  function start() { if (game.start) return; game.start = Date.now(); persist(); render(); }
  function openCell(i, j) {
    const g = game.grid, valid = g.cells[i][j];
    if (game.done || game.picks[i][j]) { if (game.done) showAnswers(i, j); return; }
    A.openModal(`<h2 class="dg-pick-title">${esc(g.rows[i].label)}<br><small>×</small><br>${esc(g.cols[j].label)}</h2>
      <div class="search"><input id="speed-q" type="text" autocomplete="off" spellcheck="false" placeholder="Type a character…" aria-label="Character">
      <ul id="speed-sugg" class="suggestions open grid-sugg"></ul></div>`);
    const q = document.getElementById("speed-q"), ul = document.getElementById("speed-sugg");
    const used = new Set(game.picks.flat().filter(Boolean)), pool = A.characterPool();
    let list = [];
    q.addEventListener("input", () => {
      const nq = norm(q.value);
      list = !nq ? [] : pool.filter(s => !used.has(s.name) && [s.name, ...s.aliases].some(x => norm(x).includes(nq)))
        .sort((a, b) => (norm(a.name).startsWith(nq) ? 0 : 1) - (norm(b.name).startsWith(nq) ? 0 : 1) || a.name.localeCompare(b.name)).slice(0, 8);
      ul.innerHTML = list.map((s, k) => `<li data-k="${k}" class="${k ? "" : "active"}">${avatar(s.name)}<div><div>${esc(s.name)}</div></div></li>`).join("");
    });
    const choose = name => {
      A.closeModal();
      const ok = valid.includes(name);
      if (ok) game.picks[i][j] = name; else game.penalties++;
      if (filled() === 9) { game.done = true; game.end = Date.now(); record(); }
      persist(); render();
      const cell = view.querySelector(`[data-cell="${i},${j}"]`);
      if (cell) cell.classList.add(ok ? "pop" : "shake");
      if (!ok) A.toast(`+5s · ${name} doesn't fit`);
      if (game.done) setTimeout(showEnd, 600);
    };
    q.addEventListener("keydown", e => { if (e.key === "Enter" && list[0]) choose(list[0].name); });
    ul.addEventListener("mousedown", e => { const li = e.target.closest("li"); if (li) { e.preventDefault(); choose(list[+li.dataset.k].name); } });
    setTimeout(() => q.focus(), 50);
  }
  function showAnswers(i, j) {
    const g = game.grid, valid = g.cells[i][j];
    const sorted = [...valid].sort((a, b) => GEN.fame(b) - GEN.fame(a));
    A.openModal(`<h2 class="dg-pick-title">${esc(g.rows[i].label)}<br><small>×</small><br>${esc(g.cols[j].label)}</h2>
      <p class="muted" style="text-align:center">${valid.length} possible answer${valid.length === 1 ? "" : "s"}</p>
      <ul class="grid-answers">${sorted.map(n => `<li class="${game.picks[i][j] === n ? "mine" : ""}">${avatar(n)}<span>${esc(n)}</span></li>`).join("")}</ul>`);
  }
  function record() {
    const key = `stats:${ID}:${mode}`;
    const s = load(key, { played: 0, finished: 0, totalMs: 0, best: null, streak: 0, lastDay: null });
    s.played++;
    if (!game.gaveUp) { const t = elapsed(); s.finished++; s.totalMs += t; s.best = s.best === null ? t : Math.min(s.best, t); }
    if (mode === "daily") { const today = dayNumber(); s.streak = s.lastDay === today ? s.streak : (s.lastDay === today - 1 ? s.streak + 1 : 1); s.lastDay = today; }
    save(key, s);
  }
  function shareText() {
    const rows = game.picks.map(r => r.map(n => n ? "🟩" : "⬛").join("")).join("\n");
    const res = game.gaveUp ? `Gave up at ${filled()}/9` : `⏱️ ${fmt(elapsed())} (${game.penalties} penalt${game.penalties === 1 ? "y" : "ies"})`;
    return `Onepiecedle Speedrun — ${mode === "daily" ? todayKey() : "Endless"} (${SPOILER_LEVELS[settings.spoiler].short})\n${res}\n${rows}`;
  }
  function showEnd() {
    const s = load(`stats:${ID}:${mode}`, {});
    A.openModal(`<h2>${game.gaveUp ? "Run abandoned" : "Grid cleared!"}</h2>
      <p style="text-align:center;font-size:20px">${game.gaveUp ? `${filled()}/9 filled` : `⏱️ <b>${fmt(elapsed())}</b>`}</p>
      <p class="muted" style="text-align:center">${game.penalties} wrong guess${game.penalties === 1 ? "" : "es"} (+${game.penalties * 5}s)${s.best != null ? ` · Best ${fmt(s.best)}` : ""}</p>
      <div class="btn-row"><button class="btn secondary" id="speed-share">Copy result</button>
      <button class="btn" id="speed-again">${mode === "daily" ? "Play Endless" : "New grid"}</button></div>`);
    $("share").onclick = () => A.copy(shareText());
    $("again").onclick = () => { A.closeModal(); save(ID + ":endless:current", null); newGame("endless"); };
  }
  function giveUp() { if (game.done || !game.start) return; game.done = true; game.gaveUp = true; game.end = Date.now(); persist(); record(); render(); showEnd(); }

  const statsHTML = () => {
    const d = load(`stats:${ID}:daily`, {}), e = load(`stats:${ID}:endless`, {});
    const avg = s => s.finished ? fmt(s.totalMs / s.finished) : "–";
    const block = (s, label, extra) => `<h3>${label}</h3><div class="stats-grid"><div><b>${s.played || 0}</b><span>Played</span></div>
      <div><b>${s.best != null ? fmt(s.best) : "–"}</b><span>Best time</span></div><div><b>${avg(s)}</b><span>Avg. time</span></div>${extra}</div>`;
    return block(d, "Daily", `<div><b>${d.streak || 0}</b><span>Day streak</span></div>`) + block(e, "Endless", `<div><b>${e.finished || 0}</b><span>Finished</span></div>`);
  };
  const helpHTML = () => `<h2>How to play: Speedrun</h2>
    <p>Same rules as the Grid (every cell needs a character who fits its row and column, each character once), but it's a race.</p>
    <ul>
      <li>Press <b>Start</b> to reveal the grid; the clock runs until all 9 cells are filled.</li>
      <li>Guesses are unlimited, but every wrong guess adds <b>5 seconds</b>.</li>
      <li>Some grids hide one tricky cell with only 1–2 answers. Good luck finding it!</li>
    </ul>
    <p><b>Daily</b>: one run per day for everyone on your spoiler level. <b>Endless</b>: as many runs as you like.</p>`;

  view.addEventListener("click", e => { const b = e.target.closest("[data-cell]"); if (b) { const [i, j] = b.dataset.cell.split(",").map(Number); openCell(i, j); } });
  $("start").onclick = start;
  $("giveup").onclick = giveUp;

  newGame(mode);
  A.register(ID, {
    label: "⏱️ Speedrun", show: render,
    setMode: m => { if (m !== mode) newGame(m); },
    onSpoilerChange: () => { save(ID + ":endless:current", null); newGame(mode); },
    helpHTML, statsHTML,
  });
  window.OPDLE_SPEED = { get game() { return game; }, newGame, start };
})();
