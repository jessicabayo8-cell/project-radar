import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Lock,
  Maximize2,
  Radio,
  RefreshCw,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  QueuedScan,
  RosterStudent,
  ScanApiResponse,
  ScanMode,
  TerminalSelection,
} from '../types';
import {
  clearOfflineQueue,
  enqueueOfflineScan,
  flushOfflineQueue,
  getQueuedScans,
} from '../utils/offlineQueue';
import {
  cleanLrn,
  computeClientPunctuality,
  determineScheduleScanType,
  getManilaNow,
  maskLrn,
  playScannerBeep,
} from '../utils/radarHelpers';

const ROSTER_CACHE_KEY = 'RADAR_STANDALONE_CACHE';

export const ScannerView: React.FC = () => {
  const [unlocked, setUnlocked] = useState<boolean>(
    () => sessionStorage.getItem('RADAR_GATE_UNLOCKED') === 'true'
  );
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState('');

  const [terminalSelection, setTerminalSelection] =
    useState<TerminalSelection>('ALL');
  const [scanMode, setScanMode] = useState<ScanMode>('AUTO');
  const [online, setOnline] = useState<boolean>(navigator.onLine);
  const [clock, setClock] = useState(() => getManilaNow());

  const [roster, setRoster] = useState<Record<string, RosterStudent>>(() => {
    try {
      const raw = localStorage.getItem(ROSTER_CACHE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, RosterStudent>) : {};
    } catch {
      return {};
    }
  });

  const [cameraActive, setCameraActive] = useState(false);
  const [queue, setQueue] = useState<QueuedScan[]>([]);
  const [flushing, setFlushing] = useState(false);
  const [showQueueDrawer, setShowQueueDrawer] = useState(false);

  const [activeCard, setActiveCard] = useState<{
    student: RosterStudent;
    scanType: 'TIME IN' | 'TIME OUT';
    punctuality: { text: string; isLate: boolean; isEarly: boolean };
    timestamp: string;
    duplicate?: boolean;
    apiResult?: ScanApiResponse;
    queuedOffline?: boolean;
  } | null>(null);
  const [unrecognizedLrn, setUnrecognizedLrn] = useState<{
    lrn: string;
    timestamp: string;
  } | null>(null);

  const localDebounceRef = useRef<Set<string>>(new Set());
  const bufferRef = useRef('');
  const bufferTimerRef = useRef<number | null>(null);
  const cardTimerRef = useRef<number | null>(null);
  const qrScannerRef = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    const t = window.setInterval(() => setClock(getManilaNow()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const loadRoster = useCallback(async () => {
    if (!navigator.onLine) return;
    try {
      const resp = await fetch('/api/roster');
      const data = await resp.json();
      if (data.success && data.roster) {
        setRoster(data.roster);
        try {
          localStorage.setItem(ROSTER_CACHE_KEY, JSON.stringify(data.roster));
        } catch {
          // ignore storage quota
        }
      }
    } catch {
      // keep cached roster
    }
  }, []);

  const refreshQueue = useCallback(async () => {
    const items = await getQueuedScans();
    setQueue(items);
  }, []);

  const runFlush = useCallback(async () => {
    if (!navigator.onLine || flushing) return;
    setFlushing(true);
    try {
      await flushOfflineQueue(async () => {
        await refreshQueue();
      });
      await refreshQueue();
    } finally {
      setFlushing(false);
    }
  }, [flushing, refreshQueue]);

  useEffect(() => {
    loadRoster();
    refreshQueue().then(() => {
      if (navigator.onLine) runFlush();
    });
    const onOnline = () => {
      setOnline(true);
      runFlush();
    };
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const interval = window.setInterval(() => {
      if (navigator.onLine) runFlush();
    }, 8000);
    const rosterInterval = window.setInterval(() => {
      if (navigator.onLine) loadRoster();
    }, 120000);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.clearInterval(interval);
      window.clearInterval(rosterInterval);
    };
  }, [loadRoster, refreshQueue, runFlush]);

  const handleScan = useCallback(
    async (rawCode: string) => {
      if (!unlocked) return;
      const lrn = cleanLrn(rawCode);
      if (lrn.length < 4) return;

      const matched = roster[lrn];
      if (!matched) {
        playScannerBeep(true);
        setActiveCard(null);
        setUnrecognizedLrn({
          lrn,
          timestamp: getManilaNow().timestampStr,
        });
        if (cardTimerRef.current) window.clearTimeout(cardTimerRef.current);
        cardTimerRef.current = window.setTimeout(() => {
          setUnrecognizedLrn(null);
        }, 6000);
        return;
      }

      setUnrecognizedLrn(null);
      const student: RosterStudent = matched;

      const scanType = determineScheduleScanType(student.grade, scanMode);
      const punctuality = computeClientPunctuality(scanType, student.grade);
      const manila = getManilaNow();
      const eventId = `${manila.dateYmd}_${lrn}_${scanType}`;

      if (localDebounceRef.current.has(eventId)) {
        playScannerBeep(true);
        setActiveCard({
          student,
          scanType,
          punctuality,
          timestamp: manila.timestampStr,
          duplicate: true,
        });
        if (cardTimerRef.current) window.clearTimeout(cardTimerRef.current);
        cardTimerRef.current = window.setTimeout(() => {
          setActiveCard(null);
        }, 8000);
        return;
      }

      playScannerBeep(false);
      localDebounceRef.current.add(eventId);
      const nowMs = Date.now();
      const scannerPin =
        terminalSelection === 'ALL'
          ? 'GATE-MAIN'
          : `GRADE ${terminalSelection} TERMINAL`;

      setActiveCard({
        student,
        scanType,
        punctuality,
        timestamp: manila.timestampStr,
        queuedOffline: !navigator.onLine,
      });

      if (cardTimerRef.current) window.clearTimeout(cardTimerRef.current);
      cardTimerRef.current = window.setTimeout(() => {
        setActiveCard(null);
      }, 15000);

      const payload: QueuedScan = {
        id: `${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
        eventId,
        lrn,
        studentName: student.name,
        grade: student.grade,
        section: student.section,
        sex: student.sex,
        scanType,
        punctuality: punctuality.text,
        timestamp: manila.timestampStr,
        parentEmail: student.parentEmail,
        parentPhone: student.parentPhone,
        relayUrl: student.relayUrl || '',
        scannerPin,
        createdAt: nowMs,
        retries: 0,
      };

      if (!navigator.onLine) {
        const updated = await enqueueOfflineScan(payload);
        setQueue(updated);
        return;
      }

      try {
        // If student has no cached Drive photoUrl yet, fetch it in background from Master Hub / Drive
        if (!student.photoUrl) {
          fetch(`/api/history?lrn=${encodeURIComponent(lrn)}`)
            .then((r) => r.json())
            .then((hist) => {
              const driveUrl = String(hist?.photoUrl || hist?.student?.photoUrl || '').trim();
              if (!driveUrl) return;
              setRoster((prev) => {
                const existing = prev[lrn];
                if (!existing) return prev;
                const next = { ...prev, [lrn]: { ...existing, photoUrl: driveUrl } };
                try {
                  localStorage.setItem(ROSTER_CACHE_KEY, JSON.stringify(next));
                } catch {
                  // ignore
                }
                return next;
              });
              setActiveCard((cur) =>
                cur && cur.student.lrn === lrn
                  ? { ...cur, student: { ...cur.student, photoUrl: driveUrl } }
                  : cur
              );
            })
            .catch(() => {});
        }

        const resp = await fetch('/api/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await resp.json()) as ScanApiResponse;
        if (!data.duplicate && (!resp.ok || !data.success)) {
          const updated = await enqueueOfflineScan({
            ...payload,
            lastError: data.error || `HTTP ${resp.status}`,
          });
          setQueue(updated);
        }
        setActiveCard((cur) =>
          cur && cur.student.lrn === lrn
            ? { ...cur, apiResult: data, duplicate: data.duplicate }
            : cur
        );
      } catch (err) {
        const updated = await enqueueOfflineScan({
          ...payload,
          lastError: err instanceof Error ? err.message : 'Network error',
        });
        setQueue(updated);
      }
    },
    [unlocked, roster, terminalSelection, scanMode]
  );

  useEffect(() => {
    if (!unlocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key === 'Enter') {
        if (bufferRef.current.trim().length >= 4) {
          handleScan(bufferRef.current.trim());
        }
        bufferRef.current = '';
        if (bufferTimerRef.current) window.clearTimeout(bufferTimerRef.current);
        return;
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        bufferRef.current += e.key;
        if (bufferTimerRef.current) window.clearTimeout(bufferTimerRef.current);
        bufferTimerRef.current = window.setTimeout(() => {
          bufferRef.current = '';
        }, 300);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [unlocked, handleScan]);

  const toggleCamera = async () => {
    if (cameraActive) {
      try {
        await qrScannerRef.current?.stop();
        qrScannerRef.current?.clear();
      } catch {
        // ignore stop errors
      }
      setCameraActive(false);
      return;
    }

    setCameraActive(true);
    window.setTimeout(async () => {
      try {
        const scanner = new Html5Qrcode('radar-qr-reader');
        qrScannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 20, qrbox: { width: 210, height: 210 } },
          (decoded) => handleScan(decoded),
          () => {}
        );
      } catch {
        setCameraActive(false);
      }
    }, 80);
  };

  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (passcode === '0966') {
      sessionStorage.setItem('RADAR_GATE_UNLOCKED', 'true');
      setUnlocked(true);
      return;
    }
    try {
      const resp = await fetch('/api/diagnostics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify_passcode', passcode }),
      });
      if (resp.ok) {
        sessionStorage.setItem('RADAR_GATE_UNLOCKED', 'true');
        setUnlocked(true);
        return;
      }
    } catch {
      // ignore offline
    }
    setAuthError('Incorrect gate station passcode.');
    setPasscode('');
  };

  if (!unlocked) {
    return (
      <div className="tv-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <form
          className="card"
          onSubmit={handleUnlock}
          style={{ width: '100%', maxWidth: 420, textAlign: 'center', display: 'grid', gap: 16, borderWidth: 3, borderColor: 'var(--deped-blue)' }}
        >
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <div style={{ width: 60, height: 60, borderRadius: 18, background: '#eff6ff', color: 'var(--deped-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Lock size={28} />
            </div>
          </div>
          <div>
            <div className="brand-eyebrow" style={{ color: 'var(--deped-gold)' }}>LPCAANHS Gate Kiosk</div>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--deped-blue)', marginTop: 4 }}>
              PROJECT RADAR TV STATION
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 600, marginTop: 4 }}>
              Enter station passcode to unlock gate display
            </p>
          </div>
          <input
            type="password"
            className="input mono"
            style={{ textAlign: 'center', fontSize: '1.35rem', letterSpacing: 6 }}
            placeholder="••••"
            maxLength={12}
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            autoFocus
          />
          {authError && (
            <div style={{ color: 'var(--danger)', fontSize: '0.82rem', fontWeight: 800 }}>
              {authError}
            </div>
          )}
          <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '13px 16px' }}>
            Unlock Gate Display
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="tv-shell">
      {/* STANDALONE TV TOP BAR (NO ADVISER / PORTAL / PRINCIPAL TABS) */}
      <header className="tv-topbar">
        <div className="tv-brand" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <img
            src="/icons/radar-logo.svg"
            alt="Project RADAR Logo"
            style={{ width: 44, height: 44, borderRadius: 12, flexShrink: 0 }}
          />
          <div>
            <h1>LAS PIÑAS CAA NATIONAL HIGH SCHOOL</h1>
            <p>PROJECT RADAR — REAL-TIME GATE ATTENDANCE DISPLAY</p>
          </div>
        </div>

        <div className="tv-controls">
          <div className="tv-segmented" role="group" aria-label="Grade Terminal Selector">
            {(['ALL', '7', '8', '9', '10'] as TerminalSelection[]).map((t) => (
              <button
                key={t}
                type="button"
                className={`tv-seg-btn ${terminalSelection === t ? 'active' : ''}`}
                onClick={() => setTerminalSelection(t)}
              >
                {t === 'ALL' ? 'ALL' : `G${t}`}
              </button>
            ))}
          </div>

          <div className="tv-segmented" role="group" aria-label="Scan Mode">
            <button
              type="button"
              className={`tv-seg-btn ${scanMode === 'AUTO' ? 'active' : ''}`}
              onClick={() => setScanMode('AUTO')}
            >
              AUTO
            </button>
            <button
              type="button"
              className={`tv-seg-btn ${scanMode === 'TIME IN' ? 'active-in' : ''}`}
              onClick={() => setScanMode('TIME IN')}
            >
              IN
            </button>
            <button
              type="button"
              className={`tv-seg-btn ${scanMode === 'TIME OUT' ? 'active-out' : ''}`}
              onClick={() => setScanMode('TIME OUT')}
            >
              OUT
            </button>
          </div>

          <button type="button" className="btn btn-outline" style={{ padding: '7px 11px', fontSize: '0.74rem' }} onClick={toggleCamera}>
            {cameraActive ? <CameraOff size={15} /> : <Camera size={15} />}
            {cameraActive ? 'Stop Cam' : 'Cam'}
          </button>

          <button type="button" className="btn btn-outline" style={{ padding: '7px 11px', fontSize: '0.74rem' }} onClick={toggleFullScreen} title="Full Screen">
            <Maximize2 size={15} />
          </button>

          <div className="tv-clock-wrap">
            <div className="tv-clock-time">{clock.time12}</div>
            <div className="tv-clock-date">{clock.dateYmd} (PHT)</div>
          </div>
        </div>
      </header>

      {/* OFFLINE QUEUE DRAWER */}
      {showQueueDrawer && (
        <div className="card card-accent-gold" style={{ maxWidth: 1320, width: '100%', margin: '0 auto' }}>
          <div className="card-head" style={{ marginBottom: 8 }}>
            <div className="card-title" style={{ color: '#b45309' }}>
              <AlertTriangle size={16} /> Offline Scan Queue ({queue.length} pending)
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: '6px 12px', fontSize: '0.74rem' }}
                disabled={!online || flushing || queue.length === 0}
                onClick={runFlush}
              >
                <RefreshCw size={14} /> {flushing ? 'Flushing...' : 'Flush Now'}
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: '6px 12px', fontSize: '0.74rem' }}
                onClick={async () => {
                  await clearOfflineQueue();
                  setQueue([]);
                  setShowQueueDrawer(false);
                }}
              >
                Clear
              </button>
            </div>
          </div>
          {queue.length === 0 ? (
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>
              All scans synced to Grade Terminal, Adviser Sheet, and Master Hub.
            </p>
          ) : (
            <div style={{ display: 'grid', gap: 6 }}>
              {queue.map((q) => (
                <div key={q.id} style={{ background: '#ffffff', border: '1px solid #fde68a', borderRadius: 10, padding: '8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: '0.78rem' }}>
                  <div>
                    <strong>{q.studentName}</strong> ({q.lrn}) • {q.scanType}
                    {q.lastError && <div style={{ color: 'var(--danger)', fontSize: '0.7rem' }}>Last error: {q.lastError}</div>}
                  </div>
                  <span className="pill pill-gold">{q.timestamp}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CAMERA OVERLAY */}
      {cameraActive && (
        <div className="card" style={{ maxWidth: 340, width: '100%', margin: '0 auto', padding: 10 }}>
          <div id="radar-qr-reader" style={{ width: '100%' }} />
        </div>
      )}

      {/* CENTRAL TV VIEWPORT */}
      <main className="tv-viewport">
        {activeCard ? (
          <div
            className="tv-student-card"
            style={{
              borderColor: activeCard.duplicate
                ? 'var(--deped-gold)'
                : activeCard.scanType === 'TIME IN'
                  ? 'var(--success)'
                  : 'var(--danger)',
            }}
          >
            <div
              className="tv-photo-frame"
              style={{
                borderColor: activeCard.duplicate
                  ? 'var(--deped-gold)'
                  : activeCard.scanType === 'TIME IN'
                    ? 'var(--success)'
                    : 'var(--danger)',
              }}
            >
              <img
                src={
                  activeCard.student.photoUrl ||
                  `/photos/${activeCard.student.lrn}.jpg`
                }
                alt={activeCard.student.name}
                onError={(e) => {
                  const img = e.currentTarget;
                  const step = Number(img.dataset.fallbackStep || '0');
                  if (step === 0) {
                    img.dataset.fallbackStep = '1';
                    img.src = `/photos/${activeCard.student.lrn}.jpeg`;
                  } else if (step === 1) {
                    img.dataset.fallbackStep = '2';
                    img.src = `/photos/${activeCard.student.lrn}.png`;
                  } else if (step === 2) {
                    img.dataset.fallbackStep = '3';
                    img.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(activeCard.student.name)}&size=512&background=0f2b5c&color=fff&bold=true`;
                  }
                }}
              />
              <div className="tv-photo-ribbon">LPCAANHS &bull; S.Y. 2026–2027</div>
            </div>

            <div className="tv-info-col">
              <div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <span className={`pill ${activeCard.scanType === 'TIME IN' ? 'pill-green' : 'pill-red'}`} style={{ fontSize: '0.86rem', padding: '6px 14px' }}>
                    {activeCard.scanType}
                  </span>
                  <span className="pill pill-blue" style={{ fontSize: '0.82rem', padding: '6px 14px' }}>
                    RADAR VERIFIED
                  </span>
                  {activeCard.duplicate && <span className="pill pill-gold">ALREADY SCANNED</span>}
                  {activeCard.queuedOffline && <span className="pill pill-gold">SAVED OFFLINE</span>}
                </div>

                <h2 className="tv-student-name">
                  {activeCard.student.name.includes(',') ? (
                    <>
                      <span className="tv-name-surname">
                        {activeCard.student.name.split(',')[0].trim()},{' '}
                      </span>
                      <span className="tv-name-given">
                        {activeCard.student.name.split(',').slice(1).join(',').trim()}
                      </span>
                    </>
                  ) : (
                    activeCard.student.name
                  )}
                </h2>
              </div>

              <div className="tv-meta-grid">
                <div className="tv-meta-tile">
                  <div className="tv-meta-lbl">Learner Reference Number</div>
                  <div className="tv-meta-val mono">{maskLrn(activeCard.student.lrn)}</div>
                </div>
                <div className="tv-meta-tile">
                  <div className="tv-meta-lbl">Grade &amp; Section</div>
                  <div className="tv-meta-val">
                    {activeCard.student.grade ? `Grade ${activeCard.student.grade} - ${activeCard.student.section}` : 'LPCAANHS'}
                  </div>
                </div>
                <div className="tv-meta-tile">
                  <div className="tv-meta-lbl">Attendance Status</div>
                  <div
                    className="tv-meta-val"
                    style={{
                      color: activeCard.punctuality.isLate
                        ? 'var(--danger)'
                        : activeCard.punctuality.isEarly
                          ? 'var(--deped-gold)'
                          : 'var(--success)',
                    }}
                  >
                    {activeCard.punctuality.text}
                  </div>
                </div>
                <div className="tv-meta-tile">
                  <div className="tv-meta-lbl">Guardian Notification</div>
                  <div className="tv-meta-val" style={{ color: 'var(--sky-blue)' }}>
                    {activeCard.queuedOffline ? 'QUEUED OFFLINE' : 'ADVISORY DISPATCHED'}
                  </div>
                </div>
                <div className="tv-meta-tile">
                  <div className="tv-meta-lbl">Exact Date &amp; Time</div>
                  <div className="tv-meta-val mono">{activeCard.timestamp}</div>
                </div>
                <div className="tv-meta-tile">
                  <div className="tv-meta-lbl">Gate Verification</div>
                  <div className="tv-meta-val" style={{ color: 'var(--success)' }}>
                    {activeCard.queuedOffline ? 'SAVED LOCALLY' : '● RECORDED'}
                  </div>
                </div>
              </div>

              {activeCard.apiResult?.routing && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <span className={`pill ${activeCard.apiResult.routing.gradeTerminal.ok ? 'pill-green' : 'pill-red'}`}>
                    <CheckCircle2 size={12} /> Grade {activeCard.apiResult.routing.gradeTerminal.grade || '?'} Terminal
                  </span>
                  <span className={`pill ${activeCard.apiResult.routing.adviserRelay.ok ? 'pill-green' : 'pill-gold'}`}>
                    <ShieldCheck size={12} /> Adviser Sheet
                  </span>
                  <span className={`pill ${activeCard.apiResult.routing.masterHub.ok ? 'pill-green' : 'pill-red'}`}>
                    <Clock size={12} /> Master Hub
                  </span>
                  {activeCard.apiResult.notifications?.sms.triggered && (
                    <span className={`pill ${activeCard.apiResult.notifications.sms.ok ? 'pill-green' : 'pill-red'}`}>
                      SMSGate: {activeCard.apiResult.notifications.sms.status}
                    </span>
                  )}
                  {activeCard.apiResult.notifications?.email.recipient && (
                    <span className={`pill ${activeCard.apiResult.notifications.email.status === 'SENT' ? 'pill-green' : 'pill-red'}`}>
                      Email: {activeCard.apiResult.notifications.email.status}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : unrecognizedLrn ? (
          <div
            className="tv-standby-card"
            style={{ borderColor: 'var(--danger)', maxWidth: 680 }}
          >
            <div
              className="tv-pulse-ring"
              style={{
                borderColor: 'var(--danger)',
                background: 'rgba(220, 38, 38, 0.1)',
              }}
            >
              <AlertTriangle size={46} color="#b91c1c" />
            </div>
            <span className="pill pill-red" style={{ fontSize: '0.88rem', padding: '6px 16px' }}>
              UNRECOGNIZED LRN
            </span>
            <h2 style={{ fontSize: 'clamp(1.5rem, 2.8vw, 2.4rem)', fontWeight: 900, color: 'var(--danger)' }}>
              HINDI NAKAREHISTRO SA ROSTER
            </h2>
            <div className="mono" style={{ fontSize: 'clamp(1.1rem, 2vw, 1.5rem)', fontWeight: 900, color: 'var(--deped-blue)', background: '#f8fafc', padding: '8px 18px', borderRadius: 12, border: '1.5px solid var(--border)' }}>
              LRN: {unrecognizedLrn.lrn}
            </div>
            <p style={{ fontSize: 'clamp(0.88rem, 1.2vw, 1.1rem)', color: 'var(--text-muted)', fontWeight: 700 }}>
              Hindi naitala sa system o queue. Pakisabi sa Class Adviser na i-sync ang estudyante gamit ang <strong>RADAR Sync</strong>.
            </p>
          </div>
        ) : (
          <div className="tv-standby-card">
            <div className="tv-pulse-ring">
              <Radio size={44} color="#0f2b5c" />
            </div>
            <h2 style={{ fontSize: 'clamp(1.6rem, 3.2vw, 3rem)', fontWeight: 900, color: 'var(--deped-blue)' }}>
              READY TO SCAN
            </h2>
            <p style={{ fontSize: 'clamp(0.9rem, 1.3vw, 1.25rem)', color: 'var(--text-muted)', fontWeight: 700 }}>
              I-scan ang 2D Student ID Barcode sa Barcode Scanner
            </p>
          </div>
        )}
      </main>

      {/* STANDALONE TV BOTTOM BAR */}
      <footer className="tv-bottombar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className={`pill ${online ? 'pill-green' : 'pill-red'}`}>
            {online ? <Wifi size={12} /> : <WifiOff size={12} />}
            {online ? '3-WAY LIVE RELAY ACTIVE' : 'OFFLINE QUEUE MODE'}
          </span>
          <span>{Object.keys(roster).length} Learners Cached</span>
        </div>

        {!online && queue.length > 0 && (
          <button
            type="button"
            className="pill pill-gold"
            style={{ cursor: 'pointer' }}
            onClick={() => setShowQueueDrawer((v) => !v)}
          >
            Offline Saved: {queue.length}
          </button>
        )}
      </footer>
    </div>
  );
};
