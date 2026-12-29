import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import solid from '@solidjs/vite-plugin';
import { HydrationScript, renderToStream } from '@solidjs/web';
import tailwindcss from '@tailwindcss/vite';
import { createComponent } from 'solid-js';
import { defineConfig, type Plugin, type ViteBuilder } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Allow only the inline scripts produced by Solid's streaming renderer.
const hydration = await renderToStream(() => createComponent(HydrationScript, {}));
const hashes = Array.from(hydration.matchAll(/<script>(.*?)<\/script>/gs), ([, code]) =>
  `'sha256-${createHash('sha256').update(code!).digest('base64')}'`,
);

// Solid builds the client first. Render the page before VitePWA's closeBundle hook.
function staticSite(): Plugin {
  let builder: ViteBuilder;

  return {
    name: 'static-site',
    apply: 'build',
    sharedDuringBuild: true,
    applyToEnvironment: (env) => env.name === 'client',
    buildApp: {
      order: 'pre',
      async handler(app) {
        builder = app;
      },
    },
    writeBundle: {
      order: 'post',
      sequential: true,
      async handler({ dir }) {
        const { ssr } = builder.environments;
        if (!dir || !ssr) throw new Error('Missing Solid build output');
        await builder.build(ssr);
        const server = resolve(ssr.config.build.outDir, 'server.js');
        const { handleRequest } = await import(server);
        const response: Response = await handleRequest(new Request('https://sign.delmior.com/'));
        if (!response.ok) throw new Error(`Solid returned HTTP ${response.status}`);
        await Bun.write(resolve(dir, 'index.html'), response);
      },
    },
  };
}

const pwa = VitePWA({
  outDir: 'dist/client',
  injectRegister: false,
  manifest: false,
  workbox: {
    globPatterns: ['index.html', 'icon.svg', 'apple-touch-icon.png', 'assets/*'],
    maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
    clientsClaim: true,
    inlineWorkboxRuntime: true,
    sourcemap: false,
    directoryIndex: null,
    navigateFallback: null,
    runtimeCaching: [
      {
        urlPattern: ({ request, url }) => request.mode === 'navigate' && url.pathname.endsWith('/'),
        handler: 'NetworkFirst',
        options: {
          fetchOptions: { cache: 'no-cache' },
          networkTimeoutSeconds: 3,
          precacheFallback: { fallbackURL: 'index.html' },
        },
      },
    ],
  },
});

export default defineConfig({
  base: './',
  define: { 'import.meta.env.HYDRATION_HASHES': JSON.stringify(hashes.join(' ')) },
  plugins: [solid({ start: { renderMode: 'async' }, ssr: true }), tailwindcss(), staticSite(), pwa],
  worker: { format: 'es' },
});
