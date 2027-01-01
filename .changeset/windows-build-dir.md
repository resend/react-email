---
'react-email': patch
---

Fix `email build` failing when `--dir` is written with backslashes on Windows, such as `.\src\emails`, or contains a quote.
