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

export default defineConfig({
  base: './', // works from any folder of a static host
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss(), prerender, contentSecurityPolicy],
  worker: { format: 'es' },
});
