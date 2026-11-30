import { useEffect, useRef, useState, type DragEvent } from "react";
import { api } from "../api";
import type { CapturedTask, Priority } from "../types";
import { Spinner } from "./Common";

type CaptureTab = "photo" | "voice" | "notes";

interface EditableTask extends CapturedTask {
  selected: boolean;
}

const formatSeconds = (total: number) => {
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

export default function AICaptureModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (count: number) => void;
}) {
  const [tab, setTab] = useState<CaptureTab>("photo");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioExt, setAudioExt] = useState("webm");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [notesText, setNotesText] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [items, setItems] = useState<EditableTask[] | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopMediaTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      stopMediaTracks();
      setRecording(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      stopMediaTracks();
    };
  }, [previewUrl, audioUrl]);

  if (!open) return null;

  const selectFile = (candidate: File | null) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (!candidate) {
      setFile(null);
      setPreviewUrl(null);
      return;
    }
    if (!/\.(png|jpe?g|webp)$/i.test(candidate.name) && !candidate.type.startsWith("image/")) {
      setError("Please select a PNG, JPG, JPEG, or WEBP image.");
      return;
    }
    setError("");
    setFile(candidate);
    setPreviewUrl(URL.createObjectURL(candidate));
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0] ?? null;
    selectFile(dropped);
  };

  const startRecording = async () => {
    setError("");
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Voice recording is not supported in this browser.");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      setError("MediaRecorder is not available in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const preferredTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg", "audio/mp4"];
      const supportedType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
      const recorder = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const mime = recorder.mimeType || supportedType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mime });
        if (audioUrl) URL.revokeObjectURL(audioUrl);
        setAudioBlob(blob);
        setAudioUrl(URL.createObjectURL(blob));
        setAudioExt(mime.includes("ogg") ? "ogg" : mime.includes("wav") ? "wav" : "webm");
        stopMediaTracks();
        setRecording(false);
      };
      recorderRef.current = recorder;
      setSeconds(0);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      setAudioBlob(null);
      setAudioUrl(null);
      recorder.start();
      setRecording(true);
    } catch (err) {
      stopMediaTracks();
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        setError("Microphone access was denied. Allow microphone permissions in your browser and try again.");
      } else {
        setError("Could not start microphone recording. Check your audio input device.");
      }
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const clearAudio = () => {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioBlob(null);
    setAudioUrl(null);
    setSeconds(0);
  };

  const canExtract =
    (tab === "photo" && !!file) ||
    (tab === "voice" && !!audioBlob && !recording) ||
    (tab === "notes" && notesText.trim().length > 0);

  const extract = async () => {
    setError("");
    setBusy(true);
    try {
      const res = await api.aiCapture(
        tab === "photo"
          ? { file }
          : tab === "voice"
            ? { audio: audioBlob, audioFilename: `voice-note.${audioExt}` }
            : { text: notesText }
      );
      setItems(res.tasks.map((t) => ({ ...t, selected: true })));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not extract tasks from input.");
    } finally {
      setBusy(false);
    }
  };

  const updateItem = (idx: number, patch: Partial<EditableTask>) => {
    setItems((prev) => (prev ? prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)) : prev));
  };

  const selectedItems = (items ?? []).filter((it) => it.selected && it.title.trim().length > 0);

  const saveSelected = async () => {
    if (selectedItems.length === 0) {
      setError("Select at least one task with a valid title to save.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      const created = await api.createTasksBulk(
        selectedItems.map((it) => ({
          title: it.title.trim(),
          description: it.description?.trim() || null,
          priority: it.priority,
          due_date: it.due_date || null,
          status: "pending",
        }))
      );
      setItems(null);
      selectFile(null);
      clearAudio();
      setNotesText("");
      onSaved(created.length);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save captured tasks.");
    } finally {
      setSaving(false);
    }
  };

  const resetReview = () => {
    setItems(null);
    setError("");
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy && !saving) onClose();
      }}
    >
      <div className="modal modal-lg" role="dialog" aria-modal="true" aria-labelledby="ai-capture-title">
        <div className="modal-header">
          <div>
            <h2 id="ai-capture-title">✨ AI Smart Capture</h2>
            <p className="subtitle">
              Scan screenshots, record voice memos, or paste messy notes to extract tasks.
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

          {items === null ? (
            <>
              <div className="ai-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "photo"}
                  className={`ai-tab ${tab === "photo" ? "active" : ""}`}
                  onClick={() => {
                    setTab("photo");
                    setError("");
                  }}
                >
                  📷 Photo / Screenshot
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "voice"}
                  className={`ai-tab ${tab === "voice" ? "active" : ""}`}
                  onClick={() => {
                    setTab("voice");
                    setError("");
                  }}
                >
                  🎙 Voice Note
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "notes"}
                  className={`ai-tab ${tab === "notes" ? "active" : ""}`}
                  onClick={() => {
                    setTab("notes");
                    setError("");
                  }}
                >
                  📝 Messy Notes
                </button>
              </div>

              {tab === "photo" && (
                <div
                  className={`dropzone ${dragging ? "dragging" : ""}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(e) => selectFile(e.target.files?.[0] ?? null)}
                  />
                  {previewUrl && file ? (
                    <div className="dropzone-preview" onClick={(e) => e.stopPropagation()}>
                      <img src={previewUrl} alt="Upload preview" />
                      <div className="dropzone-meta">
                        <strong>{file.name}</strong>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => selectFile(null)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="dropzone-empty">
                      <div className="dropzone-icon">🖼</div>
                      <strong>Drop a screenshot or handwritten note here</strong>
                      <p className="muted">or click to browse (PNG, JPG, JPEG, WEBP)</p>
                    </div>
                  )}
                </div>
              )}

              {tab === "voice" && (
                <div className="voice-box">
                  <div className="voice-timer">
                    {recording && <span className="rec-dot" aria-hidden="true" />}
                    <span>{formatSeconds(seconds)}</span>
                  </div>
                  <p className="muted">
                    {recording
                      ? "Listening... speak your tasks, priorities, and deadlines clearly."
                      : audioBlob
                        ? "Voice recording ready to transcribe and extract tasks."
                        : "Press Start Recording and dictate one or more tasks."}
                  </p>
                  <div className="ai-row-center">
                    {!recording ? (
                      <button type="button" className="btn btn-primary" onClick={startRecording}>
                        {audioBlob ? "Re-record Voice Note" : "Start Recording"}
                      </button>
                    ) : (
                      <button type="button" className="btn btn-danger" onClick={stopRecording}>
                        Stop Recording
                      </button>
                    )}
                    {audioBlob && !recording && (
                      <button type="button" className="btn btn-secondary" onClick={clearAudio}>
                        Clear
                      </button>
                    )}
                  </div>
                  {audioUrl && !recording && (
                    <audio controls src={audioUrl} className="voice-player" />
                  )}
                </div>
              )}

              {tab === "notes" && (
                <div className="field">
                  <label htmlFor="ai-notes-input">Paste messy notes, chat messages, or meeting bullets</label>
                  <textarea
                    id="ai-notes-input"
                    rows={6}
                    placeholder="e.g. Need to send client proposal by Friday (urgent), review PR #14 tomorrow, and book dentist appointment sometime next week"
                    value={notesText}
                    onChange={(e) => setNotesText(e.target.value)}
                  />
                </div>
              )}
            </>
          ) : items.length === 0 ? (
            <div className="empty">
              <h3>No actionable tasks detected</h3>
              <p className="muted">Try providing clearer notes, audio, or a sharper screenshot.</p>
              <button type="button" className="btn btn-secondary mt" onClick={resetReview}>
                Try Another Input
              </button>
            </div>
          ) : (
            <div className="capture-review">
              <div className="review-bar">
                <strong>
                  Review Extracted Tasks ({selectedItems.length} of {items.length} selected)
                </strong>
                <button type="button" className="text-button" onClick={resetReview}>
                  ← Scan another
                </button>
              </div>
              <div className="review-list">
                {items.map((item, idx) => (
                  <div className={`review-item ${item.selected ? "" : "muted-row"}`} key={idx}>
                    <input
                      type="checkbox"
                      className="task-check"
                      checked={item.selected}
                      onChange={(e) => updateItem(idx, { selected: e.target.checked })}
                      aria-label={`Select task ${item.title}`}
                    />
                    <div className="review-fields">
                      <input
                        type="text"
                        value={item.title}
                        maxLength={255}
                        placeholder="Task title"
                        onChange={(e) => updateItem(idx, { title: e.target.value })}
                        aria-label="Extracted task title"
                      />
                      <input
                        type="text"
                        value={item.description ?? ""}
                        maxLength={500}
                        placeholder="Optional description"
                        onChange={(e) =>
                          updateItem(idx, { description: e.target.value || null })
                        }
                        aria-label="Extracted task description"
                      />
                      <div className="review-inline">
                        <select
                          value={item.priority}
                          onChange={(e) =>
                            updateItem(idx, { priority: e.target.value as Priority })
                          }
                          aria-label="Extracted task priority"
                        >
                          <option value="high">High</option>
                          <option value="medium">Medium</option>
                          <option value="low">Low</option>
                        </select>
                        <input
                          type="date"
                          value={item.due_date ?? ""}
                          onChange={(e) =>
                            updateItem(idx, { due_date: e.target.value || null })
                          }
                          aria-label="Extracted task due date"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={busy || saving}
          >
            Cancel
          </button>
          {items === null ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={extract}
              disabled={!canExtract || busy}
            >
              {busy ? <Spinner label="Scanning with Gemini..." /> : "Extract Tasks"}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={saveSelected}
              disabled={selectedItems.length === 0 || saving}
            >
              {saving ? (
                <Spinner label="Saving..." />
              ) : (
                `Save Selected Tasks (${selectedItems.length})`
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
