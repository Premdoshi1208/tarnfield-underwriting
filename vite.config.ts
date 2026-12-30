import { fileURLToPath } from 'node:url';
import { cloudflare, type PluginConfig } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Answers that the real models gave earlier, read from the local database. Needs no account and no allowance. */
const recordedModels: PluginConfig = {
  remoteBindings: false,
  persistState: { path: '.wrangler/recorded' },
  config: (config) => {
    delete config.ai;
    config.vars = { ...config.vars, AI_MODE: 'replay' };
  },
};

export default defineConfig({
  resolve: { alias: { unzipper: fileURLToPath(new URL('./src/worker/documents/tables/no-unzipper.ts', import.meta.url)) } },
  plugins: [react(), tailwindcss(), cloudflare(process.env.MODELS === 'recorded' ? recordedModels : {})],
  build: { sourcemap: false, chunkSizeWarningLimit: 900 },
  server: { port: 5180, strictPort: true },
  preview: { port: 5181, strictPort: true },
});
