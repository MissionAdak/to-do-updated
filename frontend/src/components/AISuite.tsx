import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import AICaptureModal from "./AICaptureModal";
import AICommandModal from "./AICommandModal";
import AIOrganizeModal from "./AIOrganizeModal";

interface AISuiteCtx {
  openCapture: () => void;
  openCommand: () => void;
  openOrganize: () => void;
  refreshVersion: number;
}

const Ctx = createContext<AISuiteCtx>({
  openCapture: () => {},
  openCommand: () => {},
  openOrganize: () => {},
  refreshVersion: 0,
});

export const useAISuite = () => useContext(Ctx);

export function AISuiteProvider({ children }: { children: ReactNode }) {
  const [captureOpen, setCaptureOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [organizeOpen, setOrganizeOpen] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [notice, setNotice] = useState("");

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(""), 4500);
    return () => window.clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCaptureOpen(false);
        setOrganizeOpen(false);
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const triggerRefresh = useCallback((msg: string) => {
    setRefreshVersion((v) => v + 1);
    showNotice(msg);
  }, [showNotice]);

  return (
    <Ctx.Provider
      value={{
        openCapture: () => setCaptureOpen(true),
        openCommand: () => setCommandOpen(true),
        openOrganize: () => setOrganizeOpen(true),
        refreshVersion,
      }}
    >
      {notice && (
        <div className="toast-banner" role="status" aria-live="polite">
          <span>{notice}</span>
          <button
            type="button"
            className="icon-button"
            onClick={() => setNotice("")}
            aria-label="Dismiss notification"
          >
            ✕
          </button>
        </div>
      )}
      {children}
      <AICaptureModal
        open={captureOpen}
        onClose={() => setCaptureOpen(false)}
        onSaved={(count) => triggerRefresh(`Saved ${count} captured task(s).`)}
      />
      <AICommandModal
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onExecuted={(res) => triggerRefresh(res.message)}
      />
      <AIOrganizeModal
        open={organizeOpen}
        onClose={() => setOrganizeOpen(false)}
        onApplied={(res) => triggerRefresh(res.message)}
      />
    </Ctx.Provider>
  );
}

export function AISuiteBar() {
  const { openCapture, openCommand, openOrganize } = useAISuite();
  return (
    <section className="ai-suite-bar" aria-label="AI Productivity Suite">
      <div className="ai-suite-info">
        <span className="ai-suite-badge">Gemini 2.5 Flash</span>
        <strong>AI Productivity Suite</strong>
      </div>
      <div className="ai-suite-actions">
        <button type="button" className="btn btn-primary btn-sm" onClick={openCapture}>
          ✨ AI Capture
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={openCommand}>
          ⌘ AI Agent <kbd className="kbd">Ctrl+K</kbd>
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={openOrganize}>
          🧹 Smart Clean-Up
        </button>
      </div>
    </section>
  );
}
