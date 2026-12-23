---
"@react-email/editor": patch
---

Stop loading `@import` stylesheets from the theme's custom CSS on the canvas, so their rules can't style the page around the editor. The sent email keeps them, and `@font-face` still applies on the canvas.
