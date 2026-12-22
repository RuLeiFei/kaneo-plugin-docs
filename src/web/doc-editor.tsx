import { Button, Input, Spinner } from "@kaneo/plugin-sdk/ui";
import {
  Bold,
  Code2,
  ImagePlus,
  Italic,
  Lightbulb,
  Link,
  List,
  ListOrdered,
  Paperclip,
  Quote,
} from "lucide-react";
import type { FormEvent, KeyboardEvent, MouseEvent } from "react";
import { useMemo, useRef, useState } from "react";
import type { UploadedFile } from "../types.js";
import { MarkdownView } from "./markdown.js";

type DocEditorProps = {
  mode: "create" | "edit";
  initialTitle: string;
  initialContent: string;
  slug?: string;
  pending: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (value: { title: string; content: string }) => void;
  onUploadFile: (file: File) => Promise<UploadedFile>;
};

type Tab = "edit" | "preview";
type BlockType = "p" | "h2" | "h3" | "h4";
type UploadKind = "image" | "file";
type CalloutType =
  | "success"
  | "warning"
  | "danger"
  | "tip"
  | "note"
  | "important"
  | "caution";

const CALLOUT_OPTIONS: Array<{ value: CalloutType; label: string }> = [
  { value: "success", label: "Успех" },
  { value: "warning", label: "Предупреждение" },
  { value: "danger", label: "Опасность" },
  { value: "tip", label: "Совет" },
  { value: "note", label: "Примечание" },
  { value: "important", label: "Важно" },
  { value: "caution", label: "Осторожно" },
];

type CalloutBlock = {
  start: number;
  end: number;
  markerStart: number;
  markerEnd: number;
  type: CalloutType;
};

