---
"@react-email/editor": patch
---

Fix theme font sizes rendering larger or smaller than the size typed. They are still emitted in `em`, now relative to the parent size instead of a fixed 14px.
