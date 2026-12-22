import {
  Badge,
  Button,
  Separator,
  Skeleton,
  Spinner,
} from "@kaneo/plugin-sdk/ui";
import {
  isPluginApiError,
  useNavigate,
  usePluginApi,
  useToast,
  type WorkspacePageProps,
} from "@kaneo/plugin-sdk/web";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  FileText,
  Link2,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AccessResponse,
  DocListResponse,
  DocRecord,
  DocResponse,
  DocSearchResponse,
  DocSummary,
  FileUploadResponse,
  UploadedFile,
} from "../types.js";
import { ConfirmDialog } from "./confirm-dialog.js";
import { DocEditor } from "./doc-editor.js";
import { extractHeadings, MarkdownView } from "./markdown.js";

type EditorMode = "view" | "create" | "edit";

const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return dateFormatter.format(date);
}

function readDocParam(): string | null {
  return new URLSearchParams(window.location.search).get("doc");
}

function writeDocParam(slug: string | null, replace = false): void {
  const url = new URL(window.location.href);
  if (slug) url.searchParams.set("doc", slug);
  else url.searchParams.delete("doc");
  window.history[replace ? "replaceState" : "pushState"](null, "", url);
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return "Не удалось выполнить действие";
}

function classNames(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  const terms = query
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (terms.length === 0) return <>{text}</>;
  const pattern = new RegExp(`(${terms.map(escapeRegExp).join("|")})`, "ig");
  const parts = text.split(pattern);
  const lowerTerms = new Set(terms.map((term) => term.toLocaleLowerCase("ru")));
  return (
    <>
      {parts.map((part, index) =>
        lowerTerms.has(part.toLocaleLowerCase("ru")) ? (
          <mark key={index} className="kdocs-mark">
            {part}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIndex = result.indexOf(",");
      if (commaIndex === -1) {
        reject(new Error("Не удалось прочитать файл"));
        return;
      }
      resolve(result.slice(commaIndex + 1));
    };
    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
    reader.readAsDataURL(file);
  });
}

function triggerDownload(url: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "";
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export function DocsPage({ workspaceId }: WorkspacePageProps) {
  const api = usePluginApi();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [selectedSlug, setSelectedSlug] = useState<string | null>(() =>
    readDocParam(),
  );
  const [mode, setMode] = useState<EditorMode>("view");
  const [editorError, setEditorError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSelectedSlug(readDocParam());
    setMode("view");
    setEditorError(null);
    setConfirmDelete(false);
    setSearchInput("");
    setDebouncedSearch("");
  }, [workspaceId]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(searchInput.trim()),
      200,
    );
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setSelectedSlug(readDocParam());
      setMode("view");
      setEditorError(null);
      setConfirmDelete(false);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const listKey = useMemo(
    () => ["docs", workspaceId, "list"] as const,
    [workspaceId],
  );

  const listQuery = useQuery({
    queryKey: listKey,
    queryFn: () =>
      api.get<DocListResponse>(`/workspaces/${workspaceId}/docs`),
  });

  const docs = useMemo(
    () => listQuery.data?.docs ?? [],
    [listQuery.data],
  );

  const trimmedSearchInput = searchInput.trim();
  const searchActive = trimmedSearchInput.length > 0;

  const searchQuery = useQuery({
    queryKey: ["docs", workspaceId, "search", debouncedSearch],
    queryFn: () =>
      api.get<DocSearchResponse>(
        `/workspaces/${workspaceId}/search?q=${encodeURIComponent(debouncedSearch)}`,
      ),
    enabled: debouncedSearch.length > 0,
  });

  const searchPending =
    searchActive &&
    (trimmedSearchInput !== debouncedSearch || searchQuery.isLoading);
  const searchResults =
    debouncedSearch.length > 0 ? (searchQuery.data?.results ?? []) : [];

  const clearSearch = () => {
    setSearchInput("");
    setDebouncedSearch("");
    searchInputRef.current?.focus();
  };

  const selectDoc = useCallback(
    (slug: string | null, options?: { replace?: boolean }) => {
      setSelectedSlug(slug);
      writeDocParam(slug, options?.replace ?? false);
      setMode("view");
      setEditorError(null);
      setConfirmDelete(false);
    },
    [],
  );

  useEffect(() => {
    if (mode === "create" || !listQuery.isSuccess) return;
    if (selectedSlug) return;
    const first = docs[0];
    if (first) selectDoc(first.slug, { replace: true });
  }, [docs, listQuery.isSuccess, mode, selectDoc, selectedSlug]);

  const docQuery = useQuery({
    queryKey: ["docs", workspaceId, "doc", selectedSlug],
    queryFn: () =>
      api.get<DocResponse>(
        `/workspaces/${workspaceId}/docs/${encodeURIComponent(selectedSlug ?? "")}`,
      ),
    enabled: selectedSlug !== null && mode !== "create",
    retry: false,
  });

  const accessQuery = useQuery({
    queryKey: ["docs", workspaceId, "access"],
    queryFn: async () => {
      try {
        await api.get<AccessResponse>(`/workspaces/${workspaceId}/access`);
        return true;
      } catch (error) {
        if (
          isPluginApiError(error) &&
          (error.status === 403 || error.status === 401)
        ) {
          return false;
        }
        throw error;
      }
    },
    retry: false,
  });

  const canEdit = accessQuery.data === true;
  const doc: DocRecord | undefined = docQuery.data?.doc;
  const headings = useMemo(
    () => (doc ? extractHeadings(doc.content) : []),
    [doc],
  );

  const createMutation = useMutation({
    mutationFn: (input: { title: string; content: string }) =>
      api.post<DocResponse>(`/workspaces/${workspaceId}/docs`, input),
    onSuccess: ({ doc: created }) => {
      queryClient.setQueryData(["docs", workspaceId, "doc", created.slug], {
        doc: created,
      });
      queryClient.setQueryData<DocListResponse>(listKey, (current) => {
        const existing = current?.docs ?? [];
        const summary: DocSummary = {
          id: created.id,
          title: created.title,
          slug: created.slug,
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        };
        return {
          docs: [...existing.filter((item) => item.id !== created.id), summary].sort(
            (a, b) =>
              a.title.localeCompare(b.title, "ru", { sensitivity: "base" }),
          ),
        };
      });
      void queryClient.invalidateQueries({ queryKey: listKey });
      setEditorError(null);
      setMode("view");
      setSelectedSlug(created.slug);
      writeDocParam(created.slug);
      toast.success("Страница создана");
    },
    onError: (error) => setEditorError(errorMessage(error)),
  });

  const updateMutation = useMutation({
    mutationFn: (input: { id: string; slug: string; title: string; content: string }) =>
      api.put<DocResponse>(`/workspaces/${workspaceId}/docs/${input.id}`, {
        title: input.title,
        content: input.content,
      }),
    onSuccess: ({ doc: updated }) => {
      queryClient.setQueryData(["docs", workspaceId, "doc", updated.slug], {
        doc: updated,
      });
      void queryClient.invalidateQueries({ queryKey: listKey });
      setEditorError(null);
      setMode("view");
      toast.success("Изменения сохранены");
    },
    onError: (error) => setEditorError(errorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: (input: { id: string; slug: string }) =>
      api.delete<{ ok: boolean }>(
        `/workspaces/${workspaceId}/docs/${input.id}`,
      ),
    onSuccess: (_data, input) => {
      const currentDocs =
        queryClient.getQueryData<DocListResponse>(listKey)?.docs ?? docs;
      const remaining = currentDocs.filter((item) => item.id !== input.id);
      queryClient.setQueryData<DocListResponse>(listKey, {
        docs: remaining,
      });
      queryClient.removeQueries({
        queryKey: ["docs", workspaceId, "doc", input.slug],
      });
      void queryClient.invalidateQueries({ queryKey: listKey });
      setConfirmDelete(false);
      setMode("view");
      const nextSlug = remaining[0]?.slug ?? null;
      setSelectedSlug(nextSlug);
      writeDocParam(nextSlug, true);
      toast.success("Страница удалена");
    },
    onError: (error) => {
      setConfirmDelete(false);
      toast.error(errorMessage(error));
    },
  });

  const copyLink = async (slug: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set("doc", slug);
    try {
      await navigator.clipboard.writeText(url.toString());
      toast.success("Ссылка на документ скопирована");
    } catch {
      toast.error("Не удалось скопировать ссылку");
    }
  };

  const uploadFile = async (file: File): Promise<UploadedFile> => {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error("Файл больше 8 МБ");
    }
    const dataBase64 = await readFileAsBase64(file);
    const response = await api.post<FileUploadResponse>(
      `/workspaces/${workspaceId}/files`,
      {
        name: file.name || (file.type.startsWith("image/") ? "image" : "file"),
        mimeType: file.type || "application/octet-stream",
        dataBase64,
      },
    );
    return response.file;
  };

  const handleMarkdownLink = (href: string): boolean => {
    let url: URL;
    try {
      url = new URL(href, window.location.href);
    } catch {
      return false;
    }
    if (url.origin !== window.location.origin) return false;
    const current = new URL(window.location.href);
    if (url.pathname === current.pathname) {
      const docParam = url.searchParams.get("doc");
      if (url.hash && (!docParam || docParam === selectedSlug)) return false;
      if (docParam) {
        selectDoc(docParam);
        return true;
      }
      if (url.hash) return false;
      if (url.search === current.search) return false;
      selectDoc(null);
      return true;
    }
    const filePrefix = `/api/plugins/docs/workspaces/${workspaceId}/files/`;
    if (url.pathname.startsWith(filePrefix)) {
      triggerDownload(url.toString());
      return true;
    }
    navigate(`${url.pathname}${url.search}${url.hash}`);
    return true;
  };

  const scrollToHeading = (id: string) => {
    const element = document.getElementById(id);
    element?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const startCreate = () => {
    setEditorError(null);
    setConfirmDelete(false);
    setMode("create");
  };

  const cancelEditor = () => {
    setEditorError(null);
    setMode("view");
  };

  const renderMain = () => {
    if (mode === "create" && canEdit) {
      return (
        <DocEditor
          key="create"
          mode="create"
          initialTitle=""
          initialContent=""
          pending={createMutation.isPending}
          error={editorError}
          onCancel={cancelEditor}
          onUploadFile={uploadFile}
          onSubmit={(value) => createMutation.mutate(value)}
        />
      );
    }

    if (mode === "edit" && canEdit && doc) {
      return (
        <DocEditor
          key={doc.id}
          mode="edit"
          initialTitle={doc.title}
          initialContent={doc.content}
          slug={doc.slug}
          pending={updateMutation.isPending}
          error={editorError}
          onCancel={cancelEditor}
          onUploadFile={uploadFile}
          onSubmit={(value) =>
            updateMutation.mutate({
              id: doc.id,
              slug: doc.slug,
              title: value.title,
              content: value.content,
            })
          }
        />
      );
    }

    if (selectedSlug === null) {
      if (listQuery.isLoading) {
        return (
          <div className="kdocs-center">
            <Spinner className="kdocs-spinner" />
          </div>
        );
      }
      if (listQuery.error) {
        return (
          <div className="kdocs-empty">
            <p className="kdocs-error">
              Не удалось загрузить список документов:{" "}
              {errorMessage(listQuery.error)}
            </p>
          </div>
        );
      }
      return (
        <div className="kdocs-empty">
          <div className="kdocs-empty-icon">
            <BookOpen size={28} />
          </div>
          <h2 className="kdocs-empty-title">Документация пока не заполнена</h2>
          <p className="kdocs-empty-text">
            {canEdit
              ? "Создайте первую страницу базы знаний — ссылку на неё можно будет вставлять в задачи."
              : "Страницы создают администраторы воркспейса."}
          </p>
          {canEdit ? (
            <Button type="button" size="sm" onClick={startCreate}>
              <Plus size={15} />
              Создать страницу
            </Button>
          ) : null}
        </div>
      );
    }

    if (docQuery.isLoading) {
      return (
        <div className="kdocs-doc">
          <Skeleton className="kdocs-skeleton kdocs-skeleton-title" />
          <Skeleton className="kdocs-skeleton kdocs-skeleton-line" />
          <Skeleton className="kdocs-skeleton kdocs-skeleton-line" />
          <Skeleton className="kdocs-skeleton kdocs-skeleton-line kdocs-skeleton-line--short" />
        </div>
      );
    }

    if (docQuery.error || !doc) {
      const notFound =
        isPluginApiError(docQuery.error) && docQuery.error.status === 404;
      return (
        <div className="kdocs-empty">
          <div className="kdocs-empty-icon">
            <FileText size={28} />
          </div>
          <h2 className="kdocs-empty-title">
            {notFound ? "Документ не найден" : "Не удалось открыть документ"}
          </h2>
          <p className="kdocs-empty-text">
            {notFound
              ? "Возможно, страницу удалили или ссылка устарела."
              : errorMessage(docQuery.error)}
          </p>
          {notFound && docs[0] ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => selectDoc(docs[0].slug, { replace: true })}
            >
              Открыть первый документ
            </Button>
          ) : null}
        </div>
      );
    }

    return (
      <div className="kdocs-doc-layout">
        <article className="kdocs-doc">
          <div className="kdocs-doc-header">
            <div className="kdocs-doc-heading">
              <h1 className="kdocs-doc-title">{doc.title}</h1>
              <div className="kdocs-doc-meta">
                <Badge variant="secondary" size="sm">
                  Markdown
                </Badge>
                <span>Обновлён {formatDate(doc.updatedAt)}</span>
              </div>
            </div>
            <div className="kdocs-actions">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void copyLink(doc.slug)}
              >
                <Link2 size={15} />
                Скопировать ссылку
              </Button>
              {canEdit ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditorError(null);
                      setMode("edit");
                    }}
                  >
                    <Pencil size={15} />
                    Редактировать
                  </Button>
                  <Button
                    type="button"
                    variant="destructive-outline"
                    size="sm"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 size={15} />
                    Удалить
                  </Button>
                </>
              ) : null}
            </div>
          </div>
          <Separator className="kdocs-separator" />
          <MarkdownView
            content={doc.content}
            onLinkClick={handleMarkdownLink}
          />
        </article>
        {headings.length > 0 ? (
          <aside className="kdocs-toc" aria-label="Содержание страницы">
            <div className="kdocs-toc-title">
              <List size={15} />
              <span>Содержание</span>
            </div>
            <nav className="kdocs-toc-nav">
              {headings.map((heading) => (
                <button
                  key={heading.id}
                  type="button"
                  className={`kdocs-toc-item kdocs-toc-item--h${heading.level}`}
                  onClick={() => scrollToHeading(heading.id)}
                >
                  {heading.text}
                </button>
              ))}
            </nav>
          </aside>
        ) : null}
      </div>
    );
  };

  return (
    <div className="kdocs-root">
      <aside className="kdocs-sidebar">
        <div className="kdocs-sidebar-header">
          <div className="kdocs-sidebar-title">
            <BookOpen size={16} />
            <span>Документация</span>
          </div>
          {canEdit ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={startCreate}
              disabled={mode === "create"}
            >
              <Plus size={14} />
              Новая
            </Button>
          ) : null}
        </div>
        <div className="kdocs-search">
          <Search size={14} className="kdocs-search-icon" aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="search"
            className="kdocs-search-input"
            placeholder="Поиск..."
            aria-label="Поиск по документации"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                clearSearch();
              }
            }}
          />
          {searchInput ? (
            <button
              type="button"
              className="kdocs-search-clear"
              aria-label="Очистить поиск"
              onClick={clearSearch}
            >
              <X size={13} />
            </button>
          ) : (
            <kbd className="kdocs-kbd">Ctrl K</kbd>
          )}
        </div>
        <Separator />
        <nav className="kdocs-nav" aria-label="Документы">
          {searchActive ? (
            searchPending ? (
              <div className="kdocs-nav-loading">
                <Skeleton className="kdocs-skeleton kdocs-skeleton-nav" />
                <Skeleton className="kdocs-skeleton kdocs-skeleton-nav" />
                <Skeleton className="kdocs-skeleton kdocs-skeleton-nav" />
              </div>
            ) : searchQuery.error ? (
              <p className="kdocs-nav-empty kdocs-error">
                Не удалось выполнить поиск
              </p>
            ) : searchResults.length === 0 ? (
              <p className="kdocs-nav-empty">Ничего не найдено</p>
            ) : (
              searchResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  title={item.title}
                  className={classNames(
                    "kdocs-search-result",
                    item.slug === selectedSlug &&
                      mode !== "create" &&
                      "kdocs-search-result--active",
                  )}
                  onClick={() => selectDoc(item.slug)}
                >
                  <span className="kdocs-search-result-title">
                    <FileText size={14} className="kdocs-nav-icon" />
                    <span className="kdocs-search-result-name">
                      <HighlightedText text={item.title} query={debouncedSearch} />
                    </span>
                  </span>
                  {item.snippet ? (
                    <span className="kdocs-search-result-snippet">
                      <HighlightedText
                        text={item.snippet}
                        query={debouncedSearch}
                      />
                    </span>
                  ) : null}
                </button>
              ))
            )
          ) : listQuery.isLoading ? (
            <div className="kdocs-nav-loading">
              <Skeleton className="kdocs-skeleton kdocs-skeleton-nav" />
              <Skeleton className="kdocs-skeleton kdocs-skeleton-nav" />
              <Skeleton className="kdocs-skeleton kdocs-skeleton-nav" />
            </div>
          ) : listQuery.error ? (
            <p className="kdocs-nav-empty kdocs-error">
              Не удалось загрузить список
            </p>
          ) : docs.length === 0 ? (
            <p className="kdocs-nav-empty">Пока нет документов</p>
          ) : (
            docs.map((item) => (
              <button
                key={item.id}
                type="button"
                title={item.title}
                className={classNames(
                  "kdocs-nav-item",
                  item.slug === selectedSlug &&
                    mode !== "create" &&
                    "kdocs-nav-item--active",
                )}
                onClick={() => selectDoc(item.slug)}
              >
                <FileText size={15} className="kdocs-nav-icon" />
                <span className="kdocs-nav-label">{item.title}</span>
              </button>
            ))
          )}
        </nav>
      </aside>

      <main className="kdocs-main">{renderMain()}</main>

      {confirmDelete && doc ? (
        <ConfirmDialog
          title="Удалить документ?"
          description={`Страница «${doc.title}» будет удалена без возможности восстановления.`}
          confirmLabel="Удалить"
          pending={deleteMutation.isPending}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() =>
            deleteMutation.mutate({ id: doc.id, slug: doc.slug })
          }
        />
      ) : null}
    </div>
  );
}
