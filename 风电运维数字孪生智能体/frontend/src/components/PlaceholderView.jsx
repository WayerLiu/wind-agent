import { Construction } from "lucide-react";

/**
 * 深色工业风占位页：模型库 / 案例 / 审核 / 知识库 等后续业务入口。
 */
export default function PlaceholderView({ title }) {
  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-base-900">
      <header className="flex shrink-0 items-center border-b border-base-600 bg-base-800/80 px-6 py-3 backdrop-blur">
        <h1 className="text-sm font-semibold tracking-widest text-slate-100">{title}</h1>
      </header>

      <div className="flex flex-1 items-center justify-center p-8">
        <div className="w-full max-w-md rounded-xl border border-base-600 bg-base-800/70 px-8 py-10 text-center shadow-[0_0_40px_-20px_rgba(34,211,238,0.25)]">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-accent-cyan/30 bg-accent-cyan/10">
            <Construction className="h-6 w-6 text-accent-cyan" strokeWidth={1.5} />
          </div>
          <h2 className="text-base font-semibold text-slate-100">{title}</h2>
          <p className="mt-2 text-sm text-slate-400">模块建设中</p>
          <p className="mt-4 text-xs leading-relaxed text-slate-500">
            后续将在此接入业务卡片、数据表格与工作流。请先使用「总览」查看数字孪生，或通过「问答 / 诊断」与智能体交互。
          </p>
        </div>
      </div>
    </div>
  );
}
