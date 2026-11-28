import { AlertTriangle } from "lucide-react";
import Modal from "./Modal";

export default function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  danger = true,
  loading = false,
}) {
  return (
    <Modal open={open} onClose={onClose} maxWidth="max-w-[390px]">
      <div className="flex flex-col items-center text-center">
        <div
          className={`w-11 h-11 rounded-xl flex items-center justify-center mb-3 border ${
            danger
              ? "bg-red-50 border-red-200 dark:bg-red-950/40 dark:border-red-900/60 text-signal-red"
              : "bg-cobalt-soft border-cobalt-border text-cobalt"
          }`}
        >
          <AlertTriangle className="w-5 h-5" />
        </div>
        <h3 className="font-display text-lg font-bold text-ink-primary mb-1">{title}</h3>
        <p className="text-sm text-ink-secondary leading-relaxed mb-5">{description}</p>
        <div className="flex gap-2.5 w-full">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="btn-secondary flex-1"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`${danger ? "btn-danger" : "btn-primary"} flex-1`}
          >
            {loading ? "Working..." : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
