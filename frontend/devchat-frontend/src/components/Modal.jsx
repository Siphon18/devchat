import { useEffect } from "react";
import { AnimatePresence, motion as Motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { fade, modalPanel, pickVariants } from "../utils/motion";

export default function Modal({
  open = true,
  onClose,
  title,
  subtitle,
  maxWidth = "max-w-[480px]",
  children,
  noPadding = false,
  instant = false,
}) {
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const panelBody = (
    <>
      {title && (
        <div className="px-5 py-4 border-b border-paper-border flex items-start justify-between gap-4 bg-paper-surface">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold text-ink-primary tracking-tight truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-ink-secondary mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onClose?.()}
            className="btn-icon flex-shrink-0"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      <div className={noPadding ? "flex-1 overflow-hidden flex flex-col" : "p-5 flex-1 overflow-y-auto"}>
        {children}
      </div>
    </>
  );

  if (instant) {
    if (!open) return null;
    return (
      <div
        className="fixed inset-0 bg-[#141518]/45 dark:bg-black/65 backdrop-blur-[2px] flex items-center justify-center z-[220] p-4"
        onClick={() => onClose?.()}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className={`modal-panel w-full ${maxWidth} max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden`}
          onClick={(e) => e.stopPropagation()}
        >
          {panelBody}
        </div>
      </div>
    );
  }

  return (
    <AnimatePresence>
      {open && (
        <Motion.div
          className="fixed inset-0 bg-[#141518]/45 dark:bg-black/65 backdrop-blur-[2px] flex items-center justify-center z-[220] p-4"
          onClick={() => onClose?.()}
          variants={pickVariants(fade, reduceMotion)}
          initial="hidden"
          animate="visible"
          exit="exit"
        >
          <Motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={`modal-panel w-full ${maxWidth} max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden`}
            onClick={(e) => e.stopPropagation()}
            variants={pickVariants(modalPanel, reduceMotion)}
            initial="hidden"
            animate="visible"
            exit="exit"
          >
            {panelBody}
          </Motion.div>
        </Motion.div>
      )}
    </AnimatePresence>
  );
}
