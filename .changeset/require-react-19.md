---
"react-email": major
"@react-email/render": major
"@react-email/editor": major
---

Drop support for React 18. React 19 is now the minimum version.

### How to migrate

1. Update React with `npm install react@19 react-dom@19`, plus `@types/react@19` and `@types/react-dom@19` if you use TypeScript. The [React 19 upgrade guide](https://react.dev/blog/2024/04/25/react-19-upgrade-guide) covers the rest of your app.
2. Update your React Email packages to their latest versions.

If you can't move to React 19 yet, stay on `react-email@6`, `@react-email/render@2` and `@react-email/editor@1`.
