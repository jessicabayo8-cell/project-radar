import React, { useEffect, useState } from 'react';
import { AdviserView } from './components/AdviserView';
import { PortalView } from './components/PortalView';
import { PrincipalView } from './components/PrincipalView';
import { ScannerView } from './components/ScannerView';

type AppRoute = '/scanner' | '/adviser' | '/portal' | '/principal';

function normalizeRoute(pathname: string): AppRoute {
  const p = pathname.toLowerCase();
  if (p.startsWith('/adviser')) return '/adviser';
  if (p.startsWith('/portal')) return '/portal';
  if (p.startsWith('/principal')) return '/principal';
  return '/scanner';
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>(() =>
    normalizeRoute(window.location.pathname)
  );

  useEffect(() => {
    const onPopState = () => setRoute(normalizeRoute(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Each route is completely standalone:
  // /scanner (and /) is a dedicated TV / Gate Kiosk Display with ZERO tabs to Adviser, Portal, or Principal.
  if (route === '/adviser') return <AdviserView />;
  if (route === '/portal') return <PortalView />;
  if (route === '/principal') return <PrincipalView />;
  return <ScannerView />;
};

export default App;
