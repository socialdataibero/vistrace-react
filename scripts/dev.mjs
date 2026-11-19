import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { readPort } from './read-port.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const port = readPort(root);
const child = spawn(`npx next dev --turbopack -p ${port}`, {
  stdio: 'inherit',
  shell: true,
  cwd: root,
});
child.on('exit', (code) => process.exit(code ?? 0));
