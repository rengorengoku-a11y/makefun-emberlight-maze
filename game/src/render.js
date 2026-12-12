// Emberlight Maze — canvas renderer: lantern light, fog of war, HUD, minimap.
// All drawing is procedural (shapes and gradients); there are no image assets.
(function (root) {
  'use strict';
  var M = root.EMMaze;
  var W = 1280, H = 720;
  var VIEW = { x: 16, y: 78, w: 896, h: 626 };
  var SIDE = { x: 928, y: 78, w: 336, h: 626 };
  var TILE = 52;

  function hash2(x, y) {
    var n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  // Camera centres the player, clamped so the maze edge does not drift far.
  function camera(g) {
    var mazeW = g.maze.w * TILE, mazeH = g.maze.h * TILE;
    var cx = (g.player.px + 0.5) * TILE - VIEW.w / 2;
    var cy = (g.player.py + 0.5) * TILE - VIEW.h / 2;
    cx = mazeW <= VIEW.w ? (mazeW - VIEW.w) / 2 : clamp(cx, -TILE, mazeW - VIEW.w + TILE);
    cy = mazeH <= VIEW.h ? (mazeH - VIEW.h) / 2 : clamp(cy, -TILE, mazeH - VIEW.h + TILE);
    return { x: cx, y: cy };
  }
  function cellToScreen(g, cam, x, y) {
    return { x: VIEW.x + x * TILE - cam.x, y: VIEW.y + y * TILE - cam.y };
  }
  function screenToCell(g, sx, sy) {
    var cam = camera(g);
    return {
      x: Math.floor((sx - VIEW.x + cam.x) / TILE),
      y: Math.floor((sy - VIEW.y + cam.y) / TILE)
    };
  }

  function lanternRadius(g) {
    // Oil economy made visible: a full lantern reaches far, a dry one barely
    // past the player's own boots.
    return 1.7 + (clamp(g.oil, 0, 100) / 100) * 3.9;
  }

  function brightness(g, x, y) {
    var dx = x + 0.5 - (g.player.px + 0.5);
    var dy = y + 0.5 - (g.player.py + 0.5);
    var d = Math.sqrt(dx * dx + dy * dy);
    var r = lanternRadius(g) * (1 + Math.sin(g.animTime * 7.3) * 0.02 + Math.sin(g.animTime * 13.7) * 0.012);
    var lit = clamp(1.15 - d / r, 0, 1);
    lit = lit * lit * (3 - 2 * lit);
    if (g.pulse.t > 0) {
      var pd = Math.abs(d - (1 - g.pulse.t) * 8);
      lit = Math.max(lit, clamp(1 - pd / 1.6, 0, 1) * 0.55 * g.pulse.t);
    }
    var explored = g.explored[M.idx(g.maze.w, x, y)] ? 0.17 : 0;
    // The exit gate glows through the dark once its cell has been seen.
    if (x === g.exit.x && y === g.exit.y && explored) lit = Math.max(lit, 0.5);
    return Math.max(lit, explored);
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawMaze(ctx, g, cam) {
    var maze = g.maze;
    ctx.save();
    roundRect(ctx, VIEW.x, VIEW.y, VIEW.w, VIEW.h, 14);
    ctx.clip();
    ctx.fillStyle = '#05060a';
    ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);

    var x0 = Math.max(0, Math.floor(cam.x / TILE) - 1);
    var y0 = Math.max(0, Math.floor(cam.y / TILE) - 1);
    var x1 = Math.min(maze.w - 1, x0 + Math.ceil(VIEW.w / TILE) + 2);
    var y1 = Math.min(maze.h - 1, y0 + Math.ceil(VIEW.h / TILE) + 2);
    var x, y, b, p;

    // Floor: warm stone tiles whose brightness is the fog of war itself.
    for (y = y0; y <= y1; y++) {
      for (x = x0; x <= x1; x++) {
        b = brightness(g, x, y);
        if (b <= 0.01) continue;
        p = cellToScreen(g, cam, x, y);
        var v = hash2(x, y);
        var warm = Math.round(38 + v * 14 + b * 66);
        ctx.fillStyle = 'rgb(' + warm + ',' + Math.round(warm * 0.78) + ',' + Math.round(warm * 0.52) + ')';
        ctx.fillRect(p.x, p.y, TILE, TILE);
        ctx.fillStyle = 'rgba(0,0,0,' + (0.22 * b) + ')';
        ctx.fillRect(p.x, p.y + TILE - 3, TILE, 3);
        if (v > 0.72) {
          ctx.fillStyle = 'rgba(255,214,150,' + (0.10 * b) + ')';
          ctx.beginPath();
          ctx.arc(p.x + 10 + v * 24, p.y + 12 + hash2(y, x) * 22, 2.2, 0, 6.283);
          ctx.fill();
        }
      }
    }

    // Items under the light.
    g.embers.forEach(function (k) {
      var ex = k % maze.w, ey = Math.floor(k / maze.w);
      if (ex < x0 || ex > x1 || ey < y0 || ey > y1) return;
      b = brightness(g, ex, ey);
      if (b < 0.05) return;
      p = cellToScreen(g, cam, ex, ey);
      var cx = p.x + TILE / 2, cy = p.y + TILE / 2 + Math.sin(g.animTime * 3 + ex) * 2;
      var glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, 17);
      glow.addColorStop(0, 'rgba(255,190,80,' + 0.75 * b + ')');
      glow.addColorStop(1, 'rgba(255,120,30,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(cx - 17, cy - 17, 34, 34);
      ctx.fillStyle = 'rgba(255,214,120,' + b + ')';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 7); ctx.lineTo(cx + 5, cy); ctx.lineTo(cx, cy + 7); ctx.lineTo(cx - 5, cy);
      ctx.closePath(); ctx.fill();
    });
    g.flasks.forEach(function (f) { drawFlask(ctx, g, cam, f.x, f.y); });
    g.keys.forEach(function (k) { if (!k.taken) drawKey(ctx, g, cam, k.x, k.y); });
    drawExit(ctx, g, cam);
    g.doors.forEach(function (d) { if (!d.open) drawDoor(ctx, g, cam, d); });

    // Walls: thick stone edges, lit by the same lantern falloff.
    ctx.lineCap = 'round';
    for (y = y0; y <= y1; y++) {
      for (x = x0; x <= x1; x++) {
        var c = maze.cells[M.idx(maze.w, x, y)];
        p = cellToScreen(g, cam, x, y);
        drawWall(ctx, g, x, y, p.x, p.y, p.x + TILE, p.y, c.n);
        drawWall(ctx, g, x, y, p.x, p.y + TILE, p.x + TILE, p.y + TILE, c.s);
        drawWall(ctx, g, x, y, p.x, p.y, p.x, p.y + TILE, c.w);
        drawWall(ctx, g, x, y, p.x + TILE, p.y, p.x + TILE, p.y + TILE, c.e);
      }
    }

    g.shades.forEach(function (s) { drawShade(ctx, g, cam, s); });
    drawPlayer(ctx, g, cam);

    // Lantern glow: warm centre, darkness swallowing the edges. The mouse
    // leans the light a little toward where the player is looking.
    var pp = cellToScreen(g, cam, g.player.px, g.player.py);
    var lx = pp.x + TILE / 2, ly = pp.y + TILE / 2;
    if (g.mouse.inside) {
      lx += clamp((g.mouse.x - lx) * 0.06, -26, 26);
      ly += clamp((g.mouse.y - ly) * 0.06, -26, 26);
    }
    var rPx = lanternRadius(g) * TILE * 1.25;
    var warmGlow = ctx.createRadialGradient(lx, ly, 8, lx, ly, rPx);
    warmGlow.addColorStop(0, 'rgba(255,196,96,0.30)');
    warmGlow.addColorStop(0.55, 'rgba(255,150,60,0.10)');
    warmGlow.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = warmGlow;
    ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
    var dark = ctx.createRadialGradient(lx, ly, rPx * 0.35, lx, ly, rPx * 1.15);
    dark.addColorStop(0, 'rgba(2,3,8,0)');
    dark.addColorStop(1, 'rgba(2,3,8,0.88)');
    ctx.fillStyle = dark;
    ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);

    if (g.pulse.t > 0) {
      ctx.strokeStyle = 'rgba(140,230,255,' + (0.75 * g.pulse.t) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(lx, ly, (1 - g.pulse.t) * 8 * TILE, 0, 6.283);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(140,230,255,' + (0.35 * g.pulse.t) + ')';
      ctx.beginPath();
      ctx.arc(lx, ly, Math.max(4, (1 - g.pulse.t) * 8 * TILE - 22), 0, 6.283);
      ctx.stroke();
    }
    if (g.invuln > 0 && Math.floor(g.animTime * 10) % 2 === 0) {
      ctx.fillStyle = 'rgba(255,60,60,0.10)';
      ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,190,110,0.35)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, VIEW.x, VIEW.y, VIEW.w, VIEW.h, 14);
    ctx.stroke();
  }

  function drawWall(ctx, g, x, y, ax, ay, bx, by, present) {
    if (!present) return;
    // A wall is as visible as the brighter of the two cells it separates.
    var b = brightness(g, x, y);
    var nx = x + Math.sign(bx - ax) * 0 + (ax === bx ? (ax === VIEW.x ? 0 : 0) : 0);
    void nx;
    if (b <= 0.02) {
      // Still check the neighbour across a horizontal/vertical edge.
      var ox = ax === bx ? (x > 0 ? x - 1 : x) : x;
      var oy = ay === by ? (y > 0 ? y - 1 : y) : y;
      b = Math.max(b, brightness(g, clamp(ox, 0, g.maze.w - 1), clamp(oy, 0, g.maze.h - 1)));
      if (b <= 0.02) return;
    }
    ctx.strokeStyle = 'rgba(16,12,20,' + Math.min(1, b + 0.25) + ')';
    ctx.lineWidth = 11;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    var tone = Math.round(70 + b * 95);
    ctx.strokeStyle = 'rgb(' + tone + ',' + Math.round(tone * 0.72) + ',' + Math.round(tone * 0.55) + ')';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,205,140,' + (0.35 * b) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(ax, ay - 2); ctx.lineTo(bx, by - 2); ctx.stroke();
  }

  function drawFlask(ctx, g, cam, x, y) {
    var b = brightness(g, x, y);
    if (b < 0.05) return;
    var p = cellToScreen(g, cam, x, y);
    var cx = p.x + TILE / 2, cy = p.y + TILE / 2;
    var glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, 20);
    glow.addColorStop(0, 'rgba(255,170,60,' + 0.55 * b + ')');
    glow.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - 20, cy - 20, 40, 40);
    ctx.fillStyle = 'rgba(255,176,66,' + b + ')';
    roundRect(ctx, cx - 7, cy - 4, 14, 16, 5); ctx.fill();
    ctx.fillStyle = 'rgba(255,226,160,' + b + ')';
    ctx.fillRect(cx - 3, cy - 11, 6, 8);
    ctx.fillStyle = 'rgba(120,60,10,' + b + ')';
    ctx.fillRect(cx - 4, cy - 13, 8, 4);
    ctx.fillStyle = 'rgba(255,255,255,' + 0.65 * b + ')';
    ctx.fillRect(cx - 4, cy - 1, 3, 9);
  }

  function drawKey(ctx, g, cam, x, y) {
    var b = brightness(g, x, y);
    if (b < 0.05) return;
    var p = cellToScreen(g, cam, x, y);
    var cx = p.x + TILE / 2, cy = p.y + TILE / 2 + Math.sin(g.animTime * 2.6 + x * 2) * 2;
    var glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, 22);
    glow.addColorStop(0, 'rgba(255,220,110,' + 0.7 * b + ')');
    glow.addColorStop(1, 'rgba(255,200,60,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - 22, cy - 22, 44, 44);
    ctx.strokeStyle = 'rgba(255,214,92,' + b + ')';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(cx - 7, cy - 3, 6, 0, 6.283); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 2, cy + 1); ctx.lineTo(cx + 12, cy + 11); ctx.stroke();
    ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(cx + 7, cy + 6); ctx.lineTo(cx + 11, cy + 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + 12, cy + 11); ctx.lineTo(cx + 16, cy + 7); ctx.stroke();
  }

  function drawDoor(ctx, g, cam, d) {
    var b = Math.max(brightness(g, d.ax, d.ay), brightness(g, d.bx, d.by));
    if (b < 0.04) return;
    var pa = cellToScreen(g, cam, d.ax, d.ay);
    var pb = cellToScreen(g, cam, d.bx, d.by);
    var mx = (pa.x + pb.x) / 2 + TILE / 2, my = (pa.y + pb.y) / 2 + TILE / 2;
    var vertical = d.ax !== d.bx; // door slab runs along the shared edge
    ctx.save();
    ctx.translate(mx, my);
    if (!vertical) ctx.rotate(Math.PI / 2);
    ctx.fillStyle = 'rgba(96,58,30,' + Math.min(1, b + 0.15) + ')';
    roundRect(ctx, -6, -TILE / 2 + 2, 12, TILE - 4, 3); ctx.fill();
    ctx.fillStyle = 'rgba(70,40,20,' + Math.min(1, b + 0.15) + ')';
    ctx.fillRect(-6, -14, 12, 4);
    ctx.fillRect(-6, 10, 12, 4);
    ctx.strokeStyle = 'rgba(255,214,92,' + b + ')';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(0, -3, 5, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = 'rgba(255,214,92,' + b + ')';
    roundRect(ctx, -6, -3, 12, 11, 2); ctx.fill();
    ctx.fillStyle = 'rgba(60,40,8,' + b + ')';
    ctx.beginPath(); ctx.arc(0, 2, 2.4, 0, 6.283); ctx.fill();
    ctx.restore();
  }

  function drawExit(ctx, g, cam) {
    var b = brightness(g, g.exit.x, g.exit.y);
    if (b < 0.04) return;
    var p = cellToScreen(g, cam, g.exit.x, g.exit.y);
    var cx = p.x + TILE / 2, cy = p.y + TILE / 2;
    var pulse = 0.75 + Math.sin(g.animTime * 3.2) * 0.25;
    var glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 34);
    glow.addColorStop(0, 'rgba(110,255,210,' + 0.75 * b * pulse + ')');
    glow.addColorStop(1, 'rgba(60,220,190,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - 34, cy - 34, 68, 68);
    ctx.strokeStyle = 'rgba(150,255,225,' + b + ')';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 13, cy + 16);
    ctx.lineTo(cx - 13, cy - 4);
    ctx.arc(cx, cy - 4, 13, Math.PI, 0);
    ctx.lineTo(cx + 13, cy + 16);
    ctx.stroke();
    ctx.fillStyle = 'rgba(190,255,238,' + 0.85 * b * pulse + ')';
    ctx.beginPath();
    ctx.moveTo(cx - 9, cy + 16);
    ctx.lineTo(cx - 9, cy - 4);
    ctx.arc(cx, cy - 4, 9, Math.PI, 0);
    ctx.lineTo(cx + 9, cy + 16);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(6,60,50,' + b + ')';
    ctx.font = 'bold 11px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('EXIT', cx, cy + 8);
  }

  function drawShade(ctx, g, cam, s) {
    var b = brightness(g, s.x, s.y);
    var explored = g.explored[M.idx(g.maze.w, s.x, s.y)];
    if (b < 0.04 && !explored) return;
    var p = cellToScreen(g, cam, s.px, s.py);
    var cx = p.x + TILE / 2, cy = p.y + TILE / 2 + Math.sin(g.animTime * 4 + s.phase) * 3;
    var alpha = clamp(0.25 + b, 0, 1);
    var glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 26);
    glow.addColorStop(0, 'rgba(120,70,220,' + 0.4 * alpha + ')');
    glow.addColorStop(1, 'rgba(90,40,180,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - 26, cy - 26, 52, 52);
    ctx.fillStyle = 'rgba(18,12,34,' + alpha + ')';
    ctx.beginPath();
    ctx.arc(cx, cy - 4, 13, Math.PI, 0);
    ctx.lineTo(cx + 13, cy + 14);
    for (var i = 0; i < 4; i++) {
      ctx.lineTo(cx + 13 - (i * 2 + 1) * 3.25, cy + 8 + Math.sin(g.animTime * 6 + i + s.phase) * 2);
      ctx.lineTo(cx + 13 - (i * 2 + 2) * 3.25, cy + 14);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(170,120,255,' + 0.8 * alpha + ')';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    var hunting = s.hunting;
    ctx.fillStyle = hunting ? 'rgba(255,80,90,' + alpha + ')' : 'rgba(200,170,255,' + alpha + ')';
    ctx.beginPath(); ctx.arc(cx - 5, cy - 4, 2.6, 0, 6.283); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 5, cy - 4, 2.6, 0, 6.283); ctx.fill();
  }

  function drawPlayer(ctx, g, cam) {
    var p = cellToScreen(g, cam, g.player.px, g.player.py);
    var cx = p.x + TILE / 2, cy = p.y + TILE / 2;
    var bob = Math.sin(g.animTime * 8) * (g.moving ? 1.6 : 0.5);
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(cx, cy + 15, 13, 5, 0, 0, 6.283); ctx.fill();
    // Cloak
    ctx.fillStyle = '#b5452c';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 16 + bob);
    ctx.quadraticCurveTo(cx + 14, cy - 6 + bob, cx + 11, cy + 15);
    ctx.lineTo(cx - 11, cy + 15);
    ctx.quadraticCurveTo(cx - 14, cy - 6 + bob, cx, cy - 16 + bob);
    ctx.fill();
    ctx.fillStyle = '#8f3520';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 16 + bob);
    ctx.quadraticCurveTo(cx + 14, cy - 6 + bob, cx + 11, cy + 15);
    ctx.lineTo(cx + 2, cy + 15);
    ctx.quadraticCurveTo(cx + 6, cy - 4 + bob, cx, cy - 16 + bob);
    ctx.fill();
    // Hood and face
    ctx.fillStyle = '#5d2a1a';
    ctx.beginPath(); ctx.arc(cx, cy - 9 + bob, 9.5, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#f2c79b';
    ctx.beginPath(); ctx.arc(cx + g.player.face * 1.5, cy - 8 + bob, 6.4, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#3a2418';
    ctx.beginPath(); ctx.arc(cx - 2.4 + g.player.face * 1.5, cy - 9 + bob, 1.1, 0, 6.283); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 2.4 + g.player.face * 1.5, cy - 9 + bob, 1.1, 0, 6.283); ctx.fill();
    // Scarf
    ctx.fillStyle = '#e8a33d';
    roundRect(ctx, cx - 7, cy - 2 + bob, 14, 5, 2.5); ctx.fill();
    // Lantern in hand, swinging with the walk
    var swing = Math.sin(g.animTime * 6) * (g.moving ? 3 : 1);
    var lx = cx + 15 + swing, ly = cy + 4 + bob;
    ctx.strokeStyle = '#2c1c10';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx + 8, cy + 2 + bob); ctx.lineTo(lx, ly - 8); ctx.stroke();
    var flame = ctx.createRadialGradient(lx, ly, 1, lx, ly, 16);
    flame.addColorStop(0, 'rgba(255,230,160,0.95)');
    flame.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = flame;
    ctx.fillRect(lx - 16, ly - 16, 32, 32);
    ctx.fillStyle = '#3a2a16';
    roundRect(ctx, lx - 5, ly - 8, 10, 15, 2); ctx.fill();
    ctx.fillStyle = g.oil > 0 ? '#ffd98a' : '#6b5a44';
    roundRect(ctx, lx - 3.4, ly - 5.5, 6.8, 10, 2); ctx.fill();
  }

  function chip(ctx, x, label, value, color) {
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    roundRect(ctx, x, 14, 104, 40, 9); ctx.fill();
    ctx.fillStyle = 'rgba(235,220,200,0.62)';
    ctx.font = '10px Verdana, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 11, 29);
    ctx.fillStyle = color || '#ffe9c4';
    ctx.font = 'bold 17px Verdana, sans-serif';
    ctx.fillText(value, x + 11, 48);
    return x + 112;
  }

  function drawHud(ctx, g) {
    ctx.fillStyle = '#0b0d16';
    ctx.fillRect(0, 0, W, H);
    var bg = ctx.createRadialGradient(430, 380, 60, 430, 380, 760);
    bg.addColorStop(0, '#171126');
    bg.addColorStop(1, '#07080f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffcf87';
    ctx.font = 'bold 25px Georgia, serif';
    ctx.fillText('EMBERLIGHT MAZE', 18, 36);
    ctx.fillStyle = 'rgba(240,222,196,0.75)';
    ctx.font = '12.5px Verdana, sans-serif';
    ctx.fillText('lantern light against the fog of war', 19, 55);

    var x = 356;
    x = chip(ctx, x, 'DEPTH', g.endless ? g.depth + ' ∞' : g.depth + ' / 5');
    x = chip(ctx, x, 'TIME', fmtTime(g.time));
    x = chip(ctx, x, 'STEPS', String(g.steps));
    x = chip(ctx, x, 'EMBERS', '◆ ' + g.embersGot, '#ffb45e');
    x = chip(ctx, x, 'KEYS', String(g.keysHeld), '#ffd65c');
    // Lives + score share the last stretch.
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    roundRect(ctx, x, 14, 104, 40, 9); ctx.fill();
    ctx.fillStyle = 'rgba(235,220,200,0.62)';
    ctx.font = '10px Verdana, sans-serif';
    ctx.fillText('LIVES', x + 11, 29);
    ctx.font = '16px Verdana, sans-serif';
    var hearts = '';
    for (var i = 0; i < 3; i++) hearts += i < g.lives ? '♥ ' : '♡ ';
    ctx.fillStyle = '#ff7d8a';
    ctx.fillText(hearts.trim(), x + 11, 48);
    x += 112;
    chip(ctx, x, 'SCORE', String(g.score), '#aef2d8');
  }

  function drawSidebar(ctx, g) {
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    roundRect(ctx, SIDE.x, SIDE.y, SIDE.w, SIDE.h, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(255,190,110,0.28)';
    roundRect(ctx, SIDE.x, SIDE.y, SIDE.w, SIDE.h, 14); ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffcf87';
    ctx.font = 'bold 14px Georgia, serif';
    ctx.fillText('MAP — fills as you walk', SIDE.x + 16, SIDE.y + 26);
    drawMinimap(ctx, g, SIDE.x + 16, SIDE.y + 38, SIDE.w - 32, 252, false);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(240,222,196,0.7)';
    ctx.font = '11px Verdana, sans-serif';
    ctx.fillText('M / Tab: full map      Space: echo pulse (−8 oil)', SIDE.x + 16, SIDE.y + 310);

    // Oil bar: the economy the whole game turns on.
    var oy = SIDE.y + 330;
    ctx.fillStyle = '#ffcf87';
    ctx.font = 'bold 14px Georgia, serif';
    ctx.fillText('LANTERN OIL', SIDE.x + 16, oy);
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    roundRect(ctx, SIDE.x + 16, oy + 10, SIDE.w - 32, 20, 10); ctx.fill();
    var frac = clamp(g.oil, 0, 100) / 100;
    var grad = ctx.createLinearGradient(SIDE.x + 16, 0, SIDE.x + SIDE.w - 16, 0);
    grad.addColorStop(0, g.oil < 22 ? '#e04a3a' : '#e07b2e');
    grad.addColorStop(1, '#ffc85e');
    ctx.fillStyle = grad;
    if (frac > 0.01) { roundRect(ctx, SIDE.x + 18, oy + 12, (SIDE.w - 36) * frac, 16, 8); ctx.fill(); }
    ctx.fillStyle = '#1a1208';
    ctx.font = 'bold 12px Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(Math.round(g.oil) + ' oil', SIDE.x + SIDE.w / 2, oy + 25);
    ctx.textAlign = 'left';
    ctx.fillStyle = g.oil <= 0 ? '#ff8a7a' : 'rgba(240,222,196,0.75)';
    ctx.font = '11.5px Verdana, sans-serif';
    ctx.fillText(g.oil <= 0
      ? 'Lantern dry! The dark bites: −1 life every 8s.'
      : 'Radius shrinks as oil falls. Flasks refill +38.', SIDE.x + 16, oy + 50);

    // Objective + message.
    var my = SIDE.y + 446;
    ctx.fillStyle = '#aef2d8';
    ctx.font = 'bold 13px Georgia, serif';
    ctx.fillText('OBJECTIVE', SIDE.x + 16, my);
    ctx.fillStyle = 'rgba(240,222,196,0.9)';
    ctx.font = '12.5px Verdana, sans-serif';
    wrapText(ctx, g.objective, SIDE.x + 16, my + 20, SIDE.w - 32, 17);
    ctx.fillStyle = 'rgba(255,207,135,0.12)';
    roundRect(ctx, SIDE.x + 16, my + 62, SIDE.w - 32, 52, 10); ctx.fill();
    ctx.fillStyle = '#ffe2b0';
    ctx.font = '12.5px Verdana, sans-serif';
    wrapText(ctx, g.message, SIDE.x + 27, my + 82, SIDE.w - 54, 17);

    ctx.fillStyle = 'rgba(240,222,196,0.62)';
    ctx.font = '11px Verdana, sans-serif';
    ctx.fillText('WASD / arrows move · click a seen tile to walk', SIDE.x + 16, SIDE.y + SIDE.h - 34);
    ctx.fillText('P pause · R restart · H help · N mute' + (g.muted ? ' (muted)' : ''), SIDE.x + 16, SIDE.y + SIDE.h - 16);
  }

  function wrapText(ctx, text, x, y, maxW, lineH) {
    var words = String(text).split(' ');
    var line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, y);
        y += lineH;
        line = words[i];
      } else line = test;
    }
    if (line) ctx.fillText(line, x, y);
    return y;
  }

  function drawMinimap(ctx, g, x, y, w, h, full) {
    var maze = g.maze;
    ctx.fillStyle = '#080a12';
    roundRect(ctx, x, y, w, h, 10); ctx.fill();
    var cell = Math.min(w / maze.w, h / maze.h);
    var ox = x + (w - cell * maze.w) / 2;
    var oy = y + (h - cell * maze.h) / 2;
    for (var cy = 0; cy < maze.h; cy++) {
      for (var cx = 0; cx < maze.w; cx++) {
        var k = M.idx(maze.w, cx, cy);
        if (!g.explored[k]) continue;
        var near = brightness(g, cx, cy) > 0.3;
        ctx.fillStyle = near ? '#8a6a44' : '#3d3a4a';
        ctx.fillRect(ox + cx * cell, oy + cy * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
    // Walls on explored cells.
    ctx.strokeStyle = 'rgba(10,8,16,0.9)';
    ctx.lineWidth = Math.max(1, cell * 0.14);
    ctx.beginPath();
    for (var wy = 0; wy < maze.h; wy++) {
      for (var wx = 0; wx < maze.w; wx++) {
        if (!g.explored[M.idx(maze.w, wx, wy)]) continue;
        var c = maze.cells[M.idx(maze.w, wx, wy)];
        var px = ox + wx * cell, py = oy + wy * cell;
        if (c.n) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
        if (c.w) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
        if (c.s) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
        if (c.e) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
      }
    }
    ctx.stroke();
    function dot(cx, cy, color, r) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(ox + (cx + 0.5) * cell, oy + (cy + 0.5) * cell, r || Math.max(2.4, cell * 0.3), 0, 6.283);
      ctx.fill();
    }
    g.keys.forEach(function (k) {
      if (!k.taken && g.explored[M.idx(maze.w, k.x, k.y)]) dot(k.x, k.y, '#ffd65c');
    });
    g.doors.forEach(function (d) {
      if (!d.open && (g.explored[M.idx(maze.w, d.ax, d.ay)] || g.explored[M.idx(maze.w, d.bx, d.by)])) {
        dot((d.ax + d.bx) / 2, (d.ay + d.by) / 2, '#ff9d5c', Math.max(2.6, cell * 0.34));
      }
    });
    g.flasks.forEach(function (f) {
      if (g.explored[M.idx(maze.w, f.x, f.y)]) dot(f.x, f.y, '#ffb45e', Math.max(2, cell * 0.24));
    });
    // Exit marker: faint until seen, bright once explored.
    var exitSeen = g.explored[M.idx(maze.w, g.exit.x, g.exit.y)];
    dot(g.exit.x, g.exit.y, exitSeen ? '#5ff2c8' : 'rgba(95,242,200,0.4)', Math.max(3, cell * 0.38));
    ctx.fillStyle = exitSeen ? '#5ff2c8' : 'rgba(95,242,200,0.55)';
    ctx.font = 'bold ' + (full ? 13 : 10) + 'px Verdana, sans-serif';
    ctx.textAlign = 'center';
    var exitLabelY = oy + g.exit.y * cell - 4;
    if (exitLabelY < y + 14) exitLabelY = oy + (g.exit.y + 1) * cell + 15;
    ctx.fillText('EXIT', clamp(ox + (g.exit.x + 0.5) * cell, x + 20, x + w - 20), exitLabelY);
    // Player with a soft lantern halo.
    var halo = ctx.createRadialGradient(
      ox + (g.player.px + 0.5) * cell, oy + (g.player.py + 0.5) * cell, 1,
      ox + (g.player.px + 0.5) * cell, oy + (g.player.py + 0.5) * cell, cell * lanternRadius(g));
    halo.addColorStop(0, 'rgba(255,200,110,0.5)');
    halo.addColorStop(1, 'rgba(255,200,110,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(ox, oy, cell * maze.w, cell * maze.h);
    dot(g.player.px, g.player.py, '#ffffff', Math.max(3, cell * 0.36));
    dot(g.player.px, g.player.py, '#e0573a', Math.max(2, cell * 0.24));
    ctx.strokeStyle = 'rgba(255,190,110,0.25)';
    roundRect(ctx, x, y, w, h, 10); ctx.stroke();
  }

  function panel(ctx, w, h) {
    var x = (W - w) / 2, y = (H - h) / 2;
    ctx.fillStyle = 'rgba(4,5,12,0.72)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#141021';
    roundRect(ctx, x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = 'rgba(255,190,110,0.55)';
    ctx.lineWidth = 1.6;
    roundRect(ctx, x, y, w, h, 18); ctx.stroke();
    return { x: x, y: y, w: w, h: h };
  }

  function drawOverlay(ctx, g) {
    ctx.textAlign = 'center';
    if (g.mapOpen && (g.mode === 'playing' || g.mode === 'paused')) {
      var p = panel(ctx, 860, 600);
      ctx.fillStyle = '#ffcf87';
      ctx.font = 'bold 26px Georgia, serif';
      ctx.fillText('Depth ' + g.depth + ' — explored map', W / 2, p.y + 44);
      ctx.fillStyle = 'rgba(240,222,196,0.8)';
      ctx.font = '13px Verdana, sans-serif';
      ctx.fillText('Black is still fog. Gold is a key, orange a locked door, teal the exit gate.', W / 2, p.y + 68);
      drawMinimap(ctx, g, p.x + 50, p.y + 86, p.w - 100, 440, true);
      ctx.fillStyle = 'rgba(240,222,196,0.75)';
      ctx.fillText('Press M or Tab to return to the lantern', W / 2, p.y + 562);
      return;
    }
    if (g.mode === 'start') {
      var s = panel(ctx, 720, 520);
      ctx.fillStyle = '#ffcf87';
      ctx.font = 'bold 46px Georgia, serif';
      ctx.fillText('EMBERLIGHT MAZE', W / 2, s.y + 78);
      ctx.fillStyle = '#ffe2b0';
      ctx.font = 'italic 17px Georgia, serif';
      ctx.fillText('Your lantern is the only map. Mind the oil.', W / 2, s.y + 110);
      ctx.fillStyle = 'rgba(240,222,196,0.92)';
      ctx.font = '15.5px Verdana, sans-serif';
      var lines = [
        'Explore a dark generated maze by lantern light.',
        'Fog of war hides everything beyond the glow;',
        'explored halls stay as a dim memory on the map.',
        '',
        'Oil drains and the light shrinks — grab flasks.',
        'Keys open locked doors on the way to the exit gate.',
        'Shades hunt when you come close. Space: echo pulse.',
        'Clear 5 depths, then descend forever if you dare.'
      ];
      lines.forEach(function (line, i) { ctx.fillText(line, W / 2, s.y + 156 + i * 26); });
      ctx.fillStyle = '#aef2d8';
      ctx.font = 'bold 17px Verdana, sans-serif';
      ctx.fillText('Press Enter or click to light the lantern', W / 2, s.y + 420);
      ctx.fillStyle = 'rgba(240,222,196,0.7)';
      ctx.font = '13px Verdana, sans-serif';
      ctx.fillText('WASD / arrows · click a seen tile to walk · mouse leans the light', W / 2, s.y + 452);
      ctx.fillText('Space pulse · M map · P pause · R restart · H help · N mute', W / 2, s.y + 476);
    } else if (g.mode === 'help') {
      var hp = panel(ctx, 720, 540);
      ctx.fillStyle = '#ffcf87';
      ctx.font = 'bold 32px Georgia, serif';
      ctx.fillText('How to survive the dark', W / 2, hp.y + 58);
      ctx.fillStyle = 'rgba(240,222,196,0.94)';
      ctx.font = '15px Verdana, sans-serif';
      ctx.textAlign = 'left';
      var help = [
        'Move — WASD or arrow keys. Click a seen tile and you pathfind there.',
        'Mouse — leans the lantern glow toward your cursor.',
        'Echo pulse (Space, −8 oil) — a ring of sound marks nearby halls explored.',
        'Oil — drains constantly; the light radius shrinks with it. Flasks +38.',
        'Dry lantern — radius collapses and the dark takes 1 life every 8 seconds.',
        'Keys & doors — every locked door has its key reachable before it.',
        'Shades — patrol the halls and hunt by shortest path when close. Touch: −1 life.',
        'Embers — ◆ points. Depth clear pays a time bonus and an oil bonus.',
        'Map (M) — fills as you walk. Exit marker is faint until you have seen the gate.'
      ];
      help.forEach(function (line, i) {
        wrapText(ctx, line, hp.x + 48, hp.y + 108 + i * 42, hp.w - 96, 20);
      });
      ctx.textAlign = 'center';
      ctx.fillStyle = '#aef2d8';
      ctx.font = 'bold 15px Verdana, sans-serif';
      ctx.fillText('Press H or Enter to return', W / 2, hp.y + hp.h - 30);
    } else if (g.mode === 'paused') {
      var pp = panel(ctx, 460, 240);
      ctx.fillStyle = '#ffcf87';
      ctx.font = 'bold 36px Georgia, serif';
      ctx.fillText('Paused', W / 2, pp.y + 92);
      ctx.fillStyle = 'rgba(240,222,196,0.9)';
      ctx.font = '15px Verdana, sans-serif';
      ctx.fillText('The lantern waits. Press P to continue.', W / 2, pp.y + 134);
      ctx.fillText('R restarts the run · H shows help', W / 2, pp.y + 162);
    } else if (g.mode === 'cleared' || g.mode === 'victory' || g.mode === 'gameover') {
      var cp = panel(ctx, 640, 500);
      var title = g.mode === 'gameover' ? 'The dark keeps you'
        : g.mode === 'victory' ? 'You escaped the Emberlight!'
        : 'Depth ' + g.summary.depth + ' cleared!';
      ctx.fillStyle = g.mode === 'gameover' ? '#ff8a7a' : '#aef2d8';
      ctx.font = 'bold 38px Georgia, serif';
      ctx.fillText(title, W / 2, cp.y + 72);
      ctx.fillStyle = 'rgba(240,222,196,0.9)';
      ctx.font = 'italic 15.5px Georgia, serif';
      ctx.fillText(g.mode === 'gameover'
        ? 'The lantern gutters out somewhere below.'
        : g.mode === 'victory'
          ? 'Five depths behind you — the endless dark still calls.'
          : 'The exit gate sighs shut behind you. Deeper, then.', W / 2, cp.y + 102);
      var rows = [
        ['Time', fmtTime(g.summary.time)],
        ['Steps', String(g.summary.steps)],
        ['Embers gathered', '◆ ' + g.summary.embers],
        ['Time bonus', '+' + g.summary.timeBonus],
        ['Oil bonus (' + Math.round(g.summary.oil) + ' oil left)', '+' + g.summary.oilBonus],
        ['Score', String(g.score)]
      ];
      ctx.font = '16px Verdana, sans-serif';
      rows.forEach(function (row, i) {
        var ry = cp.y + 152 + i * 40;
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        roundRect(ctx, cp.x + 90, ry - 24, cp.w - 180, 34, 8); ctx.fill();
        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(240,222,196,0.85)';
        ctx.fillText(row[0], cp.x + 112, ry);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#ffe9c4';
        ctx.font = 'bold 16px Verdana, sans-serif';
        ctx.fillText(row[1], cp.x + cp.w - 112, ry);
        ctx.font = '16px Verdana, sans-serif';
        ctx.textAlign = 'center';
      });
      ctx.fillStyle = '#aef2d8';
      ctx.font = 'bold 16.5px Verdana, sans-serif';
      ctx.fillText(g.mode === 'gameover' ? 'Press Enter to try again'
        : g.mode === 'victory' ? 'Enter: endless depths · R: new run'
        : 'Press Enter to descend to depth ' + (g.summary.depth + 1), W / 2, cp.y + cp.h - 38);
    }
  }

  function draw(ctx, g) {
    drawHud(ctx, g);
    var cam = camera(g);
    drawMaze(ctx, g, cam);
    drawSidebar(ctx, g);
    drawOverlay(ctx, g);
  }

  root.EMRender = {
    draw: draw,
    screenToCell: screenToCell,
    lanternRadius: lanternRadius,
    VIEW: VIEW,
    TILE: TILE
  };
})(window);
