/**
 * Copies MediaPipe's WebAssembly runtime (Apache-2.0) from the installed
 * package into the site's public files, so the camera's face filters load
 * it from this site rather than a CDN. Run before the frontend builds or
 * starts (frontend/package.json); the copies are not committed.
 *
 * Only the classic loader and its runtime: the face tracker asks for no
 * other (frontend/lib/face/tracker.ts).
 */

import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** This script's folder (Bun's `import.meta.dir` is not used: Next type-checks this file too). */
const here = dirname(fileURLToPath(import.meta.url));

const FILES = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];

const require = createRequire(join(here, '..', 'package.json'));
const wasmDir = join(dirname(require.resolve('@mediapipe/tasks-vision/package.json')), 'wasm');
const target = resolve(here, '..', '..', 'frontend', 'public', 'vendor', 'mediapipe', 'wasm');

mkdirSync(target, { recursive: true });
for (const file of FILES) copyFileSync(join(wasmDir, file), join(target, file));
process.stdout.write(`mediapipe-wasm: ${FILES.length} files into ${target}\n`);
