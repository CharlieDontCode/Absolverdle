# Vendored Embedded App SDK

This folder contains the ESM build of Discord's first-party Embedded App SDK,
vendored so the Activity has no runtime CDN dependency and works with Discord's
Activity proxy/CSP.

- Package: `@discord/embedded-app-sdk`
- Version: `2.5.0`
- Source: https://www.npmjs.com/package/@discord/embedded-app-sdk (via jsDelivr)
- Entry point: `output/index.mjs`
- License: MIT (see `LICENSE.md`)

Only the `.mjs` runtime files from the package's `output/` directory are kept.
To upgrade, download the new package's `output/**/*.mjs` files and `LICENSE.md`
into this folder.
