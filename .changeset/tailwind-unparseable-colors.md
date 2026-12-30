---
"react-email": patch
---

Fix `<Tailwind>` throwing on every later render once one email used a color it can't convert, such as `oklch(62% 19% 260)` or `rgb(var(--brand))`. Such colors are now left as written.
