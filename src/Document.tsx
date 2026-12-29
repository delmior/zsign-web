import { HydrationScript } from '@solidjs/web';
import type { ParentProps } from 'solid-js';

const policy = [
  "default-src 'none'",
  `script-src 'self' 'wasm-unsafe-eval' ${import.meta.env.HYDRATION_HASHES}`,
  "worker-src 'self'",
  "connect-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

const metadata = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  "name": "zsign web",
  "url": "https://sign.delmior.com/",
  "description": "Signs iOS apps (IPA files) with your own certificate inside the browser. Nothing is uploaded.",
  "applicationCategory": "DeveloperApplication",
  "operatingSystem": "Any",
  "browserRequirements": "Requires WebAssembly. Safari 16.4, Chrome 111, Firefox 128 or newer.",
  "isAccessibleForFree": true,
  "offers": { "@type": "Offer", "price": "0", "priceCurrency": "USD" },
  "image": "https://sign.delmior.com/og.png",
  "featureList": [
    "Sign IPA files with a .p12 certificate and provisioning profile",
    "Change the bundle ID, name and version",
    "Inject and remove dylibs",
    "Sign frameworks and app extensions",
    "Works offline after the first visit"
  ],
  "sameAs": "https://github.com/delmior/zsign-web",
  "isBasedOn": "https://github.com/zhlynn/zsign"
};

export default function Document(props: ParentProps) {
  return (
    <html lang="en" class="scheme-light-dark">
      <head>
        <meta charset="utf-8" />
        {import.meta.env.PROD && <meta http-equiv="content-security-policy" content={policy} />}
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Sign IPA files online, free and in your browser | zsign web</title>
        <meta
          name="description"
          content="Re-sign iOS apps with your own .p12 certificate, without a Mac. zsign runs in your browser, so the certificate, password and app are never uploaded."
        />
        <link rel="canonical" href="https://sign.delmior.com/" />
        <link rel="icon" href="./icon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="./apple-touch-icon.png" />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="zsign web" />
        <meta property="og:url" content="https://sign.delmior.com/" />
        <meta property="og:title" content="Sign IPA files in your browser" />
        <meta
          property="og:description"
          content="Free online IPA signer. Your certificate, password and app never leave your device."
        />
        <meta property="og:image" content="https://sign.delmior.com/og.png" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:alt" content="zsign web: sign IPA files in your browser" />
        <meta name="twitter:card" content="summary_large_image" />
        <script type="application/ld+json" innerHTML={JSON.stringify(metadata)} />
        <HydrationScript />
      </head>
      <body class="bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">{props.children}</body>
    </html>
  );
}
