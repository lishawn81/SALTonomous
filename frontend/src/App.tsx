import { useEffect, useRef, useState } from "react";
import { fetchTaskDetail, fetchTasks, sseUrl } from "./api";
import SidePanel from "./components/SidePanel";
import TaskRow from "./components/TaskRow";
import type { Task } from "./types";

export default function App() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [panelLogs, setPanelLogs] = useState<string[]>([]);
  const [panelLoading, setPanelLoading] = useState(false);

  // Ref so the SSE handler (set up once) can read the latest selected task ID.
  const selectedIdRef = useRef<string | null>(null);

  // Initial HTTP fetch
  useEffect(() => {
    fetchTasks()
      .then(({ tasks: t }) => setTasks(t))
      .catch(console.error);
  }, []);

  // SSE — one persistent connection for the session
  useEffect(() => {
    const es = new EventSource(sseUrl());

    es.addEventListener("init", (e) => {
      const data = JSON.parse((e as MessageEvent<string>).data) as Task[];
      setTasks(data);
    });

    es.addEventListener("task_created", (e) => {
      const task = JSON.parse((e as MessageEvent<string>).data) as Task;
      setTasks((prev) => [task, ...prev]);
    });

    es.addEventListener("task_updated", (e) => {
      const update = JSON.parse((e as MessageEvent<string>).data) as Partial<Task> & {
        id: string;
      };
      setTasks((prev) =>
        prev.map((t) => (t.id === update.id ? { ...t, ...update } : t))
      );
    });

    es.addEventListener("task_log", (e) => {
      const { taskId, message } = JSON.parse(
        (e as MessageEvent<string>).data
      ) as { taskId: string; message: string };
      if (taskId === selectedIdRef.current) {
        // Functional updater — no stale closure issue
        setPanelLogs((prev) => [...prev, message]);
      }
    });

    return () => es.close();
  }, []);

  async function openPanel(taskId: string) {
    setSelectedTaskId(taskId);
    selectedIdRef.current = taskId;
    setPanelLogs([]);
    setPanelLoading(true);
    try {
      const detail = await fetchTaskDetail(taskId);
      // executionLog is the canonical ordered string written by the orchestrator
      const lines = (detail.executionLog ?? "")
        .split("\n")
        .filter((l) => l.trim().length > 0);
      setPanelLogs(lines);
    } catch (err) {
      console.error("Failed to load task detail:", err);
    } finally {
      setPanelLoading(false);
    }
  }

  function closePanel() {
    setSelectedTaskId(null);
    selectedIdRef.current = null;
    setPanelLogs([]);
  }

  function handleRowClick(taskId: string) {
    if (taskId === selectedTaskId) {
      closePanel();
    } else {
      void openPanel(taskId);
    }
  }

  const panelTask = tasks.find((t) => t.id === selectedTaskId) ?? null;

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Header */}
      <header className="bg-gray-900 text-white px-6 py-4 flex items-center justify-between flex-shrink-0 shadow-sm">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-semibold tracking-wide">SALTonomous</h1>
          <span className="text-gray-500 text-xs">automation dashboard</span>
        </div>
        <span className="text-xs text-gray-400">
          {tasks.length} task{tasks.length !== 1 ? "s" : ""}
        </span>
      </header>

      {/* Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Table area */}
        <div className="flex-1 overflow-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-xs font-medium text-gray-400 uppercase tracking-wide bg-white border-b border-gray-200 sticky top-0 z-10 shadow-[0_1px_0_0_#e5e7eb]">
                <th className="py-3 px-4 text-left">Ticket</th>
                <th className="py-3 px-4 text-left">Title</th>
                <th className="py-3 px-4 text-left">Supplier</th>
                <th className="py-3 px-4 text-left">Status</th>
                <th className="py-3 px-4 text-left">Actions</th>
                <th className="py-3 px-4 text-left">Created</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-50">
              {tasks.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-16 text-center text-sm text-gray-400"
                  >
                    No tasks yet. Jira tickets will appear here automatically.
                  </td>
                </tr>
              ) : (
                tasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    isSelected={task.id === selectedTaskId}
                    onClick={() => handleRowClick(task.id)}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Side panel */}
        {panelTask && (
          <SidePanel
            task={panelTask}
            logs={panelLogs}
            loading={panelLoading}
            onClose={closePanel}
          />
        )}
      </div>
    </div>
  );
}
