// Emberlight Maze — game state, rules and input.
// Headline mechanic: a lantern whose oil drains, shrinking the lit radius
// inside a fog-of-war maze. Keys, locked doors, hunting shades, an echo
// pulse and a filling minimap all hang off that one economy.
(function () {
  'use strict';
  var M = window.EMMaze;
  var R = window.EMRender;
  var A = window.EMAudio;

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');

  var DEPTHS = [
    { w: 15, h: 11, doors: 1, shades: 2, flasks: 3, embers: 14, par: 90 },
    { w: 19, h: 13, doors: 1, shades: 3, flasks: 4, embers: 18, par: 120 },
    { w: 23, h: 15, doors: 2, shades: 4, flasks: 5, embers: 24, par: 160 },
    { w: 27, h: 17, doors: 2, shades: 5, flasks: 6, embers: 30, par: 200 },
    { w: 31, h: 19, doors: 3, shades: 6, flasks: 7, embers: 36, par: 250 }
  ];
  function depthConfig(depth) {
    if (depth <= 5) return DEPTHS[depth - 1];
    var extra = depth - 5;
    return {
      w: Math.min(41, 31 + extra * 2), h: Math.min(25, 19 + extra * 2),
      doors: 3, shades: Math.min(10, 6 + extra), flasks: 8,
      embers: 40, par: 250 + extra * 30
    };
  }

  var g = {
    mode: 'start', mapOpen: false, muted: false, shotMode: false,
    depth: 1, endless: false, maze: null,
    player: { x: 0, y: 0, px: 0, py: 0, face: 1 },
    start: { x: 0, y: 0 }, exit: { x: 0, y: 0 },
    doors: [], keys: [], flasks: [], embers: new Set(), shades: [],
    explored: new Uint8Array(0),
    oil: 100, lives: 3, score: 0, embersGot: 0, steps: 0, time: 0,
    keysHeld: 0, invuln: 0, darkTimer: 0, moving: false,
    pulse: { t: 0, cooldown: 0 },
    message: 'Light the lantern and find the glowing exit gate.',
    objective: 'Reach the exit gate. Keys open the locked doors on the way.',
    mouse: { x: 0, y: 0, inside: false },
    animTime: 0, summary: null, seedBase: 20261212
  };

  var held = {};
  var stepTimer = 0;
  var shadeTimer = 0;
  var walkPath = [];
  var walkTimer = 0;

  function closedDoorEdges() {
    var set = new Set();
    g.doors.forEach(function (d) {
      if (!d.open) set.add(M.edgeKey(g.maze.w, d.ax, d.ay, d.bx, d.by));
    });
    return set;
  }
  function doorOnEdge(ax, ay, bx, by) {
    for (var i = 0; i < g.doors.length; i++) {
      var d = g.doors[i];
      if ((d.ax === ax && d.ay === ay && d.bx === bx && d.by === by) ||
          (d.ax === bx && d.ay === by && d.bx === ax && d.by === ay)) return d;
    }
    return null;
  }

  // Build one depth: maze, doors on the solution route, each key reachable
  // before its door, then flasks, embers and shades scattered by distance.
  function setupDepth(depth, seed) {
    var cfg = depthConfig(depth);
    var maze = M.generateMaze(cfg.w, cfg.h, seed);
    var rng = M.makeRng(seed * 7919 + 13);
    g.maze = maze;
    g.depth = depth;
    g.start = { x: 0, y: cfg.h - 1 };
    g.exit = { x: cfg.w - 1, y: 0 };
    var solution = M.findPath(maze, g.start.x, g.start.y, g.exit.x, g.exit.y, null);

    // Locked doors sit on the solution route so they cannot be walked around
    // for free (loops may still offer a longer way — that is fair play).
    g.doors = [];
    var usedEdges = new Set();
    for (var i = 0; i < cfg.doors; i++) {
      var frac = (i + 1) / (cfg.doors + 1);
      var at = Math.max(2, Math.min(solution.length - 3, Math.floor(solution.length * frac)));
      while (at < solution.length - 2 &&
             usedEdges.has(M.edgeKey(cfg.w, solution[at].x, solution[at].y, solution[at + 1].x, solution[at + 1].y))) at++;
      var a = solution[at], b = solution[at + 1];
      usedEdges.add(M.edgeKey(cfg.w, a.x, a.y, b.x, b.y));
      g.doors.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, open: false });
    }

    var occupied = new Set([M.idx(cfg.w, g.start.x, g.start.y), M.idx(cfg.w, g.exit.x, g.exit.y)]);
    var onSolution = new Set(solution.map(function (p) { return M.idx(cfg.w, p.x, p.y); }));

    // Key i must be reachable with doors i..end still locked (earlier doors
    // may be open). Prefer a branch off the solution route, a fair walk away.
    g.keys = [];
    for (var ki = 0; ki < g.doors.length; ki++) {
      var closed = new Set();
      for (var dj = ki; dj < g.doors.length; dj++) {
        closed.add(M.edgeKey(cfg.w, g.doors[dj].ax, g.doors[dj].ay, g.doors[dj].bx, g.doors[dj].by));
      }
      var dist = M.distanceField(maze, g.start.x, g.start.y, closed);
      var candidates = [];
      for (var c = 0; c < cfg.w * cfg.h; c++) {
        if (occupied.has(c) || dist[c] === Infinity || dist[c] < 4) continue;
        candidates.push({ k: c, score: dist[c] + (onSolution.has(c) ? 0 : 14) + rng() * 8 });
      }
      candidates.sort(function (p, q) { return q.score - p.score; });
      var pick = candidates[Math.floor(rng() * Math.min(6, candidates.length))];
      occupied.add(pick.k);
      g.keys.push({ x: pick.k % cfg.w, y: Math.floor(pick.k / cfg.w), taken: false });
    }

    var distAll = M.distanceField(maze, g.start.x, g.start.y, null);
    function scatter(count, minDist) {
      var spots = [];
      for (var c2 = 0; c2 < cfg.w * cfg.h; c2++) {
        if (occupied.has(c2) || distAll[c2] < minDist) continue;
        spots.push(c2);
      }
      var chosen = [];
      for (var n = 0; n < count && spots.length; n++) {
        var at2 = Math.floor(rng() * spots.length);
        chosen.push(spots.splice(at2, 1)[0]);
        occupied.add(chosen[chosen.length - 1]);
      }
      return chosen;
    }
    g.flasks = scatter(cfg.flasks, 5).map(function (k) {
      return { x: k % cfg.w, y: Math.floor(k / cfg.w) };
    });
    g.embers = new Set(scatter(cfg.embers, 2));

    g.shades = scatter(cfg.shades, 11).map(function (k, si) {
      return {
        x: k % cfg.w, y: Math.floor(k / cfg.w),
        px: k % cfg.w, py: Math.floor(k / cfg.w),
        phase: si * 1.7, hunting: false
      };
    });

    g.player = { x: g.start.x, y: g.start.y, px: g.start.x, py: g.start.y, face: 1 };
    g.explored = new Uint8Array(cfg.w * cfg.h);
    g.keysHeld = 0;
    g.invuln = 0;
    g.darkTimer = 0;
    g.pulse = { t: 0, cooldown: 0 };
    walkPath = [];
    g.objective = 'Depth ' + depth + ': reach the glowing exit gate' +
      (cfg.doors > 1 ? ' through ' + cfg.doors + ' locked doors.' : ' through the locked door.');
    reveal(R.lanternRadius(g));
    return solution;
  }

  function reveal(radius) {
    var r = Math.ceil(radius);
    for (var y = g.player.y - r; y <= g.player.y + r; y++) {
      for (var x = g.player.x - r; x <= g.player.x + r; x++) {
        if (!M.inBounds(g.maze.w, g.maze.h, x, y)) continue;
        var dx = x - g.player.x, dy = y - g.player.y;
        if (dx * dx + dy * dy <= radius * radius) {
          g.explored[M.idx(g.maze.w, x, y)] = 1;
        }
      }
    }
  }
  function revealAt(cx, cy, radius) {
    var r = Math.ceil(radius);
    for (var y = cy - r; y <= cy + r; y++) {
      for (var x = cx - r; x <= cx + r; x++) {
        if (!M.inBounds(g.maze.w, g.maze.h, x, y)) continue;
        var dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy <= radius * radius) g.explored[M.idx(g.maze.w, x, y)] = 1;
      }
    }
  }

  function newRun() {
    g.score = 0; g.embersGot = 0; g.steps = 0; g.time = 0;
    g.lives = 3; g.oil = 100; g.endless = false;
    g.seedBase = (Date.now() % 100000000) + 7;
    setupDepth(1, g.seedBase + 1);
    g.message = 'The lantern is lit. Oil is already draining — keep moving.';
    g.mode = 'playing';
  }

  function tryStep(dx, dy) {
    var nx = g.player.x + dx, ny = g.player.y + dy;
    if (!M.inBounds(g.maze.w, g.maze.h, nx, ny)) return false;
    var cell = g.maze.cells[M.idx(g.maze.w, g.player.x, g.player.y)];
    var wall = dx === 1 ? cell.e : dx === -1 ? cell.w : dy === 1 ? cell.s : cell.n;
    if (wall) return false;
    var door = doorOnEdge(g.player.x, g.player.y, nx, ny);
    if (door && !door.open) {
      if (g.keysHeld > 0) {
        door.open = true;
        g.keysHeld--;
        g.score += 150;
        g.message = 'The brass key turns. Door open (+150).';
        A.play('door');
      } else {
        g.message = 'Locked. A brass key lies somewhere before this door.';
        A.play('locked');
        return false;
      }
    }
    g.player.x = nx; g.player.y = ny;
    if (dx !== 0) g.player.face = dx;
    g.steps++;
    g.moving = true;
    A.play('step');
    reveal(R.lanternRadius(g));
    onEnterCell();
    return true;
  }

  function onEnterCell() {
    var k = M.idx(g.maze.w, g.player.x, g.player.y);
    if (g.embers.has(k)) {
      g.embers.delete(k);
      g.embersGot++;
      g.score += 25;
      g.message = 'Ember gathered (+25). It warms the lantern a little.';
      g.oil = Math.min(100, g.oil + 1.5);
      A.play('ember');
    }
    for (var i = 0; i < g.flasks.length; i++) {
      if (g.flasks[i].x === g.player.x && g.flasks[i].y === g.player.y) {
        g.flasks.splice(i, 1);
        g.oil = Math.min(100, g.oil + 38);
        g.message = 'Oil flask! Lantern refilled (+38 oil).';
        A.play('oil');
        break;
      }
    }
    g.keys.forEach(function (key) {
      if (!key.taken && key.x === g.player.x && key.y === g.player.y) {
        key.taken = true;
        g.keysHeld++;
        g.score += 100;
        g.message = 'Brass key found (+100). Now the locked door.';
        A.play('key');
      }
    });
    if (g.player.x === g.exit.x && g.player.y === g.exit.y) depthCleared();
  }

  function depthCleared() {
    var cfg = depthConfig(g.depth);
    var timeBonus = Math.max(0, Math.round(cfg.par - g.depthTime)) * 5;
    var oilBonus = Math.round(g.oil) * 2;
    g.score += 500 + timeBonus + oilBonus;
    g.summary = {
      depth: g.depth, time: g.time, steps: g.steps, embers: g.embersGot,
      timeBonus: timeBonus, oilBonus: oilBonus, oil: g.oil
    };
    A.play('clear');
    g.mode = (g.depth === 5 && !g.endless) ? 'victory' : 'cleared';
  }

  function hurt(cause) {
    g.lives--;
    A.play('hurt');
    if (g.lives <= 0) {
      g.summary = {
        depth: g.depth, time: g.time, steps: g.steps, embers: g.embersGot,
        timeBonus: 0, oilBonus: 0, oil: g.oil
      };
      g.mode = 'gameover';
      A.play('over');
      return;
    }
    g.invuln = 2.5;
    g.player.x = g.start.x; g.player.y = g.start.y;
    g.player.px = g.start.x; g.player.py = g.start.y;
    walkPath = [];
    g.oil = Math.max(g.oil, 35);
    g.message = cause + ' You wake at the depth entrance, lantern relit.';
    reveal(R.lanternRadius(g));
  }

  function pulse() {
    if (g.mode !== 'playing' || g.pulse.cooldown > 0) return;
    if (g.oil < 8) {
      g.message = 'Not enough oil for an echo pulse (needs 8).';
      A.play('locked');
      return;
    }
    g.oil -= 8;
    g.pulse.t = 1;
    g.pulse.cooldown = 3;
    revealAt(g.player.x, g.player.y, 7.5);
    g.message = 'Echo pulse: the ring of sound maps the halls around you.';
    A.play('pulse');
  }

  function moveShades() {
    var closed = closedDoorEdges();
    g.shades.forEach(function (s) {
      var path = M.findPath(g.maze, s.x, s.y, g.player.x, g.player.y, closed);
      var dist = path ? path.length - 1 : Infinity;
      s.hunting = dist <= 7;
      if (s.hunting && path && path.length > 1) {
        s.x = path[1].x; s.y = path[1].y;
      } else {
        var ns = M.neighbours(g.maze, s.x, s.y, closed);
        if (ns.length) {
          var pick = ns[Math.floor(Math.random() * ns.length)];
          s.x = pick.x; s.y = pick.y;
        }
      }
      if (s.x === g.player.x && s.y === g.player.y && g.invuln <= 0 && g.mode === 'playing') {
        hurt('A shade found you in the dark (−1 life).');
      }
    });
  }

  g.depthTime = 0;
  function update(dt) {
    g.animTime += dt;
    if (g.mode !== 'playing') return;
    g.time += dt;
    g.depthTime += dt;
    g.invuln = Math.max(0, g.invuln - dt);
    g.pulse.cooldown = Math.max(0, g.pulse.cooldown - dt);
    if (g.pulse.t > 0) g.pulse.t = Math.max(0, g.pulse.t - dt * 0.9);

    // Oil economy: constant drain, faster deeper down.
    g.oil = Math.max(0, g.oil - dt * (0.85 + g.depth * 0.13));
    if (g.oil < 22 && g.oil > 0 && !g.lowOilWarned) {
      g.lowOilWarned = true;
      g.message = 'The lantern is guttering — find an oil flask soon.';
      A.play('shadeNear');
    }
    if (g.oil > 40) g.lowOilWarned = false;
    if (g.oil <= 0) {
      g.darkTimer += dt;
      if (g.darkTimer >= 8) {
        g.darkTimer = 0;
        hurt('The dry lantern let the dark bite (−1 life).');
        if (g.mode !== 'playing') return;
      }
    } else g.darkTimer = 0;
    reveal(R.lanternRadius(g));

    // Keyboard movement with a steady step cadence.
    stepTimer -= dt;
    var dx = (held.right ? 1 : 0) - (held.left ? 1 : 0);
    var dy = (held.down ? 1 : 0) - (held.up ? 1 : 0);
    if ((dx || dy) && stepTimer <= 0) {
      walkPath = [];
      if (dx && dy) { if (!tryStep(dx, 0)) tryStep(0, dy); }
      else tryStep(dx, dy);
      stepTimer = 0.135;
    }
    // Click-to-walk path following.
    walkTimer -= dt;
    if (walkPath.length && walkTimer <= 0) {
      var next = walkPath[0];
      if (tryStep(next.x - g.player.x, next.y - g.player.y)) walkPath.shift();
      else walkPath = [];
      walkTimer = 0.135;
    }
    g.moving = !!(dx || dy || walkPath.length);

    shadeTimer -= dt;
    if (shadeTimer <= 0) {
      moveShades();
      shadeTimer = Math.max(0.3, 0.5 - g.depth * 0.03);
    }

    // Smooth visual position toward the logical cell.
    var ease = Math.min(1, dt * 11);
    g.player.px += (g.player.x - g.player.px) * ease;
    g.player.py += (g.player.y - g.player.py) * ease;
    g.shades.forEach(function (s) {
      s.px += (s.x - s.px) * Math.min(1, dt * 6);
      s.py += (s.y - s.py) * Math.min(1, dt * 6);
    });
  }

  function descend() {
    var nextDepth = g.depth + 1;
    if (g.mode === 'victory') g.endless = true;
    g.oil = Math.min(100, g.oil + 30);
    g.depthTime = 0;
    setupDepth(nextDepth, g.seedBase + nextDepth * 131);
    g.message = 'Depth ' + nextDepth + '. The dark is thicker here.';
    g.mode = 'playing';
  }

  var KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down'
  };
  document.addEventListener('keydown', function (e) {
    A.unlock();
    if (KEYMAP[e.code]) { held[KEYMAP[e.code]] = true; e.preventDefault(); }
    if (e.code === 'Space') { pulse(); e.preventDefault(); }
    if (e.code === 'Tab' || e.code === 'KeyM') { g.mapOpen = !g.mapOpen; e.preventDefault(); }
    if (e.code === 'KeyP') {
      if (g.mode === 'playing') g.mode = 'paused';
      else if (g.mode === 'paused') g.mode = 'playing';
    }
    if (e.code === 'KeyH') {
      if (g.mode === 'help') g.mode = g.helpReturn || 'playing';
      else if (g.mode === 'playing' || g.mode === 'start' || g.mode === 'paused') {
        g.helpReturn = g.mode === 'start' ? 'start' : 'playing';
        g.mode = 'help';
      }
    }
    if (e.code === 'KeyN') { g.muted = A.toggleMute(); }
    if (e.code === 'KeyR' && g.mode !== 'start') newRun();
    if (e.code === 'Enter') {
      if (g.mode === 'start' || g.mode === 'gameover') newRun();
      else if (g.mode === 'cleared' || g.mode === 'victory') descend();
      else if (g.mode === 'help') g.mode = g.helpReturn || 'playing';
    }
  });
  document.addEventListener('keyup', function (e) {
    if (KEYMAP[e.code]) held[KEYMAP[e.code]] = false;
  });

  function canvasPos(e) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height)
    };
  }
  canvas.addEventListener('mousemove', function (e) {
    var p = canvasPos(e);
    g.mouse.x = p.x; g.mouse.y = p.y; g.mouse.inside = true;
  });
  canvas.addEventListener('mouseleave', function () { g.mouse.inside = false; });
  canvas.addEventListener('click', function (e) {
    A.unlock();
    if (g.mode === 'start' || g.mode === 'gameover') { newRun(); return; }
    if (g.mode === 'cleared' || g.mode === 'victory') { descend(); return; }
    if (g.mode !== 'playing') return;
    var p = canvasPos(e);
    var cell = R.screenToCell(g, p.x, p.y);
    if (!M.inBounds(g.maze.w, g.maze.h, cell.x, cell.y)) return;
    if (!g.explored[M.idx(g.maze.w, cell.x, cell.y)]) {
      g.message = 'That hall is still fog. Walk or pulse to reveal it first.';
      return;
    }
    var path = M.findPath(g.maze, g.player.x, g.player.y, cell.x, cell.y, closedDoorEdges());
    if (!path) path = M.findPath(g.maze, g.player.x, g.player.y, cell.x, cell.y, null);
    if (path && path.length > 1) {
      walkPath = path.slice(1);
      g.message = 'Following the remembered halls…';
      A.play('click');
    }
  });

  // ---- Deterministic screenshot staging (?shot=1..4) -----------------------
  // Real gameplay states rendered by this same code: seeded maze, explored
  // fog, HUD values. No compositing — the screenshots are plain renders.
  function stageShot(n) {
    g.shotMode = true;
    g.animTime = 2.4;
    g.mouse = { x: 640, y: 300, inside: true };
    if (n === 1) {
      var sol = setupDepth(2, 138);
      g.oil = 68; g.time = 74; g.depthTime = 74; g.steps = 132;
      g.embersGot = 9; g.score = 1240; g.lives = 3; g.keysHeld = 1;
      // Stand two cells before the locked door on the solution route.
      var door = g.doors[0];
      var doorAt = sol.findIndex(function (p) { return p.x === door.ax && p.y === door.ay; });
      var at = sol[Math.max(0, doorAt - 2)];
      placePlayer(at);
      exploreAlong(sol, doorAt);
      // A flask and embers near the lantern so the economy reads at a glance.
      addNear('flask', 2);
      g.message = 'A locked door ahead — and a brass key in your pocket.';
      g.mode = 'playing';
    } else if (n === 2) {
      var sol2 = setupDepth(3, 777001);
      g.oil = 54; g.time = 141; g.depthTime = 141; g.steps = 286;
      g.embersGot = 15; g.score = 2680; g.lives = 3; g.keysHeld = 1;
      var mid = sol2[Math.floor(sol2.length * 0.52)];
      placePlayer(mid);
      exploreAlong(sol2, Math.floor(sol2.length * 0.72));
      revealAt(g.player.x, g.player.y, 7.5);
      g.pulse.t = 0.55;
      g.mapOpen = true;
      g.message = 'Echo pulse: sound maps the halls the lantern cannot reach.';
      g.mode = 'playing';
    } else if (n === 3) {
      var sol3 = setupDepth(4, 991199);
      g.oil = 37; g.time = 233; g.depthTime = 233; g.steps = 471;
      g.embersGot = 22; g.score = 4315; g.lives = 2; g.keysHeld = 0;
      var door3 = g.doors[1] || g.doors[0];
      var at3 = sol3.findIndex(function (p) { return p.x === door3.ax && p.y === door3.ay; });
      placePlayer(sol3[Math.max(0, at3 - 3)]);
      exploreAlong(sol3, at3);
      // Shades closing in, flasks and embers in the lit ring.
      var near = M.distanceField(g.maze, g.player.x, g.player.y, closedDoorEdges());
      var spots = [];
      for (var c = 0; c < g.maze.w * g.maze.h; c++) {
        if (near[c] >= 3 && near[c] <= 4) spots.push(c);
      }
      g.shades = spots.slice(0, 3).map(function (k, i) {
        return { x: k % g.maze.w, y: Math.floor(k / g.maze.w), px: k % g.maze.w, py: Math.floor(k / g.maze.w), phase: i * 1.9, hunting: true };
      });
      addNear('flask', 2);
      addNear('ember', 1);
      addNear('ember', 3);
      g.message = 'Oil low, shades hunting, door locked. The flask is close…';
      g.mode = 'playing';
    } else {
      var sol4 = setupDepth(3, 515151);
      g.oil = 61; g.time = 128; g.depthTime = 128; g.steps = 244;
      g.embersGot = 17; g.lives = 3; g.keysHeld = 0;
      placePlayer(g.exit);
      exploreAlong(sol4, sol4.length - 1);
      g.summary = {
        depth: 3, time: 128, steps: 244, embers: 17,
        timeBonus: 160, oilBonus: 122, oil: 61
      };
      g.score = 2680 + 500 + 160 + 122;
      g.message = 'Depth cleared.';
      g.mode = 'cleared';
    }
    R.draw(ctx, g);
  }
  function placePlayer(p) {
    g.player.x = p.x; g.player.y = p.y; g.player.px = p.x; g.player.py = p.y;
    reveal(R.lanternRadius(g));
  }
  function exploreAlong(path, upto) {
    for (var i = 0; i <= Math.min(upto, path.length - 1); i++) {
      revealAt(path[i].x, path[i].y, 2.6);
    }
    reveal(R.lanternRadius(g));
  }
  function addNear(kind, dist) {
    var field = M.distanceField(g.maze, g.player.x, g.player.y, null);
    for (var c = 0; c < g.maze.w * g.maze.h; c++) {
      if (field[c] !== dist) continue;
      var x = c % g.maze.w, y = Math.floor(c / g.maze.w);
      if (kind === 'flask') g.flasks.push({ x: x, y: y });
      else g.embers.add(c);
      g.explored[c] = 1;
      return;
    }
  }

  // Boot: a lit depth behind the start panel, or a staged screenshot state.
  var shot = new URLSearchParams(window.location.search).get('shot');
  if (shot) {
    document.body.classList.add('shot');
    stageShot(parseInt(shot, 10) || 1);
  } else {
    setupDepth(1, 20261212);
    g.mode = 'start';
    var last = performance.now();
    var frame = function (now) {
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      update(dt);
      R.draw(ctx, g);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
})();
