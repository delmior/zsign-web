# Sourced by the other scripts. After changing WASI_SDK_VERSION, update its checksums in toolchain.sh.
WASI_SDK_VERSION=35.0
OPENSSL_VERSION=3.5.10
OPENSSL_SHA256=809c73022dfbda5dc7c6c6908cb838d59cbbace61c02f4e6b5cbf0b3c456ca03

SDK="$ROOT/.toolchain/wasi-sdk-$WASI_SDK_VERSION"
SSL="$ROOT/.toolchain/openssl-$OPENSSL_VERSION"
JOBS="$(getconf _NPROCESSORS_ONLN)"
