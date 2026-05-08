import { useEffect, useRef } from "react";
import StatusBadge from "./StatusBadge";
import type { Task } from "../types";

interface Props {
  task: Task;
  logs: string[];
  loading: boolean;
  onClose: () => void;
}

const TYPE_LABEL: Record<string, string> = {
  IMAGE_ACQUISITION: "Image Acquisition",
  SALT_UPLOAD: "SALT Upload",
};

export default function SidePanel({ task, logs, loading, onClose }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  return (
    <div className="w-[480px] flex-shrink-0 border-l border-gray-200 bg-white flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-gray-200">
        <div className="min-w-0">
          <p className="text-xs font-mono text-gray-400 mb-0.5">
            {task.jiraTicketId ?? "—"}
          </p>
          <h2 className="text-sm font-semibold text-gray-900 leading-snug">
            {task.title ?? "Untitled"}
          </h2>
        </div>
        <button
          onClick={onClose}
          className="flex-shrink-0 w-7 h-7 flex items-center justify-center rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600 text-lg leading-none mt-0.5"
          aria-label="Close panel"
        >
          ×
        </button>
      </div>

      {/* Meta grid */}
      <div className="px-5 py-3 border-b border-gray-100 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-xs">
        <span className="text-gray-400 font-medium self-center">Supplier</span>
        <span className="text-gray-700">{task.supplierName ?? "—"}</span>

        <span className="text-gray-400 font-medium self-center">Status</span>
        <span>
          <StatusBadge status={task.status} />
        </span>

        <span className="text-gray-400 font-medium self-center">Type</span>
        <span className="text-gray-700">
          {task.taskType ? (TYPE_LABEL[task.taskType] ?? task.taskType) : "—"}
        </span>

        {task.errorMessage && (
          <>
            <span className="text-red-400 font-medium self-start pt-0.5">Error</span>
            <span className="text-red-600 break-words">{task.errorMessage}</span>
          </>
        )}
      </div>

      {/* Summary box */}
      {task.result?.finalSummary && (
        <div className="px-5 py-3 border-b border-yellow-200 bg-yellow-50">
          <p className="text-xs font-medium text-yellow-800 mb-1">Summary</p>
          <p className="text-xs text-yellow-900 leading-relaxed">{task.result.finalSummary}</p>
        </div>
      )}

      {/* Execution log */}
      <div className="flex-1 overflow-y-auto bg-gray-950 px-4 py-3 font-mono">
        {loading ? (
          <p className="text-xs text-gray-500">Loading logs…</p>
        ) : logs.length === 0 ? (
          <p className="text-xs text-gray-500">No logs yet.</p>
        ) : (
          logs.map((line, i) => (
            <div
              key={i}
              className="text-xs text-gray-300 leading-relaxed whitespace-pre-wrap break-all"
            >
              {line}
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
