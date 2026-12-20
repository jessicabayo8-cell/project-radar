import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Lock,
  Radio,
  RefreshCw,
  ShieldCheck,
  Wifi,
  WifiOff,
  AlertTriangle,
} from 'lucide-react';
import type {
  QueuedScan,
  RosterStudent,
  ScanApiResponse,
  ScanMode,
  TerminalSelection,
} from '../types';
import {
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
const DEBOUNCE_COOLDOWN_MS = 2 * 60 * 1000;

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

  const [manualLrn, setManualLrn] = useState('');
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

  const localDebounceRef = useRef<Map<string, { ts: number; type: string }>>(
    new Map()
  );
  const bufferRef = useRef('');
  const bufferTimerRef = useRef<number | null>(null);
  const cardTimerRef = useRef<number | null>(null);
  const qrScannerRef = useRef<Html5Qrcode | null>(null);

  // Manila clock ticker
  useEffect(() => {
    const t = window.setInterval(() => setClock(getManilaNow()), 1000);
    return () => window.clearInterval(t);
  }, []);

  // Load roster from /api/roster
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
          // ignore quota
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
    refreshQueue();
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
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.clearInterval(interval);
    };
  }, [loadRoster, refreshQueue, runFlush]);

  const handleScan = useCallback(
    async (rawCode: string) => {
      if (!unlocked) return;
      const lrn = cleanLrn(rawCode);
      if (lrn.length < 4) return;

      const matched = roster[lrn];
      const effectiveGrade =
        matched?.grade || (terminalSelection !== 'ALL' ? terminalSelection : '');
      const student: RosterStudent = matched || {
        lrn,
        name: `STUDENT ${lrn}`,
        grade: effectiveGrade,
        section: '',
        sex: 'UNSPECIFIED',
        parentEmail: '',
        parentPhone: '',
        relayUrl: '',
      };

      const scanType = determineScheduleScanType(student.grade, scanMode);
      const punctuality = computeClientPunctuality(scanType, student.grade);
      const nowMs = Date.now();
      const prev = localDebounceRef.current.get(lrn);

      if (
        prev &&
        prev.type === scanType &&
        nowMs - prev.ts < DEBOUNCE_COOLDOWN_MS
      ) {
        playScannerBeep(true);
        setActiveCard({
          student,
          scanType,
          punctuality,
          timestamp: getManilaNow().timestampStr,
          duplicate: true,
        });
        return;
      }

      playScannerBeep(false);
      localDebounceRef.current.set(lrn, { ts: nowMs, type: scanType });

      const manila = getManilaNow();
      const eventId = `${manila.dateYmd}_${lrn}_${scanType}`;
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
      }, 14000);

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
        const resp = await fetch('/api/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await resp.json()) as ScanApiResponse;
        if (!resp.ok || !data.success) {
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

  // Global keyboard barcode scanner trap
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
      <div className="radar-container" style={{ maxWidth: 440, paddingTop: 48 }}>
        <form className="card" onSubmit={handleUnlock} style={{ textAlign: 'center', display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <div style={{ width: 56, height: 56, borderRadius: 16, background: '#eff6ff', color: 'var(--deped-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Lock size={28} />
            </div>
          </div>
          <h2 style={{ fontSize: '1.15rem', fontWeight: 900, color: 'var(--deped-blue)' }}>
            PROJECT RADAR GATE STATION
          </h2>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 600 }}>
            Enter station passcode to activate 3-way attendance fan-out
          </p>
          <input
            type="password"
            className="input mono"
            style={{ textAlign: 'center', fontSize: '1.25rem', letterSpacing: 6 }}
            placeholder="••••"
            maxLength={12}
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            autoFocus
          />
          {authError && (
            <div style={{ color: 'var(--danger)', fontSize: '0.8rem', fontWeight: 800 }}>
              {authError}
            </div>
          )}
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
            Unlock Gate Scanner
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="radar-container" style={{ display: 'grid', gap: 14 }}>
      {/* Control Header */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <span className="pill pill-blue">
            <Radio size={13} /> Terminal:
          </span>
          {(['ALL', '7', '8', '9', '10'] as TerminalSelection[]).map((t) => (
            <button
              key={t}
              type="button"
              className={`btn ${terminalSelection === t ? 'btn-primary' : 'btn-outline'}`}
              style={{ padding: '6px 12px', fontSize: '0.74rem' }}
              onClick={() => setTerminalSelection(t)}
            >
              {t === 'ALL' ? 'All Grades' : `Grade ${t}`}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          {(['AUTO', 'TIME IN', 'TIME OUT'] as ScanMode[]).map((m) => (
            <button
              key={m}
              type="button"
              className={`btn ${
                scanMode === m
                  ? m === 'TIME OUT'
                    ? 'btn-danger'
                    : m === 'TIME IN'
                      ? 'btn-success'
                      : 'btn-primary'
                  : 'btn-outline'
              }`}
              style={{ padding: '6px 12px', fontSize: '0.74rem' }}
              onClick={() => setScanMode(m)}
            >
              {m}
            </button>
          ))}

          <button type="button" className="btn btn-outline" style={{ padding: '6px 12px', fontSize: '0.74rem' }} onClick={toggleCamera}>
            {cameraActive ? <CameraOff size={15} /> : <Camera size={15} />}
            {cameraActive ? 'Stop Cam' : 'Camera'}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginLeft: 'auto' }}>
          <button
            type="button"
            className={`pill ${queue.length > 0 ? 'pill-gold' : 'pill-slate'}`}
            style={{ border: 'none', cursor: 'pointer', padding: '6px 10px' }}
            onClick={() => setShowQueueDrawer((v) => !v)}
          >
            {online ? <Wifi size={13} /> : <WifiOff size={13} />}
            {online ? 'Online' : 'Offline'} • Queue: {queue.length}
          </button>
          <div style={{ textAlign: 'right' }}>
            <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 900, color: 'var(--deped-blue)', lineHeight: 1 }}>
              {clock.time12}
            </div>
            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700 }}>
              {clock.dateYmd} (PHT)
            </div>
          </div>
        </div>
      </div>

      {/* Offline Queue Manager */}
      {showQueueDrawer && (
        <div className="card" style={{ borderColor: '#f59e0b', background: '#fffbeb' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <div className="card-title" style={{ color: '#b45309' }}>
              <AlertTriangle size={16} /> Offline Scan Queue ({queue.length} pending)
            </div>
            <button
              type="button"
              className="btn btn-primary"
              style={{ padding: '6px 12px', fontSize: '0.74rem' }}
              disabled={!online || flushing || queue.length === 0}
              onClick={runFlush}
            >
              <RefreshCw size={14} /> {flushing ? 'Flushing...' : 'Flush Now'}
            </button>
          </div>
          {queue.length === 0 ? (
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>
              All scans have been synced to Grade Terminal, Adviser Sheet, and Master Hub.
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

      {/* Manual LRN / Barcode Entry */}
      <form
        className="card"
        style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}
        onSubmit={(e) => {
          e.preventDefault();
          if (manualLrn.trim()) {
            handleScan(manualLrn);
            setManualLrn('');
          }
        }}
      >
        <input
          type="tel"
          inputMode="numeric"
          className="input mono"
          style={{ flex: 1, minWidth: 210, fontSize: '1rem', letterSpacing: 1.5 }}
          placeholder="Scan 2D Barcode or enter 12-digit LRN..."
          value={manualLrn}
          onChange={(e) => setManualLrn(e.target.value)}
        />
        <button type="submit" className="btn btn-primary">
          Record Scan ({Object.keys(roster).length} Roster Cached)
        </button>
      </form>

      {/* Camera Viewport */}
      {cameraActive && (
        <div className="card" style={{ maxWidth: 360, margin: '0 auto', width: '100%' }}>
          <div id="radar-qr-reader" style={{ width: '100%' }} />
        </div>
      )}

      {/* Active Student Card or Standby */}
      {activeCard ? (
        <div
          className="card"
          style={{
            borderWidth: 3,
            borderColor: activeCard.duplicate
              ? 'var(--deped-gold)'
              : activeCard.scanType === 'TIME IN'
                ? 'var(--success)'
                : 'var(--danger)',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 20,
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <img
              src={
                activeCard.student.photoUrl ||
                `https://ui-avatars.com/api/?name=${encodeURIComponent(activeCard.student.name)}&size=320&background=0f2b5c&color=fff&bold=true`
              }
              alt={activeCard.student.name}
              style={{
                width: 210,
                height: 250,
                objectFit: 'cover',
                borderRadius: 18,
                border: '3px solid var(--deped-blue)',
              }}
            />
          </div>

          <div style={{ display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <span className={`pill ${activeCard.scanType === 'TIME IN' ? 'pill-green' : 'pill-red'}`}>
                {activeCard.scanType}
              </span>
              <span className={`pill ${activeCard.punctuality.isLate ? 'pill-red' : activeCard.punctuality.isEarly ? 'pill-gold' : 'pill-green'}`}>
                {activeCard.punctuality.text}
              </span>
              {activeCard.duplicate && <span className="pill pill-gold">ALREADY SCANNED</span>}
              {activeCard.queuedOffline && <span className="pill pill-gold">SAVED OFFLINE</span>}
            </div>

            <h2 style={{ fontSize: 'clamp(1.4rem, 3vw, 2.2rem)', fontWeight: 900, color: 'var(--deped-blue)', lineHeight: 1.1 }}>
              {activeCard.student.name}
            </h2>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
              <div style={{ background: '#f8fafc', padding: 10, borderRadius: 12, border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 800 }}>LRN</div>
                <div className="mono" style={{ fontSize: '1rem', fontWeight: 900 }}>{maskLrn(activeCard.student.lrn)}</div>
              </div>
              <div style={{ background: '#f8fafc', padding: 10, borderRadius: 12, border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 800 }}>GRADE & SECTION</div>
                <div style={{ fontSize: '1rem', fontWeight: 900 }}>
                  {activeCard.student.grade ? `G${activeCard.student.grade} - ${activeCard.student.section}` : 'LPCAANHS'}
                </div>
              </div>
            </div>

            {/* 3-Way Fan-Out & Notification Diagnostics */}
            {activeCard.apiResult?.routing && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingTop: 4 }}>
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
      ) : (
        <div className="card" style={{ textAlign: 'center', padding: '48px 20px' }}>
          <div style={{ fontSize: '2.6rem', marginBottom: 8 }}>📡</div>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 900, color: 'var(--deped-blue)' }}>
            READY TO SCAN
          </h2>
          <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', fontWeight: 600, marginTop: 4 }}>
            Every scan automatically routes to Grade Terminal, Adviser Sheet + DepEd Email, and Master Hub.
          </p>
        </div>
      )}
    </div>
  );
};
