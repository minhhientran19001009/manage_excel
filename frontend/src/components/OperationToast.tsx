import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';

type OperationToastProps = {
  variant: 'progress' | 'success' | 'error';
  title: string;
  message?: ReactNode;
  onClose?: () => void;
  action?: ReactNode;
};

export default function OperationToast({
  variant,
  title,
  message,
  onClose,
  action,
}: OperationToastProps) {
  const Icon = variant === 'progress' ? Loader2 : variant === 'success' ? CheckCircle2 : AlertTriangle;

  return (
    <section className={`operation-toast operation-toast-${variant}-state`} role={variant === 'error' ? 'alert' : 'status'} aria-live="polite">
      <div className="operation-toast-icon">
        <Icon size={20} className={variant === 'progress' ? 'animate-spin' : ''} />
      </div>
      <div className="operation-toast-content">
        <div className="operation-toast-heading">
          <strong>{title}</strong>
        </div>
        {message && <div className="operation-toast-message">{message}</div>}
        {action && <div className="operation-toast-actions">{action}</div>}
      </div>
      {onClose && (
        <button type="button" className="operation-toast-close" onClick={onClose} aria-label="Đóng thông báo">
          <X size={16} />
        </button>
      )}
    </section>
  );
}
