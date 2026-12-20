/* Minesweeper Helper: the page. The odds are worked out in engine.js. */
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
    return { level, mines, cells: ok ? s.cells.slice() : new Array(N).fill(COVERED) };
  }

  let state = normalize(null);
  let history = Playset.store.history(HISTORY_LIMIT);
  let selected = 0;
  let result = null;

  const size = () => LEVELS[state.level];

  function load() {
    const saved = Playset.store.read(STORAGE_KEY);
    if (!saved || typeof saved !== "object") return;
    state = normalize(saved.state);
    history = Playset.store.history(HISTORY_LIMIT, saved.history, normalize);
    oddsEl.checked = !!saved.showOdds;
  }

  function save() {
    Playset.store.write(STORAGE_KEY, { state, history: history.list, showOdds: oddsEl.checked }, { shrink: () => history.halve() });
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
  const pct = (p) => (p < 0.005 && p > 0 ? "<1" : p > 0.995 && p < 1 ? ">99" : String(Math.round(p * 100)));

  function describe(i) {
    const { cols } = size();
    const v = state.cells[i];
    const where = `Row ${Math.floor(i / cols) + 1}, column ${(i % cols) + 1}`;
    if (v === FLAG) return `${where}: flagged`;
    if (v >= 0) return `${where}: ${v}`;
    if (!result || !result.ok) return `${where}: covered`;
    const p = result.odds[i];
    return `${where}: covered, ${p < 1e-9 ? "safe" : p > 1 - 1e-9 ? "a mine" : `${pct(p)}% chance of a mine`}`;
  }

  function draw() {
    build();
    const { cells } = state;
    const safe = new Set(result && result.ok ? result.safe : []);
    const sure = new Set(result && result.ok ? result.mines : []);
    const best = result && result.ok && !result.safe.length ? result.best : -1;
    squares.forEach((el, i) => {
      const v = cells[i];
      el.className = "ps-plain sq" + (v === COVERED ? " covered" : v === FLAG ? " covered flagged" : " open");
      if (v >= 0) el.dataset.n = v; else delete el.dataset.n;
      el.classList.toggle("safe", safe.has(i));
      el.classList.toggle("sure", sure.has(i));
      el.classList.toggle("is-suggested", i === best);
      el.classList.toggle("is-selected", i === selected);
      el.tabIndex = i === selected ? 0 : -1;
      if (v === FLAG) el.innerHTML = FLAG_SVG;
      else if (v > 0) el.textContent = v;
      else if (v === COVERED && oddsEl.checked && result && result.ok && !safe.has(i) && !sure.has(i)) el.innerHTML = `<small>${pct(result.odds[i])}</small>`;
      else el.textContent = "";
      el.setAttribute("aria-label", describe(i));
    });
    $("mines").textContent = state.mines;
    $("fewer").disabled = state.mines <= 1;
    $("more").disabled = state.mines >= cells.length - 1;
    $("undo").disabled = !history.canUndo();
    $("clear").disabled = cells.every((v) => v === COVERED);
    advise();
  }

  /** The advice panel: what to do next, in a line, and why. */
  function advise() {
    const box = $("advice"), answer = $("answer"), why = $("why");
    box.classList.toggle("trouble", !result.ok);
    const { cols } = size();
    const where = (i) => `row ${Math.floor(i / cols) + 1}, column ${(i % cols) + 1}`;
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
    const s = result.safe.length, m = result.mines.length;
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
    result = M.analyze(rows, cols, state.cells, state.mines);
    draw();
    save();
  }

  /* ---------- the pad ---------- */

  for (let n = 0; n <= 8; n++) padEl.insertAdjacentHTML("beforeend", `<button type="button" class="ps-key" data-v="${n}">${n}</button>`);
  padEl.insertAdjacentHTML("beforeend", `<button type="button" class="ps-key" data-v="${FLAG}" aria-label="Flag">${FLAG_SVG}</button>`);
  padEl.insertAdjacentHTML("beforeend", `<button type="button" class="ps-key cover" data-v="${COVERED}" aria-label="Covered"><span></span></button>`);

  /* ---------- events ---------- */

  boardEl.addEventListener("click", (e) => {
    const el = e.target.closest(".sq");
    if (!el) return;
    selected = +el.dataset.i;
    draw();
  });

  padEl.addEventListener("click", (e) => {
    const k = e.target.closest("[data-v]");
    if (k) put(selected, +k.dataset.v);
  });

  levelsEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-level]");
    if (!b || b.dataset.level === state.level) return;
    change({ level: b.dataset.level, mines: LEVELS[b.dataset.level].mines });
  });

  $("fewer").addEventListener("click", () => change({ ...state, mines: state.mines - 1 }));
  $("more").addEventListener("click", () => change({ ...state, mines: state.mines + 1 }));
  oddsEl.addEventListener("change", () => { draw(); save(); });

  $("undo").addEventListener("click", () => {
    if (!history.canUndo()) return;
    state = normalize(history.undo());
    if (selected >= state.cells.length) selected = 0;
    update();
  });

  $("clear").addEventListener("click", () => change({ ...state, cells: state.cells.map(() => COVERED) }));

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
    if (/^[0-8]$/.test(e.key)) put(selected, +e.key);
    else if (e.key === "f" || e.key === "F") put(selected, FLAG);
    else if (e.key === "Backspace" || e.key === "Delete" || e.key === ".") put(selected, COVERED);
  });

  load();
  update();
})();
