import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import type { AIOrganizeApplyResponse, AIOrganizePreviewResponse } from "../types";
import { Spinner } from "./Common";

export default function AIOrganizeModal({
  open,
  onClose,
  onApplied,
}: {
  open: boolean;
  onClose: () => void;
  onApplied: (res: AIOrganizeApplyResponse) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<AIOrganizePreviewResponse | null>(null);

  const [catEnabled, setCatEnabled] = useState(true);
  const [dupEnabled, setDupEnabled] = useState(true);
  const [reschedEnabled, setReschedEnabled] = useState(true);

  const [selectedCats, setSelectedCats] = useState<Set<number>>(new Set());
  const [selectedDups, setSelectedDups] = useState<Set<number>>(new Set());
  const [selectedRescheds, setSelectedRescheds] = useState<Set<number>>(new Set());

  const runScan = useCallback(async () => {
    setLoading(true);
    setError("");
    setData(null);
    try {
      const res = await api.aiOrganizePreview();
      setData(res);
      setCatEnabled(true);
      setDupEnabled(true);
      setReschedEnabled(true);
      setSelectedCats(new Set(res.category_assignments.map((c) => c.task_id)));
      setSelectedDups(new Set(res.duplicates.map((d) => d.keep_task_id)));
      const reschedIds = new Set<number>();
      res.overload_conflicts.forEach((c) => c.reschedules.forEach((r) => reschedIds.add(r.task_id)));
      setSelectedRescheds(reschedIds);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not analyze your workspace.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    runScan();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, runScan, onClose]);

  if (!open) return null;

  const toggleSet = (setter: (fn: (prev: Set<number>) => Set<number>) => void, id: number) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const activeCategories =
    data && catEnabled
      ? data.category_assignments.filter((c) => selectedCats.has(c.task_id))
      : [];

  const activeDuplicates =
    data && dupEnabled
      ? data.duplicates.filter((d) => selectedDups.has(d.keep_task_id))
      : [];

  const activeReschedules =
    data && reschedEnabled
      ? data.overload_conflicts.flatMap((c) =>
          c.reschedules.filter((r) => selectedRescheds.has(r.task_id))
        )
      : [];

  const totalSelected =
    activeCategories.length + activeDuplicates.length + activeReschedules.length;

  const totalSuggestions = data
    ? data.category_assignments.length +
      data.duplicates.length +
      data.overload_conflicts.reduce((sum, c) => sum + c.reschedules.length, 0)
    : 0;

  const applySelected = async () => {
    if (totalSelected === 0) return;
    setApplying(true);
    setError("");
    try {
      const res = await api.aiOrganizeApply({
        category_assignments: activeCategories.map((c) => ({
          task_id: c.task_id,
          suggested_category_name: c.suggested_category_name,
        })),
        duplicates: activeDuplicates.map((d) => ({
          keep_task_id: d.keep_task_id,
          remove_task_ids: d.remove_task_ids,
          merged_title: d.merged_title,
          merged_description: d.merged_description,
        })),
        reschedules: activeReschedules.map((r) => ({
          task_id: r.task_id,
          suggested_due_date: r.suggested_due_date,
        })),
      });
      onApplied(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to apply clean-up fixes.");
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !applying) onClose();
      }}
    >
      <div className="modal modal-lg" role="dialog" aria-modal="true" aria-labelledby="ai-org-title">
        <div className="modal-header">
          <div>
            <h2 id="ai-org-title">🧹 Smart Clean-Up & Conflict Detector</h2>
            <p className="subtitle">
              Auto-categorize tasks, merge near-duplicates, and rebalance overloaded days.
            </p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="modal-body">
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}

          {loading ? (
            <div className="empty">
              <Spinner label="Scanning open tasks with Gemini 2.5 Flash..." />
            </div>
          ) : !data ? null : totalSuggestions === 0 ? (
            <div className="empty">
              <h3>Your task workspace looks clean</h3>
              <p className="muted">
                No uncategorized tasks, near-duplicates, or overloaded deadlines were detected.
              </p>
            </div>
          ) : (
            <div className="org-sections">
              <section className="org-section">
                <label className="org-section-head">
                  <input
                    type="checkbox"
                    className="task-check"
                    checked={catEnabled && data.category_assignments.length > 0}
                    disabled={data.category_assignments.length === 0}
                    onChange={(e) => setCatEnabled(e.target.checked)}
                  />
                  <div>
                    <strong>
                      Auto-Categorize Tasks ({data.category_assignments.length})
                    </strong>
                    <p className="muted">Assign categories to uncategorized open tasks.</p>
                  </div>
                </label>

                {data.category_assignments.length === 0 ? (
                  <p className="org-empty">All open tasks are already categorized.</p>
                ) : (
                  catEnabled && (
                    <div className="org-list">
                      {data.category_assignments.map((item) => (
                        <label className="org-row" key={item.task_id}>
                          <input
                            type="checkbox"
                            className="task-check"
                            checked={selectedCats.has(item.task_id)}
                            onChange={() => toggleSet(setSelectedCats, item.task_id)}
                          />
                          <div className="org-row-body">
                            <span className="diff-title">{item.task_title}</span>
                            <div className="diff-values">
                              <span className="badge pending">
                                {item.current_category_name ?? "Uncategorized"}
                              </span>
                              <span className="diff-arrow">→</span>
                              <span className="badge category-badge">
                                {item.suggested_category_name}
                              </span>
                              {item.is_new_category && (
                                <span className="badge completed">New</span>
                              )}
                            </div>
                          </div>
                        </label>
                      ))}
                    </div>
                  )
                )}
              </section>

              <section className="org-section">
                <label className="org-section-head">
                  <input
                    type="checkbox"
                    className="task-check"
                    checked={dupEnabled && data.duplicates.length > 0}
                    disabled={data.duplicates.length === 0}
                    onChange={(e) => setDupEnabled(e.target.checked)}
                  />
                  <div>
                    <strong>Merge Near-Duplicates ({data.duplicates.length})</strong>
                    <p className="muted">Combine overlapping tasks into one clean entry.</p>
                  </div>
                </label>

                {data.duplicates.length === 0 ? (
                  <p className="org-empty">No duplicate tasks found.</p>
                ) : (
                  dupEnabled && (
                    <div className="org-list">
                      {data.duplicates.map((dup) => (
                        <label className="org-row" key={dup.keep_task_id}>
                          <input
                            type="checkbox"
                            className="task-check"
                            checked={selectedDups.has(dup.keep_task_id)}
                            onChange={() => toggleSet(setSelectedDups, dup.keep_task_id)}
                          />
                          <div className="org-row-body">
                            <div className="diff-title">{dup.merged_title}</div>
                            {dup.merged_description && (
                              <div className="task-description">{dup.merged_description}</div>
                            )}
                            <div className="task-meta">
                              <span className="badge completed">Keep: {dup.keep_task_title}</span>
                              {dup.remove_task_titles.map((title, i) => (
                                <span className="badge high" key={i}>
                                  Remove: {title}
                                </span>
                              ))}
                            </div>
                            <p className="muted org-reason">{dup.reason}</p>
                          </div>
                        </label>
                      ))}
                    </div>
                  )
                )}
              </section>

              <section className="org-section">
                <label className="org-section-head">
                  <input
                    type="checkbox"
                    className="task-check"
                    checked={reschedEnabled && data.overload_conflicts.length > 0}
                    disabled={data.overload_conflicts.length === 0}
                    onChange={(e) => setReschedEnabled(e.target.checked)}
                  />
                  <div>
                    <strong>
                      Rebalance Overloaded Days ({data.overload_conflicts.length})
                    </strong>
                    <p className="muted">Spread crowded deadlines across lighter days.</p>
                  </div>
                </label>

                {data.overload_conflicts.length === 0 ? (
                  <p className="org-empty">No overloaded dates detected.</p>
                ) : (
                  reschedEnabled && (
                    <div className="org-list">
                      {data.overload_conflicts.map((conflict) => (
                        <div className="conflict-group" key={conflict.overloaded_date}>
                          <div className="conflict-head">
                            <span className="badge medium">
                              {conflict.overloaded_date} · {conflict.task_count} tasks
                            </span>
                            <span className="muted">{conflict.suggestion_reason}</span>
                          </div>
                          {conflict.reschedules.map((r) => (
                            <label className="org-row" key={r.task_id}>
                              <input
                                type="checkbox"
                                className="task-check"
                                checked={selectedRescheds.has(r.task_id)}
                                onChange={() => toggleSet(setSelectedRescheds, r.task_id)}
                              />
                              <div className="org-row-body">
                                <span className="diff-title">{r.task_title}</span>
                                <div className="diff-values">
                                  <span className="badge pending">
                                    {r.current_due_date ?? "Unscheduled"}
                                  </span>
                                  <span className="diff-arrow">→</span>
                                  <span className="badge in-progress">{r.suggested_due_date}</span>
                                </div>
                              </div>
                            </label>
                          ))}
                        </div>
                      ))}
                    </div>
                  )
                )}
              </section>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={runScan}
            disabled={loading || applying}
          >
            Re-Scan
          </button>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={applying}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={applySelected}
            disabled={totalSelected === 0 || loading || applying}
          >
            {applying ? (
              <Spinner label="Applying..." />
            ) : (
              `Apply Selected Fixes (${totalSelected})`
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
