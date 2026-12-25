/* Minesweeper: the page. The odds are worked out in engine.js. */
(() => {
  "use strict";
  const M = window.MinesweeperHelper;
  const { COVERED, FLAG, LEVELS } = M;
  const STORAGE_KEY = "minesweeper";
  const HISTORY_LIMIT = 200;

  const $ = (id) => document.getElementById(id);
  const boardEl = $("board");
  const padEl = $("pad");
  const levelsEl = $("levels");
  const oddsEl = $("show-odds");

  /** A saved board, or a fresh beginner one: whatever comes in, a good state comes out. */
  function normalize(s) {
    const level = s && LEVELS[s.level] ? s.level : "beginner";
    const { rows, cols, mines: usual } = LEVELS[level];
    const N = rows * cols;
    const ok = s && Array.isArray(s.cells) && s.cells.length === N && s.cells.every((v) => Number.isInteger(v) && v >= FLAG && v <= 8);
    const mines = s && Number.isInteger(s.mines) && s.mines >= 1 && s.mines < N ? s.mines : usual;
    const cells = ok ? s.cells.slice() : new Array(N).fill(COVERED);
    return { level, mines, cells, play: s && s.play ? normalPlay(s.play, cells, mines) || (cells.fill(COVERED), fresh()) : null };
  }

  /** A game played here: where its mines are (null until the first square is opened), and the one that went off, or -1. */
  const fresh = () => ({ hidden: null, boom: -1 });
  function normalPlay(p, cells, mines) {
    if (!p.hidden) return cells.every((v) => v < 0) ? fresh() : null;
    const fine = Array.isArray(p.hidden) && p.hidden.length === mines && new Set(p.hidden).size === mines && p.hidden.every((i) => cells[i] < 0);
    return fine ? { hidden: p.hidden.slice(), boom: p.hidden.includes(p.boom) ? p.boom : -1 } : null;
  }

  let state = normalize(null);
  let history = Playset.store.history(HISTORY_LIMIT);
  let selected = 0;
  let result = null;
  let other = null;   // the board in the other mode, to go back to
  let again = false;  // start another game when one ends
  let hints = true;   // show the advice in a game played here
  let record = {};    // games played here: { "expert:99": [won, played] }

  const size = () => LEVELS[state.level];
  /** Whether to give advice: always with a game from somewhere else, and while Auto shows how it's done. */
  const advising = () => !state.play || hints || auto.on;

  function load() {
    const saved = Playset.store.read(STORAGE_KEY);
    if (!saved || typeof saved !== "object") {
      state = normalize({ level: state.level, mines: state.mines, play: fresh() }); // a first visit starts with a game to play
      return;
    }
    state = normalize(saved.state);
    history = Playset.store.history(HISTORY_LIMIT, saved.history, normalize);
    oddsEl.checked = !!saved.showOdds;
    other = saved.other ? normalize(saved.other) : null;
    again = saved.again === true;
    hints = saved.hints !== false;
    for (const [k, v] of Object.entries(saved.record || {})) if (Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && n >= 0)) record[k] = v;
  }

  function save() {
    Playset.store.write(STORAGE_KEY, { state, history: history.list, showOdds: oddsEl.checked, other, again, hints, record }, { shrink: () => history.halve() });
  }

  function change(next) {
    history.push(state);
    state = normalize(next);
    if (selected >= state.cells.length) selected = 0;
    update();
  }

  function put(i, v) {
    if (state.cells[i] === v) return;
    const cells = state.cells.slice();
    cells[i] = v;
    change({ ...state, cells });
  }

  /* ---------- a game played here ---------- */

  const isOver = () => !!state.play && (state.play.boom >= 0 || isWon());
  const isWon = () => !!state.play && !!state.play.hidden && state.play.boom < 0 && state.cells.filter((v) => v < 0).length === state.mines;
  const recordKey = () => `${state.level}:${state.mines}`;
  function count(won, by) {
    const now = record[recordKey()] || [0, 0];
    record[recordKey()] = [now[0] + (won ? by : 0), now[1] + by];
  }

  let last = 0;      // the square opened last, where the next opening spreads from
  let opened = [];   // the squares that opening it uncovered

  function openAt(i) {
    if (isOver() || state.cells[i] >= 0) return;
    const { rows, cols } = size(), before = state.cells;
    const hidden = state.play.hidden || M.lay(rows, cols, state.mines, i);
    if (!auto.on || hidden.includes(i)) history.push(state);
    last = selected = i;
    if (hidden.includes(i)) state = { ...state, play: { hidden, boom: i } };
    else {
      state = { ...state, cells: M.open(rows, cols, before, hidden, i), play: { hidden, boom: -1 } };
      opened = state.cells.flatMap((v, k) => (v >= 0 && before[k] < 0 ? [k] : []));
    }
    // Once only mines are left covered, they all get their flags.
    if (isWon()) state = { ...state, cells: state.cells.map((v) => (v < 0 ? FLAG : v)) };
    if (isOver()) count(isWon(), 1);
    update();
    if (auto.on) follow(i);
  }

  /** On a phone the widest board scrolls sideways: keep up with where Auto is. */
  function follow(i) {
    const wrap = $("wrap"), x = squares[i].offsetLeft - wrap.offsetLeft - wrap.scrollLeft, wide = wrap.clientWidth;
    if (wrap.scrollWidth > wide && (x < wide * 0.2 || x > wide * 0.8)) wrap.scrollBy({ left: x - wide / 2, behavior: "smooth" });
  }

  function flag(i) {
    if (isOver() || state.cells[i] >= 0) return;
    const cells = state.cells.slice();
    cells[i] = cells[i] === FLAG ? COVERED : FLAG;
    selected = i;
    if (auto.on) { state = { ...state, cells }; update(); } else change({ ...state, cells });
  }

  /** The square to open next: the certain one nearest the last, or else the best guess. */
  function pick() {
    const { rows, cols } = size();
    if (!state.play.hidden) return Math.floor(rows / 2) * cols + Math.floor(cols / 2);
    if (!result.safe.length) return result.best;
    const far = (i) => Math.hypot((i % cols) - (last % cols), Math.floor(i / cols) - Math.floor(last / cols));
    return result.safe.reduce((a, b) => (far(b) < far(a) ? b : a));
  }

  const newGame = () => change({ level: state.level, mines: state.mines, play: fresh() });
  const auto = Playset.autoplay($("auto"), {
    rate: () => window.AnimationSpeed?.rate() ?? 1,
    step() {
      if (!state.play || isOver()) return undefined;
      const mine = result.mines.find((i) => state.cells[i] === COVERED);
      if (mine !== undefined) { flag(mine); return 80; }
      openAt(pick());
      if (isOver()) return undefined;
      return result.safe.length ? 230 : 900; // time to see that the next one is a guess
    },
    again: () => again && !!state.play && isOver(),
    restart() {
      newGame();
      history.push(state);
    },
    pause: 2600,
    onChange(on) {
      if (on && !state.play) return;
      if (on && isOver()) newGame();
      else if (on) history.push(state); // Undo goes back to here
      update();
    },
  });

  /** Change to another game; Auto, if it's on, carries on with it. */
  function renew(change) {
    const on = auto.on;
    auto.stop();
    change();
    if (on) auto.start();
  }

  function setMode(play) {
    if (play === !!state.play) return;
    auto.stop();
    history.push(state);
    [state, other] = [other && !!other.play === play ? other : normalize({ level: state.level, mines: state.mines, play: play ? fresh() : null }), state];
    if (selected >= state.cells.length) selected = 0;
    update();
  }

  /* ---------- the board ---------- */

  let squares = [];
  let builtFor = "";

  function build() {
    if (builtFor === state.level) return;
    builtFor = state.level;
    const { rows, cols } = size();
    boardEl.dataset.level = state.level;
    $("wrap").style.setProperty("--cols", cols);
    $("wrap").style.setProperty("--rows", rows);
    boardEl.textContent = "";
    squares = [];
    for (let i = 0; i < rows * cols; i++) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "ps-plain sq";
      el.dataset.i = i;
      boardEl.appendChild(el);
      squares.push(el);
    }
    levelsEl.querySelectorAll("[data-level]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.level === state.level)));
  }

  const FLAG_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 2v12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /><path d="M5.6 2.5l7 3-7 3z" fill="var(--ps-danger)" /></svg>';
  const MINE_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.6v12.8M1.6 8h12.8M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" /><circle cx="8" cy="8" r="4.3" fill="currentColor" /><circle cx="6.5" cy="6.5" r="1.1" fill="var(--ps-surface)" /></svg>';
  const pct = (p) => (p < 0.005 && p > 0 ? "<1" : p > 0.995 && p < 1 ? ">99" : String(Math.round(p * 100)));

  function describe(i) {
    const { cols } = size();
    const v = state.cells[i];
    const where = `Row ${Math.floor(i / cols) + 1}, column ${(i % cols) + 1}`;
    if (state.play && state.play.boom === i) return `${where}: the mine that went off`;
    if (v === FLAG) return `${where}: flagged`;
    if (v >= 0) return `${where}: ${v}`;
    if (!result || !result.ok || !advising()) return `${where}: covered`;
    const p = result.odds[i];
    return `${where}: covered, ${p < 1e-9 ? "safe" : p > 1 - 1e-9 ? "a mine" : `${pct(p)}% chance of a mine`}`;
  }

  function draw() {
    build();
    const { cells, play } = state, { cols } = size(), over = isOver(), told = advising() && !over && !!result && result.ok;
    const mine = new Set(play && play.boom >= 0 ? play.hidden : []); // shown once one goes off
    boardEl.classList.toggle("playing", !!play);
    squares.forEach((el, i) => { if (cells[i] < 0) el.style.animationDelay = ""; });
    for (const i of opened) {
      const far = Math.hypot((i % cols) - (last % cols), Math.floor(i / cols) - Math.floor(last / cols));
      squares[i].style.animationDelay = `${Math.round((far * 22) / (window.AnimationSpeed?.rate() ?? 1))}ms`;
    }
    opened = [];
    const safe = new Set(told ? result.safe : []);
    const sure = new Set(told ? result.mines : []);
    const best = told && !result.safe.length ? result.best : -1;
    squares.forEach((el, i) => {
      const v = cells[i];
      el.className = "ps-plain sq" + (v === COVERED ? " covered" : v === FLAG ? " covered flagged" : " open");
      if (v >= 0) el.dataset.n = v; else delete el.dataset.n;
      el.classList.toggle("safe", safe.has(i));
      el.classList.toggle("sure", sure.has(i));
      el.classList.toggle("is-suggested", i === best);
      el.classList.toggle("boom", !!play && play.boom === i);
      el.classList.toggle("wrong", mine.size > 0 && v === FLAG && !mine.has(i));
      el.classList.toggle("is-selected", i === selected);
      el.tabIndex = i === selected ? 0 : -1;
      if (mine.has(i) && v !== FLAG) el.innerHTML = MINE_SVG;
      else if (v === FLAG) el.innerHTML = FLAG_SVG;
      else if (v > 0) el.textContent = v;
      else if (v === COVERED && oddsEl.checked && told && !safe.has(i) && !sure.has(i)) el.innerHTML = `<small>${pct(result.odds[i])}</small>`;
      else el.textContent = "";
      el.setAttribute("aria-label", describe(i));
    });
    $("mines").textContent = state.mines;
    $("fewer").disabled = state.mines <= 1;
    $("more").disabled = state.mines >= cells.length - 1;
    $("undo").disabled = !history.canUndo();
    $("clear").disabled = !play && cells.every((v) => v === COVERED);
    $("clear").textContent = play ? "New game" : "Clear";
    document.querySelectorAll("[data-for]").forEach((el) => { el.hidden = (el.dataset.for === "play") !== !!play; });
    $("modes").querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-checked", String((b.dataset.mode === "play") === !!play)));
    $("again").checked = again;
    $("hints").checked = hints;
    $("odds-row").hidden = !!play && !hints;
    $("advice").classList.toggle("steady", !!play);
    $("advice").setAttribute("aria-live", auto.on ? "off" : "polite");
    if (play) {
      const tally = record[recordKey()], where = (i) => `row ${Math.floor(i / cols) + 1}, column ${(i % cols) + 1}`;
      $("best").textContent = isWon() ? "Cleared!" : over ? "Boom!" : `Open ${where(pick())}`;
      $("best").hidden = !hints;
      $("best").disabled = over || auto.on;
      $("tally").textContent = tally && tally[1] ? `Won ${tally[0]} of ${tally[1]} ${tally[1] === 1 ? "game" : "games"} with ${state.mines} mines` : "";
    }
    advise();
  }

  /** The advice panel: what to do next, in a line, and why. */
  function advise() {
    const box = $("advice"), answer = $("answer"), why = $("why");
    box.classList.toggle("trouble", !result.ok);
    const { cols } = size(), { play } = state;
    const where = (i) => `row ${Math.floor(i / cols) + 1}, column ${(i % cols) + 1}`;
    if (isWon()) {
      answer.textContent = "All clear!";
      why.textContent = `Every square is open but the ${state.mines} with mines.`;
      return;
    }
    if (play && play.boom >= 0) {
      answer.textContent = "That was a mine";
      const p = result.odds[play.boom];
      why.textContent = `It had a ${pct(p)}% chance of being one.${p === result.odds[result.best] && !result.safe.length ? " Nothing else was safer." : ""} Undo to try another square.`;
      return;
    }
    if (play && !play.hidden) {
      answer.textContent = "Open any square to start";
      why.textContent = "The first one is always safe, and so is everything around it.";
      return;
    }
    if (!advising()) {
      const left = state.mines - state.cells.filter((v) => v === FLAG).length;
      answer.textContent = left < 0 ? "More flags than mines" : `${left} ${left === 1 ? "mine" : "mines"} left`;
      why.textContent = "Not counting the ones you've flagged.";
      return;
    }
    if (!result.ok) {
      answer.textContent = "That doesn't add up";
      why.textContent = result.left < 0 ? "There are more flags than mines." : "No way of placing the mines fits these numbers. Check the board, and the number of mines.";
      return;
    }
    const covered = state.cells.filter((v) => v === COVERED).length;
    if (!covered || result.mines.length === covered) {
      answer.textContent = "All clear!";
      why.textContent = covered ? "Every square left is a mine." : "Nothing is left to open.";
      return;
    }
    const s = result.safe.length, m = result.mines.filter((i) => state.cells[i] === COVERED).length;
    const mineNote = m ? ` ${m === 1 ? "The red square is" : `The ${m} red squares are`} certainly ${m === 1 ? "a mine" : "mines"}.` : "";
    if (s) {
      answer.textContent = s === 1 ? `Open ${where(result.safe[0])}` : `${s} squares are safe`;
      why.textContent = (s === 1 ? "It's the green square: it can't be a mine." : "Open any green square: none of them can be a mine.") + mineNote;
      return;
    }
    const p = result.odds[result.best];
    answer.textContent = `Try ${where(result.best)}`;
    why.textContent = `Nothing is certain, so this is the best guess: a ${pct(p)}% chance of a mine.` + mineNote;
  }

  function update() {
    const { rows, cols } = size();
    // In a game played here a flag is only the player's word, so it doesn't count toward the odds.
    result = M.analyze(rows, cols, state.play ? state.cells.map((v) => (v === FLAG ? COVERED : v)) : state.cells, state.mines);
    draw();
    if (!auto.on || isOver()) save();
  }

  /* ---------- the pad ---------- */

  for (let n = 0; n <= 8; n++) padEl.insertAdjacentHTML("beforeend", `<button type="button" class="ps-key" data-v="${n}">${n}</button>`);
  padEl.insertAdjacentHTML("beforeend", `<button type="button" class="ps-key" data-v="${FLAG}" aria-label="Flag">${FLAG_SVG}</button>`);
  padEl.insertAdjacentHTML("beforeend", `<button type="button" class="ps-key cover" data-v="${COVERED}" aria-label="Covered"><span></span></button>`);

  /* ---------- events ---------- */

  boardEl.addEventListener("click", (e) => {
    const el = e.target.closest(".sq");
    if (!el) return;
    if (state.play) {
      const i = +el.dataset.i;
      if (held) { held = false; return; }
      auto.stop();
      if (state.cells[i] === COVERED && !isOver()) { openAt(i); return; }
    }
    selected = +el.dataset.i;
    draw();
  });

  // Flags in a game played here: a right click, or press and hold on a touch screen.
  let hold = 0, held = false;
  const flagBy = (el) => { auto.stop(); flag(+el.dataset.i); };
  boardEl.addEventListener("pointerdown", (e) => {
    held = false;
    clearTimeout(hold);
    const el = e.target.closest(".sq");
    if (state.play && el && e.pointerType !== "mouse") hold = setTimeout(() => { held = true; flagBy(el); }, 420);
  });
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) boardEl.addEventListener(type, () => clearTimeout(hold));
  boardEl.addEventListener("contextmenu", (e) => {
    const el = e.target.closest(".sq");
    if (!state.play || !el) return;
    e.preventDefault();
    if (e.pointerType !== "touch" && !held) flagBy(el);
  });

  $("modes").addEventListener("click", (e) => {
    const b = e.target.closest("[data-mode]");
    if (b) setMode(b.dataset.mode === "play");
  });
  $("best").addEventListener("click", () => openAt(pick()));
  $("again").addEventListener("change", (e) => { again = e.target.checked; save(); });
  $("hints").addEventListener("change", (e) => { hints = e.target.checked; draw(); save(); });
  addEventListener("pagehide", save);

  padEl.addEventListener("click", (e) => {
    const k = e.target.closest("[data-v]");
    if (k) put(selected, +k.dataset.v);
  });

  levelsEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-level]");
    if (!b || b.dataset.level === state.level) return;
    renew(() => change({ level: b.dataset.level, mines: LEVELS[b.dataset.level].mines, play: state.play && fresh() }));
  });

  // Once a game's mines are laid, another number of them means another game.
  const setMines = (mines) => renew(() => change(state.play ? { level: state.level, mines, play: fresh() } : { ...state, mines }));
  $("fewer").addEventListener("click", () => setMines(state.mines - 1));
  $("more").addEventListener("click", () => setMines(state.mines + 1));
  oddsEl.addEventListener("change", () => { draw(); save(); });

  $("undo").addEventListener("click", () => {
    if (!history.canUndo()) return;
    auto.stop();
    const wasOver = isOver(), won = isWon();
    if (wasOver && history.list[history.list.length - 1].play) count(won, -1); // that game isn't finished after all
    const was = state;
    state = normalize(history.undo());
    if (!was.play !== !state.play) other = was;
    if (selected >= state.cells.length) selected = 0;
    update();
  });

  $("clear").addEventListener("click", () => {
    if (state.play) renew(newGame); else change({ ...state, cells: state.cells.map(() => COVERED) });
  });

  // A board from the middle of a real game, the size picked, with its usual mines.
  let lastBoard = null;
  $("random").addEventListener("click", () => {
    const text = Playset.random.another(MinesweeperBoards[state.level], lastBoard);
    lastBoard = text;
    const cells = [...text].map((ch) => (ch === "." ? COVERED : ch === "F" ? FLAG : +ch));
    change({ level: state.level, mines: LEVELS[state.level].mines, cells });
  });

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches("input")) return;
    const { rows, cols } = size();
    const to = Playset.grid.arrow(selected, e.key, cols, rows);
    if (to >= 0) {
      e.preventDefault();
      selected = to;
      draw();
      if (boardEl.contains(document.activeElement)) squares[selected].focus();
      return;
    }
    if (state.play) {
      if (e.key === "f" || e.key === "F") { auto.stop(); flag(selected); }
      return;
    }
    if (/^[0-8]$/.test(e.key)) put(selected, +e.key);
    else if (e.key === "f" || e.key === "F") put(selected, FLAG);
    else if (e.key === "Backspace" || e.key === "Delete" || e.key === ".") put(selected, COVERED);
  });

  window.MinesweeperApp = { get state() { return state; }, get result() { return result; }, get record() { return record; }, auto };
  load();
  update();
})();
