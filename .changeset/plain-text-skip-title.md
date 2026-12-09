---
"@react-email/render": patch
---

fix(render): leave the `<title>` out of plain text, so `<Preview>` text no longer leads the plain-text version when the title renders inside `<body>`, as it does on React 18
