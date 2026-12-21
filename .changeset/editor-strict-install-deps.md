---
'@react-email/editor': patch
---

Fix the root, `/extensions` and `/ui` entry points failing to import under strict installs, such as pnpm with `autoInstallPeers: false`. The editor no longer needs `@tiptap/html` or `happy-dom` at runtime.
