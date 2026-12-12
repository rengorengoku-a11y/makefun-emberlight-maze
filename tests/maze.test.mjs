// Emberlight Maze tests: connectivity, key-before-door solvability and
// determinism for every depth size, across many seeds. Run: node tests/maze.test.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../game/src/maze.js');

const DEPTHS = [
  { w: 15, h: 11, doors: 1 }, { w: 19, h: 13, doors: 1 },
  { w: 23, h: 15, doors: 2 }, { w: 27, h: 17, doors: 2 },
  { w: 31, h: 19, doors: 3 }, { w: 41, h: 25, doors: 3 }
];
let checks = 0;
function ok(cond, msg) {
  checks++;
  if (!cond) throw new Error('FAIL: ' + msg);
}

// Mirror of the placement in game.js setupDepth: doors on the solution route,
// each key reachable while its own and later doors are still locked.
function placeDoorsAndKeys(maze, cfg, seed) {
  const rng = M.makeRng(seed * 7919 + 13);
  const start = { x: 0, y: cfg.h - 1 };
  const exit = { x: cfg.w - 1, y: 0 };
  const solution = M.findPath(maze, start.x, start.y, exit.x, exit.y, null);
  const doors = [];
  const used = new Set();
  for (let i = 0; i < cfg.doors; i++) {
    let at = Math.max(2, Math.min(solution.length - 3,
      Math.floor(solution.length * ((i + 1) / (cfg.doors + 1)))));
    while (at < solution.length - 2 &&
      used.has(M.edgeKey(cfg.w, solution[at].x, solution[at].y, solution[at + 1].x, solution[at + 1].y))) at++;
    const a = solution[at], b = solution[at + 1];
    used.add(M.edgeKey(cfg.w, a.x, a.y, b.x, b.y));
    doors.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y });
  }
  const occupied = new Set([M.idx(cfg.w, start.x, start.y), M.idx(cfg.w, exit.x, exit.y)]);
  const onSolution = new Set(solution.map(p => M.idx(cfg.w, p.x, p.y)));
  const keys = [];
  for (let ki = 0; ki < doors.length; ki++) {
    const closed = new Set(doors.slice(ki).map(d => M.edgeKey(cfg.w, d.ax, d.ay, d.bx, d.by)));
    const dist = M.distanceField(maze, start.x, start.y, closed);
    const candidates = [];
    for (let c = 0; c < cfg.w * cfg.h; c++) {
      if (occupied.has(c) || dist[c] === Infinity || dist[c] < 4) continue;
      candidates.push({ k: c, score: dist[c] + (onSolution.has(c) ? 0 : 14) + rng() * 8 });
    }
    candidates.sort((p, q) => q.score - p.score);
    const pick = candidates[Math.floor(rng() * Math.min(6, candidates.length))];
    occupied.add(pick.k);
    keys.push(pick.k);
  }
  return { start, exit, doors, keys };
}

// State-space BFS: position x keys-held x doors-open x keys-taken.
// Proves a real playthrough exists, not just that cells are connected.
function solvable(maze, cfg, placed) {
  const keyAt = new Map(placed.keys.map((k, i) => [k, i]));
  const doorEdge = new Map(placed.doors.map((d, i) =>
    [M.edgeKey(cfg.w, d.ax, d.ay, d.bx, d.by), i]));
  const startK = M.idx(cfg.w, placed.start.x, placed.start.y);
  const exitK = M.idx(cfg.w, placed.exit.x, placed.exit.y);
  const seen = new Set([startK + '|0|0|0']);
  const queue = [{ pos: startK, held: 0, open: 0, taken: 0 }];
  while (queue.length) {
    const s = queue.shift();
    if (s.pos === exitK) return true;
    const x = s.pos % cfg.w, y = Math.floor(s.pos / cfg.w);
    for (const n of M.neighbours(maze, x, y, null)) {
      const nk = M.idx(cfg.w, n.x, n.y);
      let { held, open, taken } = s;
      const di = doorEdge.get(M.edgeKey(cfg.w, x, y, n.x, n.y));
      if (di !== undefined && !(open & (1 << di))) {
        if (held === 0) continue;
        held--; open |= (1 << di);
      }
      const ki = keyAt.get(nk);
      if (ki !== undefined && !(taken & (1 << ki))) { taken |= (1 << ki); held++; }
      const id = nk + '|' + held + '|' + open + '|' + taken;
      if (seen.has(id)) continue;
      seen.add(id);
      queue.push({ pos: nk, held, open, taken });
    }
  }
  return false;
}

for (const cfg of DEPTHS) {
  for (let seed = 1; seed <= 40; seed++) {
    const maze = M.generateMaze(cfg.w, cfg.h, seed * 104729 + cfg.w);
    const dist = M.distanceField(maze, 0, cfg.h - 1, null);
    ok(dist.every(d => d !== Infinity),
      `connectivity ${cfg.w}x${cfg.h} seed ${seed}`);
    ok(M.findPath(maze, 0, cfg.h - 1, cfg.w - 1, 0, null) !== null,
      `exit reachable ${cfg.w}x${cfg.h} seed ${seed}`);
    const placed = placeDoorsAndKeys(maze, cfg, seed * 104729 + cfg.w);
    ok(placed.keys.length === cfg.doors, `key count seed ${seed}`);
    ok(solvable(maze, cfg, placed),
      `key-before-door solvable ${cfg.w}x${cfg.h} seed ${seed}`);
  }
}

// Determinism: same seed, byte-identical maze; different seed, different maze.
const a = JSON.stringify(M.generateMaze(23, 15, 424242).cells);
const b = JSON.stringify(M.generateMaze(23, 15, 424242).cells);
const c = JSON.stringify(M.generateMaze(23, 15, 424243).cells);
ok(a === b, 'same seed gives identical maze');
ok(a !== c, 'different seed gives different maze');

// BFS sanity: path endpoints and adjacency.
const maze = M.generateMaze(19, 13, 99);
const path = M.findPath(maze, 0, 12, 18, 0, null);
ok(path[0].x === 0 && path[0].y === 12, 'path starts at start');
ok(path[path.length - 1].x === 18 && path[path.length - 1].y === 0, 'path ends at exit');
for (let i = 1; i < path.length; i++) {
  ok(Math.abs(path[i].x - path[i - 1].x) + Math.abs(path[i].y - path[i - 1].y) === 1,
    'path steps are adjacent');
}

console.log(`All ${checks} checks passed (6 sizes x 40 seeds: connectivity, exit, key-before-door solvability, determinism).`);
