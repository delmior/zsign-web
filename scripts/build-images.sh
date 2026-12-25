#!/usr/bin/env bash
# Redraws public/og.png (link preview) and public/apple-touch-icon.png from public/icon.svg. Needs Chrome on macOS.
set -euo pipefail
OUT="$(cd "$(dirname "$0")/../public" && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
draw() { # width, height, output; HTML on stdin
  { echo '<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0}</style>'; cat; } > "$T/page.html"
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --user-data-dir="$T/profile" --hide-scrollbars \
    --force-device-scale-factor=1 --window-size="$1,$2" --screenshot="$3" "file://$T/page.html" 2>/dev/null
}
cp "$OUT/icon.svg" "$T/"
# iOS rounds the corners itself, so the background has to fill the square.
draw 180 180 "$OUT/apple-touch-icon.png" <<'H'
<body style="background:#1447e6"><img src="icon.svg" width="180" height="180">
H
draw 1200 630 "$OUT/og.png" <<'H'
<body style="width:1200px;height:630px;padding:80px;background:#09090b;color:#fafafa;font-family:system-ui;display:flex;flex-direction:column;justify-content:space-between">
<div style="display:flex;align-items:center;gap:24px;font-size:40px;font-weight:600"><img src="icon.svg" width="80" height="80">zsign web</div>
<div><div style="font-size:92px;font-weight:700;line-height:1.05;letter-spacing:-2px">Sign IPA files<br>in your browser</div>
<div style="margin-top:32px;font-size:36px;color:#a1a1aa">Free, no Mac needed. Your certificate never leaves your device.</div></div>
<div style="font-size:32px;color:#51a2ff">sign.delmior.com</div>
H
