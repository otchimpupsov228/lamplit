import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

// The Cloudflare plugin runs the Worker (the API) inside `npm run dev`,
// next to the frontend, so one command starts everything.
export default defineConfig({
  plugins: [cloudflare()],
  server: { port: 5180, strictPort: true },
});
