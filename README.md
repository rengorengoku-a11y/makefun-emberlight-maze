# Emberlight Maze — lantern and fog of war

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/rengorengoku-a11y/makefun-emberlight-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/rengorengoku-a11y/makefun-emberlight-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

An entry for the make.fun bounty **"Make the best maze game"**. You explore a
dark, generated maze carrying one lantern. The lantern is the headline
mechanic: its oil drains constantly, the lit radius shrinks as the oil falls,
and everything beyond the glow is fog of war. Find keys, open locked doors,
dodge hunting shades, and reach the glowing exit gate — five depths down,
then endless.

![Cover: lantern light and fog of war mid-depth](screenshots/1-lantern-fog.jpg)

## How to play

Open `game/index.html` in any desktop browser. No build, no network, no
assets — every pixel and sound is generated in code.

| Control | Action |
| --- | --- |
| WASD / arrow keys | Move through the maze |
| Mouse move | Leans the lantern glow toward your cursor |
| Click a seen tile | Pathfind (BFS) and walk there through remembered halls |
| Space | Echo pulse: a ring of sound maps nearby halls, costs 8 oil, 3s cooldown |
| M / Tab | Full map overlay (fills as you walk) |
| P | Pause |
| R | Restart the run |
| H | Help |
| N | Mute |

## The rules that matter

- **Lantern & fog of war.** Unexplored halls are black; explored but unlit
  halls stay as a dim memory; only the lantern radius is bright and warm.
- **Oil economy.** Oil drains over time (faster deeper down) and the light
  radius shrinks with it. Oil flasks refill +38; embers add a sip (+1.5).
  A dry lantern collapses to a tiny radius and the dark takes 1 life every
  8 seconds until you find oil.
- **Keys and locked doors.** Doors sit on the solution route to the exit
  gate, and every key is placed reachable before its door (verified by BFS
  in the tests). Opening a door scores +150, finding a key +100.
- **Shades.** They patrol the halls and hunt by shortest path when you come
  within 7 cells. A touch costs a life, grants brief invulnerability, and
  wakes you at the depth entrance with the lantern relit.
- **Embers** are worth 25 points each. Clearing a depth pays 500 plus a
  time bonus (par time minus your depth time, ×5) and an oil bonus
  (oil left ×2).
- **Depths.** Five depths grow in size (15×11 up to 31×19), doors (1→3)
  and shades (2→6). Clearing depth 5 wins the game and offers endless
  depths that keep growing.

## Requirement mapping

| Requirement | Where it lives |
| --- | --- |
| Generated maze, seeded, recursive backtracker + loops | `game/src/maze.js` — `generateMaze`, mulberry32 `makeRng`, ~7% loop walls |
| 5 depths growing + endless after depth 5 | `game/src/game.js` — `DEPTHS`, `depthConfig`, victory → endless |
| Dark maze, lantern radius, fog of war (black / dim memory / bright) | `game/src/render.js` — `brightness`, `lanternRadius`, radial glow + darkness |
| Oil drains, radius shrinks, flasks refill, dry-lantern penalty | `game/src/game.js` — `update` oil drain and dark timer; HUD oil bar in `render.js` |
| Keys open locked doors on the route to a glowing exit; key reachable first | `game/src/game.js` — `setupDepth` door/key placement; `tests/maze.test.mjs` proves solvability |
| Shades patrol and hunt (BFS), touch costs a life, invulnerability, respawn | `game/src/game.js` — `moveShades`, `hurt` |
| Embers for points | `game/src/game.js` — `onEnterCell`; drawn in `render.js` |
| Space echo pulse reveals maze at oil cost with cooldown | `game/src/game.js` — `pulse`; ring drawn in `render.js` |
| Mouse control | `game/src/game.js` — mouse leans the glow, click-to-walk BFS pathfinding |
| Minimap fills as you walk + full map view | `game/src/render.js` — `drawMinimap`, M/Tab overlay in `drawOverlay` |
| HUD: depth, timer, steps, embers, oil bar, lives, score, keys | `game/src/render.js` — `drawHud`, `drawSidebar` |
| Depth-clear screen with time + oil bonuses; game over; victory + endless; pause/restart/help/mute; start screen | `game/src/render.js` — `drawOverlay`; state machine in `game.js` |
| WebAudio bleeps in code, started on user gesture | `game/src/audio.js` — `unlock` on first key/click |
| Static `game/`, no network references | `game/index.html` + `game/style.css` + `game/src/*.js`, relative refs only |
| Deterministic screenshots of real states | `?shot=1..4` staging in `game.js`; renders in `screenshots/` |
| Entrypoint copies `game/` + `screenshots/`, writes dossier | `main.ts` (Node 22 stdlib) via `vendor/makefun-game.ts` `buildDossier` |

## Layout

```
main.ts                  entrypoint: copy game/ + screenshots/, write dossier.json
vendor/makefun-game.ts   kit library, copied unchanged
game/index.html          page shell (1280x720 canvas)
game/style.css           page styling
game/src/maze.js         seeded generation + BFS pathfinding (also loads in Node)
game/src/game.js         state, rules, input, screenshot staging
game/src/render.js       lantern/fog renderer, HUD, minimap, overlays
game/src/audio.js        WebAudio bleeps, no audio files
screenshots/             4 real 1280x720 renders; 1-lantern-fog.jpg is the cover
tests/maze.test.mjs      connectivity, key-before-door solvability, determinism
```

## Tests

```
node tests/maze.test.mjs
```

Checks every depth size across many seeds: full connectivity, exit
reachable, a key-before-door solution exists in state space (position ×
keys held × doors open), and identical mazes for identical seeds.

## License

MIT — see [LICENSE](LICENSE).
