import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, ShieldAlert, UserCheck } from 'lucide-react';
import { cleanLrn } from '../utils/radarHelpers';

interface HistoryRecord {
  timestamp: string;
  scannerPin: string;
  lrn: string;
  studentName: string;
  grade: string;
  section: string;
  scanType: string;
  status: string;
}

interface PortalResponse {
  success: boolean;
  lrn: string;
  photoUrl?: string;
  student?: {
    lrn: string;
    name?: string;
    grade?: string;
    section?: string;
    photoUrl?: string;
  } | null;
  history: HistoryRecord[];
  error?: string;
}

type FilterMode = 'ALL' | 'TIME IN' | 'TIME OUT' | 'ALERTS';

export const PortalView: React.FC = () => {
  const [lrnInput, setLrnInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PortalResponse | null>(null);
  const [filter, setFilter] = useState<FilterMode>('ALL');

  const searchLrn = useCallback(async (raw: string) => {
    const clean = cleanLrn(raw);
    setLrnInput(clean);
    if (clean.length < 4) {
      setError('Mangyaring ilagay ang tamang 12-digit LRN ng estudyante.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const resp = await fetch(`/api/history?lrn=${encodeURIComponent(clean)}`);
      const data = (await resp.json()) as PortalResponse;
      if (!resp.ok || !data.success) {
        setError(data.error || 'Hindi ma-load ang datos mula sa server.');
      } else {
        setResult(data);
        setFilter('ALL');
      }
    } catch {
      setError('Nagkaroon ng problema sa koneksyon. Pakisubukan muli.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const qLrn = cleanLrn(params.get('lrn'));
    if (qLrn.length >= 4) {
      searchLrn(qLrn);
    }
  }, [searchLrn]);

  const counts = useMemo(() => {
    const logs = result?.history || [];
    let timeIn = 0;
    let timeOut = 0;
    let alerts = 0;
    for (const item of logs) {
      const t = item.scanType.toUpperCase();
      const s = item.status.toUpperCase();
      if (t === 'TIME IN') timeIn++;
      if (t === 'TIME OUT') timeOut++;
      if (s.includes('LATE') || s.includes('EARLY')) alerts++;
    }
    return { all: logs.length, timeIn, timeOut, alerts };
  }, [result]);

  const filteredLogs = useMemo(() => {
    const logs = result?.history || [];
    if (filter === 'TIME IN') return logs.filter((l) => l.scanType === 'TIME IN');
    if (filter === 'TIME OUT') return logs.filter((l) => l.scanType === 'TIME OUT');
    if (filter === 'ALERTS') {
      return logs.filter(
        (l) => l.status.includes('LATE') || l.status.includes('EARLY')
      );
    }
    return logs;
  }, [result, filter]);

  const studentName =
    result?.student?.name ||
    result?.history?.[0]?.studentName ||
    (result?.lrn ? `STUDENT ${result.lrn}` : '');
  const grade = result?.student?.grade || result?.history?.[0]?.grade || '';
  const section = result?.student?.section || result?.history?.[0]?.section || '';
  const photoUrl = result?.photoUrl || result?.student?.photoUrl || '';

  return (
    <div className="page-shell">
      <header className="exec-header">
        <div className="exec-header-inner">
          <div className="brand-row">
            <div className="brand-crest">
              <img src="/icons/radar-logo.svg" alt="Project RADAR Logo" />
            </div>
            <div className="brand-copy">
              <div className="brand-eyebrow">DepEd SDO Las Piñas</div>
              <div className="brand-title">Las Piñas CAA National High School</div>
              <div className="brand-sub">Project RADAR — Parent &amp; Guardian Attendance Portal</div>
            </div>
          </div>
        </div>
      </header>

      <main className="page-container narrow">
        {/* LRN Search Card */}
        <form
          className="card"
          onSubmit={(e) => {
            e.preventDefault();
            searchLrn(lrnInput);
          }}
        >
          <label
            htmlFor="portal-lrn-input"
            style={{ display: 'block', fontSize: '0.78rem', fontWeight: 900, color: 'var(--deped-blue)', textTransform: 'uppercase', marginBottom: 8 }}
          >
            Ilagay ang 12-Digit LRN ng Inyong Anak
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <input
              id="portal-lrn-input"
              type="tel"
              inputMode="numeric"
              className="input mono"
              style={{ flex: 1, minWidth: 200, fontSize: '1.05rem', letterSpacing: 1.5 }}
              placeholder="Hal. 136759170921"
              maxLength={15}
              value={lrnInput}
              onChange={(e) => setLrnInput(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={loading}>
              <Search size={16} /> {loading ? 'Hinahanap...' : 'Tingnan ang Attendance'}
            </button>
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, marginTop: 8 }}>
            Kinukuha ang opisyal at eksaktong tala mula sa Master Hub, Grade Level Terminal, at Class Adviser Record.
          </p>
        </form>

        {error && (
          <div className="card card-accent-red" style={{ color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShieldAlert size={20} />
            <span style={{ fontWeight: 700, fontSize: '0.86rem' }}>{error}</span>
          </div>
        )}

        {!result && !loading && !error && (
          <div className="card" style={{ textAlign: 'center', padding: '42px 20px' }}>
            <UserCheck size={40} color="#0f2b5c" style={{ margin: '0 auto 10px' }} />
            <h3 style={{ fontSize: '1.05rem', fontWeight: 900, color: 'var(--deped-blue)' }}>
              Handa nang Maghanap
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: 4 }}>
              I-type ang Learner Reference Number (LRN) sa itaas upang makita ang kumpletong tala ng pagpasok at paglabas.
            </p>
          </div>
        )}

        {result && !loading && (
          <>
            <div className="card" style={{ borderColor: 'var(--deped-blue)', borderWidth: 2, display: 'grid', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <img
                  src={
                    photoUrl ||
                    `https://ui-avatars.com/api/?name=${encodeURIComponent(studentName)}&size=192&background=0f2b5c&color=fff&bold=true`
                  }
                  alt={studentName}
                  style={{ width: 76, height: 76, borderRadius: 16, objectFit: 'cover', objectPosition: 'center 22%', border: '2.5px solid var(--deped-blue)' }}
                />
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ fontSize: 'clamp(1.05rem, 3vw, 1.3rem)', fontWeight: 900, color: 'var(--deped-blue)', wordBreak: 'break-word' }}>
                    {studentName}
                  </h2>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)', marginTop: 3 }}>
                    {grade || section ? `Baitang ${grade} - ${section}` : 'LPCAANHS Student'} • LRN: <span className="mono">{result.lrn}</span>
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                <div style={{ background: '#f0fdf4', borderRadius: 12, padding: 10, textAlign: 'center', border: '1px solid #bbf7d0' }}>
                  <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 900, color: 'var(--success)' }}>{counts.timeIn}</div>
                  <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>TIME IN</div>
                </div>
                <div style={{ background: '#fef2f2', borderRadius: 12, padding: 10, textAlign: 'center', border: '1px solid #fecaca' }}>
                  <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 900, color: 'var(--danger)' }}>{counts.timeOut}</div>
                  <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>TIME OUT</div>
                </div>
                <div style={{ background: '#fffbeb', borderRadius: 12, padding: 10, textAlign: 'center', border: '1px solid #fde68a' }}>
                  <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 900, color: 'var(--deped-gold)' }}>{counts.alerts}</div>
                  <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>LATE / EARLY</div>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
              {(
                [
                  ['ALL', `Lahat (${counts.all})`],
                  ['TIME IN', `Time In (${counts.timeIn})`],
                  ['TIME OUT', `Time Out (${counts.timeOut})`],
                  ['ALERTS', `Late / Early (${counts.alerts})`],
                ] as Array<[FilterMode, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`btn ${filter === key ? 'btn-primary' : 'btn-outline'}`}
                  style={{ padding: '8px 14px', borderRadius: 999, fontSize: '0.76rem' }}
                  onClick={() => setFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div style={{ display: 'grid', gap: 10 }}>
              {filteredLogs.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                  Walang naitalang attendance record para sa kategoryang ito.
                </div>
              ) : (
                filteredLogs.map((item, idx) => {
                  const isIn = item.scanType === 'TIME IN';
                  const isLate = item.status.includes('LATE');
                  const isEarly = item.status.includes('EARLY');
                  return (
                    <div
                      key={`${item.timestamp}_${idx}`}
                      className="card"
                      style={{
                        borderLeftWidth: 5,
                        borderLeftColor: isLate
                          ? 'var(--danger)'
                          : isEarly
                            ? 'var(--deped-gold)'
                            : isIn
                              ? 'var(--success)'
                              : 'var(--deped-blue)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 10,
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className={`pill ${isIn ? 'pill-green' : 'pill-red'}`}>{item.scanType}</span>
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                            • {item.scannerPin}
                          </span>
                        </div>
                        <div className="mono" style={{ fontSize: '0.94rem', fontWeight: 800, marginTop: 4 }}>
                          {item.timestamp}
                        </div>
                      </div>
                      <span className={`pill ${isLate ? 'pill-red' : isEarly ? 'pill-gold' : 'pill-green'}`}>
                        {item.status || 'ON TIME'}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
};
