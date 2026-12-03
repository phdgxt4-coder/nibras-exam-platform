#!/bin/bash
# Runs the full UI test against the local Firebase emulators (Auth + Firestore) with firestore.rules applied.
set -e
rm -rf /tmp/nc && mkdir /tmp/nc && cp -r index.html css js /tmp/nc/
echo "export default { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'nibras-test', appId: 'x', emulator: true };" > /tmp/nc/js/firebase-config.js
npx firebase emulators:exec --only auth,firestore --project nibras-test "bash -c 'cd /tmp/nc && python3 -m http.server 8098 >/dev/null 2>&1 & SP=\$!; cd - >/dev/null; node test/e2e-cloud.mjs; RC=\$?; kill \$SP; exit \$RC'"
