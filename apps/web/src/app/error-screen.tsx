import { Component, type ReactNode } from 'react';
import { useLocation, useNavigate, useRouteError } from 'react-router';

import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { apiErrorRequestId } from '@/lib/api';

function ErrorScreen({
  title,
  requestId,
  children,
}: {
  title: string;
  requestId?: string | undefined;
  children?: ReactNode;
}) {
  return (
    <section className="mx-auto w-full max-w-xl space-y-4 rounded-xl border bg-white p-5 shadow-sm sm:p-7">
      <h1 className="text-xl font-semibold text-slate-950">{title}</h1>
      <ErrorState
        message="Ocurrió un error al cargar la pantalla."
        requestId={requestId}
        onRetry={() => window.location.reload()}
        retryLabel="Recargar pantalla"
      >
        {children}
      </ErrorState>
    </section>
  );
}

export function RouteErrorScreen({ fullscreen = false }: { fullscreen?: boolean }) {
  const error = useRouteError();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const content = (
    <ErrorScreen title="No pudimos abrir esta pantalla" requestId={apiErrorRequestId(error)}>
      {pathname !== '/dashboard' && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => void navigate('/dashboard', { replace: true })}
        >
          Ir al panel
        </Button>
      )}
    </ErrorScreen>
  );

  return fullscreen ? (
    <main className="grid min-h-svh place-items-center bg-slate-50 p-4">{content}</main>
  ) : (
    <div className="grid min-h-72 place-items-center">{content}</div>
  );
}

export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;

    return (
      <main className="grid min-h-svh place-items-center bg-slate-50 p-4">
        <ErrorScreen title="No pudimos iniciar Business Manager" />
      </main>
    );
  }
}
