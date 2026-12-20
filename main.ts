// SIROCCO — Canyon & Coast Patrol, packager for the make.fun flight-game bounty.
//
// The playable game lives beside this file in game/ as plain static files
// (index.html plus ES modules, hand-written WebGL, no library, no network).
// This program copies game/ and screenshots/ into the output directory and
// writes dossier.json there with the vendored make.fun library, so the judge
// reads the same summary the scorer will build.
//
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// In the grader the output directory is /output.

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Guard the two things a broken entry most often gets wrong before copying:
// the page the browser opens, and the screenshot count the dossier allows.
const indexHtml = join(here, 'game', 'index.html');
if (!existsSync(indexHtml)) {
  console.error('main.ts: game/index.html is missing; the game must open from game/index.html');
  process.exit(1);
}
const shotsDir = join(here, 'screenshots');
const shots = existsSync(shotsDir)
  ? readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort()
  : [];
if (shots.length < 3 || shots.length > 4) {
  console.error(`main.ts: screenshots/ holds ${shots.length} files; the entry needs 3 or 4`);
  process.exit(1);
}
const stray = shots.filter((name) => !/\.(jpe?g|png)$/i.test(name));
if (stray.length > 0) {
  console.error(`main.ts: screenshots/ must hold only JPEG or PNG renders; found ${stray.join(', ')}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });

// The scorer's caps, identical to the kit starter: text_max_bytes shapes the
// dossier bytes; the rest refuse an entry the scorer would refuse anyway
// (more than 4 screenshots or one over 256 KiB, an oversized game tree).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const kib = Math.round(Buffer.byteLength(dossier) / 1024);
  console.log(`SIROCCO packaged: game/ + ${shots.length} screenshots + dossier.json (${kib} KiB) -> ${out}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
