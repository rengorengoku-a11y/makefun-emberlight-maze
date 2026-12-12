// Emberlight Maze — make.fun entrypoint (Node 22, standard library only).
// Copies game/ and screenshots/ into the output directory, then writes
// dossier.json with the kit's buildDossier so the scorer sees exactly the
// same bytes this program produced. Deterministic: sorted traversal, no
// timestamps, two runs are byte-identical.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR || '/output';

mkdirSync(out, { recursive: true });
for (const name of ['game', 'screenshots']) {
  rmSync(join(out, name), { recursive: true, force: true });
  cpSync(join(here, name), join(out, name), { recursive: true });
}
rmSync(join(out, 'dossier.json'), { force: true });
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: 163840 }));
console.log('Emberlight Maze: game/, screenshots/ and dossier.json written to ' + out);
