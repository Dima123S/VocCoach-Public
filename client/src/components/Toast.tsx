import { useEffect, type ReactNode } from "react";

export default function Toast({
  message,
  actionLabel,
  onAction,
  onDismiss,
}: {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, 5000);
    return () => window.clearTimeout(timer);
  }, [message, onDismiss]);

  let actionNode: ReactNode = null;
  if (actionLabel !== undefined && actionLabel !== "" && onAction !== undefined) {
    actionNode = (
      <button type="button" className="app-toast__action" onClick={onAction}>
        {actionLabel}
      </button>
    );
  }

  return (
    <div className="app-toast" role="status">
      <span>{message}</span>
      {actionNode}
    </div>
  );
}
