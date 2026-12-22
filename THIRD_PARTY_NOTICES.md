# Third-party notices

This project is licensed under the MIT License (see `LICENSE`).

## Kaneo plugin SDK

`vendor/kaneo-plugin-sdk-0.1.0.tgz` contains `@kaneo/plugin-sdk`, built from the
[Kaneo](https://github.com/usekaneo/kaneo) repository at commit `5ee922e`.
Kaneo's plugin SDK is distributed under the MIT License; the full license text
is included inside the tarball (`package/LICENSE`).

Kaneo is a trademark of its respective owners. This plugin is not an official
Kaneo product and is not affiliated with or endorsed by the Kaneo team.

## Bundled dependencies

The web and server bundles in `dist/` include third-party dependencies listed
in `package.json` / `package-lock.json` (for example `react-markdown`,
`remark-gfm`, `remark-breaks`, `rehype-sanitize`, `hast-util-sanitize`,
`lucide-react`, `zod`). These packages are distributed under their respective
open-source licenses (mostly MIT). When redistributing built bundles, keep
their license notices as required by those licenses.
