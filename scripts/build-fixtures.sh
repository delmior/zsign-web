#!/usr/bin/env bash
# Rebuilds test/fixtures: an unsigned iOS app with a framework and an extension, and a dylib to inject.
# Needs macOS with Xcode. The results are committed, so the tests also run where Xcode is missing.
set -euo pipefail
OUT="$(cd "$(dirname "$0")/../test/fixtures" && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT; cd "$T"
A=Payload/Demo.app; mkdir -p $A/Frameworks/Foo.framework $A/PlugIns/Ext.appex
cc() { xcrun --sdk iphoneos clang -miphoneos-version-min=15.0 -arch arm64 "$@"; }
echo 'int foo(void){return 0;}' > foo.c
echo 'extern int foo(void); int main(void){return foo();}' > main.c
echo 'int main(void){return 0;}' > ext.c
cc -arch arm64e -dynamiclib foo.c -install_name @rpath/Foo.framework/Foo -o $A/Frameworks/Foo.framework/Foo
cc main.c $A/Frameworks/Foo.framework/Foo -rpath @executable_path/Frameworks -o $A/Demo
cc ext.c -o $A/PlugIns/Ext.appex/Ext
cc -dynamiclib foo.c -install_name @executable_path/Inject.dylib -o "$OUT/Inject.dylib"
info() { # file, bundle id, executable, package type
  cat > "$1" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>$2</string>
<key>CFBundleExecutable</key><string>$3</string>
<key>CFBundleName</key><string>$3</string>
<key>CFBundlePackageType</key><string>$4</string>
<key>CFBundleVersion</key><string>1</string>
<key>MinimumOSVersion</key><string>15.0</string>
<key>Big</key><integer>5000000000</integer>
<key>Late</key><date>2045-01-02T03:04:05Z</date>
</dict></plist>
PLIST
}
info $A/Info.plist com.example.demo Demo APPL
info $A/Frameworks/Foo.framework/Info.plist com.example.foo Foo FMWK
info $A/PlugIns/Ext.appex/Info.plist com.example.demo.ext Ext 'XPC!'
plutil -convert binary1 $A/Info.plist # as Xcode does
echo hi > $A/readme.txt; : > $A/empty
rm -f "$OUT/demo.ipa"; zip -qrX "$OUT/demo.ipa" Payload
ls -la "$OUT"
