import { randomUUID } from "node:crypto";
import type { PluginStorage } from "@kaneo/plugin-sdk/server";

const FILE_PREFIX = "file:";
export const MAX_FILE_BYTES = 8 * 1024 * 1024;

export type StoredFile = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataBase64: string;
  createdAt: string;
  createdBy: string | null;
};

function isStoredFile(value: unknown): value is StoredFile {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Partial<StoredFile>;
  return (
    typeof record.id === "string" &&
    typeof record.name === "string" &&
    typeof record.mimeType === "string" &&
    typeof record.size === "number" &&
    typeof record.dataBase64 === "string" &&
    typeof record.createdAt === "string"
  );
}

function fileKey(id: string): string {
  return `${FILE_PREFIX}${id}`;
}

export function normalizeMimeType(raw: string | undefined): string {
  const value = (raw ?? "").trim().toLowerCase();
  if (
    value &&
    /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(value)
  ) {
    return value;
  }
  return "application/octet-stream";
}

export function normalizeBase64(raw: string): string | null {
  const withoutPrefix = raw.replace(/^data:[^;,]+;base64,/, "");
  const clean = withoutPrefix.replace(/\s+/g, "");
  if (!clean || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) return null;
  return clean;
}

export async function saveFile(
  storage: PluginStorage,
  input: {
    name: string;
    mimeType: string;
    size: number;
    dataBase64: string;
  },
  userId: string | null,
): Promise<StoredFile> {
  const file: StoredFile = {
    id: randomUUID(),
    name: input.name,
    mimeType: input.mimeType,
    size: input.size,
    dataBase64: input.dataBase64,
    createdAt: new Date().toISOString(),
    createdBy: userId,
  };
  await storage.set(fileKey(file.id), file);
  return file;
}

export async function getFile(
  storage: PluginStorage,
  id: string,
): Promise<StoredFile | undefined> {
  const file = await storage.get<StoredFile>(fileKey(id));
  return isStoredFile(file) ? file : undefined;
}

export function contentDisposition(name: string, inline: boolean): string {
  const encoded = encodeURIComponent(name).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  const fallback = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${inline ? "inline" : "attachment"}; filename="${fallback || "file"}"; filename*=UTF-8''${encoded}`;
}
