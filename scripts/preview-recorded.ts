/**
 * Builds and serves the whole app on http://localhost:5181 with recorded
 * answers of the real models. It needs no account and no network.
 */
import { execFileSync, spawn } from 'node:child_process';
import { PROJECT_ROOT } from './lib/node-platform';

const options = { cwd: PROJECT_ROOT, env: { ...process.env, MODELS: 'recorded' } };
const run = (command: string, ...args: string[]) => execFileSync(command, args, { ...options, stdio: ['ignore', 'ignore', 'inherit'] });

run('npm', 'run', 'build');
run('npx', 'tsx', 'scripts/load-recordings.ts', '--local', '.wrangler/recorded');
const server = spawn('npx', ['vite', 'preview'], { ...options, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.kill(signal));
server.on('exit', (code) => process.exit(code ?? 0));
