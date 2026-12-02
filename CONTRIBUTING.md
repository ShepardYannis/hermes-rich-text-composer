# Contributing

Use Node.js 24. Run `npm ci --ignore-scripts`, `npm run build`, `npm test`, and `powershell.exe -NoProfile -File tests/test-zip.ps1` on Windows. Commit the generated bundle with source updates and test in an isolated Hermes profile using synthetic material. Describe compatibility, tests and affected translations in the PR. Use the [security policy](SECURITY.md) for vulnerabilities.

For changes to draft transfer, exercise an independently recovered source, a confirmed active destination and an ambiguous destination. Verify native text preservation and avoid sending test messages. Identify the tested host build and distinguish current checks from earlier candidate evidence.


The frozen 1.0.0 ZIP was created with PowerShell 7.6.9. Windows PowerShell 5.1 also produces repeatable ZIPs with identical plugin files, using a different compressed byte stream. CI exercises both environments and compares the release ZIP to the reviewed SHA-256.
