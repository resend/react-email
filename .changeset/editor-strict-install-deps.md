---
"@react-email/editor": patch
---

Fix the root, /extensions, and /ui entry points failing to import under strict isolated installs. happy-dom, @tiptap/extension-list, and @floating-ui/dom are now declared as dependencies instead of relying on them being present as peer dependencies of other Tiptap packages.
