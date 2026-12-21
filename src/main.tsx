import { type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthProvider } from './context/AuthContext.tsx';
import { CurrencyProvider, useCurrency } from './context/CurrencyContext.tsx';
import './index.css';

function ConnectedAuthProvider({ children }: { children: ReactNode }) {
  const { setCurrencyCode } = useCurrency();
  return <AuthProvider onLoadedPreferredCurrency={setCurrencyCode}>{children}</AuthProvider>;
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <CurrencyProvider>
      <ConnectedAuthProvider>
        <App />
      </ConnectedAuthProvider>
    </CurrencyProvider>
  </ErrorBoundary>
);
