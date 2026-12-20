import React, { useEffect, useState } from 'react';
import { Download, LayoutDashboard, QrCode, Search, Users } from 'lucide-react';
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

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>(() =>
    normalizeRoute(window.location.pathname)
  );
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onPopState = () => setRoute(normalizeRoute(window.location.pathname));
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  const navigate = (target: AppRoute) => {
    if (target === route) return;
    window.history.pushState({}, '', target);
    setRoute(target);
  };

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  return (
    <div>
      <header className="radar-topbar">
        <div className="radar-topbar-inner">
          <div className="radar-brand">
            <div className="radar-brand-badge">⚡</div>
            <div className="radar-brand-text">
              <h1>PROJECT RADAR</h1>
              <p>Las Piñas CAA National High School • DepEd SDO Las Piñas</p>
            </div>
          </div>

          <nav className="radar-nav-pills" aria-label="Primary Navigation">
            <button
              type="button"
              className={`radar-nav-btn ${route === '/scanner' ? 'active' : ''}`}
              onClick={() => navigate('/scanner')}
            >
              <QrCode size={14} /> Scanner
            </button>
            <button
              type="button"
              className={`radar-nav-btn ${route === '/adviser' ? 'active' : ''}`}
              onClick={() => navigate('/adviser')}
            >
              <Users size={14} /> Adviser
            </button>
            <button
              type="button"
              className={`radar-nav-btn ${route === '/portal' ? 'active' : ''}`}
              onClick={() => navigate('/portal')}
            >
              <Search size={14} /> Parent Portal
            </button>
            <button
              type="button"
              className={`radar-nav-btn ${route === '/principal' ? 'active' : ''}`}
              onClick={() => navigate('/principal')}
            >
              <LayoutDashboard size={14} /> Principal
            </button>
            {installPrompt && (
              <button
                type="button"
                className="radar-nav-btn"
                style={{ background: '#f59e0b', color: '#0f172a', borderColor: '#f59e0b' }}
                onClick={handleInstall}
              >
                <Download size={14} /> Install PWA
              </button>
            )}
          </nav>
        </div>
      </header>

      <main>
        {route === '/scanner' && <ScannerView />}
        {route === '/adviser' && <AdviserView />}
        {route === '/portal' && <PortalView />}
        {route === '/principal' && <PrincipalView />}
      </main>
    </div>
  );
};

export default App;
