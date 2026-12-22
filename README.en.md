# kaneo-plugin-docs

**English** | [Русский](README.md)

An internal knowledge base (documentation) for every Kaneo workspace. The plugin adds a
**Documentation** entry to the workspace sidebar, a list of pages, and a Markdown editor.

## Features

- A separate document space per workspace (data is stored in Kaneo's plugin storage,
  i.e. in PostgreSQL, and is included in regular backups).
- Markdown pages: title, text, **Editor / Preview** tabs, GFM tables and task lists,
  safe rendering (`rehype-sanitize`).
- Editor toolbar: block type select (**Paragraph / H2 / H3 / H4**), bold, italic,
  bulleted and numbered lists, blockquote, code block, link, callout type select,
  image insertion, and document insertion.
- Enter behavior in the editor: **Enter** creates a new paragraph (inserts a blank line
  between paragraphs), **Shift+Enter** inserts a line break inside a paragraph. In lists,
  Enter continues the list; inside a code block it inserts a regular newline. When
  viewing old documents, single newlines between regular lines are also displayed as
  separate paragraphs.
- Callouts using GitHub alerts syntax:

  ```markdown
  > [!SUCCESS]
  > Block text (green block with a checkmark)
  ```

  Supported types: `SUCCESS` (green), `WARNING` (amber), `DANGER` (red), as well as
  `TIP`, `NOTE`, `IMPORTANT`, and `CAUTION`. The toolbar has a callout type select and
  a lightbulb button: if the cursor is inside an existing callout, changing the select
  immediately updates its marker (`> [!WARNING]` → `> [!DANGER]`); otherwise the
  selected type is used for the new callout.
- Images and documents are uploaded to plugin storage (up to **8 MB** per file) and
  inserted into Markdown as `![caption](url)` and `[name](url)`. Images span the full
  width of the document column, and their caption comes from `alt` (or from `title`
  when provided: `![alt](url "Caption")`); documents are downloaded on click without
  leaving the page. When uploading an image via the button, the default caption is the
  file name without its extension — you can edit it inside the square brackets.
- Documentation search: the **Search...** field in the sidebar (shortcut **Ctrl+K**,
  **Esc** clears it). It searches titles and text across all workspace pages and shows
  snippets with highlighted matches; clicking opens the document without reloading.
- Page table of contents: **Contents** is built from H2–H4 headings and displayed on
  the right (on narrow screens — as a block above the text); clicking smoothly scrolls
  to the section.
- Internal links to other documents (`?doc=<slug>`, full plugin page URLs), plugin
  files, and Kaneo pages are handled without a full page reload; external links open
  in a new tab.
- Creating, editing, and deleting pages, as well as uploading files, is available only
  to workspace administrators (`workspace: manage_settings` permission). Reading and
  downloading files is available to all workspace members (`workspace: read`).
- Permanent page links for pasting into tasks and comments:

  ```text
  /dashboard/workspace/<workspaceId>/plugin/docs/wiki?doc=<slug>
  ```

  The `slug` is generated from the title when a page is created (Russian letters are
  transliterated) and does not change on rename. The document header has a **Copy link**
  button.

## Structure

```text
src/
├── index.ts                 # definePlugin(import.meta.url)
├── server.ts                # defineServer: route registration
├── server/
│   ├── routes.ts            # REST routes /api/plugins/docs/workspaces/:workspaceId/...
│   ├── store.ts             # documents in plugin storage (doc:<id>)
│   ├── files.ts             # file storage/serving (file:<id>), 8 MB limit
│   ├── validation.ts        # Zod request schemas
│   ├── slug.ts              # unique document slugs
│   └── context.ts           # ServerContext type
├── slug.ts                  # transliteration and slugify (shared by server and web)
├── types.ts                 # shared DocRecord / DocSummary / UploadedFile types
├── web.tsx                  # defineWeb: wiki page + icon
├── web/
│   ├── docs-page.tsx        # list, view, CRUD, TOC, ?doc=, links/files
│   ├── doc-editor.tsx       # Markdown editor, toolbar, image/document uploads
│   ├── markdown.tsx         # react-markdown: callouts, heading ids, sanitize
│   └── confirm-dialog.tsx   # delete confirmation
├── web.css                  # styles based on Kaneo CSS variables (theme/dark mode)
└── css.d.ts
```

## UI and dependencies

- Base controls (`Button`, `Badge`, `Input`, `Separator`, `Skeleton`, `Spinner`) come
  from `@kaneo/plugin-sdk/ui` — these are Kaneo's own components rendered by the host.
- The rest of the layout is custom, built on Kaneo CSS variables (`--background`,
  `--foreground`, `--muted`, `--primary`, `--border`, `--radius`, etc.), so the plugin
  follows Kaneo's light/dark theme and fonts. CSS classes are prefixed with `kdocs-`
  to avoid collisions with the application styles.
