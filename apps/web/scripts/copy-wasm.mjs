import { cpSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
let dir = dirname(createRequire(import.meta.url).resolve('@mediapipe/tasks-vision'));
while (!existsSync(join(dir, 'wasm'))) dir = dirname(dir);
cpSync(join(dir, 'wasm'), new URL('../public/wasm', import.meta.url), { recursive: true });
