/* Minesweeper Helper: the odds, with no page code, so the tests can load it.

   A board is `rows` × `cols` squares, numbered row by row from the top left.
   Each square in `cells` is COVERED (-1), FLAG (-2, a mine the player has
   marked) or 0 to 8, an open square showing how many mines touch it.
   `mines` is how many mines the whole board has, flags included.

   In a page:  <script src="engine.js"></script>  then MinesweeperHelper.analyze(...)
   In Node:    const MinesweeperHelper = require("./engine.js"); */
(function (root) {
  "use strict";

  const COVERED = -1, FLAG = -2;
  const Grid = typeof Playset !== "undefined" ? Playset.grid : require("playset/utils").grid;

  /** log(n choose k), for weighing the squares no number touches. */
  const logFact = [0];
  function logChoose(n, k) {
    if (k < 0 || k > n) return -Infinity;
    for (let i = logFact.length; i <= n; i++) logFact.push(logFact[i - 1] + Math.log(i));
    return logFact[n] - logFact[k] - logFact[n - k];
  }

  /**
   * Work out the chance that each covered square hides a mine, counting every
   * way the mines could lie that fits the numbers, the flags and the total.
   *
   * Returns { ok, odds, safe, mines, best, left } where `odds[i]` is the chance
   * for covered square i (null for the others), `safe` and `mines` list the
   * squares that are certain, `best` is the square to open next (a safe one if
   * there is one, else the least likely mine), and `left` is how many mines
   * aren't flagged. `ok` is false when nothing fits (a number that can't be met,
   * or a total that's too small or too big), and then the rest is empty.
   *
   * How: covered squares that touch an open number are "edge" squares; the rest
   * are "inside" squares that no number tells anything about. Edge squares that
   * share a number are grouped, and each group's arrangements are counted by a
   * search that keeps every number within reach. For each group it notes how
   * many arrangements use k mines, and how often each square is a mine among
   * them. The groups are then combined, and the inside squares take whatever
   * mines are left, in C(inside, left) ways each.
   */
  function analyze(rows, cols, cells, mines) {
    const N = rows * cols;
    const near = Grid.neighbors(rows, cols).around;
    const empty = { ok: false, odds: new Array(N).fill(null), safe: [], mines: [], best: -1, left: 0 };
    if (cells.length !== N) return empty;
    const flags = cells.filter((v) => v === FLAG).length;
    const left = mines - flags;
    const covered = [];
    cells.forEach((v, i) => v === COVERED && covered.push(i));

    // Each number: the covered squares around it, and how many mines they still need.
    const need = new Map();
    const touching = new Map(); // edge square → the numbers it touches
    for (let i = 0; i < N; i++) {
      const v = cells[i];
      if (v < 0) continue;
      const around = near[i].filter((j) => cells[j] === COVERED);
      const still = v - near[i].filter((j) => cells[j] === FLAG).length;
      if (still < 0 || still > around.length) return { ...empty, left };
      if (!around.length) continue;
      need.set(i, { around, still });
      for (const j of around) touching.set(j, [...(touching.get(j) || []), i]);
    }
    const edge = covered.filter((i) => touching.has(i));
    const inside = covered.filter((i) => !touching.has(i));

    // Group edge squares that share a number.
    const group = new Map();
    const groups = [];
    for (const s of edge) {
      if (group.has(s)) continue;
      const g = [s];
      group.set(s, groups.length);
      for (let k = 0; k < g.length; k++) {
        for (const num of touching.get(g[k])) {
          for (const j of need.get(num).around) if (!group.has(j)) { group.set(j, groups.length); g.push(j); }
        }
      }
      groups.push(g);
    }

    // Count each group's arrangements: byCount[k] = how many use k mines,
    // hits[k][x] = in how many of those square x (by place in the group) is a mine.
    const tallies = groups.map((g) => {
      const nums = [...new Set(g.flatMap((s) => touching.get(s)))];
      const placeOf = new Map(g.map((s, x) => [s, x]));
      const numAround = nums.map((n) => need.get(n).around.map((s) => placeOf.get(s)));
      const numStill = nums.map((n) => need.get(n).still);
      const numsOf = g.map(() => []);
      numAround.forEach((list, q) => list.forEach((x) => numsOf[x].push(q)));
      const placed = new Int32Array(nums.length); // mines put around each number so far
      const open = Int32Array.from(numAround.map((l) => l.length)); // squares around each number not yet decided
      // Going through the squares in order, all that matters about the ones
      // already decided is how many mines each number that's still open has so
      // far. So the count from any square on is worked out once for each such
      // situation and remembered: a long row of numbers can have more
      // arrangements than could ever be listed, but few situations.
      const firstAt = numAround.map((l) => Math.min(...l)), lastAt = numAround.map((l) => Math.max(...l));
      const liveAt = g.map((_, x) => nums.map((_, q) => q).filter((q) => firstAt[q] < x && lastAt[q] >= x));
      /** Arrangements by mine count, as [ways with 0 mines, with 1, ...]; `force` must be a mine. */
      function count(force) {
        const memo = new Map();
        return (function go(x) {
          if (x === g.length) return [1];
          let key = x + ":";
          for (const q of liveAt[x]) key += placed[q] + ",";
          const known = memo.get(key);
          if (known) return known;
          const out = [];
          for (const m of [0, 1]) {
            if (m === 0 && x === force) continue;
            let fine = true;
            for (const q of numsOf[x]) {
              const p = placed[q] + m, o = open[q] - 1;
              if (p > numStill[q] || p + o < numStill[q]) { fine = false; break; }
            }
            if (!fine) continue;
            for (const q of numsOf[x]) { placed[q] += m; open[q]--; }
            go(x + 1).forEach((w, k) => (out[k + m] = (out[k + m] || 0) + w));
            for (const q of numsOf[x]) { placed[q] -= m; open[q]++; }
          }
          for (let k = 0; k < out.length; k++) out[k] = out[k] || 0;
          memo.set(key, out);
          return out;
        })(0);
      }
      const byCount = count(-1);
      // hits[k][x]: of the arrangements with k mines, how many have one on square x.
      const hits = byCount.map(() => new Array(g.length).fill(0));
      if (byCount.some(Boolean)) {
        g.forEach((_, x) => count(x).forEach((w, k) => { if (hits[k]) hits[k][x] = w; }));
      }
      return { g, byCount: byCount.some(Boolean) ? byCount : [], hits };
    });
    if (tallies.some((t) => !t.byCount.length)) return { ...empty, left };

    // Combine the groups: ways[k] = arrangements of all edge squares using k mines.
    // Plain numbers can grow huge, so everything is kept as a share of the largest.
    let ways = [1];
    for (const t of tallies) {
      const next = new Array(ways.length + t.byCount.length - 1).fill(0);
      ways.forEach((a, i) => t.byCount.forEach((b, j) => { if (a && b) next[i + j] += a * b; }));
      const top = Math.max(...next);
      ways = next.map((v) => v / top);
    }
    // Weigh each edge total by the ways to put the rest of the mines inside.
    const weight = ways.map((w, k) => (w ? Math.log(w) + logChoose(inside.length, left - k) : -Infinity));
    const topW = Math.max(...weight);
    if (topW === -Infinity) return { ...empty, left };
    const share = weight.map((w) => Math.exp(w - topW));
    const total = share.reduce((a, b) => a + b, 0);

    const odds = new Array(N).fill(null);
    // Inside squares: the expected mines left over, spread evenly.
    if (inside.length) {
      let expected = 0;
      share.forEach((s, k) => (expected += s * (left - k)));
      const p = expected / total / inside.length;
      for (const i of inside) odds[i] = p;
    }
    // Edge squares, group by group: given the other groups, how often each square is a mine.
    tallies.forEach((t, gi) => {
      // The other groups combined, as a share of their own largest.
      let rest = [1];
      tallies.forEach((u, gj) => {
        if (gj === gi) return;
        const next = new Array(rest.length + u.byCount.length - 1).fill(0);
        rest.forEach((a, i) => u.byCount.forEach((b, j) => { if (a && b) next[i + j] += a * b; }));
        const top = Math.max(...next);
        rest = next.map((v) => v / top);
      });
      const acc = new Array(t.g.length).fill(0);
      let all = 0;
      t.byCount.forEach((n, k) => {
        if (!n) return;
        rest.forEach((r, j) => {
          if (!r) return;
          const lw = Math.log(r) + logChoose(inside.length, left - k - j);
          if (lw === -Infinity) return;
          const w = Math.exp(lw - topW);
          all += n * w;
          t.hits[k].forEach((h, x) => (acc[x] += h * w));
        });
      });
      t.g.forEach((s, x) => (odds[s] = all ? acc[x] / all : 0));
    });

    const EPS = 1e-9;
    const safe = covered.filter((i) => odds[i] < EPS);
    const sure = covered.filter((i) => odds[i] > 1 - EPS);
    // Next: a safe square if there is one, else the least likely mine. Ties go to
    // the square with the fewest covered neighbors (a corner on a fresh board),
    // which is likeliest to open up more of the board.
    let best = -1;
    const coveredAround = (i) => near[i].filter((j) => cells[j] === COVERED).length;
    for (const i of covered) {
      if (best < 0) { best = i; continue; }
      const d = odds[i] - odds[best];
      if (d < -EPS || (Math.abs(d) <= EPS && coveredAround(i) < coveredAround(best))) best = i;
    }
    return { ok: true, odds, safe, mines: sure, best, left };
  }

  /** The usual board sizes. */
  const LEVELS = {
    beginner: { name: "Beginner", rows: 9, cols: 9, mines: 10 },
    intermediate: { name: "Intermediate", rows: 16, cols: 16, mines: 40 },
    expert: { name: "Expert", rows: 16, cols: 30, mines: 99 },
  };

  /* ---------- a game to play here ---------- */

  /**
   * Lay the mines once the first square is picked, so it's always a 0 and opens
   * a patch (or at least isn't a mine, when there are too many to leave it room).
   */
  function lay(rows, cols, mines, first, rng = Math.random) {
    const N = rows * cols, clear = new Set([first, ...Grid.neighbors(rows, cols).around[first]]);
    let pool = Array.from({ length: N }, (_, i) => i).filter((i) => !clear.has(i));
    if (pool.length < mines) pool = Array.from({ length: N }, (_, i) => i).filter((i) => i !== first);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return pool.slice(0, mines).sort((a, b) => a - b);
  }

  /** Open a square that isn't a mine, and everything around each 0. Returns the new cells. */
  function open(rows, cols, cells, hidden, square) {
    const near = Grid.neighbors(rows, cols).around, mine = new Set(hidden), out = cells.slice(), todo = [square];
    while (todo.length) {
      const i = todo.pop();
      if (out[i] >= 0) continue;
      out[i] = near[i].filter((j) => mine.has(j)).length;
      if (!out[i]) todo.push(...near[i].filter((j) => out[j] < 0));
    }
    return out;
  }

  const api = { COVERED, FLAG, LEVELS, analyze, logChoose, lay, open };
  root.MinesweeperHelper = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
