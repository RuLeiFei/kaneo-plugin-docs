import type { Context } from "hono";
import type { PluginEnv } from "@kaneo/plugin-sdk/server";
import type { Kaneo } from "./context.js";
import {
  createDoc,
  deleteDoc,
  findDoc,
  listDocs,
  searchDocs,
  toDocSummary,
  updateDoc,
} from "./store.js";
import {
  contentDisposition,
  getFile,
  MAX_FILE_BYTES,
  normalizeBase64,
  normalizeMimeType,
  saveFile,
} from "./files.js";
import { createDocSchema, updateDocSchema, uploadFileSchema } from "./validation.js";

async function readJson(c: Context<PluginEnv>): Promise<unknown> {
  return c.req.json().catch(() => null);
}

export function registerRoutes(kaneo: Kaneo) {
  const base = "/workspaces/:workspaceId";
  const canRead = kaneo.guard.workspace("workspaceId", {
    workspace: ["read"],
  });
  const canEdit = kaneo.guard.workspace("workspaceId", {
    workspace: ["manage_settings"],
  });

  // Lets the web entry know whether to show editing controls. Non-admins get
  // a 403 from the guard, which the UI treats as read-only access.
  kaneo.routes.get(`${base}/access`, canEdit, (c) =>
    c.json({ canEdit: true }),
  );

  kaneo.routes.get(`${base}/docs`, canRead, async (c) => {
    const docs = await listDocs(kaneo.storage(c.get("workspaceId")));
    return c.json({ docs: docs.map(toDocSummary) });
  });

  kaneo.routes.get(`${base}/search`, canRead, async (c) => {
    const query = (c.req.query("q") ?? "").slice(0, 200);
    const results = await searchDocs(kaneo.storage(c.get("workspaceId")), query);
    return c.json({ results });
  });

  kaneo.routes.get(`${base}/docs/:docRef`, canRead, async (c) => {
    const doc = await findDoc(
      kaneo.storage(c.get("workspaceId")),
      c.req.param("docRef"),
    );
    if (!doc) return c.json({ message: "Документ не найден" }, 404);
    return c.json({ doc });
  });

  kaneo.routes.post(`${base}/docs`, canEdit, async (c) => {
    const body = createDocSchema.safeParse(await readJson(c));
    if (!body.success) {
      return c.json(
        {
          message:
            "Укажите заголовок (до 200 символов) и текст (до 200 000 символов)",
        },
        400,
      );
    }
    const doc = await createDoc(
      kaneo.storage(c.get("workspaceId")),
      body.data,
      c.get("userId") ?? null,
    );
    if (!doc) {
      return c.json(
        { message: "В воркспейсе уже достигнут лимит документов (1000)" },
        409,
      );
    }
    return c.json({ doc }, 201);
  });

  kaneo.routes.put(`${base}/docs/:docId`, canEdit, async (c) => {
    const body = updateDocSchema.safeParse(await readJson(c));
    if (!body.success) {
      return c.json(
        { message: "Проверьте заголовок и текст документа" },
        400,
      );
    }
    const doc = await updateDoc(
      kaneo.storage(c.get("workspaceId")),
      c.req.param("docId"),
      body.data,
      c.get("userId") ?? null,
    );
    if (!doc) return c.json({ message: "Документ не найден" }, 404);
    return c.json({ doc });
  });

  kaneo.routes.delete(`${base}/docs/:docId`, canEdit, async (c) => {
    const deleted = await deleteDoc(
      kaneo.storage(c.get("workspaceId")),
      c.req.param("docId"),
    );
    if (!deleted) return c.json({ message: "Документ не найден" }, 404);
    return c.json({ ok: true });
  });

  kaneo.routes.post(`${base}/files`, canEdit, async (c) => {
    const parsed = uploadFileSchema.safeParse(await readJson(c));
    if (!parsed.success) {
      return c.json(
        { message: "Укажите название файла и его содержимое (до 8 МБ)" },
        400,
      );
    }
    const cleanBase64 = normalizeBase64(parsed.data.dataBase64);
    if (!cleanBase64) {
      return c.json({ message: "Файл повреждён или пуст" }, 400);
    }
    const bytes = Buffer.from(cleanBase64, "base64");
    if (bytes.length === 0) {
      return c.json({ message: "Файл пуст" }, 400);
    }
    if (bytes.length > MAX_FILE_BYTES) {
      return c.json({ message: "Файл больше 8 МБ" }, 413);
    }
    const workspaceId = c.get("workspaceId");
    const file = await saveFile(
      kaneo.storage(workspaceId),
      {
        name: parsed.data.name,
        mimeType: normalizeMimeType(parsed.data.mimeType),
        size: bytes.length,
        dataBase64: cleanBase64,
      },
      c.get("userId") ?? null,
    );
    return c.json(
      {
        file: {
          id: file.id,
          name: file.name,
          mimeType: file.mimeType,
          size: file.size,
          url: `/api/plugins/${kaneo.plugin.id}/workspaces/${workspaceId}/files/${file.id}`,
        },
      },
      201,
    );
  });

  kaneo.routes.get(`${base}/files/:fileId`, canRead, async (c) => {
    const file = await getFile(
      kaneo.storage(c.get("workspaceId")),
      c.req.param("fileId"),
    );
    if (!file) return c.json({ message: "Файл не найден" }, 404);
    const bytes = Buffer.from(file.dataBase64, "base64");
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(bytes.length),
        "Content-Disposition": contentDisposition(
          file.name,
          file.mimeType.startsWith("image/"),
        ),
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  });
}
