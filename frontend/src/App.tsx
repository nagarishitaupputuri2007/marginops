import React, { Component, ErrorInfo, ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RootLayout } from '@/layouts/RootLayout';
import { AlertTriangle, RefreshCw } from 'lucide-react';

const DashboardPage = React.lazy(() =>
  import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const CostExplorerPage = React.lazy(() =>
  import('@/pages/CostExplorerPage').then((m) => ({ default: m.CostExplorerPage }))
);
const UnitEconomicsPage = React.lazy(() =>
  import('@/pages/UnitEconomicsPage').then((m) => ({ default: m.UnitEconomicsPage }))
);
const AnomaliesPage = React.lazy(() =>
  import('@/pages/AnomaliesPage').then((m) => ({ default: m.AnomaliesPage }))
);
const InvestigatorPage = React.lazy(() =>
  import('@/pages/InvestigatorPage').then((m) => ({ default: m.InvestigatorPage }))
);
const OperationsPage = React.lazy(() =>
  import('@/pages/OperationsPage').then((m) => ({ default: m.OperationsPage }))
);

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error inside MarginOps view:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f7f8fa] dark:bg-[#09090b] flex items-center justify-center p-6 text-zinc-950 dark:text-zinc-50">
          <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl max-w-md w-full p-6 text-center space-y-4 shadow-sm">
            <div className="h-10 w-10 rounded-full bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/60 flex items-center justify-center text-rose-600 mx-auto">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Unable to display this view</h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-1">
                A rendering error occurred. Reload the view to recover cleanly.
              </p>
            </div>
            {this.state.error && (
              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 text-[11px] font-mono text-zinc-600 dark:text-zinc-300 text-left overflow-x-auto">
                {this.state.error.message}
              </div>
            )}
            <button
              onClick={() => {
                this.setState({ hasError: false });
                window.location.reload();
              }}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs font-medium text-white inline-flex items-center gap-2 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reload View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 10000,
    },
  },
});

const RouteLoadingFallback: React.FC = () => (
  <div className="flex items-center justify-center h-64 text-xs font-mono text-slate-500">
    Loading view...
  </div>
);

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <React.Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route path="/" element={<RootLayout />}>
                <Route index element={<DashboardPage />} />
                <Route path="explorer" element={<CostExplorerPage />} />
                <Route path="unit-economics" element={<UnitEconomicsPage />} />
                <Route path="anomalies" element={<AnomaliesPage />} />
                <Route path="investigator" element={<InvestigatorPage />} />
                <Route path="operations" element={<OperationsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </React.Suspense>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
};

export default App;
