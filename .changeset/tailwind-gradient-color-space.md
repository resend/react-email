---
"react-email": patch
---

Fix `bg-gradient-to-*`, `bg-radial` and `bg-conic` in `<Tailwind>` so the gradient shows in email clients that don't support `in oklab`. It is now written the same way as `bg-linear-to-*`.
