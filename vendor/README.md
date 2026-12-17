# Vendored runtime libraries

A bundle installed from a local directory is linked into the profile, so its
bare imports resolve from the bundle's own directory rather than from the
profile's `node_modules`. The Host half therefore carries the two small
libraries its configuration schema needs, copied verbatim from the running
installation:

| Library | Version | License | Files |
|---|---|---|---|
| `@deepseek-ai/schemastery` | 3.20.0 | MIT | `package.json`, `lib/index.mjs`, `LICENSE` |
| `@deepseek-ai/cosmokit` | 1.10.0 | MIT | `package.json`, `lib/index.js`, `LICENSE` |

`schemastery` imports `cosmokit` by package name, so both sit under
`vendor/node_modules` exactly as an installed layout would place them. The
licenses of both MIT libraries are kept beside their files. Nothing here is
modified; the copies are byte-identical to the installation they came from.
