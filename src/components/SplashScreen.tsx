import { useEffect, useState } from 'react';
import { KeyPopLogo } from './KeyPopLogo';

interface SplashScreenProps {
  onDone: () => void;
}

export function SplashScreen({ onDone }: SplashScreenProps) {
  const detectMobile = () => {
    if (typeof window === 'undefined') return false;
    if (document.documentElement.classList.contains('kp-mobile-device')) return true;
    return Boolean(window.matchMedia?.('(max-width: 768px)').matches);
  };
  const [isMobile] = useState<boolean>(detectMobile);
  const [phase, setPhase] = useState<'kpop' | 'keypop'>(() => (detectMobile() ? 'kpop' : 'keypop'));
  const [kpopExiting, setKpopExiting] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    if (!isMobile) {
      const fadeTimer = window.setTimeout(() => {
        setFadingOut(true);
      }, 1550);

      const doneTimer = window.setTimeout(() => {
        onDone();
      }, 1950);

      return () => {
        window.clearTimeout(fadeTimer);
        window.clearTimeout(doneTimer);
      };
    }

    const kpopExitTimer = window.setTimeout(() => {
      setKpopExiting(true);
    }, 1500);

    const switchToKeypopTimer = window.setTimeout(() => {
      setPhase('keypop');
    }, 1780);

    const fadeTimer = window.setTimeout(() => {
      setFadingOut(true);
    }, 3350);

    const doneTimer = window.setTimeout(() => {
      onDone();
    }, 3750);

    return () => {
      window.clearTimeout(kpopExitTimer);
      window.clearTimeout(switchToKeypopTimer);
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [isMobile, onDone]);

  return (
    <div
      className={`kp-splash-screen ${fadingOut ? 'kp-splash-out' : ''}`}
      onClick={() => {
        setFadingOut(true);
        window.setTimeout(onDone, 260);
      }}
      role="status"
      aria-label="Loading KeyPop"
    >
      {phase === 'kpop' ? (
        <div className={`kp-presplash-kpop ${kpopExiting ? 'kp-presplash-kpop-out' : ''}`}>
          <div className="kp-presplash-glow" />
          <img
            src="/kpop-kei.gif"
            alt="KeyPop Intro"
            className="kp-presplash-gif"
          />
        </div>
      ) : (
        <div className={`kp-splash-inner ${isMobile ? 'kp-splash-zoom-in' : ''}`}>
          <div className="kp-splash-logo-wrap">
            <div className="kp-splash-ring" />
            <div className="kp-splash-logo-box">
              <KeyPopLogo size={54} variant="solid" />
            </div>
            <div className="kp-splash-scanbeam" />
          </div>
          <h1 className="kp-splash-title">KeyPop</h1>
          <p className="kp-splash-sub">Fast Classroom OMR &amp; Grading</p>
        </div>
      )}
    </div>
  );
}
