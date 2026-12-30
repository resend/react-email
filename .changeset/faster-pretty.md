---
"@react-email/render": patch
---

Make `pretty` about ten times faster and `render` with `pretty: true` about four times faster for typical emails, with the same output. Prettier now loads only when it is needed.
