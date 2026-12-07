/* Onepiecedle — Grid (PokéDoku-style).
 * Each cell needs a character who matches its row AND its column. 9 guesses, each character once.
 * Rarity: a pick's "%" is its share of fame (chapters appeared in) among everyone who fits that cell,
 * so famous picks score high and obscure picks score low. Lower total = rarer = better.
 * The grid generator (makeGrid) is shared with the Speedrun game. Data: griddata.js. */
(() => {
  "use strict";
  const A = window.OPDLE_API;
  if (!A || typeof GRID_DATA === "undefined") return;
  const { load, save, esc, norm, dayNumber, todayKey, settings, avatar } = A;
  const G = GRID_DATA;

  // ---------- categories ----------
  // Arcs used for "Debuted in" / "Appeared in" (tiny or transition arcs are skipped)
  const SKIP_ARCS = new Set(["Reverse Mountain", "Long Ring Long Land", "Post-Enies Lobby", "Post-War", "Return to Sabaody", "Levely"]);
  const tagAt = (map, name, ch) => map[name] !== undefined && map[name] <= ch;
  const appearedIn = (name, arc, ch) => ((G.appear[name] || [0, []])[1]).some(x => Math.floor(x / 10000) === arc && x % 10000 <= ch);

  // Every category: { id, label, fam (family: no family on both axes), weight, test(stats, chapter) }
  function categories(pool, ch) {
    const cats = [];
    const add = (id, label, fam, weight, test) => cats.push({ id, label, fam, weight, test });
    // Crews and groups with enough members at this spoiler level
    const affCount = {};
    pool.forEach(s => s.aff.forEach(a => affCount[a] = (affCount[a] || 0) + 1));
    const TITLES = { "Seven Warlords": "Warlord", "Four Emperors": "Emperor" };
    Object.entries(affCount).filter(([a, n]) => n >= 5).forEach(([a]) =>
      add("aff:" + a, TITLES[a] || a, TITLES[a] ? "title-" + a : "group", TITLES[a] ? 3 : 2, s => s.aff.includes(a)));
    add("supernova", "Supernova (Worst Generation)", "supernova", 3, s => tagAt(G.supernova, s.name, ch));
    add("captain", "Pirate captain (current or former)", "captain", 3, s => tagAt(G.captain, s.name, ch));
    add("oldera", "Roger / Rocks era pirate", "oldera", 2, s => tagAt(G.oldera, s.name, ch));
    add("haki:C", "Conqueror's Haki", "haki", 3, s => s.haki.includes("C"));
    add("haki:A", "Armament Haki", "haki", 2, s => s.haki.includes("A"));
    add("haki:O", "Observation Haki", "haki", 2, s => s.haki.includes("O"));
    add("fruit:Paramecia", "Paramecia user", "fruit", 3, s => s.fruit.type.includes("Paramecia"));
    add("fruit:Zoan", "Zoan user", "fruit", 3, s => s.fruit.type.includes("Zoan"));
    add("fruit:Logia", "Logia user", "fruit", 3, s => s.fruit.type.includes("Logia"));
    add("fruit:none", "No Devil Fruit", "fruit", 2, s => !s.fruit.type.length && !s.fruit.name);
    add("mythical", "Mythical Zoan user", "fruit2", 2, s => tagAt(G.mythical, s.name, ch));
    add("ancient", "Ancient Zoan user", "fruit2", 2, s => tagAt(G.ancient, s.name, ch));
    add("bounty:1B", "Bounty over ฿1B", "bounty", 3, s => s.bounty >= 1e9);
    add("bounty:100M", "Bounty ฿100M–1B", "bounty", 2, s => s.bounty >= 1e8 && s.bounty < 1e9);
    add("female", "Female", "gender", 2, s => s.gender === "Female");
    add("tall", "3 m tall or more", "height", 2, s => s.height >= 300);
    add("eastblue", "From the East Blue", "origin", 0.6, s => s.origin === "East Blue");
    ARCS.forEach(([name, start], i) => {
      if (SKIP_ARCS.has(name) || start > ch) return;
      add("debut:" + i, `Debuted in ${name}`, "debut", 1.2, s => A.arcIndex(s.debut) === i);
      add("appear:" + i, `Appeared in ${name}`, "appear", 1.5, s => appearedIn(s.name, i, ch));
    });
    return cats;
  }

  // ---------- grid generator ----------
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  /** opts: { seed, min (answers per cell), hardCell (allow exactly one cell with 1–2 answers) } */
  function makeGrid(opts) {
    const ch = A.chapter(), pool = A.characterPool(), rand = rng(opts.seed);
    const cats = categories(pool, ch).map(c => ({ ...c, set: new Set(pool.filter(s => c.test(s, ch)).map(s => s.name)) }))
      .filter(c => c.set.size >= 3 && c.weight > 0);
    const pickW = list => { let t = list.reduce((a, c) => a + c.weight, 0) * rand(); for (const c of list) if ((t -= c.weight) <= 0) return c; return list[list.length - 1]; };
    const ok = (fams, c, axis, chosen) => !chosen.includes(c) &&
      (fams[c.fam] === undefined || (fams[c.fam] === axis && c.fam !== "debut" && c.fam !== "appear")) &&
      !(c.fam === "group" && chosen.filter(x => x.fam === "group").length >= 2) &&
      !chosen.some(x => x.id.split(":")[1] === c.id.split(":")[1] && /^(debut|appear):/.test(x.id) && /^(debut|appear):/.test(c.id));  // not "Debuted in X" with "Appeared in X"
    const inter = (r, c) => pool.filter(s => r.set.has(s.name) && c.set.has(s.name)).map(s => s.name);
    for (let attempt = 0; attempt < 600; attempt++) {
      // 1) three row categories
      const rows = [], fams = {};
      while (rows.length < 3) {
        const options = cats.filter(c => ok(fams, c, 0, rows));
        if (!options.length) break;
        const c = pickW(options); rows.push(c); fams[c.fam] = 0;
      }
      if (rows.length < 3) continue;
      // 2) column candidates that work with every row (or, for a hard cell, all but one row)
      const cand = cats.map(c => {
        if (!ok(fams, c, 1, rows)) return null;
        const sizes = rows.map(r => inter(r, c).length);
        if (sizes.some(n => n < 1) || Math.max(...sizes) > 60) return null;
        const low = sizes.filter(n => n < opts.min).length;
        return low > (opts.hardCell ? 1 : 0) ? null : { c, low };
      }).filter(Boolean);
      const cols = [], colFams = { ...fams };
      let lows = 0;
      while (cols.length < 3) {
        const options = cand.filter(x => ok(colFams, x.c, 1, [...rows, ...cols]) && lows + x.low <= (opts.hardCell ? 1 : 0));
        if (!options.length) break;
        const pick = pickW(options.map(x => ({ ...x, weight: x.c.weight })));
        cols.push(pick.c); colFams[pick.c.fam] = 1; lows += pick.low;
      }
      if (cols.length < 3 || (opts.hardCell && lows !== 1)) continue;
      // shuffle which side is rows vs columns so the same kinds don't always sit on the left
      const [R, C] = rand() < 0.5 ? [rows, cols] : [cols, rows];
      const cells = R.map(r => C.map(c => inter(r, c)));
      return { rows: R.map(c => ({ id: c.id, label: c.label })), cols: C.map(c => ({ id: c.id, label: c.label })), cells };
    }
    return null;
  }
  const fame = name => (G.appear[name] || [1])[0] || 1;
  // A pick's estimated "% of players" (its share of fame among valid answers)
  const pickPct = (name, valid) => 100 * fame(name) / valid.reduce((a, n) => a + fame(n), 0);

  window.OPDLE_GRIDGEN = { makeGrid, categories, pickPct, fame };

  // ---------- game ----------
  const ID = "grid", SEED = 424242;
  const view = document.getElementById("grid-view");
  const $ = id => document.getElementById("grid-" + id);
  view.innerHTML = `
    <section class="panel grid-panel">
      <div class="grid-top"><span>Guesses left <b id="grid-left">9</b></span><span id="grid-score" class="muted"></span></div>
      <div class="dgrid" id="grid-board"></div>
      <div class="btn-row"><button class="link-btn" id="grid-giveup">Give up</button></div>
    </section>`;

  let mode = load(ID + ":mode", "daily") === "endless" ? "endless" : "daily";
  let game = null;
  // game = { key, grid, picks: [[name|null x3] x3], left, done }
  function newGame(m) {
    mode = m; save(ID + ":mode", m);
    const key = m === "daily" ? `${ID}:daily:${todayKey()}:${settings.spoiler}` : ID + ":endless:current";
    const saved = load(key, null);
    if (saved && saved.grid && (m === "daily" || (saved.spoiler === settings.spoiler && !saved.done))) game = { ...saved, key };
    else {
      const seed = m === "daily" ? SEED + dayNumber() * 7919 : Math.floor(Math.random() * 1e9);
      game = { key, grid: makeGrid({ seed, min: 3 }), picks: [[null, null, null], [null, null, null], [null, null, null]], left: 9, done: false };
      persist();
    }
    render();
  }
  function persist() { const { key, ...rest } = game; save(game.key, { ...rest, spoiler: settings.spoiler }); }
  const filled = () => game.picks.flat().filter(Boolean).length;
  const score = () => Math.round(game.picks.flat().reduce((a, n, k) => a + (n ? pickPct(n, game.grid.cells[Math.floor(k / 3)][k % 3]) : 100), 0));

  function render() {
    if (!A.isActive(ID)) return;
    document.querySelectorAll(".mode").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
    document.getElementById("intro-title").textContent = mode === "daily" ? "Today's Grid!" : "Endless Grid!";
    document.getElementById("intro-sub").textContent = "Fill each cell with a character who fits both its row and its column. 9 guesses, each character once. Rarer picks score better.";
    document.getElementById("spoiler-pill").textContent = A.spoilerPillText();
    document.getElementById("yesterday").innerHTML = "";
    const g = game.grid;
    if (!g) { $("board").innerHTML = `<p class="muted">Couldn't build a grid at this spoiler level. Try a later one.</p>`; return; }
    $("left").textContent = game.left;
    $("score").textContent = game.done ? `Rarity score ${score()} · lower is rarer` : `${filled()}/9 filled`;
    let html = `<div class="dg-corner">🧩</div>` + g.cols.map(c => `<div class="dg-head">${esc(c.label)}</div>`).join("");
    g.rows.forEach((r, i) => {
      html += `<div class="dg-head row">${esc(r.label)}</div>`;
      g.cols.forEach((c, j) => {
        const n = game.picks[i][j];
        if (n) html += `<button class="dg-cell done" data-cell="${i},${j}">${avatar(n)}<span class="dg-name">${esc(n)}</span><span class="dg-pct">${pickPct(n, g.cells[i][j]).toFixed(1)}%</span></button>`;
        else html += `<button class="dg-cell ${game.done ? "missed" : ""}" data-cell="${i},${j}">${game.done ? `<span class="dg-name">${g.cells[i][j].length} answers</span><span class="dg-pct">tap to see</span>` : "+"}</button>`;
      });
    });
    $("board").innerHTML = html;
    $("giveup").classList.toggle("hidden", game.done);
    A.renderStreak(false, { mode, key: `stats:${ID}:daily` });
  }

  // ---------- picking ----------
  function openCell(i, j) {
    const g = game.grid, valid = g.cells[i][j];
    if (game.done || game.picks[i][j]) { showAnswers(i, j); return; }
    A.openModal(`<h2 class="dg-pick-title">${esc(g.rows[i].label)}<br><small>×</small><br>${esc(g.cols[j].label)}</h2>
      <div class="search"><input id="grid-q" type="text" autocomplete="off" spellcheck="false" placeholder="Type a character…" aria-label="Character">
      <ul id="grid-sugg" class="suggestions open grid-sugg"></ul></div>
      <p class="muted" style="text-align:center">${game.left} guess${game.left === 1 ? "" : "es"} left</p>`);
    const q = document.getElementById("grid-q"), ul = document.getElementById("grid-sugg");
    const used = new Set(game.picks.flat().filter(Boolean));
    const pool = A.characterPool();
    let list = [];
    const show = () => {
      const nq = norm(q.value);
      list = !nq ? [] : pool.filter(s => !used.has(s.name) && [s.name, ...s.aliases].some(x => norm(x).includes(nq)))
        .sort((a, b) => (norm(a.name).startsWith(nq) ? 0 : 1) - (norm(b.name).startsWith(nq) ? 0 : 1) || a.name.localeCompare(b.name)).slice(0, 8);
      ul.innerHTML = list.map((s, k) => `<li data-k="${k}" class="${k ? "" : "active"}">${avatar(s.name)}<div><div>${esc(s.name)}</div></div></li>`).join("");
    };
    const choose = name => {
      A.closeModal();
      game.left--;
      const ok = valid.includes(name);
      if (ok) game.picks[i][j] = name;
      if (filled() === 9 || game.left <= 0) { game.done = true; record(); }
      persist(); render();
      const cell = view.querySelector(`[data-cell="${i},${j}"]`);
      if (cell) cell.classList.add(ok ? "pop" : "shake");
      if (!ok) A.toast(`${name} doesn't fit that cell`);
      if (game.done) setTimeout(showEnd, 700);
    };
    q.addEventListener("input", show);
    q.addEventListener("keydown", e => { if (e.key === "Enter" && list[0]) choose(list[0].name); });
    ul.addEventListener("mousedown", e => { const li = e.target.closest("li"); if (li) { e.preventDefault(); choose(list[+li.dataset.k].name); } });
    setTimeout(() => q.focus(), 50);
  }
  function showAnswers(i, j) {
    const g = game.grid, valid = g.cells[i][j];
    if (!game.done) return;
    const sorted = [...valid].sort((a, b) => fame(a) - fame(b));
    A.openModal(`<h2 class="dg-pick-title">${esc(g.rows[i].label)}<br><small>×</small><br>${esc(g.cols[j].label)}</h2>
      <p class="muted" style="text-align:center">${valid.length} possible answers, rarest first</p>
      <ul class="grid-answers">${sorted.map(n => `<li class="${game.picks[i][j] === n ? "mine" : ""}">${avatar(n)}<span>${esc(n)}</span><small>${pickPct(n, valid).toFixed(1)}%</small></li>`).join("")}</ul>`);
  }

  function record() {
    const key = `stats:${ID}:${mode}`;
    const s = load(key, { played: 0, total: 0, best: null, perfect: 0, streak: 0, lastDay: null });
    const sc = score();
    s.played++; s.total += sc; s.best = s.best === null ? sc : Math.min(s.best, sc);
    if (filled() === 9) s.perfect++;
    if (mode === "daily") { const today = dayNumber(); s.streak = s.lastDay === today ? s.streak : (s.lastDay === today - 1 ? s.streak + 1 : 1); s.lastDay = today; }
    save(key, s);
  }
  function shareText() {
    const rows = game.picks.map(r => r.map(n => n ? "🟩" : "⬛").join("")).join("\n");
    return `Onepiecedle Grid — ${mode === "daily" ? todayKey() : "Endless"} (${SPOILER_LEVELS[settings.spoiler].short})\n${filled()}/9 · Rarity ${score()}\n${rows}`;
  }
  function showEnd() {
    A.openModal(`<h2>${filled() === 9 ? "Grid complete!" : "Out of guesses!"}</h2>
      <p style="text-align:center;font-size:18px"><b>${filled()}/9</b> filled · Rarity score <b>${score()}</b></p>
      <p class="muted" style="text-align:center">Each pick's % estimates how many players would choose it; empty cells count 100. Lower is rarer. Tap any cell to see every answer.</p>
      <div class="btn-row"><button class="btn secondary" id="grid-share">Copy result</button>
      <button class="btn" id="grid-again">${mode === "daily" ? "Play Endless" : "New grid"}</button></div>`);
    $("share").onclick = () => A.copy(shareText());
    $("again").onclick = () => { A.closeModal(); save(ID + ":endless:current", null); newGame("endless"); };
  }
  function giveUp() { if (game.done) return; game.done = true; persist(); record(); render(); showEnd(); }

  const statsHTML = () => {
    const d = load(`stats:${ID}:daily`, {}), e = load(`stats:${ID}:endless`, {});
    const avg = s => s.played ? Math.round(s.total / s.played) : "–";
    const block = (s, label, extra) => `<h3>${label}</h3><div class="stats-grid"><div><b>${s.played || 0}</b><span>Played</span></div>
      <div><b>${s.best ?? "–"}</b><span>Best rarity</span></div><div><b>${avg(s)}</b><span>Avg. rarity</span></div>${extra}</div>`;
    return block(d, "Daily", `<div><b>${d.streak || 0}</b><span>Day streak</span></div>`) + block(e, "Endless", `<div><b>${e.perfect || 0}</b><span>Perfect grids</span></div>`);
  };
  const helpHTML = () => `<h2>How to play: Grid</h2>
    <p>Fill each cell with a character who matches <b>both</b> its row and its column. Tap a cell to guess.</p>
    <ul>
      <li>You have <b>9 guesses</b> in total; a wrong guess uses one up. Each character can be used once.</li>
      <li><b>Rarity</b>: each pick shows roughly what % of players would choose it (based on how often that character appears in the story). Lower is rarer. Empty cells count 100.</li>
      <li>"Appeared in" counts flashbacks, but not cover stories or posters. Every cell has at least 3 answers.</li>
      <li>Everything follows your spoiler level.</li>
    </ul>
    <p><b>Daily</b>: one grid per day for everyone on your spoiler level. <b>Endless</b>: a fresh grid each time.</p>`;

  view.addEventListener("click", e => { const b = e.target.closest("[data-cell]"); if (b) { const [i, j] = b.dataset.cell.split(",").map(Number); openCell(i, j); } });
  $("giveup").onclick = giveUp;

  newGame(mode);
  A.register(ID, {
    label: "🧩 Grid", show: render,
    setMode: m => { if (m !== mode) newGame(m); },
    onSpoilerChange: () => { save(ID + ":endless:current", null); newGame(mode); },
    helpHTML, statsHTML,
  });
  window.OPDLE_GRID = { get game() { return game; }, newGame, makeGrid, score };
})();
