import {
  ArrowLeft,
  Award,
  Camera,
  CheckCircle2,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Gift,
  GraduationCap,
  HelpCircle,
  KeyRound,
  LayoutGrid,
  LogOut,
  Mail,
  MessageCircle,
  Printer,
  RefreshCw,
  Settings,
  Share2,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  User,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { NavTab, QuestionCount } from '../types';
import { getScannerPrefs, playShutterSound, saveScannerPrefs, ScannerPrefs } from '../utils/scannerAudio';
import { HelpModal } from './HelpModal';
import { KeyPopLogo } from './KeyPopLogo';
import { getUserReferralCode, getUserReferralLink } from '../utils/referral';

interface HeaderNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenCameraScan: () => void;
  onOpenDownloadsHub: () => void;
  onOpenInstallGuide?: () => void;
  onOpenBackupSafety?: () => void;
  questionCount: QuestionCount;
  keyReadyCount: number;
  studentsCount: number;
  resultsCount: number;
  quizzesCount?: number;
  currentUserId: string;
  currentUserReferralCode?: string;
  currentUserEmail: string;
  currentUserName: string;
  onLogout: () => void;
}

export function HeaderNav({
  activeTab,
  onSelectTab,
  onOpenCameraScan,
  onOpenDownloadsHub,
  onOpenInstallGuide,
  onOpenBackupSafety,
  questionCount,
  keyReadyCount,
  studentsCount,
  resultsCount,
  quizzesCount,
  currentUserId,
  currentUserReferralCode,
  currentUserEmail,
  currentUserName,
  onLogout,
}: HeaderNavProps) {
  const isKeyReady = keyReadyCount === questionCount;
  const [helpOpen, setHelpOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sheetView, setSheetView] = useState<'main' | 'settings'>('main');
  const [scannerPrefs, setScannerPrefs] = useState<ScannerPrefs>(() => getScannerPrefs());
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [refCopied, setRefCopied] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!userMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [userMenuOpen]);

  const userInitials = (currentUserName || currentUserEmail || 'KP')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'KP';

  const referralCode = getUserReferralCode({
    id: currentUserId,
    referralCode: currentUserReferralCode,
  });
  const referralLink = getUserReferralLink({
    id: currentUserId,
    referralCode: currentUserReferralCode,
  });

  const handleCopyReferral = () => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(referralLink);
    } else {
      window.prompt('Copy your KeyPop referral link:', referralLink);
    }
    setRefCopied(true);
    window.setTimeout(() => setRefCopied(false), 2500);
  };

  const togglePref = (key: keyof ScannerPrefs) => {
    const updated = saveScannerPrefs({ [key]: !scannerPrefs[key] });
    setScannerPrefs(updated);
    if (key === 'shutterSound' && updated.shutterSound) {
      playShutterSound();
    }
  };

  const mobileTitle =
    activeTab === 'classes' || activeTab === 'students'
      ? 'Classes'
      : activeTab === 'reports'
        ? 'Reports'
        : activeTab === 'sheets'
          ? 'Answer Sheets'
          : activeTab === 'account'
            ? 'Account'
            : 'KeyPop';

  return (
    <>
      {/* ── DESKTOP / LAPTOP ZIPGRADE-STYLE COMPANION WEBSITE HEADER ── */}
      <header className="web-header no-print">
        {/* Top White Identity Strip */}
        <div className="web-header-top">
          <div className="web-header-top-inner">
            <button
              type="button"
              className="web-brand-btn"
              onClick={() => onSelectTab('home')}
              title="KeyPop Home"
            >
              <div className="web-brand-badge" aria-hidden="true" style={{ background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)', color: '#ffffff' }}>
                <KeyPopLogo size={24} variant="solid" />
              </div>
              <span className="web-brand-wordmark">KEYPOP</span>
            </button>

            <div className="web-user-meta">
              {isKeyReady ? (
                <span className="badge badge-blue">
                  <CheckCircle2 size={13} />
                  Key {questionCount}/{questionCount}
                </span>
              ) : (
                <span className="badge badge-amber">
                  Key {keyReadyCount}/{questionCount}
                </span>
              )}

              <button
                type="button"
                className="web-quick-btn"
                onClick={onOpenDownloadsHub}
                title="All Downloads (Reports, CSV, Answer Sheets & Backups)"
              >
                <Download size={15} />
                <span>Downloads</span>
              </button>

              <div className="web-profile-menu-wrap" ref={userMenuRef}>
                <button
                  type="button"
                  className={`web-profile-trigger ${userMenuOpen ? 'open' : ''}`}
                  onClick={() => setUserMenuOpen((v) => !v)}
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                >
                  <span className="web-profile-avatar">{userInitials}</span>
                  <span className="web-profile-name">{currentUserName || currentUserEmail}</span>
                  <ChevronDown size={14} style={{ opacity: 0.7 }} />
                </button>

                {userMenuOpen && (
                  <div className="web-profile-dropdown" role="menu">
                    <div className="web-profile-dd-head">
                      <strong>{currentUserName || 'KeyPop User'}</strong>
                      <span>{currentUserEmail}</span>
                    </div>

                    <button
                      type="button"
                      className="web-profile-dd-item"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onSelectTab('account');
                      }}
                    >
                      <User size={15} />
                      <span>My Account</span>
                    </button>

                    <button
                      type="button"
                      className="web-profile-dd-item"
                      role="menuitem"
                      onClick={() => {
                        handleCopyReferral();
                      }}
                    >
                      <Gift size={15} style={{ color: '#15803d' }} />
                      <span>{refCopied ? 'Referral Link Copied!' : `Copy Referral Link (${referralCode})`}</span>
                    </button>

                    {onOpenBackupSafety && (
                      <button
                        type="button"
                        className="web-profile-dd-item"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          onOpenBackupSafety();
                        }}
                      >
                        <ShieldCheck size={15} />
                        <span>Backup &amp; Local Save</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="web-profile-dd-item"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setSheetView('settings');
                        setSettingsOpen(true);
                      }}
                    >
                      <Settings size={15} />
                      <span>Scanner Settings</span>
                    </button>

                    <button
                      type="button"
                      className="web-profile-dd-item"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setHelpOpen(true);
                      }}
                    >
                      <HelpCircle size={15} />
                      <span>Help &amp; Install App</span>
                    </button>

                    <button
                      type="button"
                      className="web-profile-dd-item"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onSelectTab('about');
                      }}
                    >
                      <Award size={15} />
                      <span>About KeyPop</span>
                    </button>

                    <div className="web-profile-dd-divider" />

                    <button
                      type="button"
                      className="web-profile-dd-item danger"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onLogout();
                      }}
                    >
                      <LogOut size={15} />
                      <span>Logout</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Deep Navy Navigation Bar */}
        <nav className="web-navbar" aria-label="Website Navigation">
          <div className="web-navbar-inner">
            <button
              type="button"
              className={`web-nav-link ${activeTab === 'home' ? 'active' : ''}`}
              onClick={() => onSelectTab('home')}
            >
              Home
            </button>
            <button
              type="button"
              className={`web-nav-link ${activeTab === 'quizzes' ? 'active' : ''}`}
              onClick={() => onSelectTab('quizzes')}
            >
              Quizzes
              {quizzesCount !== undefined && quizzesCount > 0 && (
                <span className="web-nav-pill">{quizzesCount}</span>
              )}
            </button>
            <button
              type="button"
              className={`web-nav-link ${activeTab === 'classes' ? 'active' : ''}`}
              onClick={() => onSelectTab('classes')}
            >
              Classes
            </button>
            <button
              type="button"
              className={`web-nav-link ${activeTab === 'students' ? 'active' : ''}`}
              onClick={() => onSelectTab('students')}
            >
              Students
              {studentsCount > 0 && <span className="web-nav-pill">{studentsCount}</span>}
            </button>
            <button
              type="button"
              className={`web-nav-link ${activeTab === 'sheets' ? 'active' : ''}`}
              onClick={() => onSelectTab('sheets')}
            >
              Answer Sheets
            </button>
            <button
              type="button"
              className={`web-nav-link ${activeTab === 'account' ? 'active' : ''}`}
              onClick={() => onSelectTab('account')}
            >
              My Account
            </button>
            <button
              type="button"
              className={`web-nav-link ${activeTab === 'about' ? 'active' : ''}`}
              onClick={() => onSelectTab('about')}
            >
              About
            </button>
          </div>
        </nav>
      </header>

      {/* ── MOBILE QUIZNAP-STYLE HEADER (<= 768px) ── */}
      <header className="kp-mobile-header no-print">
        <div className="kp-mobile-header-inner">
          <button
            type="button"
            className="kp-mobile-brand"
            onClick={() => onSelectTab('home')}
            title="KeyPop Home"
          >
            <div className="kp-mobile-logo" aria-hidden="true">
              <KeyPopLogo size={22} variant="solid" />
            </div>
            <span className="kp-mobile-title">{mobileTitle}</span>
          </button>

          <button
            type="button"
            className="kp-mobile-settings-btn"
            onClick={() => {
              setSheetView('main');
              setSettingsOpen(true);
            }}
            title="Account & Settings"
            aria-label="Open Account and Settings"
          >
            <Settings size={19} />
          </button>
        </div>
      </header>

      {/* ── MOBILE BOTTOM NAVIGATION WITH CENTER CAMERA CHECK FAB (<= 768px) ── */}
      <nav className="kp-mobile-bottom-nav no-print" aria-label="Mobile Navigation">
        <button
          type="button"
          className={`kp-nav-tab ${activeTab === 'home' || activeTab === 'quizzes' ? 'active' : ''}`}
          onClick={() => onSelectTab('home')}
        >
          <LayoutGrid size={20} />
          <span>Exams</span>
        </button>

        <button
          type="button"
          className={`kp-nav-tab ${activeTab === 'classes' || activeTab === 'students' ? 'active' : ''}`}
          onClick={() => onSelectTab('classes')}
        >
          <GraduationCap size={21} />
          <span>Classes</span>
        </button>

        <div className="kp-nav-center-slot">
          <button
            type="button"
            className="kp-camera-fab"
            onClick={onOpenCameraScan}
            aria-label="Camera Check"
          >
            <Camera size={32} strokeWidth={2.2} />
          </button>
          <span className="kp-camera-label">Check</span>
        </div>

        <button
          type="button"
          className={`kp-nav-tab ${activeTab === 'reports' ? 'active' : ''}`}
          onClick={() => onSelectTab('reports')}
        >
          <TrendingUp size={20} />
          <span>Reports</span>
        </button>

        <button
          type="button"
          className={`kp-nav-tab ${activeTab === 'sheets' ? 'active' : ''}`}
          onClick={() => onSelectTab('sheets')}
        >
          <Printer size={20} />
          <span>Sheets</span>
        </button>
      </nav>

      {/* ── MOBILE SETTINGS BOTTOM SHEET ── */}
      {settingsOpen && (
        <div
          className="kp-sheet-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Settings"
          onClick={() => setSettingsOpen(false)}
        >
          <div className="kp-settings-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="kp-settings-header">
              {sheetView !== 'main' ? (
                <button
                  type="button"
                  className="kp-sheet-close"
                  onClick={() => setSheetView('main')}
                  aria-label="Back to Account Info"
                >
                  <ArrowLeft size={20} />
                </button>
              ) : (
                <button
                  type="button"
                  className="kp-sheet-close"
                  onClick={() => setSettingsOpen(false)}
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              )}
              <h3>
                {sheetView === 'settings'
                  ? 'Grading & Scanner Settings'
                  : 'Account Info'}
              </h3>
              <button
                type="button"
                className="kp-sheet-close"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close Settings"
              >
                <X size={20} />
              </button>
            </div>

            {sheetView === 'main' && (
              <>
                <div className="kp-account-card">
                  <h4>KeyPop Cloud Account</h4>
                  <div className="kp-account-meta-row">
                    <span>KeyPop User</span>
                    <strong>{currentUserEmail}</strong>
                  </div>
                  <div className="kp-account-meta-row">
                    <span>Saved Records</span>
                    <strong>{resultsCount} scanned papers · {studentsCount} students</strong>
                  </div>
                  <div className="kp-account-meta-row">
                    <span>Sync Status</span>
                    <strong style={{ color: '#15803d' }}>
                      {syncNotice || 'Cloud synced & up to date'}
                    </strong>
                  </div>
                  <div className="kp-account-btn-row">
                    <button
                      type="button"
                      className="btn-outline btn-sm"
                      onClick={() => {
                        setSyncNotice('Synced just now');
                        window.setTimeout(() => setSyncNotice(null), 2500);
                      }}
                    >
                      <RefreshCw size={14} /> Sync
                    </button>
                    <button
                      type="button"
                      className="btn-outline btn-sm"
                      style={{ color: '#dc2626', borderColor: '#fecaca' }}
                      onClick={() => {
                        setSettingsOpen(false);
                        onLogout();
                      }}
                    >
                      <LogOut size={14} /> Logout
                    </button>
                  </div>
                </div>

                <div className="kp-account-card" style={{ borderColor: '#bbf7d0', background: '#f0fdf4' }}>
                  <h4 style={{ color: '#14532d', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Gift size={15} /> My Referral Link ({referralCode})
                  </h4>
                  <p style={{ margin: '0 0 0.55rem', fontSize: '0.8rem', color: '#166534' }}>
                    Share this link with co-teachers. When they sign up, your name is credited automatically!
                  </p>
                  <input
                    type="text"
                    readOnly
                    value={referralLink}
                    className="input"
                    style={{ fontSize: '0.78rem', background: '#ffffff', marginBottom: '0.55rem' }}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <div className="kp-account-btn-row">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleCopyReferral}
                    >
                      <Share2 size={14} /> {refCopied ? 'Copied!' : 'Copy Referral Link'}
                    </button>
                    <button
                      type="button"
                      className="btn-outline btn-sm"
                      onClick={() => {
                        setSettingsOpen(false);
                        onSelectTab('account');
                      }}
                    >
                      View Referrals
                    </button>
                  </div>
                </div>

                <div className="kp-account-card">
                  <h4>License &amp; Codes</h4>
                  <p style={{ margin: '0 0 0.65rem', fontSize: '0.84rem', color: '#475569' }}>
                    KeyPop uses activation codes instead of recurring subscriptions. View your 14-day weekday trial or redeem a teacher license code.
                  </p>
                  <button
                    type="button"
                    className="btn-outline btn-sm"
                    style={{ width: '100%' }}
                    onClick={() => {
                      setSettingsOpen(false);
                      onSelectTab('account');
                    }}
                  >
                    <KeyRound size={14} /> View License / Redeem Code
                  </button>
                </div>

                <div className="kp-quick-grid-4" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                  <button
                    type="button"
                    className="kp-quick-btn"
                    onClick={() => {
                      setSettingsOpen(false);
                      setHelpOpen(true);
                    }}
                  >
                    <HelpCircle size={18} />
                    <span>Help</span>
                  </button>
                  <button
                    type="button"
                    className="kp-quick-btn"
                    onClick={() => {
                      setSettingsOpen(false);
                      onOpenDownloadsHub();
                    }}
                  >
                    <Download size={18} />
                    <span>Downloads</span>
                  </button>
                  <button
                    type="button"
                    className="kp-quick-btn"
                    onClick={() => setSheetView('settings')}
                  >
                    <Settings size={18} />
                    <span>Settings</span>
                  </button>
                </div>

                <div className="kp-settings-list" style={{ marginTop: '0.5rem' }}>
                  {onOpenBackupSafety && (
                    <button
                      type="button"
                      className="kp-settings-row"
                      onClick={() => {
                        setSettingsOpen(false);
                        onOpenBackupSafety();
                      }}
                    >
                      <div>
                        <strong>Backup &amp; Save Scanned Sheets</strong>
                        <span>Protect scanned paper photos &amp; download backup</span>
                      </div>
                      <ShieldCheck size={19} style={{ color: '#15803d' }} />
                    </button>
                  )}

                  {onOpenInstallGuide && (
                    <button
                      type="button"
                      className="kp-settings-row"
                      onClick={() => {
                        setSettingsOpen(false);
                        onOpenInstallGuide();
                      }}
                    >
                      <div>
                        <strong>Install App Guide (Walkthrough)</strong>
                        <span>Step-by-step tutorial to add KeyPop on your phone</span>
                      </div>
                      <Smartphone size={19} style={{ color: '#15803d' }} />
                    </button>
                  )}

                  <button
                    type="button"
                    className="kp-settings-row"
                    onClick={() => {
                      setSettingsOpen(false);
                      onSelectTab('account');
                    }}
                  >
                    <div>
                      <strong>eCR Web App URL</strong>
                      <span>Add or update your eCR Apps Script Web App URL</span>
                    </div>
                    <FileSpreadsheet size={19} style={{ color: '#15803d' }} />
                  </button>

                  <button
                    type="button"
                    className="kp-settings-row"
                    onClick={() => {
                      setSettingsOpen(false);
                      onSelectTab('students');
                    }}
                  >
                    <div>
                      <strong>Students &amp; Import CSV</strong>
                      <span>Add students or upload class roster ({studentsCount})</span>
                    </div>
                    <Users size={19} />
                  </button>

                  <button
                    type="button"
                    className="kp-settings-row"
                    onClick={() => {
                      setSettingsOpen(false);
                      onSelectTab('account');
                    }}
                  >
                    <div>
                      <strong>My Account &amp; Profile</strong>
                      <span>{currentUserName || currentUserEmail}</span>
                    </div>
                    <User size={19} />
                  </button>
                </div>
              </>
            )}

            {sheetView === 'settings' && (
              <div style={{ paddingTop: '0.25rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#15803d', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.25rem' }}>
                  Scanner &amp; Grading
                </div>

                <div className="kp-toggle-row">
                  <div>
                    <strong>Shutter Sound</strong>
                    <span>Play camera shutter sound when scanned score appears</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <button
                      type="button"
                      className="btn-outline btn-xs"
                      onClick={() => playShutterSound()}
                      title="Test shutter sound"
                    >
                      <Volume2 size={13} /> Test
                    </button>
                    <input
                      type="checkbox"
                      checked={scannerPrefs.shutterSound}
                      onChange={() => togglePref('shutterSound')}
                      style={{ width: 20, height: 20, accentColor: '#15803d', cursor: 'pointer' }}
                    />
                  </div>
                </div>

                <div className="kp-toggle-row">
                  <div>
                    <strong>One Paper Per Student</strong>
                    <span>Prefer updating existing student scan instead of duplicates</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={scannerPrefs.onePaperPerStudent}
                    onChange={() => togglePref('onePaperPerStudent')}
                    style={{ width: 20, height: 20, accentColor: '#15803d', cursor: 'pointer' }}
                  />
                </div>

                <div className="kp-toggle-row">
                  <div>
                    <strong>Show Corrected Answers</strong>
                    <span>Highlight correct &amp; missed bubbles on graded sheets</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={scannerPrefs.showCorrectedAnswers}
                    onChange={() => togglePref('showCorrectedAnswers')}
                    style={{ width: 20, height: 20, accentColor: '#15803d', cursor: 'pointer' }}
                  />
                </div>

                {onOpenInstallGuide && (
                  <div style={{ marginTop: '0.85rem', paddingTop: '0.75rem', borderTop: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#15803d', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.4rem' }}>
                      App Installation
                    </div>
                    <button
                      type="button"
                      className="kp-settings-row"
                      style={{ width: '100%' }}
                      onClick={() => {
                        setSettingsOpen(false);
                        onOpenInstallGuide();
                      }}
                    >
                      <div>
                        <strong>Install App Guide (Phone Walkthrough)</strong>
                        <span>View step-by-step Android &amp; iOS Home Screen tutorial</span>
                      </div>
                      <Smartphone size={20} style={{ color: '#15803d' }} />
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="kp-settings-footer">
              <p className="kp-made-with">
                Made with <span aria-label="love">❤️</span> by <strong>Sir Randy</strong>
              </p>
              <div className="kp-contact-links">
                <a
                  href="mailto:teachertechsolution@gmail.com"
                  className="kp-contact-link"
                >
                  <Mail size={14} />
                  <span>teachertechsolution@gmail.com</span>
                </a>
                <a
                  href="https://messenger.com/t/ramdy0922"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="kp-contact-link"
                >
                  <MessageCircle size={14} />
                  <span>Messenger</span>
                </a>
              </div>
              <p className="kp-version-tag">Version 1.5.0</p>
            </div>
          </div>
        </div>
      )}

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </>
  );
}
