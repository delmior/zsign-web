# zsign web

**Sign IPA files in your browser: [sign.delmior.com](https://sign.delmior.com/)**

A free web page that signs iOS apps with your own certificate, without a Mac. It is [zsign](https://github.com/zhlynn/zsign) compiled to WebAssembly: there is no server part, and the app, certificate and password are not uploaded anywhere. The same `zsign.wasm` also works as a command line tool on [Bun](https://bun.sh).

This is an unofficial web version of zsign by zhlynn.

zsign is built from its unmodified sources with plain clang ([wasi-sdk](https://github.com/WebAssembly/wasi-sdk)) and a static OpenSSL. Emscripten is not used.

## Getting started

You need Bun 1.5 or newer, `git`, `make`, `perl` and `curl`, on macOS or Linux.

```sh
git clone --recurse-submodules https://github.com/delmior/zsign-web.git
cd zsign-web
bun install
bun run build:wasm   # fetches the toolchain (about 700 MB on disk) and builds zsign.wasm
bun run dev          # http://localhost:5173
```

The first `build:wasm` also builds OpenSSL and takes a minute or so, plus the downloads. After that it takes a few seconds.

## Commands

| Command | What it does |
|---|---|
| `bun run dev` | Starts the page with hot reload |
| `bun run build` | Checks types and builds the site into `dist/` |
| `bun run preview` | Serves `dist/` locally |
| `bun run build:wasm` | Builds `src/zsign/zsign.wasm` |
| `bun run test` | Runs the tests. They sign a real IPA with a throwaway certificate and verify the signature; `openssl` and `unzip` must be installed |
| `bun run test:native` | Compares results with native zsign byte for byte and checks them with `codesign`. Needs macOS with the Xcode command line tools and Homebrew `openssl` |
| `bun run typecheck` | Checks types only |

`dist/` is a static site and can be served from any folder. Browsers need HTTPS or `localhost`, and `.wasm` files must be served as `application/wasm`.

## Command line

`bun run zsign` takes the same options as native zsign:

```sh
bun run zsign -k dev.p12 -p password -m dev.mobileprovision -o signed.ipa app.ipa
bun run zsign -a -o signed.ipa app.ipa   # ad-hoc
bun run zsign -h                         # all options
```

## How it works

`zsign.wasm` is a regular WASI (preview 1) command. `src/zsign/wasi.ts` implements the system calls it needs on top of a small file system interface:

- In the browser each run gets its own web worker. The IPA is read from disk in pieces, and everything else is kept in memory.
- A service worker (`src/sw.ts`) saves the built site on the first visit, so it opens and signs offline. The page itself is loaded from the network when there is one, so updates show up at once. `bun run dev` has no service worker, use `bun run build && bun run preview` to try it.
- On the command line zsign works with the real files, but unpacks apps in memory.

| Path | Contents |
|---|---|
| `src/` | The page (React with React Compiler, so no manual `memo` or `useCallback`; styled with Tailwind CSS) and the worker that signs |
| `src/zsign/` | WASI host, in-memory file system, log parser |
| `cli/` | Command line tool |
| `zsign/` | zsign itself, a Git submodule |
| `wasi/` | C code for the POSIX functions WASI lacks, such as `mmap` |
| `scripts/` | Toolchain, WASM build, test fixtures, comparison with native zsign |
| `public/` | Files served as they are: icon, link preview, `robots.txt`, `sitemap.xml`, `llms.txt` |
| `test/` | Tests and a small unsigned app to sign |

## Limitations

- No certificate revocation check: `-C` prints the certificate but reports an OCSP error, as WASI preview 1 can't open connections.
- No `-i` (install on a device).
- Dates are always in UTC.
- The page needs Safari 16.4, Chrome 111, Firefox 128 or newer, as Tailwind CSS 4 does.
- The unpacked app and the result have to fit in memory, so IPAs of several gigabytes may fail.

## Updating zsign

```sh
git submodule update --remote zsign
bun run build:wasm && bun run test
bun run test:native   # on macOS
git add zsign
```

The versions of wasi-sdk and OpenSSL are in `scripts/versions.sh`.

## Search engines

`bun run build` renders the page into `index.html`, so its text can be read without JavaScript. The page metadata is in `index.html`, and the instructions and questions are in `src/Guide.tsx`. When the facts change, update `public/llms.txt` too.

The address `sign.delmior.com` is written in `index.html` and in `CNAME`, `robots.txt`, `sitemap.xml` and `llms.txt` in `public/`. `scripts/build-images.sh` redraws the link preview and has it as well.

## CI and deployment

`.github/workflows/build.yml` builds everything from source and runs the tests on every pull request and every push to `main`. Pushes to `main` are then deployed to GitHub Pages.

Enable Pages once in the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**, and enter the custom domain `sign.delmior.com` there. GitHub ignores `public/CNAME` when a site is deployed by a workflow.

`zsign.wasm` is attached to each run as an artifact.

## License

The code in this repository is distributed under the [MIT license](LICENSE).

`zsign.wasm` also contains zsign, distributed under the MIT license, and OpenSSL, distributed under the Apache License 2.0.
