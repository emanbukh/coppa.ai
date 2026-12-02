import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Renders agent Markdown (GFM tables, lists).
 * - Raw HTML is not rendered (react-markdown default) and unsafe URL schemes are stripped.
 * - Images are NEVER loaded: model output can be steered by prompt injection (e.g. text planted in
 *   course data), and an auto-loading image URL could exfiltrate conversation content
 *   (docs/SECURITY.md P2-F2). Images render as their alt text plus a non-clickable source.
 */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose-coursefile prose-chat">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          img: ({ alt, src }) => (
            <span className="text-muted-foreground" title={typeof src === "string" ? src : undefined}>
              [image{alt ? `: ${alt}` : ""} — not loaded]
            </span>
          ),
          a: ({ href, children: c }) => (
            <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline">
              {c}
            </a>
          ),
          table: ({ children: c }) => (
            <div className="overflow-x-auto">
              <table>{c}</table>
            </div>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
