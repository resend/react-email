---
"@react-email/render": patch
---

Make `pretty`, and `render` with `pretty: true`, about ten times faster for typical emails, with the same output. Prettier now only loads for custom options and for HTML the new formatter doesn't cover.
