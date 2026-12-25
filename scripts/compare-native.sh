#!/usr/bin/env bash
# Signs a test app with native zsign and with zsign.wasm; the results must be byte-identical.
# Needs macOS with the Xcode command line tools and Homebrew openssl. Certificates are throwaway.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; T="$(mktemp -d)"; T="$(cd "$T" && pwd -P)"; trap 'rm -rf "$T"' EXIT; cd "$T"
SSL="$(brew --prefix openssl)"; O="$SSL/bin/openssl"
export TZ=UTC # wasi-libc has no time zones
cp -R "$ROOT/zsign/src" "$ROOT/zsign/build" "$T/"
make -C build/macos -j4 VERSION=ref OPENSSL_INCLUDE="-I$SSL/include" OPENSSL_LIB="-L$SSL/lib -lcrypto" >/dev/null 2>&1
N="$T/bin/zsign"

# The committed app plus a big file, an unusual name and another key format.
unzip -q "$ROOT/test/fixtures/demo.ipa"; cp "$ROOT/test/fixtures/Inject.dylib" .
echo hi > "Payload/Demo.app/Файл.txt"; head -c 20000000 /dev/urandom > Payload/Demo.app/blob.bin
zip -qr demo.ipa Payload
OPENSSL="$O" "$ROOT/scripts/test-identity.sh" .
$O pkcs12 -export -legacy -inkey leaf.key -in leaf.pem -certfile ca.pem -passout pass:123456 -out legacy.p12

failed=0
check() { # name, zsign options...
  local name="$1" try; shift; mkdir "$name"
  # The signature contains the time in seconds: start both at the top of one, retry if they straddle it.
  for try in 1 2 3 4 5; do
    perl -MTime::HiRes=time,sleep -e 'sleep(1 - (time - int(time)))'
    "$N" "$@" -o "$name/n.ipa" demo.ipa > "$name/n.log" 2>&1 & local p1=$!
    bun "$ROOT/cli/zsign.ts" "$@" -o "$name/w.ipa" demo.ipa > "$name/w.log" 2>&1 & local p2=$!
    wait $p1 && wait $p2 || { echo "FAIL $name"; tail -5 "$name/w.log"; failed=1; return; }
    rm -rf "$name/n" "$name/w"; ditto -xk "$name/n.ipa" "$name/n"; ditto -xk "$name/w.ipa" "$name/w"
    diff -r "$name/n" "$name/w" > "$name/diff" 2>&1 && break
  done
  if [ -s "$name/diff" ]; then echo "FAIL $name: differs from native"; cut -c1-200 "$name/diff"; failed=1; return; fi
  codesign --verify --deep --strict -v "$name/w/Payload/Demo.app" 2> "$name/cs" || true
  grep -q 'valid on disk' "$name/cs" || { echo "FAIL $name: $(cat "$name/cs")"; failed=1; return; }
  echo "ok   $name: identical to native, codesign: valid on disk ($(sed -n 's/.*Done\. (\([0-9.]*s\).*/\1/p' "$name/n.log") native, $(sed -n 's/.*Done\. (\([0-9.]*s\).*/\1/p' "$name/w.log") wasm)"
}
check adhoc -a
check p12 -k dev.p12 -p 123456 -m dev.mobileprovision -b com.example.new -n "Новое имя" -z 6
check legacy-p12 -k legacy.p12 -p 123456 -m dev.mobileprovision
check inject -k dev.p12 -p 123456 -m dev.mobileprovision -l Inject.dylib -w -P
check edits -a -E -W -U -S -M 16.0
# An unpacked app is signed where it is.
cp -R Payload/Demo.app n.app; cp -R Payload/Demo.app w.app
"$N" -a -E n.app > folder.log 2>&1 && bun "$ROOT/cli/zsign.ts" -a -E w.app >> folder.log 2>&1 || { tail -5 folder.log; failed=1; }
if diff -r n.app w.app && [ ! -e w.app/PlugIns ] && codesign --verify --deep --strict w.app
then echo "ok   folder: identical to native"; else echo "FAIL folder"; failed=1; fi
if ! bun "$ROOT/cli/zsign.ts" -k dev.p12 -p wrong -m dev.mobileprovision -o x.ipa demo.ipa > bad.log 2>&1 && [ ! -e x.ipa ] && grep -q 'correct file and password' bad.log
then echo "ok   wrong password is refused"; else echo "FAIL wrong password:"; cat bad.log; failed=1; fi
exit $failed
