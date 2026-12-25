import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { defineConfig, type Plugin } from 'vite';
import { App } from './src/App.tsx';

const policy = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self'",
  "connect-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

/** The built page may only contact its own site. The dev server needs inline scripts, so it goes without. */
const contentSecurityPolicy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' },
  ],
};

/** Puts the rendered page into index.html: search engines and AI crawlers that don't run JavaScript see the text. */
const prerender: Plugin = {
  name: 'prerender',
  apply: 'build',
  transformIndexHtml(html) {
    const root = '<div id="root"></div>';
    if (!html.includes(root)) throw new Error('index.html has no empty #root element');
    return html.replace(root, () => `<div id="root">${renderToString(createElement(App))}</div>`);
  },
};

/** Gives the service worker the list of files to save, and a version that changes together with any of them. */
const precache: Plugin = {
  name: 'precache',
  apply: 'build',
  writeBundle: {
    order: 'post',
    async handler({ dir = 'dist' }) {
      const worker = path.join(dir, 'sw.js');
      const assets = (await readdir(path.join(dir, 'assets'))).sort().map((name) => `assets/${name}`);
      const files = ['index.html', 'icon.svg', 'apple-touch-icon.png', ...assets];
      const hash = createHash('sha256').update(await readFile(worker));
      for (const file of files) hash.update(file).update(await readFile(path.join(dir, file)));
      const list = {
        version: hash.digest('hex').slice(0, 16),
        files: files.map((file) => (file === 'index.html' ? './' : file)),
      };
      await writeFile(worker, `const PRECACHE=${JSON.stringify(list)};\n${await readFile(worker, 'utf8')}`);
    },
  },
};

export default defineConfig({
  base: './', // works from any folder of a static host
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    prerender,
    contentSecurityPolicy,
    precache,
  ],
  worker: { format: 'es' },
  build: {
    rolldownOptions: {
      input: { index: 'index.html', sw: 'src/sw.ts' },
      // The service worker needs a fixed address in the root of the site.
      output: { entryFileNames: ({ name }) => (name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js') },
    },
  },
});
