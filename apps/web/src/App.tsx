import { createBrowserRouter, RouterProvider } from 'react-router';

import { AppErrorBoundary } from '@/app/error-screen';
import { AppProviders } from '@/app/providers';
import { appRoutes } from '@/app/router';

const router = createBrowserRouter(appRoutes);

export function App() {
  return (
    <AppErrorBoundary>
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>
    </AppErrorBoundary>
  );
}
