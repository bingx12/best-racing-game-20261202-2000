// Ember Circuit — the hand-in program (Node 22, standard library only).
//
// The game is plain static files: game/index.html and its ES modules, no library
// and no network request. This program hands it in: it copies game/ and
// screenshots/ from beside this file into /output (or MAKEFUN_OUTPUT_DIR outside
// the grader) and writes /output/dossier.json, the summary the judge reads,
// with the vendored make.fun library. Run it as:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// If buildDossier refuses the entry, this program first prints its own
// pre-flight report — every cap the trees break, one line each — so the reason
// is visible before the library's first refusal stops the run.

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps, from the kit's RULES.txt: the dossier text is capped at
// 160 KiB, screenshots at 4 files of 256 KiB, game/ at 993 entries / 48 MiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function isPngOrJpeg(path: string): boolean {
  const head = readFileSync(path).subarray(0, 8);
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return head.equals(pngMagic) || (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff);
}

// Walk a directory tree once, collecting every entry with its size and kind.
type Entry = { rel: string; bytes: number; dir: boolean; link: boolean };
function walkTree(root: string): Entry[] {
  const found: Entry[] = [];
  const stack: string[] = [''];
  while (stack.length > 0) {
    const rel = stack.pop()!;
    const dir = rel === '' ? root : join(root, rel);
    let children;
    try {
      children = readdirSync(dir, { withFileTypes: true });
    } catch {
      found.push({ rel, bytes: 0, dir: true, link: false });
      continue;
    }
    for (const child of children) {
      const childRel = rel === '' ? child.name : `${rel}/${child.name}`;
      const st = lstatSync(join(root, childRel));
      if (child.isDirectory()) {
        found.push({ rel: childRel, bytes: 0, dir: true, link: false });
        stack.push(childRel);
      } else {
        found.push({ rel: childRel, bytes: st.size, dir: false, link: !st.isFile() });
      }
    }
  }
  return found;
}

// Every cap the current trees break, one line each, or [] when nothing breaks.
function preflightReport(): string[] {
  const problems: string[] = [];
  const fmt = (n: number): string => n.toLocaleString('en-US');

  const gameRoot = join(repoRoot, 'game');
  if (!existsSync(gameRoot) || !lstatSync(gameRoot).isDirectory()) {
    problems.push('game/ is missing or not a directory');
  } else {
    const entries = walkTree(gameRoot);
    const files = entries.filter((e) => !e.dir);
    if (entries.length > 993) problems.push(`game/ holds ${fmt(entries.length)} entries (max 993)`);
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    if (total > 50331648) problems.push(`game/ totals ${fmt(total)} bytes (max 50,331,648)`);
    for (const e of entries) {
      if (Buffer.byteLength(e.rel) > GAME_PATH_MAX_BYTES) problems.push(`game/${e.rel}: path is ${fmt(Buffer.byteLength(e.rel))} bytes (max ${fmt(GAME_PATH_MAX_BYTES)})`);
      if (e.link) problems.push(`game/${e.rel}: not a plain file or directory`);
    }
    const index = files.find((f) => f.rel === 'index.html');
    if (!index) problems.push('game/index.html is missing');
    else if (index.bytes > INDEX_HTML_MAX_BYTES) problems.push(`game/index.html is ${fmt(index.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
  }

  const shotsRoot = join(repoRoot, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!existsSync(shotsRoot) || !lstatSync(shotsRoot).isDirectory()) {
    problems.push('screenshots/ is missing or not a directory');
  } else {
    const shots = readdirSync(shotsRoot, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) problems.push('screenshots/ holds no image');
    if (shots.length > maxShots) problems.push(`screenshots/ holds ${shots.length} files (max ${maxShots})`);
    for (const name of shots) {
      const path = join(shotsRoot, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) problems.push(`screenshots/${name}: bad name (letters, digits, . _ -, 1–128 chars)`);
      if (lstatSync(path).size > maxShotBytes) problems.push(`screenshots/${name} is ${fmt(lstatSync(path).size)} bytes (max ${fmt(maxShotBytes)})`);
      if (!isPngOrJpeg(path)) problems.push(`screenshots/${name} is neither PNG nor JPEG`);
    }
  }
  return problems;
}

mkdirSync(outDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  const found = preflightReport();
  const lines = ['main.ts: no dossier.json written: buildDossier refuses this entry.'];
  if (found.length > 0) lines.push(...found.map((line) => `  ${line}`));
  lines.push(`(buildDossier stopped at: ${err.message})`);
  console.error(lines.join('\n'));
  process.exitCode = 1;
}
