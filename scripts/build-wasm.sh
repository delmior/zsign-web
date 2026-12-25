#!/usr/bin/env bash
# zsign -> src/zsign/zsign.wasm (wasm32-wasip1) with plain clang from wasi-sdk.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/scripts/versions.sh"
OUT="$ROOT/src/zsign/zsign.wasm"
B="$ROOT/.build"; rm -rf "$B"; mkdir -p "$B/obj"; cp -R "$ROOT/zsign/src" "$B/src"
# zsign prints 64-bit values with "%ld", but long is 32 bits here. Patched in the copy only.
sed -i.orig -E 's/(#define PRId64[[:space:]]+)"ld"/\1"lld"/; s/"%ld", m_value\.v_date/"%lld", (long long)m_value.v_date/' "$B/src/common/json.cpp" "$B/src/common/util.cpp"
[ "$(cat "$B/src/common/json.cpp" "$B/src/common/util.cpp" | grep -cE 'PRId64[[:space:]]+"ld"|"%ld", m_value')" = 0 ]
VERSION="$(git -C "$ROOT/zsign" rev-parse --short=7 HEAD)-wasi"
# off_t is always 64-bit in WASI, so the plain functions are the "64" ones.
FLAGS="-O3 -Dfopen64=fopen -Dftello64=ftello -Dfseeko64=fseeko -include $ROOT/wasi/compat.h -I$ROOT/wasi/include -I$B/src -I$B/src/common -I$B/src/third-party/zlib -I$SSL/include"
{
  echo "all:"; objs=""
  for f in "$B"/src/*.cpp "$B"/src/common/*.cpp "$B"/src/third-party/zlib/*.c "$B"/src/third-party/minizip/{ioapi,zip,unzip}.c "$ROOT/wasi/compat.c"; do
    o="$B/obj/o$(echo "${f#$ROOT}" | tr / _).o"; objs="$objs $o"
    case "$f" in *.cpp) c="$SDK/bin/clang++ -std=c++11 -fno-exceptions -DZSIGN_VERSION=$VERSION";; *) c="$SDK/bin/clang";; esac
    printf '%s:\n\t@%s %s -c %s -o $@\n' "$o" "$c" "$FLAGS" "$f"
  done
  echo "all:$objs"
} > "$B/Makefile"
make -s -f "$B/Makefile" -j"$JOBS"
# The default stack is 64 KB, but zsign keeps buffers of that size on the stack.
"$SDK/bin/clang++" -O3 -fno-exceptions "$B"/obj/*.o "$SSL/libcrypto.a" -lwasi-emulated-signal -lwasi-emulated-getpid \
  -Wl,-z,stack-size=2097152 -Wl,--wrap=close -Wl,--strip-all -o "$OUT"
echo "Built src/zsign/zsign.wasm: $(wc -c < "$OUT" | tr -d ' ') bytes, zsign $VERSION"
