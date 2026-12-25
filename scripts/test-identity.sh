#!/usr/bin/env bash
# Makes a throwaway signing identity in the given directory: ca.pem, dev.p12 (password 123456), dev.mobileprovision.
set -euo pipefail
cd "$1"; O="${OPENSSL:-openssl}"
"$O" req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.pem -days 3650 -subj "/CN=zsign-wasm Test CA" 2>/dev/null
"$O" req -newkey rsa:2048 -nodes -keyout leaf.key -out leaf.csr -subj "/CN=iPhone Developer: Test (TESTTEAM01)/OU=TESTTEAM01" 2>/dev/null
printf 'keyUsage=critical,digitalSignature\nextendedKeyUsage=critical,codeSigning\n' > leaf.cnf
"$O" x509 -req -in leaf.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 3000 -extfile leaf.cnf -out leaf.pem 2>/dev/null
"$O" pkcs12 -export -inkey leaf.key -in leaf.pem -certfile ca.pem -passout pass:123456 -out dev.p12
cat > profile.plist <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>DeveloperCertificates</key><array><data>$("$O" x509 -in leaf.pem -outform DER | base64 | tr -d '\n')</data></array>
<key>Entitlements</key><dict><key>application-identifier</key><string>TESTTEAM01.*</string><key>get-task-allow</key><true/></dict>
<key>TeamIdentifier</key><array><string>TESTTEAM01</string></array>
</dict></plist>
PLIST
"$O" cms -sign -in profile.plist -signer leaf.pem -inkey leaf.key -nodetach -binary -outform DER -out dev.mobileprovision
