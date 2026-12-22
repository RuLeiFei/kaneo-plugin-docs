import { Button } from "@kaneo/plugin-sdk/ui";
import { useEffect } from "react";

type ConfirmDialogProps = {
  title: string;
  description: string;
  confirmLabel: string;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  pending = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pending) onCancel();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onCancel, pending]);

  return (
    <div
      className="kdocs-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) onCancel();
      }}
    >
      <div
        className="kdocs-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="kdocs-confirm-title"
        aria-describedby="kdocs-confirm-description"
      >
        <h2 id="kdocs-confirm-title" className="kdocs-modal-title">
          {title}
        </h2>
        <p id="kdocs-confirm-description" className="kdocs-modal-description">
          {description}
        </p>
        <div className="kdocs-modal-actions">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={onCancel}
          >
            Отмена
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={pending}
            onClick={onConfirm}
          >
            {pending ? "Удаление…" : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
