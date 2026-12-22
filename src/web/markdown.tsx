import { defaultSchema, type Schema } from "hast-util-sanitize";
import {
  CheckCircle2,
  CircleAlert,
  Info,
  Lightbulb,
  OctagonAlert,
  ShieldAlert,
  TriangleAlert,
} from "lucide-react";
import type { ComponentType, MouseEvent as ReactMouseEvent } from "react";
import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { slugifyText } from "../slug.js";

const SANITIZE_SCHEMA: Schema = {
  ...defaultSchema,
  // Keep generated heading ids stable so the table of contents can link to
  // them without the default "user-content-" prefix.
  clobberPrefix: "",
  attributes: {
    ...defaultSchema.attributes,
    div: [
      ...(defaultSchema.attributes?.div ?? []),
      "data-callout",
      "dataCallout",
      "className",
    ],
    img: [...(defaultSchema.attributes?.img ?? []), "title"],
  },
};

export type HeadingEntry = {
  id: string;
  text: string;
  level: 2 | 3 | 4;
};

type MdNode = {
  type?: string;
  depth?: number;
  value?: string;
  children?: MdNode[];
  data?: {
    hName?: string;
    hProperties?: Record<string, unknown>;
  };
};

const CALLOUT_ICONS: Record<
  string,
  ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean }>
> = {
  tip: Lightbulb,
  note: Info,
  important: CircleAlert,
  warning: TriangleAlert,
  caution: ShieldAlert,
  success: CheckCircle2,
  danger: OctagonAlert,
};

const CALLOUT_PATTERN =
  /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION|SUCCESS|DANGER)\][ \t]*(?:\r?\n)?/i;

function collectText(node: MdNode): string {
  if (typeof node.value === "string") return node.value;
  return (node.children ?? []).map(collectText).join("");
}

function remarkCallouts() {
  return (tree: MdNode) => {
    const visit = (node: MdNode) => {
      if (node.type === "blockquote" && node.children?.length) {
        const first = node.children[0];
        const firstChild = first?.children?.[0];
        if (
          first?.type === "paragraph" &&
          firstChild?.type === "text" &&
          typeof firstChild.value === "string"
        ) {
          const match = firstChild.value.match(CALLOUT_PATTERN);
          if (match) {
            const calloutType = match[1].toUpperCase();
            firstChild.value = firstChild.value.slice(match[0].length);
            if (!firstChild.value.trim()) first.children?.shift();
            while (
              first.children?.length &&
              (first.children[0].type === "break" ||
                (first.children[0].type === "text" &&
                  !first.children[0].value?.trim()))
            ) {
              first.children.shift();
            }
            if (first.children?.length === 0) node.children.shift();
            node.data = {
              ...node.data,
              hName: "div",
              hProperties: { ...node.data?.hProperties, "data-callout": calloutType },
            };
          }
        }
      }
      for (const child of node.children ?? []) visit(child);
    };
    visit(tree);
  };
}

function remarkHeadingIds() {
  return (tree: MdNode) => {
    const seen = new Map<string, number>();
    const visit = (node: MdNode) => {
      if (node.type === "heading") {
        const text = collectText(node).trim();
        if (text) {
          const base = slugifyText(text, "section", 64);
          const count = seen.get(base) ?? 0;
          seen.set(base, count + 1);
          const id = count === 0 ? base : `${base}-${count + 1}`;
          node.data = {
            ...node.data,
            hProperties: { ...node.data?.hProperties, id },
          };
        }
      }
      for (const child of node.children ?? []) visit(child);
    };
    visit(tree);
  };
}

