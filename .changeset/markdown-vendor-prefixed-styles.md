---
"react-email": patch
---

`<Markdown>` keeps the leading dash of vendor-prefixed styles in `markdownCustomStyles`. `WebkitTextSizeAdjust` was written as `webkit-text-size-adjust`, which email clients ignore.
