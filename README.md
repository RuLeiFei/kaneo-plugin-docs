# kaneo-plugin-docs

**Русский** | [English](README.en.md)

Внутренняя база знаний (документация) для каждого воркспейса Kaneo. Плагин добавляет
пункт **«Документация»** в сайдбар воркспейса, список страниц и Markdown-редактор.

## Что умеет

- Отдельное пространство документов в каждом воркспейсе (данные лежат в plugin storage
  Kaneo, то есть в PostgreSQL и попадают в общие бэкапы).
- Markdown-страницы: заголовок, текст, вкладки «Редактор» / «Предпросмотр», GFM-таблицы
  и чекбоксы, безопасный рендер (`rehype-sanitize`).
- Тулбар редактора: селект типа блока (**Параграф / H2 / H3 / H4**), жирный, курсив,
  маркированный и нумерованный списки, цитата, блок кода, ссылка, селект типа блока
  внимания, вставка изображения и вставка документа.
- Поведение Enter в редакторе: **Enter** создаёт новый абзац (вставляет пустую строку
  между абзацами), **Shift+Enter** — перенос строки внутри абзаца. В списках Enter
  продолжает список, в блоке кода вставляет обычный перенос. При просмотре одиночные
  переносы между обычными строками старых документов тоже отображаются как отдельные
  абзацы.
- Блоки внимания в синтаксисе GitHub alerts:

  ```markdown
  > [!SUCCESS]
  > Текст блока (зелёный блок с галочкой)
  ```

  Поддерживаются типы `SUCCESS` (зелёный), `WARNING` (жёлтый), `DANGER` (красный),
  а также `TIP`, `NOTE`, `IMPORTANT`, `CAUTION`. В тулбаре есть селект типа блока
  внимания и кнопка с лампочкой: если курсор находится внутри существующего блока,
  смена типа в селекте сразу меняет его маркер (`> [!WARNING]` → `> [!DANGER]`);
  иначе выбранный тип используется для нового блока.
- Изображения и документы загружаются в plugin storage (до **8 МБ** на файл) и
  вставляются в Markdown как `![подпись](url)` и `[имя](url)`. Изображения занимают
  всю ширину колонки документа, подпись под ним берётся из `alt` (или из `title`,
  если указан: `![альт](url "Подпись")`); документы скачиваются по клику без ухода
  со страницы. При загрузке изображения через кнопку подписью по умолчанию становится
  имя файла без расширения — его можно изменить в квадратных скобках.
- Поиск по документации: поле «Поиск...» в сайдбаре (горячая клавиша **Ctrl+K**,
  **Esc** очищает). Ищет по заголовкам и тексту всех страниц воркспейса, показывает
  сниппеты с подсветкой совпадений; клик открывает документ без перезагрузки.
- Содержание страницы («Содержание») строится по заголовкам H2–H4 и показывается
  справа (на узких экранах — блоком над текстом); клик плавно прокручивает к разделу.
- Внутренние ссылки на другие документы (`?doc=<slug>`, полные ссылки на страницу
  плагина), файлы плагина и страницы Kaneo обрабатываются без полной перезагрузки
  страницы; внешние ссылки открываются в новой вкладке.
- Создавать, редактировать и удалять страницы, а также загружать файлы могут только
  администраторы воркспейса (право `workspace: manage_settings`). Читать и скачивать
  файлы могут все участники воркспейса (`workspace: read`).
- Постоянные ссылки на страницы для вставки в задачи и комментарии:

  ```text
  /dashboard/workspace/<workspaceId>/plugin/docs/wiki?doc=<slug>
  ```

  `slug` создаётся из заголовка при создании страницы (русские буквы транслитерируются)
  и не меняется при переименовании. В шапке документа есть кнопка «Скопировать ссылку».

## Структура

```text
src/
├── index.ts                 # definePlugin(import.meta.url)
├── server.ts                # defineServer: регистрация роутов
├── server/
│   ├── routes.ts            # REST-роуты /api/plugins/docs/workspaces/:workspaceId/...
│   ├── store.ts             # хранение документов в plugin storage (doc:<id>)
│   ├── files.ts             # хранение/выдача файлов (file:<id>), лимит 8 МБ
│   ├── validation.ts        # Zod-схемы запросов
│   ├── slug.ts              # уникальные slug документов
│   └── context.ts           # тип ServerContext
├── slug.ts                  # транслитерация и slugify (общие для server и web)
├── types.ts                 # общие типы DocRecord / DocSummary / UploadedFile
├── web.tsx                  # defineWeb: страница wiki + иконка
├── web/
│   ├── docs-page.tsx        # список, просмотр, CRUD, TOC, ?doc=, ссылки/файлы
│   ├── doc-editor.tsx       # Markdown-редактор, тулбар, загрузка изображений/документов
│   ├── markdown.tsx         # react-markdown: callout-блоки, id заголовков, sanitize
│   └── confirm-dialog.tsx   # подтверждение удаления
├── web.css                  # стили на CSS-переменных Kaneo (тема/тёмный режим)
└── css.d.ts
```

## UI и зависимости

- Базовые контролы (`Button`, `Badge`, `Input`, `Separator`, `Skeleton`, `Spinner`)
  берутся из `@kaneo/plugin-sdk/ui` — это собственные компоненты Kaneo, которые
  рендерит хост.
- Остальная вёрстка — собственная, на CSS-переменных Kaneo (`--background`,
  `--foreground`, `--muted`, `--primary`, `--border`, `--radius` и т.д.), поэтому
  плагин следует светлой/тёмной теме и шрифтам Kaneo. CSS-классы имеют префикс
  `kdocs-`, чтобы не конфликтовать со стилями приложения.