function stripInlineMarkdown(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/~~(.*?)~~/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/\\([\\`*_{}[\]()#+\-.!])/g, "$1")
    .trim();
}

function isStructuralLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (/^#{1,6}\s/.test(trimmed)) return true;
  if (/^>/.test(trimmed)) return true;
  if (/^\s*(?:[-*+]|\d+\.)\s+/.test(line)) return true;
  if (trimmed.startsWith("|")) return true;
  if (/^(?:[-*_]\s*){3,}$/.test(trimmed)) return true;
  if (/^\s{4}/.test(line)) return true;
  return false;
}

/**
 * Treats single newlines between ordinary text lines as paragraph breaks, so
 * content typed before paragraph-per-Enter editing still displays as separate
 * paragraphs. Line breaks inside code, lists, quotes, tables and hard breaks
 * (two trailing spaces) are kept as is.
 */
export function normalizeParagraphs(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const out: string[] = [];
  let fenceChar: string | null = null;
  let fenceLength = 0;
  let previous: string | null = null;

  for (const line of lines) {
    const fence = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fenceChar) {
      out.push(line);
      if (
        fence &&
        fence[1][0] === fenceChar &&
        fence[1].length >= fenceLength
      ) {
        fenceChar = null;
        fenceLength = 0;
      }
      previous = line;
      continue;
    }
    if (fence) {
      fenceChar = fence[1][0];
      fenceLength = fence[1].length;
      out.push(line);
      previous = line;
      continue;
    }
    if (previous !== null) {
      const previousBlank = previous.trim() === "";
      const currentBlank = line.trim() === "";
      const previousHardBreak = / {2,}$/.test(previous) || /\\$/.test(previous);
      const separate =
        !previousBlank &&
        !currentBlank &&
        !previousHardBreak &&
        !isStructuralLine(previous) &&
        !isStructuralLine(line);
      if (separate) out.push("");
    }
    out.push(line);
    previous = line;
  }
  return out.join("\n");
}

export function extractHeadings(markdown: string): HeadingEntry[] {
  const headings: HeadingEntry[] = [];
  const seen = new Map<string, number>();
  let fenceChar: string | null = null;
  let fenceLength = 0;

  for (const line of markdown.split(/\r?\n/)) {
    const fence = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      const marker = fence[1];
      const char = marker[0];
      if (!fenceChar) {
        fenceChar = char;
        fenceLength = marker.length;
      } else if (fenceChar === char && marker.length >= fenceLength) {
        fenceChar = null;
        fenceLength = 0;
      }
      continue;
    }
    if (fenceChar) continue;

    const match = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (!match) continue;
    const level = match[1].length;
    const text = stripInlineMarkdown(match[2]);
    if (!text) continue;
    const base = slugifyText(text, "section", 64);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    const id = count === 0 ? base : `${base}-${count + 1}`;
    if (level >= 2 && level <= 4) {
      headings.push({ id, text, level: level as 2 | 3 | 4 });
    }
  }
  return headings;
}

type MarkdownViewProps = {
  content: string;
  emptyText?: string;
  onLinkClick?: (
    href: string,
    event: ReactMouseEvent<HTMLAnchorElement>,
  ) => boolean;
};

export function MarkdownView({
  content,
  emptyText = "Документ пока пуст.",
  onLinkClick,
}: MarkdownViewProps) {
  if (!content.trim()) {
    return <p className="kdocs-markdown-empty">{emptyText}</p>;
  }

  const normalizedContent = normalizeParagraphs(content);

  return (
    <div className="kdocs-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks, remarkCallouts, remarkHeadingIds]}
        rehypePlugins={[[rehypeSanitize, SANITIZE_SCHEMA]]}
        components={{
          a: ({ node: _node, href, children, ...props }) => {
            let external = false;
            if (typeof href === "string" && /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(href)) {
              try {
                external =
                  new URL(href, window.location.href).origin !==
                  window.location.origin;
              } catch {
                external = false;
              }
            }
            return (
              <a
                {...props}
                href={href}
                target={external ? "_blank" : undefined}
                rel={external ? "noopener noreferrer" : undefined}
                onClick={(event) => {
                  if (!href || event.defaultPrevented) return;
                  if (
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  ) {
                    return;
                  }
                  if (onLinkClick?.(href, event)) event.preventDefault();
                }}
              >
                {children}
              </a>
            );
          },
          div: ({ node, children, ...props }) => {
            const attributes = props as Record<string, unknown>;
            const nodeProperties = (
              node as { properties?: Record<string, unknown> } | undefined
            )?.properties;
            const rawType =
              attributes["data-callout"] ??
              attributes.dataCallout ??
              nodeProperties?.["data-callout"] ??
              nodeProperties?.dataCallout;
            if (typeof rawType === "string") {
              const calloutType = rawType.toLowerCase();
              const Icon = CALLOUT_ICONS[calloutType] ?? Lightbulb;
              return (
                <div
                  className={`kdocs-callout kdocs-callout--${calloutType}`}
                  role="note"
                >
                  <Icon
                    size={18}
                    className="kdocs-callout-icon"
                    aria-hidden={true}
                  />
                  <div className="kdocs-callout-body">{children}</div>
                </div>
              );
            }
            return <div {...props}>{children}</div>;
          },
          img: ({ node: _node, src, alt, title, ...props }) => {
            if (!src) return null;
            const caption = (
              typeof title === "string" && title.trim()
                ? title
                : typeof alt === "string"
                  ? alt
                  : ""
            ).trim();
            return (
              <span className="kdocs-figure">
                <img
                  {...props}
                  src={src}
                  alt={alt ?? ""}
                  loading="lazy"
                />
                {caption ? (
                  <span className="kdocs-caption">{caption}</span>
                ) : null}
              </span>
            );
          },
        }}
      >
        {normalizedContent}
      </ReactMarkdown>
    </div>
  );
}
