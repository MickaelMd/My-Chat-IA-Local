import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import hljs from "highlight.js/lib/common";
import { Check, Copy } from "lucide-react";
import "highlight.js/styles/github-dark.min.css";

/** Extrait le langage d'une classe `language-xxx`, sinon `null`. */
function languageOf(className: unknown): string | null {
  if (typeof className !== "string") return null;
  const match = /language-([\w-]+)/.exec(className);
  return match ? match[1] : null;
}

/** Concatène les enfants React Markdown en texte brut (pour copier / colorer). */
function textOf(children: unknown): string {
  if (typeof children === "string") return children;
  if (Array.isArray(children)) return children.map(textOf).join("");
  return "";
}

interface CodeBlockProps {
  language: string | null;
  code: string;
}

/** Bloc de code : en-tête mono `langage/` + bouton carré copier, coloré par highlight.js. */
function CodeBlock({ language, code }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const html = useMemo(() => {
    if (language !== null && hljs.getLanguage(language)) {
      return hljs.highlight(code, { language, ignoreIllegals: true }).value;
    }
    return hljs.highlightAuto(code).value;
  }, [code, language]);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Presse-papiers indisponible : on n'affiche pas d'erreur bloquante.
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-[3px] border border-border" style={{ background: "#0c0d10" }}>
      <div className="flex items-center justify-between border-b border-border px-3 py-1.5">
        <span className="font-mono text-xs text-muted">{language === null ? "code/" : `${language}/`}</span>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label="Copier le code"
          title="Copier"
          className="flex h-7 w-7 items-center justify-center rounded-[3px] text-muted hover:text-accent"
        >
          {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 text-[13px] leading-6">
        <code className="font-mono hljs" dangerouslySetInnerHTML={{ __html: html }} />
      </pre>
    </div>
  );
}

/**
 * Rendu markdown d'un message : GFM + blocs de code colorés avec bouton copier.
 * Le wrapper `<pre>` de react-markdown est neutralisé pour que chaque bloc de
 * code porte son propre en-tête ; le code en ligne garde un style discret.
 * En mode RP (`rp`), les `*actions*` (em) sont rendues en `--muted`.
 */
export function Markdown({ content, rp = false }: { content: string; rp?: boolean }) {
  return (
    <div className={`markdown${rp ? " markdown-rp" : ""}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre: ({ children }) => <>{children}</>,
          // Tableau GFM : contained dans un conteneur défilant (pas de débordement
          // sur les écrans étroits).
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-[3px] border border-border">
              <table className="w-full border-collapse text-sm">{children}</table>
            </div>
          ),
          code: ({ className, children }) => {
            const language = languageOf(className);
            if (language !== null) {
              return <CodeBlock language={language} code={textOf(children)} />;
            }
            return (
              <code className="rounded-[3px] bg-raised px-1 py-0.5 font-mono text-[13px]">
                {children}
              </code>
            );
          },
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer" className="text-accent hover:text-accent-hi">
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}