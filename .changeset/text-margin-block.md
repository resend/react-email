---
"react-email": patch
---

`<Text>` respects `marginBlock`, `marginBlockStart` and `marginBlockEnd` in `style`. The default 16px margins were written after them, so `marginBlock: 0` had no effect.
