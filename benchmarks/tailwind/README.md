# Benchmarks for the Tailwind component

Benchmarks for the cost of rendering an email with the `Tailwind` component. They run against the local version of
`react-email`, so build it first with `pnpm build` from the root of the repository. Set `NODE_ENV` to `production` to measure React's
production build.

| Command | What it measures |
| --- | --- |
| `pnpm with-vs-without` | The same email with Tailwind classes and with inline styles |
| `pnpm scenarios` | The first render, the same email again, concurrent renders, and many different emails in one process |
| `pnpm flamegraph-scenarios` | A flamegraph of `pnpm scenarios` |
