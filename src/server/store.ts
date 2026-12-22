import { randomUUID } from "node:crypto";
import type { PluginStorage } from "@kaneo/plugin-sdk/server";
import type { DocRecord, DocSearchResult, DocSummary } from "../types.js";
import { uniqueSlug } from "./slug.js";

const DOC_PREFIX = "doc:";
export const MAX_DOCS = 1000;

function isDocRecord(value: unknown): value is DocRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Partial<DocRecord>;
  return (
    typeof record.id === "string" &&
    typeof record.title === "string" &&
    typeof record.slug === "string" &&
    typeof record.content === "string" &&
    typeof record.createdAt === "string" &&
    typeof record.updatedAt === "string"
  );
}

function docKey(id: string): string {
  return `${DOC_PREFIX}${id}`;
}

export async function listDocs(storage: PluginStorage): Promise<DocRecord[]> {
  const entries = await storage.list<DocRecord>({
    prefix: DOC_PREFIX,
    limit: MAX_DOCS,
  });
  return entries
    .map((entry) => entry.value)
    .filter(isDocRecord)
    .sort((a, b) =>
      a.title.localeCompare(b.title, "ru", { sensitivity: "base" }),
    );
}

export function toDocSummary(doc: DocRecord): DocSummary {
  return {
    id: doc.id,
    title: doc.title,
    slug: doc.slug,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function findDoc(
  storage: PluginStorage,
  idOrSlug: string,
): Promise<DocRecord | undefined> {
  const byId = await storage.get<DocRecord>(docKey(idOrSlug));
  if (isDocRecord(byId)) return byId;
  const docs = await listDocs(storage);
  return docs.find((doc) => doc.slug === idOrSlug);
}

export async function createDoc(
  storage: PluginStorage,
  input: { title: string; content: string },
  userId: string | null,
): Promise<DocRecord | null> {
  const docs = await listDocs(storage);
  if (docs.length >= MAX_DOCS) return null;
  const now = new Date().toISOString();
  const doc: DocRecord = {
    id: randomUUID(),
    title: input.title,
    slug: uniqueSlug(
      input.title,
      docs.map((item) => item.slug),
    ),
    content: input.content,
    createdAt: now,
    updatedAt: now,
    createdBy: userId,
    updatedBy: userId,
  };
  await storage.set(docKey(doc.id), doc);
  return doc;
}

export async function updateDoc(
  storage: PluginStorage,
  id: string,
  input: { title?: string; content?: string },
  userId: string | null,
): Promise<DocRecord | undefined> {
  const existing = await storage.get<DocRecord>(docKey(id));
  if (!isDocRecord(existing)) return undefined;
  const updated: DocRecord = {
    ...existing,
    title: input.title ?? existing.title,
    content: input.content ?? existing.content,
    updatedAt: new Date().toISOString(),
    updatedBy: userId,
  };
  await storage.set(docKey(id), updated);
  return updated;
}

export async function deleteDoc(
  storage: PluginStorage,
  id: string,
): Promise<boolean> {
  const existing = await storage.get<DocRecord>(docKey(id));
  if (!isDocRecord(existing)) return false;
  await storage.delete(docKey(id));
  return true;
}

function normalizeForSearch(value: string): string {
  return value.toLocaleLowerCase("ru").replace(/\s+/g, " ");
}

function buildSnippet(content: string, terms: string[]): string {
  const compact = content.replace(/\s+/g, " ").trim();
  if (!compact) return "";
  const lower = compact.toLocaleLowerCase("ru");
  let matchIndex = -1;
  let matchLength = 0;
  for (const term of terms) {
    const index = lower.indexOf(term);
    if (index !== -1 && (matchIndex === -1 || index < matchIndex)) {
      matchIndex = index;
      matchLength = term.length;
    }
  }
  if (matchIndex === -1) {
    return compact.length > 140 ? `${compact.slice(0, 140).trimEnd()}…` : compact;
  }
  const radius = 70;
  let start = Math.max(0, matchIndex - radius);
  let end = Math.min(compact.length, matchIndex + matchLength + radius);
  if (start > 0) {
    const space = compact.indexOf(" ", start);
    if (space !== -1 && space < matchIndex) start = space + 1;
  }
  if (end < compact.length) {
    const space = compact.lastIndexOf(" ", end);
    if (space > matchIndex) end = space;
  }
  let snippet = compact.slice(start, end).trim();
  if (start > 0) snippet = `…${snippet}`;
  if (end < compact.length) snippet = `${snippet}…`;
  return snippet;
}

export async function searchDocs(
  storage: PluginStorage,
  rawQuery: string,
): Promise<DocSearchResult[]> {
  const terms = normalizeForSearch(rawQuery)
    .trim()
    .split(" ")
    .map((term) => term.trim())
    .filter(Boolean)
    .slice(0, 8);
  if (terms.length === 0) return [];

  const docs = await listDocs(storage);
  const matches: Array<{ doc: DocRecord; score: number; snippet: string }> = [];
  for (const doc of docs) {
    const title = normalizeForSearch(doc.title);
    const content = normalizeForSearch(doc.content);
    let score = 0;
    let allTermsMatch = true;
    for (const term of terms) {
      const inTitle = title.includes(term);
      const inContent = content.includes(term);
      if (!inTitle && !inContent) {
        allTermsMatch = false;
        break;
      }
      if (inTitle) score += 3;
      if (inContent) score += 1;
    }
    if (!allTermsMatch) continue;
    matches.push({ doc, score, snippet: buildSnippet(doc.content, terms) });
  }

  matches.sort(
    (a, b) =>
      b.score - a.score ||
      a.doc.title.localeCompare(b.doc.title, "ru", { sensitivity: "base" }),
  );

  return matches.slice(0, 50).map(({ doc, snippet }) => ({
    id: doc.id,
    title: doc.title,
    slug: doc.slug,
    updatedAt: doc.updatedAt,
    snippet,
  }));
}