function detectBlockType(value: string, position: number): BlockType {
  const lineStart = value.lastIndexOf("\n", position - 1) + 1;
  const lineEndIndex = value.indexOf("\n", position);
  const lineEnd = lineEndIndex === -1 ? value.length : lineEndIndex;
  const line = value.slice(lineStart, lineEnd);
  if (/^####\s/.test(line)) return "h4";
  if (/^###\s/.test(line)) return "h3";
  if (/^##\s/.test(line)) return "h2";
  return "p";
}

function escapeMarkdownLabel(value: string): string {
  return value.replace(/[\\[\]]/g, "\\$&").replace(/\s+/g, " ").trim();
}

function findCalloutAtCursor(
  value: string,
  position: number,
): CalloutBlock | null {
  const lineStart = value.lastIndexOf("\n", position - 1) + 1;
  const lineNl = value.indexOf("\n", position);
  const lineEnd = lineNl === -1 ? value.length : lineNl;
  if (!/^\s*>/.test(value.slice(lineStart, lineEnd))) return null;

  let start = lineStart;
  while (start > 0) {
    const prevEnd = start - 1;
    const prevStart = value.lastIndexOf("\n", prevEnd - 1) + 1;
    if (!/^\s*>/.test(value.slice(prevStart, prevEnd))) break;
    start = prevStart;
  }

  let end = lineEnd;
  while (end < value.length) {
    const nextStart = end + 1;
    const nextNl = value.indexOf("\n", nextStart);
    const nextEnd = nextNl === -1 ? value.length : nextNl;
    if (!/^\s*>/.test(value.slice(nextStart, nextEnd))) break;
    end = nextEnd;
  }

  const firstNl = value.indexOf("\n", start);
  const firstLine = value.slice(
    start,
    firstNl === -1 || firstNl > end ? end : firstNl,
  );
  const match = firstLine.match(/^(\s*>\s*\[!)([A-Za-z]+)(\])/);
  if (!match) return null;
  const type = match[2].toLowerCase();
  if (!CALLOUT_OPTIONS.some((option) => option.value === type)) return null;
  const markerStart = start + match[1].length;
  const markerEnd = markerStart + match[2].length;
  return {
    start,
    end,
    markerStart,
    markerEnd,
    type: type as CalloutType,
  };
}

function isInsideCodeFence(value: string, position: number): boolean {
  const lines = value.slice(0, position).split("\n");
  let fenceChar: string | null = null;
  let fenceLength = 0;
  for (const line of lines) {
    const match = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (!match) continue;
    const marker = match[1];
    const char = marker[0];
    if (!fenceChar) {
      fenceChar = char;
      fenceLength = marker.length;
    } else if (fenceChar === char && marker.length >= fenceLength) {
      fenceChar = null;
      fenceLength = 0;
    }
  }
  return fenceChar !== null;
}

export function DocEditor({
  mode,
  initialTitle,
  initialContent,
  slug,
  pending,
  error,
  onCancel,
  onSubmit,
  onUploadFile,
}: DocEditorProps) {
  const [title, setTitle] = useState(initialTitle);
  const [content, setContent] = useState(initialContent);
  const [tab, setTab] = useState<Tab>("edit");
  const [blockType, setBlockType] = useState<BlockType>("p");
  const [calloutType, setCalloutType] = useState<CalloutType>("success");
  const [uploading, setUploading] = useState<UploadKind | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);

  const busy = pending || uploading !== null;

  const dirty = useMemo(
    () => title !== initialTitle || content !== initialContent,
    [content, initialContent, initialTitle, title],
  );

  const syncBlockType = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    setBlockType(detectBlockType(textarea.value, textarea.selectionStart));
    const callout = findCalloutAtCursor(textarea.value, textarea.selectionStart);
    if (callout) setCalloutType(callout.type);
  };

  const applyChange = (
    nextValue: string,
    selectionStart: number,
    selectionEnd: number,
    nextBlockType?: BlockType,
  ) => {
    setContent(nextValue);
    setBlockType(nextBlockType ?? detectBlockType(nextValue, selectionStart));
    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(selectionStart, selectionEnd);
    });
  };

  const wrapSelection = (
    before: string,
    after: string,
    placeholder: string,
  ) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = content.slice(start, end) || placeholder;
    const next =
      content.slice(0, start) + before + selected + after + content.slice(end);
    const selectionStart = start + before.length;
    applyChange(next, selectionStart, selectionStart + selected.length);
  };

  const prefixLines = (prefix: string) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const lineStart = content.lastIndexOf("\n", start - 1) + 1;
    let lineEnd = content.indexOf("\n", end);
    if (lineEnd === -1) lineEnd = content.length;
    const lines = content.slice(lineStart, lineEnd).split("\n");
    const allPrefixed =
      lines.length > 0 && lines.every((line) => line.startsWith(prefix));
    const nextLines = allPrefixed
      ? lines.map((line) => line.slice(prefix.length))
      : lines.map((line) => (line.startsWith(prefix) ? line : `${prefix}${line}`));
    const nextBlock = nextLines.join("\n");
    const next = content.slice(0, lineStart) + nextBlock + content.slice(lineEnd);
    applyChange(next, lineStart, lineStart + nextBlock.length);
  };

  const applyBlockType = (type: BlockType) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const lineStart = content.lastIndexOf("\n", start - 1) + 1;
    let lineEnd = content.indexOf("\n", end);
    if (lineEnd === -1) lineEnd = content.length;
    const prefix =
      type === "h2" ? "## " : type === "h3" ? "### " : type === "h4" ? "#### " : "";
    const nextBlock = content
      .slice(lineStart, lineEnd)
      .split("\n")
      .map((line) => `${prefix}${line.replace(/^#{1,6}\s+/, "")}`)
      .join("\n");
    const next = content.slice(0, lineStart) + nextBlock + content.slice(lineEnd);
    const caret = lineStart + nextBlock.length;
    applyChange(next, caret, caret, type);
  };

  const insertCallout = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = content.slice(start, end) || "Текст блока внимания";
    const body = selected
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
    const beforeText = content.slice(0, start);
    const afterText = content.slice(end);
    const before =
      beforeText === "" || beforeText.endsWith("\n\n")
        ? ""
        : beforeText.endsWith("\n")
          ? "\n"
          : "\n\n";
    const after =
      afterText === ""
        ? "\n"
        : afterText.startsWith("\n\n")
          ? ""
          : afterText.startsWith("\n")
            ? "\n"
            : "\n\n";
    const snippet = `${before}> [!${calloutType.toUpperCase()}]\n${body}${after}`;
    const next = beforeText + snippet + afterText;
    const caret = beforeText.length + snippet.length;
    applyChange(next, caret, caret);
  };

  const handleCalloutTypeChange = (type: CalloutType) => {
    setCalloutType(type);
    const textarea = textareaRef.current;
    if (!textarea) return;
    const found = findCalloutAtCursor(content, textarea.selectionStart);
    if (!found) return;
    const nextType = type.toUpperCase();
    const next =
      content.slice(0, found.markerStart) +
      nextType +
      content.slice(found.markerEnd);
    const delta = nextType.length - (found.markerEnd - found.markerStart);
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const nextStart = start >= found.markerEnd ? start + delta : start;
    const nextEnd = end >= found.markerEnd ? end + delta : end;
    applyChange(next, nextStart, nextEnd, detectBlockType(next, nextStart));
    setCalloutType(type);
  };

  const insertAtCursor = (snippet: string) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      setContent((current) =>
        `${current}${current && !current.endsWith("\n") ? "\n" : ""}${snippet}\n`,
      );
      return;
    }
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const before = content.slice(0, start);
    const after = content.slice(end);
    const onLineStart = start === 0 || before.endsWith("\n");
    const onLineEnd = end === content.length || after.startsWith("\n");
    let insertion = snippet;
    if (!onLineStart) insertion = `\n${insertion}`;
    if (!onLineEnd) insertion = `${insertion}\n`;
    const next = before + insertion + after;
    const caret = before.length + insertion.length;
    applyChange(next, caret, caret);
  };

  const handleFilePicked = async (
    kind: UploadKind,
    file: File | undefined,
  ) => {
    if (!file) return;
    setUploadError(null);
    setUploading(kind);
    try {
      const uploaded = await onUploadFile(file);
      const rawName =
        uploaded.name || (kind === "image" ? "изображение" : "документ");
      const captionSource =
        kind === "image"
          ? rawName.replace(/\.[^./\\]+$/, "") || rawName
          : rawName;
      const label = escapeMarkdownLabel(captionSource);
      const snippet =
        kind === "image"
          ? `![${label}](${uploaded.url})`
          : `[${label}](${uploaded.url})`;
      setTab("edit");
      insertAtCursor(snippet);
    } catch (uploadFailure) {
      setUploadError(
        uploadFailure instanceof Error && uploadFailure.message.trim()
          ? uploadFailure.message
          : "Не удалось загрузить файл",
      );
    } finally {
      setUploading(null);
      if (imageInputRef.current) imageInputRef.current.value = "";
      if (docInputRef.current) docInputRef.current.value = "";
    }
  };

  const handleSelectionChange = () => {
    syncBlockType();
  };

  const keepFocus = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const textarea = event.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const before = content.slice(0, start);
    const after = content.slice(end);

    if (isInsideCodeFence(content, start)) {
      event.preventDefault();
      const next = `${before}\n${after}`;
      applyChange(next, start + 1, start + 1);
      return;
    }

    if (event.shiftKey) {
      event.preventDefault();
      // Two trailing spaces plus a newline: Markdown hard line break within a paragraph.
      const insertion = "  \n";
      const next = before + insertion + after;
      applyChange(next, start + insertion.length, start + insertion.length);
      return;
    }

    const lineStart = content.lastIndexOf("\n", start - 1) + 1;
    const lineBeforeCaret = content.slice(lineStart, start);
    const listMatch = lineBeforeCaret.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
    if (listMatch) {
      event.preventDefault();
      const [, indent = "", marker = "-", rest = ""] = listMatch;
      if (rest.trim() === "") {
        const next = content.slice(0, lineStart) + content.slice(start);
        applyChange(next, lineStart, lineStart);
        return;
      }
      const nextMarker = /^\d+\.$/.test(marker)
        ? `${Number.parseInt(marker, 10) + 1}.`
        : marker;
      const insertion = `\n${indent}${nextMarker} `;
      const next = before + insertion + after;
      const caret = before.length + insertion.length;
      applyChange(next, caret, caret);
      return;
    }

    event.preventDefault();
    const trailingNewlines = (before.match(/\n*$/) ?? [""])[0].length;
    const insertion =
      trailingNewlines >= 2 ? "\n" : "\n".repeat(2 - trailingNewlines);
    const next = before + insertion + after;
    const caret = before.length + insertion.length;
    applyChange(next, caret, caret);
  };

  const handleCancel = () => {
    if (
      dirty &&
      !window.confirm("Несохранённые изменения будут потеряны. Продолжить?")
    ) {
      return;
    }
    onCancel();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || busy) return;
    onSubmit({ title: trimmedTitle, content });
  };

  const toolbar: Array<{
    label: string;
    icon: typeof Bold;
    run: () => void;
    dividerBefore?: boolean;
  }> = [
    {
      label: "Жирный",
      icon: Bold,
      run: () => wrapSelection("**", "**", "жирный текст"),
    },
    {
      label: "Курсив",
      icon: Italic,
      run: () => wrapSelection("*", "*", "курсив"),
    },
    {
      label: "Маркированный список",
      icon: List,
      run: () => prefixLines("- "),
      dividerBefore: true,
    },
    {
      label: "Нумерованный список",
      icon: ListOrdered,
      run: () => prefixLines("1. "),
    },
    {
      label: "Цитата",
      icon: Quote,
      run: () => prefixLines("> "),
    },
    {
      label: "Блок кода",
      icon: Code2,
      run: () => wrapSelection("\n```\n", "\n```\n", "код"),
      dividerBefore: true,
    },
    {
      label: "Ссылка",
      icon: Link,
      run: () => wrapSelection("[", "](https://)", "текст ссылки"),
    },
  ];

  return (
    <form className="kdocs-editor" onSubmit={handleSubmit}>
      <div className="kdocs-editor-fields">
        <Input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Заголовок документа"
          aria-label="Заголовок документа"
          maxLength={200}
          autoFocus
          disabled={busy}
        />
        {slug ? (
          <p className="kdocs-slug-hint">
            Постоянная ссылка: <code>?doc={slug}</code>
          </p>
        ) : (
          <p className="kdocs-slug-hint">
            Ссылка на документ будет создана автоматически из заголовка.
          </p>
        )}
      </div>

      <div className="kdocs-tabs" role="tablist" aria-label="Режим редактора">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "edit"}
          className={
            tab === "edit" ? "kdocs-tab kdocs-tab--active" : "kdocs-tab"
          }
          onClick={() => setTab("edit")}
        >
          Редактор
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "preview"}
          className={
            tab === "preview" ? "kdocs-tab kdocs-tab--active" : "kdocs-tab"
          }
          onClick={() => setTab("preview")}
        >
          Предпросмотр
        </button>
      </div>

      {tab === "edit" ? (
        <>
          <div className="kdocs-toolbar" role="toolbar" aria-label="Форматирование">
            <select
              className="kdocs-block-select"
              aria-label="Тип блока"
              title="Тип блока"
              value={blockType}
              onChange={(event) =>
                applyBlockType(event.target.value as BlockType)
              }
              disabled={busy}
            >
              <option value="p">Параграф</option>
              <option value="h2">H2</option>
              <option value="h3">H3</option>
              <option value="h4">H4</option>
            </select>
            {toolbar.map((item) => {
              const Icon = item.icon;
              return (
                <span key={item.label} className="kdocs-tool-group">
                  {item.dividerBefore ? (
                    <span className="kdocs-tool-divider" aria-hidden="true" />
                  ) : null}
                  <button
                    type="button"
                    className="kdocs-tool"
                    title={item.label}
                    aria-label={item.label}
                    onMouseDown={keepFocus}
                    onClick={item.run}
                    disabled={busy}
                  >
                    <Icon size={16} />
                  </button>
                </span>
              );
            })}
            <span className="kdocs-tool-group">
              <span className="kdocs-tool-divider" aria-hidden="true" />
              <select
                className="kdocs-callout-select"
                aria-label="Тип блока внимания"
                title="Тип блока внимания"
                value={calloutType}
                onChange={(event) =>
                  handleCalloutTypeChange(event.target.value as CalloutType)
                }
                disabled={busy}
              >
                {CALLOUT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="kdocs-tool"
                title={`Вставить блок внимания (${calloutType.toUpperCase()})`}
                aria-label="Вставить блок внимания"
                onMouseDown={keepFocus}
                onClick={insertCallout}
                disabled={busy}
              >
                <Lightbulb size={16} />
              </button>
            </span>
            <span className="kdocs-tool-group">
              <span className="kdocs-tool-divider" aria-hidden="true" />
              <button
                type="button"
                className="kdocs-tool"
                title="Вставить изображение"
                aria-label="Вставить изображение"
                onMouseDown={keepFocus}
                onClick={() => imageInputRef.current?.click()}
                disabled={busy}
              >
                <ImagePlus size={16} />
              </button>
              <button
                type="button"
                className="kdocs-tool"
                title="Вставить документ"
                aria-label="Вставить документ"
                onMouseDown={keepFocus}
                onClick={() => docInputRef.current?.click()}
                disabled={busy}
              >
                <Paperclip size={16} />
              </button>
            </span>
            {uploading ? (
              <span className="kdocs-upload-status" role="status">
                <Spinner className="kdocs-upload-spinner" />
                {uploading === "image"
                  ? "Загрузка изображения…"
                  : "Загрузка документа…"}
              </span>
            ) : null}
          </div>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            className="kdocs-file-input"
            tabIndex={-1}
            onChange={(event) =>
              void handleFilePicked("image", event.target.files?.[0])
            }
          />
          <input
            ref={docInputRef}
            type="file"
            className="kdocs-file-input"
            tabIndex={-1}
            onChange={(event) =>
              void handleFilePicked("file", event.target.files?.[0])
            }
          />
          {uploadError ? <p className="kdocs-error">{uploadError}</p> : null}
          <textarea
            ref={textareaRef}
            className="kdocs-markdown-input"
            value={content}
            onChange={(event) => {
              const value = event.target.value;
              const position = event.target.selectionStart ?? value.length;
              setContent(value);
              setBlockType(detectBlockType(value, position));
              const callout = findCalloutAtCursor(value, position);
              if (callout) setCalloutType(callout.type);
            }}
            onSelect={handleSelectionChange}
            onClick={handleSelectionChange}
            onKeyUp={handleSelectionChange}
            onKeyDown={handleKeyDown}
            onFocus={handleSelectionChange}
            placeholder="Напишите документацию в Markdown…"
            aria-label="Текст документа в Markdown"
            spellCheck
            disabled={busy}
          />
        </>
      ) : (
        <div className="kdocs-preview">
          <MarkdownView
            content={content}
            emptyText="Пока нечего показывать — добавьте текст в редакторе."
            onLinkClick={(href) => {
              try {
                return (
                  new URL(href, window.location.href).origin ===
                  window.location.origin
                );
              } catch {
                return false;
              }
            }}
          />
        </div>
      )}

      {error ? <p className="kdocs-error">{error}</p> : null}

      <div className="kdocs-editor-actions">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={handleCancel}
        >
          Отмена
        </Button>
        <Button type="submit" size="sm" disabled={busy || !title.trim()}>
          {pending
            ? "Сохранение…"
            : mode === "create"
              ? "Создать"
              : "Сохранить"}
        </Button>
      </div>
    </form>
  );
}
