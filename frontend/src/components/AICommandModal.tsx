import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import type {
  AICommandExecuteResponse,
  AICommandPreviewResponse,
  CommandActionType,
  CommandChangeDiff,
} from "../types";
import { Spinner, TaskRow } from "./Common";

const EXAMPLE_COMMANDS = [
  "Move overdue high-priority tasks to tomorrow",
  "Mark completed setup tasks as Completed",
  "Show high-priority tasks due this week",
];

const ACTION_LABELS: Record<CommandActionType, string> = {
  filter_tasks: "Filter Tasks",
  reschedule_tasks: "Reschedule",
  bulk_update_status: "Status Update",
  delete_tasks: "Delete Tasks",
};

export default function AICommandModal({
  open,
  onClose,
  onExecuted,
}: {
  open: boolean;
  onClose: () => void;
  onExecuted: (res: AICommandExecuteResponse) => void;
}) {
  const [command, setCommand] = useState("");
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<AICommandPreviewResponse | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const runPreview = async (cmdText: string) => {
    const trimmed = cmdText.trim();
    if (trimmed.length < 2) {
      setError("Enter a natural-language task command first.");
      return;
    }
    setError("");
    setBusy(true);
    setPreview(null);
    try {
      const res = await api.aiCommandPreview(trimmed);
      setPreview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not preview command.");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    runPreview(command);
  };

  const confirmAndApply = async () => {
    if (!preview) return;
    setError("");
    setApplying(true);
    try {
      const res = await api.aiCommandExecute(
        preview.action_type,
        preview.proposed_changes as Record<string, unknown>
      );
      setPreview(null);
      setCommand("");
      onExecuted(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not execute command.");
    } finally {
      setApplying(false);
    }
  };

  const isMutation = preview !== null && preview.action_type !== "filter_tasks";
  const changes: CommandChangeDiff[] = preview?.proposed_changes?.changes ?? [];

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy && !applying) onClose();
      }}
    >
      <div className="modal modal-lg" role="dialog" aria-modal="true" aria-labelledby="ai-cmd-title">
        <div className="modal-header">
          <div>
            <h2 id="ai-cmd-title">⌘ AI Task Command Agent</h2>
            <p className="subtitle">
              Filter, reschedule, update status, or delete tasks with preview before applying.
            </p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="modal-body">
          <form onSubmit={handleSubmit} className="cmd-form">
            <input
              type="text"
              autoFocus
              maxLength={500}
              placeholder="Ask AI to filter or update your tasks..."
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              aria-label="Task command"
            />
            <button type="submit" className="btn btn-primary" disabled={busy || applying}>
              {busy ? <Spinner label="Thinking..." /> : "Preview"}
            </button>
          </form>

          <div className="cmd-chips">
            {EXAMPLE_COMMANDS.map((example) => (
              <button
                type="button"
                key={example}
                className="chip-btn"
                disabled={busy || applying}
                onClick={() => {
                  setCommand(example);
                  runPreview(example);
                }}
              >
                {example}
              </button>
            ))}
          </div>

          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}

          {preview && (
            <div className="cmd-preview">
              <div className="cmd-preview-head">
                <span
                  className={`badge ${preview.action_type === "delete_tasks" ? "high" : "in-progress"}`}
                >
                  {ACTION_LABELS[preview.action_type]}
                </span>
                <strong>{preview.summary}</strong>
              </div>

              {preview.affected_tasks.length === 0 ? (
                <div className="empty compact-empty">No matching tasks affected.</div>
              ) : isMutation ? (
                <div className="diff-list">
                  {changes.map((c) => (
                    <div className="diff-row" key={c.task_id}>
                      <div className="diff-title">{c.title}</div>
                      <div className="diff-values">
                        <span className="badge pending">{c.before ?? "None"}</span>
                        <span className="diff-arrow">→</span>
                        <span
                          className={`badge ${preview.action_type === "delete_tasks" ? "high" : "completed"}`}
                        >
                          {c.after}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="task-list compact-list">
                  {preview.affected_tasks.map((t) => (
                    <TaskRow key={t.id} task={t} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setPreview(null);
              onClose();
            }}
            disabled={applying}
          >
            Cancel
          </button>
          {isMutation && (
            <button
              type="button"
              className={`btn ${preview.action_type === "delete_tasks" ? "btn-danger-solid" : "btn-primary"}`}
              onClick={confirmAndApply}
              disabled={preview.affected_tasks.length === 0 || applying}
            >
              {applying ? <Spinner label="Applying..." /> : "Confirm & Apply"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