- `react-markdown`, `remark-gfm`, `rehype-sanitize` (+ `hast-util-sanitize` для
  сохранения id заголовков и атрибута `data-callout`), `lucide-react` бандлятся в
  `dist/web/index.js`. `react`, `react-dom` и `@tanstack/react-query` плагин берёт
  из Kaneo.

## Версия Kaneo

Плагин требует **Kaneo с поддержкой plugin API** (`engines.kaneo: >=2.53.0 <3`).

Важно: стабильный образ `ghcr.io/usekaneo/kaneo:2.53.0` (revision `eefc0f2`) ещё не
содержит plugin host — система плагинов появилась в `main` позже (на момент сборки это
commit `5ee922e`, образ `nightly-5ee922e`, версия внутри — 2.53.0). Исходники плагина и
`vendor/kaneo-plugin-sdk-0.1.0.tgz` собраны из `@kaneo/plugin-sdk` и `@kaneo/config`
этого коммита (пакеты пока не опубликованы в npm).

Когда Kaneo с plugin API выйдет в стабильном релизе — обновите тег образа и при
необходимости замените `vendor/kaneo-plugin-sdk-0.1.0.tgz` на пакет из npm.

## Сборка

```bash
npm install
npm run typecheck
npm run build
```

`kaneo-plugin build` пишет:

```text
dist/index.js / dist/index.d.ts   фабрика плагина для kaneo.config.mjs
dist/server.js                    серверная часть (все зависимости внутри)
dist/web/index.js / index.css     браузерная часть
```

## Установка

1. Собрать и упаковать плагин:

   ```bash
   npm install
   npm run typecheck
   npm run build
   npm pack
   ```

   В текущем каталоге появится `kaneo-plugin-docs-<version>.tgz`.

2. Рядом с `compose.yml` инстанса Kaneo создать каталог для плагинов, например
   `my-kaneo`, и установить туда tarball:

   ```bash
   mkdir -p my-kaneo
   cd my-kaneo
   npm init -y
   npm pkg set type=module
   npm install ../kaneo-plugin-docs-<version>.tgz
   ```

   Создать `my-kaneo/kaneo.config.mjs`, который объявляет плагин:

   ```js
   import docs from "kaneo-plugin-docs";

   export default {
     plugins: [docs()],
   };
   ```

3. В `compose.yml` сервису `kaneo` добавить volume `./my-kaneo:/kaneo:ro` и
   использовать образ Kaneo с plugin API. Пересоздать контейнер:

   ```bash
   docker compose up -d --force-recreate kaneo
   ```

   После запуска включить плагин: **Settings → Workspace → Plugins → Документация**.

Проверка без запуска (для образа с CLI):

```bash
docker run --rm -v "$PWD/my-kaneo:/kaneo:ro" \
  ghcr.io/usekaneo/kaneo:nightly-5ee922e kaneo plugin check
```

## Данные и API

Документы хранятся в plugin storage воркспейса под ключами `doc:<id>`. Запись:

```json
{
  "id": "uuid",
  "title": "Заголовок",
  "slug": "zagolovok",
  "content": "# Markdown",
  "createdAt": "ISO",
  "updatedAt": "ISO",
  "createdBy": "userId",
  "updatedBy": "userId"
}
```

Роуты (монтируются под `/api/plugins/docs`):

| Метод | Путь | Доступ |
| --- | --- | --- |
| `GET` | `/workspaces/:workspaceId/access` | `workspace: manage_settings` (используется UI, чтобы понять, показывать ли редактирование; иначе 403) |
| `GET` | `/workspaces/:workspaceId/docs` | `workspace: read` |
| `GET` | `/workspaces/:workspaceId/docs/:idOrSlug` | `workspace: read` |
| `GET` | `/workspaces/:workspaceId/search?q=...` | `workspace: read` |
| `POST` | `/workspaces/:workspaceId/docs` | `workspace: manage_settings` |
| `PUT` | `/workspaces/:workspaceId/docs/:docId` | `workspace: manage_settings` |
| `DELETE` | `/workspaces/:workspaceId/docs/:docId` | `workspace: manage_settings` |
| `POST` | `/workspaces/:workspaceId/files` | `workspace: manage_settings` |
| `GET` | `/workspaces/:workspaceId/files/:fileId` | `workspace: read` |

Тело `POST` документа: `{ "title": "...", "content": "..." }`; `PUT`: любые из `title`,
`content`. Ограничения: заголовок до 200 символов, текст до 200 000 символов, не более
1000 документов на воркспейс.

Тело `POST` файла: `{ "name": "...", "mimeType": "image/png", "dataBase64": "..." }`;
ответ — `{ "file": { "id", "name", "mimeType", "size", "url" } }`. Лимит — 8 МБ на файл
(nginx в образе Kaneo разрешает тела до 25 МБ). `GET` файла отдаёт изображения inline,
остальные файлы — как attachment с `Content-Disposition`.

## Ограничения первой версии

- Нет дерева разделов, тегов, истории версий и шаблонов.
- Нет управления загруженными файлами (списка/удаления) и привязки файла к документу:
  файл остаётся в хранилище после удаления документа.
- Нет совместного редактирования в реальном времени (последняя сохранённая версия
  побеждает).
- Slug не редактируется вручную после создания страницы.
- В блоке внимания нет отдельного заголовка (только иконка и текст).
