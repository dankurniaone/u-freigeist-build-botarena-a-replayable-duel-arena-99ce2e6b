// BotArena entry program for make.fun (Node 22+, standard library only).
//
// What it does, in order:
//   1. Checks the entry is complete: game/index.html plus 3 or 4
//      screenshots. A plain message here beats a dossier refusal later.
//   2. Clears the contents of the output directory. The directory
//      itself stays in place; only what is inside it is removed.
//   3. Copies game/ and screenshots/ into the output directory.
//   4. Writes dossier.json with the vendored make.fun library in
//      vendor/makefun-game.ts, used unchanged.
//
// The grader sets the output location. Locally, point it somewhere:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// To play the game itself instead: node serve.ts

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const entryDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

function fail(message: string): never {
  console.error(`main.ts: ${message}`);
  process.exit(1);
}

// Refuse output locations that would clear the entry itself or worse.
// The output directory may sit inside the entry (local runs use ./out),
// but it must never be the entry, an ancestor of it, or the root.
const entryPath = resolve(entryDir);
if (outputDir === sep || outputDir === entryPath || entryPath.startsWith(outputDir + sep)) {
  fail(`refusing to clear ${outputDir}: it contains this entry`);
}

if (!existsSync(join(entryDir, 'game', 'index.html'))) {
  fail('game/index.html is missing');
}
const screenshotNames = existsSync(join(entryDir, 'screenshots'))
  ? readdirSync(join(entryDir, 'screenshots')).filter((name) => !name.startsWith('.'))
  : [];
if (screenshotNames.length < 3 || screenshotNames.length > 4) {
  fail(`screenshots/ holds ${screenshotNames.length} files, the gate wants 3 or 4`);
}

// Clear contents only. Removing the output directory itself would break
// a grader that mounted or pre-created it.
mkdirSync(outputDir, { recursive: true });
for (const name of readdirSync(outputDir)) {
  rmSync(join(outputDir, name), { recursive: true, force: true });
}

cpSync(join(entryDir, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
cpSync(join(entryDir, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });

// The same caps the gate scorer applies, so a local run refuses what
// the gate would refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, caps));
  console.log(
    `main.ts: wrote game/, ${screenshotNames.length} screenshots and dossier.json to ${outputDir}`,
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
