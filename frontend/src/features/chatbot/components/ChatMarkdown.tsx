import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

const SAFE_PROTOCOLS = ['http:', 'https:', 'mailto:']

// gfm turns the bare author urls allowed by the guardrail into links and renders own-data tables
const REMARK_PLUGINS = [remarkGfm]

// headings render as plain paragraphs and images are dropped (no remote tracking pixels)
const ALLOWED_ELEMENTS = [
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'p',
  'br',
  'strong',
  'em',
  'del',
  'ul',
  'ol',
  'li',
  'a',
  'code',
  'pre',
  'blockquote',
  'hr',
]

// model output is untrusted: only absolute http(s)/mailto links survive, everything else is unlinked
function safeUrlTransform(url: string): string | null {
  try {
    const parsed = new URL(url)
    return SAFE_PROTOCOLS.includes(parsed.protocol) ? parsed.href : null
  } catch {
    return null
  }
}

const components: Components = {
  p: ({ node: _node, ...props }) => <p className="my-1.5 first:mt-0 last:mb-0" {...props} />,
  ul: ({ node: _node, ...props }) => <ul className="my-1.5 list-disc space-y-0.5 pl-5" {...props} />,
  ol: ({ node: _node, ...props }) => (
    <ol className="my-1.5 list-decimal space-y-0.5 pl-5" {...props} />
  ),
  a: ({ node: _node, href, children, ...props }) =>
    href ? (
      <a
        {...props}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
      >
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  code: ({ node: _node, ...props }) => (
    <code className="rounded bg-background/60 px-1 py-0.5 font-mono text-[0.85em]" {...props} />
  ),
  pre: ({ node: _node, ...props }) => (
    <pre className="my-2 overflow-x-auto rounded-md bg-background/60 p-2 text-xs" {...props} />
  ),
  blockquote: ({ node: _node, ...props }) => (
    <blockquote className="my-1.5 border-l-2 border-border pl-3 text-muted-foreground" {...props} />
  ),
  hr: ({ node: _node, ...props }) => <hr className="my-2 border-border" {...props} />,
  table: ({ node: _node, ...props }) => (
    <div className="my-2 overflow-x-auto">
      <table className="w-full border-collapse text-xs" {...props} />
    </div>
  ),
  th: ({ node: _node, ...props }) => (
    <th className="border-b border-border px-2 py-1 text-left font-semibold" {...props} />
  ),
  td: ({ node: _node, ...props }) => (
    <td className="border-b border-border/60 px-2 py-1 align-top" {...props} />
  ),
}

export function ChatMarkdown({ content }: { content: string }) {
  return (
    <Markdown
      remarkPlugins={REMARK_PLUGINS}
      skipHtml
      allowedElements={ALLOWED_ELEMENTS}
      unwrapDisallowed
      urlTransform={safeUrlTransform}
      components={components}
    >
      {content}
    </Markdown>
  )
}