- `react-markdown`, `remark-gfm`, `rehype-sanitize` (+ `hast-util-sanitize` to preserve
  heading ids and the `data-callout` attribute), and `lucide-react` are bundled into
  `dist/web/index.js`. `react`, `react-dom`, and `@tanstack/react-query` are provided
  by Kaneo.

## Kaneo version

The plugin requires **Kaneo with plugin API support** (`engines.kaneo: >=2.53.0 <3`).

Note: the stable image `ghcr.io/usekaneo/kaneo:2.53.0` (revision `eefc0f2`) does not yet
include the plugin host — the plugin system appeared on `main` later (at build time this
is commit `5ee922e`, image `nightly-5ee922e`, internal version 2.53.0). The plugin
sources and `vendor/kaneo-plugin-sdk-0.1.0.tgz` are built from `@kaneo/plugin-sdk` and
`@kaneo/config` of that commit (the packages are not published to npm yet).

When Kaneo with the plugin API is released as stable, update the image tag and, if
needed, replace `vendor/kaneo-plugin-sdk-0.1.0.tgz` with the npm package.

## Build

```bash
npm install
npm run typecheck
npm run build
```

`kaneo-plugin build` writes:

```text
dist/index.js / dist/index.d.ts   plugin factory for kaneo.config.mjs
dist/server.js                    server entry (all dependencies bundled)
dist/web/index.js / index.css     browser entry
```

## Installation

1. Build and pack the plugin:

   ```bash
   npm install
   npm run typecheck
   npm run build
   npm pack
   ```

   This creates `kaneo-plugin-docs-<version>.tgz` in the current directory.

2. Next to the Kaneo instance's `compose.yml`, create a plugin directory, e.g.
   `my-kaneo`, and install the tarball there:

   ```bash
   mkdir -p my-kaneo
   cd my-kaneo
   npm init -y
   npm pkg set type=module
   npm install ../kaneo-plugin-docs-<version>.tgz
   ```

   Create `my-kaneo/kaneo.config.mjs` that declares the plugin:

   ```js
   import docs from "kaneo-plugin-docs";

   export default {
     plugins: [docs()],
   };
   ```

3. Add the `./my-kaneo:/kaneo:ro` volume to the `kaneo` service in `compose.yml` and
   use a Kaneo image with the plugin API. Recreate the container:

   ```bash
   docker compose up -d --force-recreate kaneo
   ```

   Then enable the plugin: **Settings → Workspace → Plugins → Документация**
   (Documentation).

Dry-run check without starting the app (for images with the CLI):

```bash
docker run --rm -v "$PWD/my-kaneo:/kaneo:ro" \
  ghcr.io/usekaneo/kaneo:nightly-5ee922e kaneo plugin check
```

## Data and API

Documents are stored in workspace plugin storage under `doc:<id>` keys. Record:

```json
{
  "id": "uuid",
  "title": "Title",
  "slug": "title",
  "content": "# Markdown",
  "createdAt": "ISO",
  "updatedAt": "ISO",
  "createdBy": "userId",
  "updatedBy": "userId"
}
```

Routes (mounted under `/api/plugins/docs`):

| Method | Path | Access |
| --- | --- | --- |
| `GET` | `/workspaces/:workspaceId/access` | `workspace: manage_settings` (used by UI to decide whether to show editing controls; otherwise 403) |
| `GET` | `/workspaces/:workspaceId/docs` | `workspace: read` |
| `GET` | `/workspaces/:workspaceId/docs/:idOrSlug` | `workspace: read` |
| `GET` | `/workspaces/:workspaceId/search?q=...` | `workspace: read` |
| `POST` | `/workspaces/:workspaceId/docs` | `workspace: manage_settings` |
| `PUT` | `/workspaces/:workspaceId/docs/:docId` | `workspace: manage_settings` |
| `DELETE` | `/workspaces/:workspaceId/docs/:docId` | `workspace: manage_settings` |
| `POST` | `/workspaces/:workspaceId/files` | `workspace: manage_settings` |
| `GET` | `/workspaces/:workspaceId/files/:fileId` | `workspace: read` |

Document `POST` body: `{ "title": "...", "content": "..." }`; `PUT`: any of `title`,
`content`. Limits: title up to 200 characters, text up to 200,000 characters, and no
more than 1,000 documents per workspace.

File `POST` body: `{ "name": "...", "mimeType": "image/png", "dataBase64": "..." }`;
response — `{ "file": { "id", "name", "mimeType", "size", "url" } }`. Limit — 8 MB per
file (nginx in the Kaneo image allows request bodies up to 25 MB). File `GET` serves
images inline and other files as attachments with `Content-Disposition`.

## First-version limitations

- No section tree, tags, version history, or templates.
- No uploaded file management (listing/deletion) and no file-to-document binding:
  files remain in storage after a document is deleted.
- No real-time collaborative editing (the last saved version wins).
- The slug cannot be edited manually after a page is created.
- Callouts have no separate title (icon and text only).
