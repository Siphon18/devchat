import { useState, useCallback, createContext, useContext } from "react";
import { AnimatePresence, motion as Motion, useReducedMotion } from "framer-motion";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { pickVariants, toastSlide } from "../utils/motion";

const ToastContext = createContext(null);

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}

let toastId = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const reduceMotion = useReducedMotion();

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((message, type = "info", duration = 3600) => {
    const id = ++toastId;
    setToasts((prev) => [...prev.slice(-4), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  }, []);

  const toastFn = useCallback((msg, type) => addToast(msg, type), [addToast]);
  toastFn.success = (msg) => addToast(msg, "success");
  toastFn.error = (msg) => addToast(msg, "error");
  toastFn.info = (msg) => addToast(msg, "info");

  return (
    <ToastContext.Provider value={toastFn}>
      {children}
      <div className="toast-container" aria-live="polite">
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <Motion.div
              key={t.id}
              className="toast-item"
              variants={pickVariants(toastSlide, reduceMotion)}
              initial="hidden"
              animate="visible"
              exit="exit"
            >
              {t.type === "success" && <CheckCircle2 className="w-4 h-4 text-signal-green flex-shrink-0" />}
              {t.type === "error" && <AlertCircle className="w-4 h-4 text-signal-red flex-shrink-0" />}
              {t.type === "info" && <Info className="w-4 h-4 text-cobalt flex-shrink-0" />}
              <span className="flex-1 text-ink-primary">{t.message}</span>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="text-ink-muted hover:text-ink-primary p-0.5 rounded cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </Motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}
