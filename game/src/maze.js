// Emberlight Maze — seeded maze generation and pathfinding.
// Pure logic with no DOM access, so Node tests can load this same file.
(function (root) {
  'use strict';

  // Small deterministic PRNG (mulberry32): same seed, same maze, everywhere.
  function makeRng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var DIRS = [
    { dx: 0, dy: -1, wall: 'n', opp: 's' },
    { dx: 1, dy: 0, wall: 'e', opp: 'w' },
    { dx: 0, dy: 1, wall: 's', opp: 'n' },
    { dx: -1, dy: 0, wall: 'w', opp: 'e' }
  ];

  function idx(w, x, y) { return y * w + x; }
  function inBounds(w, h, x, y) { return x >= 0 && y >= 0 && x < w && y < h; }

  // Recursive-backtracker maze plus a few knocked-through loops so a shade
  // can be dodged instead of every corridor being a dead end.
  function generateMaze(w, h, seed) {
    var rng = makeRng(seed);
    var cells = [];
    for (var i = 0; i < w * h; i++) {
      cells.push({ x: i % w, y: Math.floor(i / w), n: true, e: true, s: true, w: true, seen: false });
    }
    var stack = [cells[0]];
    cells[0].seen = true;
    while (stack.length) {
      var cur = stack[stack.length - 1];
      var options = [];
      for (var d = 0; d < 4; d++) {
        var nx = cur.x + DIRS[d].dx, ny = cur.y + DIRS[d].dy;
        if (inBounds(w, h, nx, ny) && !cells[idx(w, nx, ny)].seen) options.push(d);
      }
      if (!options.length) { stack.pop(); continue; }
      var dir = DIRS[options[Math.floor(rng() * options.length)]];
      var next = cells[idx(w, cur.x + dir.dx, cur.y + dir.dy)];
      cur[dir.wall] = false;
      next[dir.opp] = false;
      next.seen = true;
      stack.push(next);
    }
    // Loops: remove ~7% of remaining interior walls.
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var c = cells[idx(w, x, y)];
        if (x + 1 < w && c.e && rng() < 0.07) { c.e = false; cells[idx(w, x + 1, y)].w = false; }
        if (y + 1 < h && c.s && rng() < 0.07) { c.s = false; cells[idx(w, x, y + 1)].n = false; }
      }
    }
    for (var j = 0; j < cells.length; j++) delete cells[j].seen;
    return { w: w, h: h, cells: cells, seed: seed };
  }

  // Edge key between two adjacent cells, order-independent.
  function edgeKey(w, ax, ay, bx, by) {
    var a = idx(w, ax, ay), b = idx(w, bx, by);
    return a < b ? a + '-' + b : b + '-' + a;
  }

  // Neighbours reachable through open walls. closedEdges is a Set of edge
  // keys (locked doors) treated as walls; pass null for "doors ignored".
  function neighbours(maze, x, y, closedEdges) {
    var c = maze.cells[idx(maze.w, x, y)];
    var out = [];
    for (var d = 0; d < 4; d++) {
      if (c[DIRS[d].wall]) continue;
      var nx = x + DIRS[d].dx, ny = y + DIRS[d].dy;
      if (!inBounds(maze.w, maze.h, nx, ny)) continue;
      if (closedEdges && closedEdges.has(edgeKey(maze.w, x, y, nx, ny))) continue;
      out.push({ x: nx, y: ny });
    }
    return out;
  }

  // Breadth-first shortest path; returns array of {x,y} including both ends,
  // or null when unreachable.
  function findPath(maze, sx, sy, tx, ty, closedEdges) {
    if (sx === tx && sy === ty) return [{ x: sx, y: sy }];
    var prev = new Map();
    var queue = [{ x: sx, y: sy }];
    prev.set(idx(maze.w, sx, sy), null);
    for (var head = 0; head < queue.length; head++) {
      var cur = queue[head];
      var ns = neighbours(maze, cur.x, cur.y, closedEdges);
      for (var i = 0; i < ns.length; i++) {
        var k = idx(maze.w, ns[i].x, ns[i].y);
        if (prev.has(k)) continue;
        prev.set(k, cur);
        if (ns[i].x === tx && ns[i].y === ty) {
          var path = [ns[i]];
          var p = cur;
          while (p) { path.push(p); p = prev.get(idx(maze.w, p.x, p.y)); }
          return path.reverse();
        }
        queue.push(ns[i]);
      }
    }
    return null;
  }

  // Distance field from a source cell (Infinity where unreachable).
  function distanceField(maze, sx, sy, closedEdges) {
    var dist = new Array(maze.w * maze.h).fill(Infinity);
    dist[idx(maze.w, sx, sy)] = 0;
    var queue = [{ x: sx, y: sy }];
    for (var head = 0; head < queue.length; head++) {
      var cur = queue[head];
      var ns = neighbours(maze, cur.x, cur.y, closedEdges);
      for (var i = 0; i < ns.length; i++) {
        var k = idx(maze.w, ns[i].x, ns[i].y);
        if (dist[k] !== Infinity) continue;
        dist[k] = dist[idx(maze.w, cur.x, cur.y)] + 1;
        queue.push(ns[i]);
      }
    }
    return dist;
  }

  var api = {
    makeRng: makeRng,
    DIRS: DIRS,
    idx: idx,
    inBounds: inBounds,
    generateMaze: generateMaze,
    edgeKey: edgeKey,
    neighbours: neighbours,
    findPath: findPath,
    distanceField: distanceField
  };
  root.EMMaze = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
