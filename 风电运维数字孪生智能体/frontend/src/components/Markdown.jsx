import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// 工业风 Markdown 渲染：支持 GFM 表格、列表、引用、行内代码。
// 用于渲染 Agent 返回的分析报告（根因表、缺陷清单等）。
const components = {
  table: ({ node, ...props }) => (
    <div className="my-2 overflow-x-auto rounded border border-base-500">
      <table className="w-full border-collapse text-[11px]" {...props} />
    </div>
  ),
  thead: (props) => <thead className="bg-base-700/80" {...props} />,
  th: (props) => (
    <th
      className="border-b border-base-500 px-2 py-1 text-left font-semibold text-accent-cyan"
      {...props}
    />
  ),
  td: (props) => (
    <td className="border-b border-base-600/60 px-2 py-1 text-slate-300" {...props} />
  ),
  tr: (props) => <tr className="hover:bg-base-700/40" {...props} />,
  h2: (props) => (
    <h2 className="mb-1 mt-1 text-sm font-bold text-slate-100" {...props} />
  ),
  h3: (props) => (
    <h3 className="mb-1 mt-1 text-xs font-bold text-slate-200" {...props} />
  ),
  p: (props) => <p className="my-1 leading-relaxed" {...props} />,
  ul: (props) => <ul className="my-1 list-disc space-y-0.5 pl-4" {...props} />,
  ol: (props) => <ol className="my-1 list-decimal space-y-0.5 pl-4" {...props} />,
  li: (props) => <li className="marker:text-accent-cyan" {...props} />,
  strong: (props) => <strong className="font-semibold text-slate-100" {...props} />,
  blockquote: (props) => (
    <blockquote
      className="my-1 border-l-2 border-accent-cyan/60 bg-base-900/40 px-2 py-1 text-[11px] text-slate-400"
      {...props}
    />
  ),
  code: (props) => (
    <code className="rounded bg-base-900/70 px-1 py-0.5 text-[11px] text-accent-teal" {...props} />
  ),
  a: (props) => (
    <a className="text-accent-cyan underline underline-offset-2" target="_blank" rel="noreferrer" {...props} />
  ),
};

export default function Markdown({ children }) {
  return (
    <div className="text-xs text-slate-200">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
