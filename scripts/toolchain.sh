#!/usr/bin/env bash
# Fetches the zsign submodule, wasi-sdk (plain clang for WASM) and OpenSSL, and builds libcrypto.
# Everything that is already in place is skipped.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/scripts/versions.sh"
mkdir -p "$ROOT/.toolchain"

fetch() { # url, sha256, directory
  [ -d "$3" ] && return
  echo "Fetching $1"
  local tmp="$3.tmp"; rm -rf "$tmp"; mkdir "$tmp"
  curl -fsSL --retry 3 -o "$tmp/archive" "$1"
  echo "$2  $tmp/archive" | shasum -a 256 -c - >/dev/null || { echo "Wrong checksum: $1" >&2; exit 1; }
  mkdir "$tmp/out"; tar -xzf "$tmp/archive" -C "$tmp/out" --strip-components=1
  mv "$tmp/out" "$3"; rm -rf "$tmp"
}

[ -d "$ROOT/zsign/src" ] || git -C "$ROOT" submodule update --init zsign

case "$(uname -s)-$(uname -m)" in
  Linux-x86_64)          PLATFORM=x86_64-linux SHA=92848e3c1e3ba924d88489232ab916af7e7ff143ae9dd5f0e437ee0ba4e88d72 ;;
  Linux-aarch64)         PLATFORM=arm64-linux  SHA=9f80f1cf1a9fcbcd205a9ac1f0a73b3e979b1f21a91838969429a4fd6401c76d ;;
  Darwin-arm64)          PLATFORM=arm64-macos  SHA=257b6c4cf1fa06006418c59e7c53a5ccf7d7020a8f18698ddef5550c17db3109 ;;
  Darwin-x86_64)         PLATFORM=x86_64-macos SHA=6499bc021cfe4d9130505ea54e3fa2334c994db8839051fb400eefbbe55f3b52 ;;
  *) echo "No wasi-sdk for $(uname -sm)" >&2; exit 1 ;;
esac
fetch "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-${WASI_SDK_VERSION%.*}/wasi-sdk-$WASI_SDK_VERSION-$PLATFORM.tar.gz" "$SHA" "$SDK"
fetch "https://github.com/openssl/openssl/releases/download/openssl-$OPENSSL_VERSION/openssl-$OPENSSL_VERSION.tar.gz" "$OPENSSL_SHA256" "$SSL"

[ -f "$SSL/libcrypto.a" ] && exit
echo "Building libcrypto"
cd "$SSL"
export CC="$SDK/bin/clang" AR="$SDK/bin/llvm-ar" RANLIB="$SDK/bin/llvm-ranlib"
build() {
  ./Configure linux-generic32 --prefix=/ssl --openssldir=/ssl --with-rand-seed=getrandom \
    no-asm no-threads no-thread-pool no-shared no-module no-dso no-engine no-async no-sock no-tests no-apps no-docs \
    no-quic no-ui-console no-secure-memory no-ktls no-afalgeng no-posix-io \
    -O3 -include "$ROOT/wasi/openssl.h" -D_WASI_EMULATED_SIGNAL -D_WASI_EMULATED_GETPID &&
    make -s -j"$JOBS" build_generated &&
    make -s -j"$JOBS" libcrypto.a
}
build > build.log 2>&1 || { tail -50 build.log >&2; exit 1; }
