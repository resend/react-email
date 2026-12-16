---
"@react-email/editor": patch
---

Fix the theme's text size not reaching recipients: the body font size is now sent in `px`, so Apple Mail and Outlook show the same size as the editor instead of their own default.
