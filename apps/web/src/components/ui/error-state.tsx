import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';

type ErrorStateProps = {
  message: string;
  requestId?: string | undefined;
  onRetry?: (() => void) | undefined;
  retryLabel?: string;
  retrying?: boolean | undefined;
  children?: ReactNode;
};

export function ErrorState({
  message,
  requestId,
  onRetry,
  retryLabel = 'Reintentar',
  retrying,
  children,
}: ErrorStateProps) {
  return (
    <div className="space-y-3">
      <div
        role="alert"
        className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-950"
      >
        <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-red-700" />
        <div className="min-w-0">
          <p className="wrap-anywhere">{message}</p>
          {requestId && (
            <p className="mt-1 text-xs text-red-800">
              Referencia <span className="font-mono wrap-anywhere">{requestId}</span>
            </p>
          )}
        </div>
      </div>
      {(onRetry || children) && (
        <div className="flex flex-wrap gap-2">
          {onRetry && (
            <Button type="button" variant="outline" disabled={retrying} onClick={onRetry}>
              {retrying ? 'Reintentando…' : retryLabel}
            </Button>
          )}
          {children}
        </div>
      )}
    </div>
  );
}
