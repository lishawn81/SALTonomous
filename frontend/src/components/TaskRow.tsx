import { useState } from "react";
import { patchTask } from "../api";
import StatusBadge from "./StatusBadge";
import type { Task, TaskType } from "../types";

function formatDate(ds: string | null): string {
  if (!ds) return "—";
  return new Date(ds).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

interface Props {
  task: Task;
  isSelected: boolean;
  onClick: () => void;
}

export default function TaskRow({ task, isSelected, onClick }: Props) {
  const [selectedType, setSelectedType] = useState<TaskType | null>(null);

  const buttonsDisabled = task.status !== "PENDING" || selectedType !== null;

  async function handleTrigger(
    taskType: TaskType,
    e: React.MouseEvent<HTMLButtonElement>
  ) {
    e.stopPropagation();
    setSelectedType(taskType);
    try {
      await patchTask(task.id, { taskType, trigger: true });
    } catch {
      setSelectedType(null);
    }
  }

  return (
    <tr
      onClick={onClick}
      className={`cursor-pointer border-b border-gray-100 transition-colors ${
        isSelected
          ? "bg-blue-50 hover:bg-blue-50"
          : "hover:bg-gray-50"
      }`}
    >
      {/* Ticket ID */}
      <td className="py-3 px-4 text-xs font-mono whitespace-nowrap">
        {task.jiraTicketUrl ? (
          <a
            href={task.jiraTicketUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-blue-600 hover:underline"
          >
            {task.jiraTicketId ?? "—"}
          </a>
        ) : (
          <span className="text-gray-400">{task.jiraTicketId ?? "—"}</span>
        )}
      </td>

      {/* Title */}
      <td className="py-3 px-4 text-sm text-gray-800 max-w-xs">
        <span className="line-clamp-1">{task.title ?? "—"}</span>
      </td>

      {/* Supplier */}
      <td className="py-3 px-4 text-sm text-gray-600 whitespace-nowrap">
        {task.supplierName ?? "—"}
      </td>

      {/* Status */}
      <td className="py-3 px-4">
        <StatusBadge status={task.status} />
      </td>

      {/* Action buttons */}
      <td className="py-3 px-4">
        <div className="flex gap-1.5">
          <button
            disabled={buttonsDisabled}
            onClick={(e) => handleTrigger("IMAGE_ACQUISITION", e)}
            className={[
              "text-xs px-2 py-1 rounded border font-medium transition-colors",
              selectedType === "IMAGE_ACQUISITION"
                ? "bg-blue-600 text-white border-blue-600"
                : "border-blue-300 text-blue-600 hover:bg-blue-50",
              "disabled:opacity-40 disabled:cursor-not-allowed",
            ].join(" ")}
          >
            IMAGE ACQ
          </button>
          <button
            disabled={buttonsDisabled}
            onClick={(e) => handleTrigger("SALT_UPLOAD", e)}
            className={[
              "text-xs px-2 py-1 rounded border font-medium transition-colors",
              selectedType === "SALT_UPLOAD"
                ? "bg-violet-600 text-white border-violet-600"
                : "border-violet-300 text-violet-600 hover:bg-violet-50",
              "disabled:opacity-40 disabled:cursor-not-allowed",
            ].join(" ")}
          >
            SALT UPLOAD
          </button>
        </div>
      </td>

      {/* Created at */}
      <td className="py-3 px-4 text-xs text-gray-400 whitespace-nowrap">
        {formatDate(task.createdAt)}
      </td>
    </tr>
  );
}
