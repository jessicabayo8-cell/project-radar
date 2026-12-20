import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Mail,
  MessageSquare,
  RefreshCw,
  Send,
  Users,
} from 'lucide-react';
import type { AdviserFeedResponse, MessageLogEntry, RosterStudent } from '../types';
import { getManilaNow } from '../utils/radarHelpers';
import { RadarChart } from './RadarChart';

const ADVISER_ASSIGNMENT_KEY = 'RADAR_ADVISER_ASSIGNMENT';

function getInitialAdviserAssignment(): { grade: string; section: string } {
  const params = new URLSearchParams(window.location.search);
  const urlGrade = params.get('grade')?.replace(/[^0-9]/g, '');
  const urlSection = params.get('section')?.trim().toUpperCase();
  if (urlGrade && urlSection) {
    return { grade: urlGrade, section: urlSection };
  }
  try {
    const saved = localStorage.getItem(ADVISER_ASSIGNMENT_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as { grade?: string; section?: string };
      if (parsed.grade && parsed.section) {
        return { grade: parsed.grade, section: parsed.section };
      }
    }
  } catch {
    // ignore
  }
  return { grade: '9', section: 'DIPLOMACY' };
}

export const AdviserView: React.FC = () => {
  const manila = getManilaNow();
  const initialAssignment = useMemo(() => getInitialAdviserAssignment(), []);
  const [grade, setGrade] = useState(initialAssignment.grade);
  const [section, setSection] = useState(initialAssignment.section);
  const [date, setDate] = useState(manila.dateYmd);
  const [month, setMonth] = useState(manila.dateYmd.slice(0, 7));

  const [consecThreshold, setConsecThreshold] = useState(3);
  const [cumThreshold, setCumThreshold] = useState(5);
  const [pctThreshold, setPctThreshold] = useState(20);
  const [zeroLateOnly, setZeroLateOnly] = useState(false);

  const [loading, setLoading] = useState(false);
  const [feed, setFeed] = useState<AdviserFeedResponse | null>(null);
  const [sectionsByGrade, setSectionsByGrade] = useState<Record<string, string[]>>({});
  const [sectionMetaMap, setSectionMetaMap] = useState<
    Record<string, { adviserEmail: string; relayUrl: string; count: number }>
  >({});

  const [adminToken, setAdminToken] = useState('');
  const [testPhone, setTestPhone] = useState('');
  const [testEmail, setTestEmail] = useState('');
  const [diagResult, setDiagResult] = useState('');
  const [msgLogs, setMsgLogs] = useState<MessageLogEntry[]>([]);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const [adviserEmailInput, setAdviserEmailInput] = useState('');
  const [relayUrlInput, setRelayUrlInput] = useState('');
  const [rosterCsv, setRosterCsv] = useState('');
  const [syncMsg, setSyncMsg] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(
        ADVISER_ASSIGNMENT_KEY,
        JSON.stringify({ grade, section })
      );
    } catch {
      // ignore
    }
  }, [grade, section]);

  useEffect(() => {
    fetch('/api/roster')
      .then((r) => r.json())
      .then((data) => {
        if (!data.success || !data.roster) return;
        const map: Record<string, Set<string>> = {};
        const meta: Record<string, { adviserEmail: string; relayUrl: string; count: number }> = {};
        Object.values(data.roster as Record<string, RosterStudent>).forEach((st) => {
          if (!st.grade || !st.section) return;
          if (!map[st.grade]) map[st.grade] = new Set();
          map[st.grade].add(st.section);
          const key = `${st.grade}|${st.section}`;
          if (!meta[key]) {
            meta[key] = {
              adviserEmail: st.adviserEmail || '',
              relayUrl: st.relayUrl || '',
              count: 0,
            };
          }
          meta[key].count++;
          if (!meta[key].adviserEmail && st.adviserEmail) meta[key].adviserEmail = st.adviserEmail;
          if (!meta[key].relayUrl && st.relayUrl) meta[key].relayUrl = st.relayUrl;
        });
        const out: Record<string, string[]> = {};
        for (const [g, set] of Object.entries(map)) {
          out[g] = Array.from(set).sort();
        }
        setSectionsByGrade(out);
        setSectionMetaMap(meta);
      })
      .catch(() => {});
  }, []);

  const fetchAdviserFeed = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        mode: 'adviser',
        grade,
        section,
        date,
        month,
        consecThreshold: String(consecThreshold),
        cumThreshold: String(cumThreshold),
        pctThreshold: String(pctThreshold),
      }).toString();
      const [feedResp, msgResp] = await Promise.all([
        fetch(`/api/logs?${qs}`),
        fetch('/api/sms'),
      ]);
      const feedData = (await feedResp.json()) as AdviserFeedResponse;
      if (feedData.success) setFeed(feedData);
      const msgData = await msgResp.json();
      if (msgData.success && Array.isArray(msgData.logs)) {
        setMsgLogs(msgData.logs);
      }
    } finally {
      setLoading(false);
    }
  }, [grade, section, date, month, consecThreshold, cumThreshold, pctThreshold]);

  useEffect(() => {
    fetchAdviserFeed();
  }, [fetchAdviserFeed]);

  const weeklyChartConfig = useMemo(() => {
    const weeks = feed?.weeklyComparison || [];
    return {
      type: 'bar' as const,
      data: {
        labels: weeks.map((w) => w.week),
        datasets: [
          {
            label: 'Male Attendance',
            data: weeks.map((w) => w.maleAttendance),
            backgroundColor: '#1d4ed8',
            borderRadius: 6,
          },
          {
            label: 'Female Attendance',
            data: weeks.map((w) => w.femaleAttendance),
            backgroundColor: '#db2777',
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'top' as const },
          title: {
            display: true,
            text: `Weekly Male vs. Female Attendance (${month})`,
          },
        },
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0 } },
        },
      },
    };
  }, [feed, month]);

  const perfectList = useMemo(() => {
    const list = feed?.perfectAttendance || [];
    return zeroLateOnly ? list.filter((p) => p.zeroLate) : list;
  }, [feed, zeroLateOnly]);

  const runDiagnostic = async (action: 'test_sms' | 'test_email') => {
    setDiagResult('Running diagnostic...');
    try {
      const resp = await fetch('/api/diagnostics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(adminToken ? { 'X-Radar-Admin-Token': adminToken } : {}),
        },
        body: JSON.stringify({
          action,
          phone: testPhone,
          email: testEmail,
          grade,
        }),
      });
      const data = await resp.json();
      setDiagResult(JSON.stringify(data, null, 2));
      fetchAdviserFeed();
    } catch (err) {
      setDiagResult(err instanceof Error ? err.message : 'Request failed');
    }
  };

  const retryFailedSms = async (logId: string) => {
    setRetryingId(logId);
    try {
      const resp = await fetch('/api/sms', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(adminToken ? { 'X-Radar-Admin-Token': adminToken } : {}),
        },
        body: JSON.stringify({ action: 'retry', logId }),
      });
      const data = await resp.json();
      setDiagResult(JSON.stringify(data, null, 2));
      fetchAdviserFeed();
    } finally {
      setRetryingId(null);
    }
  };

  const handleCsvSync = async () => {
    setSyncMsg('Syncing...');
    const lines = rosterCsv
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const students = lines.map((line) => {
      const [lrn, name, sex, parentEmail, parentPhone] = line
        .split(',')
        .map((c) => c.trim());
      return { lrn, name, grade, section, sex: sex || 'UNSPECIFIED', parentEmail, parentPhone };
    });
    try {
      const resp = await fetch('/api/roster', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grade,
          section,
          adviserEmail: adviserEmailInput.trim(),
          relayUrl: relayUrlInput.trim(),
          students,
        }),
      });
      const data = await resp.json();
      setSyncMsg(
        data.success
          ? `Synced ${data.count} learners to Grade ${grade} Terminal & Master Hub.`
          : `Sync failed: ${data.error}`
      );
      fetchAdviserFeed();
    } catch (err) {
      setSyncMsg(err instanceof Error ? err.message : 'Sync failed');
    }
  };

  const renderGenderBlock = (
    title: string,
    students: AdviserFeedResponse['groupedRoster']['male'],
    badgeClass: string
  ) => (
    <div style={{ marginTop: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <span className={`pill ${badgeClass}`}>{title} ({students.length})</span>
      </div>
      <div className="table-wrap">
        <table className="radar-table">
          <thead>
            <tr>
              <th>#</th>
              <th>LRN</th>
              <th>Learner Name</th>
              <th>Time In</th>
              <th>Time Out</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {students.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                  No learners in this group.
                </td>
              </tr>
            ) : (
              students.map((s, idx) => (
                <tr key={s.lrn}>
                  <td>{idx + 1}</td>
                  <td className="mono">{s.lrn}</td>
                  <td>{s.name}</td>
                  <td className="mono">{s.daily.timeIn || '—'}</td>
                  <td className="mono">{s.daily.timeOut || '—'}</td>
                  <td>
                    <span
                      className={`pill ${
                        !s.daily.present
                          ? 'pill-red'
                          : s.daily.punctuality.includes('LATE')
                            ? 'pill-gold'
                            : 'pill-green'
                      }`}
                    >
                      {s.daily.present ? s.daily.punctuality : 'ABSENT'}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="page-shell">
      <header className="exec-header">
        <div className="exec-header-inner">
          <div className="brand-row">
            <div className="brand-crest">
              <img src="/icons/radar-logo.svg" alt="Project RADAR Logo" />
            </div>
            <div className="brand-copy">
              <div className="brand-eyebrow">DepEd SDO Las Piñas • SF2 Ready</div>
              <div className="brand-title">Las Piñas CAA National High School</div>
              <div className="brand-sub">Project RADAR — Class Adviser Attendance &amp; Diagnostics</div>
            </div>
          </div>

          <div className="header-actions">
            <span className="pill pill-gold">Grade {grade} - {section || 'SECTION'}</span>
            {sectionMetaMap[`${grade}|${section}`]?.relayUrl ? (
              <span className="pill pill-green">Adviser Sheet Relay Linked</span>
            ) : (
              <span className="pill pill-slate">Terminal Email Fallback</span>
            )}
            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: '7px 11px', fontSize: '0.74rem' }}
              onClick={() => {
                const url = `${window.location.origin}/adviser?grade=${encodeURIComponent(grade)}&section=${encodeURIComponent(section)}`;
                navigator.clipboard?.writeText(url);
                setCopiedLink(true);
                window.setTimeout(() => setCopiedLink(false), 2000);
              }}
            >
              {copiedLink ? 'Copied Section Link!' : 'Copy My Section Link'}
            </button>
            <button type="button" className="btn btn-gold" onClick={fetchAdviserFeed} disabled={loading}>
              <RefreshCw size={14} /> {loading ? 'Syncing...' : 'Refresh SF2'}
            </button>
          </div>
        </div>
      </header>

      <main className="page-container">
        {/* Filter Bar */}
        <div className="card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, alignItems: 'end' }}>
          <div>
            <label style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>GRADE LEVEL</label>
            <select className="select" value={grade} onChange={(e) => setGrade(e.target.value)}>
              {['7', '8', '9', '10'].map((g) => (
                <option key={g} value={g}>Grade {g}</option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>SECTION</label>
            <input
              className="input"
              list="adviser-sections"
              value={section}
              onChange={(e) => setSection(e.target.value.toUpperCase())}
              placeholder="e.g. DIPLOMACY"
            />
            <datalist id="adviser-sections">
              {(sectionsByGrade[grade] || []).map((sec) => (
                <option key={sec} value={sec} />
              ))}
            </datalist>
          </div>
          <div>
            <label style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>DAILY DATE</label>
            <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>REPORT MONTH</label>
            <input type="month" className="input" value={month} onChange={(e) => setMonth(e.target.value)} />
          </div>
        </div>

        {/* SF2 Daily Summary Totals */}
        {feed && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            <div className="card card-accent-blue">
              <div style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-muted)' }}>MALE PRESENT TODAY</div>
              <div className="mono" style={{ fontSize: '1.75rem', fontWeight: 900, color: '#1d4ed8', marginTop: 2 }}>
                Male = {feed.summary.malePresent} <span style={{ fontSize: '0.95rem', color: 'var(--text-muted)' }}>/ {feed.summary.maleEnrolled}</span>
              </div>
            </div>
            <div className="card" style={{ borderColor: '#f9a8d4', background: 'linear-gradient(180deg, #ffffff 0%, #fdf2f8 100%)' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-muted)' }}>FEMALE PRESENT TODAY</div>
              <div className="mono" style={{ fontSize: '1.75rem', fontWeight: 900, color: '#db2777', marginTop: 2 }}>
                Female = {feed.summary.femalePresent} <span style={{ fontSize: '0.95rem', color: 'var(--text-muted)' }}>/ {feed.summary.femaleEnrolled}</span>
              </div>
            </div>
            <div className="card card-accent-green">
              <div style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-muted)' }}>TOTAL PRESENT TODAY</div>
              <div className="mono" style={{ fontSize: '1.75rem', fontWeight: 900, color: 'var(--success)', marginTop: 2 }}>
                Total = {feed.summary.totalPresent} <span style={{ fontSize: '0.95rem', color: 'var(--text-muted)' }}>/ {feed.summary.totalEnrolled}</span>
              </div>
            </div>
          </div>
        )}

        {/* Weekly Male vs Female Bar Graph */}
        <div className="card">
          <div className="card-head">
            <div className="card-title">
              <BarChart3 size={17} /> Weekly Attendance Comparison (Male vs. Female)
            </div>
            <span className="pill pill-blue">{month}</span>
          </div>
          <RadarChart config={weeklyChartConfig} height={260} />
        </div>

        {/* Daily Attendance Separated by Male and Female */}
        <div className="card">
          <div className="card-title">
            <Users size={17} /> Daily Attendance Roster (Alphabetical: Male First, Then Female)
          </div>
          {feed ? (
            <>
              {renderGenderBlock('MALE', feed.groupedRoster.male, 'pill-blue')}
              {renderGenderBlock('FEMALE', feed.groupedRoster.female, 'pill-pink')}
              {feed.groupedRoster.unspecified.length > 0 &&
                renderGenderBlock('UNSPECIFIED SEX', feed.groupedRoster.unspecified, 'pill-slate')}
            </>
          ) : (
            <p style={{ marginTop: 10, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Select Grade &amp; Section to load SF2 attendance.
            </p>
          )}
        </div>

        {/* AROD & Perfect Attendance */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          <div className="card card-accent-red">
            <div className="card-title" style={{ color: 'var(--danger)', marginBottom: 10 }}>
              <AlertTriangle size={17} /> At-Risk of Dropping Out (AROD)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 10 }}>
              <div>
                <label style={{ fontSize: '0.65rem', fontWeight: 800 }}>Consec ≥</label>
                <input type="number" className="input" value={consecThreshold} onChange={(e) => setConsecThreshold(Number(e.target.value) || 3)} />
              </div>
              <div>
                <label style={{ fontSize: '0.65rem', fontWeight: 800 }}>Month ≥</label>
                <input type="number" className="input" value={cumThreshold} onChange={(e) => setCumThreshold(Number(e.target.value) || 5)} />
              </div>
              <div>
                <label style={{ fontSize: '0.65rem', fontWeight: 800 }}>Rate % ≥</label>
                <input type="number" className="input" value={pctThreshold} onChange={(e) => setPctThreshold(Number(e.target.value) || 20)} />
              </div>
            </div>
            <div className="table-wrap">
              <table className="radar-table">
                <thead>
                  <tr>
                    <th>Learner</th>
                    <th>Sex</th>
                    <th>Abs</th>
                    <th>Att %</th>
                  </tr>
                </thead>
                <tbody>
                  {!feed || feed.arod.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        No AROD learners flagged for {month}.
                      </td>
                    </tr>
                  ) : (
                    feed.arod.map((a) => (
                      <tr key={a.lrn}>
                        <td>
                          <strong>{a.name}</strong>
                          <div style={{ fontSize: '0.68rem', color: 'var(--danger)' }}>{a.reasons.join(' • ')}</div>
                        </td>
                        <td>{a.sex}</td>
                        <td>{a.absences}</td>
                        <td><span className="pill pill-red">{a.attendancePct}%</span></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card card-accent-green">
            <div className="card-head">
              <div className="card-title" style={{ color: 'var(--success)' }}>
                <Award size={17} /> Perfect Attendance ({month})
              </div>
              <label style={{ fontSize: '0.74rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={zeroLateOnly} onChange={(e) => setZeroLateOnly(e.target.checked)} />
                0 Late Only
              </label>
            </div>
            <div className="table-wrap">
              <table className="radar-table">
                <thead>
                  <tr>
                    <th>Learner</th>
                    <th>Sex</th>
                    <th>Present</th>
                    <th>Late</th>
                  </tr>
                </thead>
                <tbody>
                  {perfectList.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        No perfect attendance records yet.
                      </td>
                    </tr>
                  ) : (
                    perfectList.map((p) => (
                      <tr key={p.lrn}>
                        <td><strong>{p.name}</strong></td>
                        <td>{p.sex}</td>
                        <td>{p.daysPresent}</td>
                        <td><span className={`pill ${p.zeroLate ? 'pill-green' : 'pill-gold'}`}>{p.lateCount}</span></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Diagnostics & Failed Retry */}
        <div className="card">
          <div className="card-title" style={{ marginBottom: 10 }}>
            <MessageSquare size={17} /> SMSGate &amp; Email Delivery Diagnostics + Failed Retry
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, marginBottom: 12 }}>
            <input
              type="password"
              className="input"
              placeholder="Optional Admin Token (X-Radar-Admin-Token)"
              value={adminToken}
              onChange={(e) => setAdminToken(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="tel"
                className="input"
                placeholder="Test PH Mobile (09XXXXXXXXX)"
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
              />
              <button type="button" className="btn btn-primary" onClick={() => runDiagnostic('test_sms')}>
                <Send size={14} /> Test SMS
              </button>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="email"
                className="input"
                placeholder="Test Parent Email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
              />
              <button type="button" className="btn btn-success" onClick={() => runDiagnostic('test_email')}>
                <Mail size={14} /> Test Email
              </button>
            </div>
          </div>

          {diagResult && (
            <pre className="mono" style={{ background: '#0f172a', color: '#e2e8f0', padding: 12, borderRadius: 12, fontSize: '0.72rem', overflowX: 'auto', marginBottom: 12 }}>
              {diagResult}
            </pre>
          )}

          <div className="table-wrap">
            <table className="radar-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Channel</th>
                  <th>Recipient</th>
                  <th>Status</th>
                  <th>Details</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {msgLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                      No recent SMS/Email dispatch logs in this server instance yet.
                    </td>
                  </tr>
                ) : (
                  msgLogs.slice(0, 20).map((m) => (
                    <tr key={m.id}>
                      <td className="mono">{m.timestamp}</td>
                      <td>{m.channel}</td>
                      <td className="mono">{m.recipient}</td>
                      <td>
                        <span className={`pill ${m.status === 'FAILED' ? 'pill-red' : m.status === 'QUEUED' ? 'pill-gold' : 'pill-green'}`}>
                          {m.status}
                        </span>
                      </td>
                      <td style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.details}</td>
                      <td>
                        {m.status === 'FAILED' && m.channel === 'SMS' && (
                          <button
                            type="button"
                            className="btn btn-danger"
                            style={{ padding: '4px 10px', fontSize: '0.7rem' }}
                            disabled={retryingId === m.id}
                            onClick={() => retryFailedSms(m.id)}
                          >
                            {retryingId === m.id ? 'Retrying...' : 'Retry'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Quick Roster CSV Sync */}
        <div className="card">
          <div className="card-title" style={{ marginBottom: 8 }}>
            Sync Section Roster (with SEX Field) to Grade Terminal &amp; Master Hub
          </div>
          <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: 8 }}>
            Advisers can sync from their Google Sheet (<strong>⚡ RADAR Sync</strong>) or paste CSV below:{' '}
            <code className="mono">LRN, STUDENT NAME, MALE/FEMALE, parent@email.com, 09XXXXXXXXX</code>
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8, marginBottom: 8 }}>
            <input
              type="email"
              className="input"
              placeholder="Adviser DepEd Email (optional)"
              value={adviserEmailInput}
              onChange={(e) => setAdviserEmailInput(e.target.value)}
            />
            <input
              type="url"
              className="input"
              placeholder="Adviser Sheet Apps Script relayUrl (optional)"
              value={relayUrlInput}
              onChange={(e) => setRelayUrlInput(e.target.value)}
            />
          </div>
          <textarea
            className="input mono"
            rows={4}
            placeholder="136759170921, DELA CRUZ JUAN, MALE, parent@gmail.com, 09171234567"
            value={rosterCsv}
            onChange={(e) => setRosterCsv(e.target.value)}
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 10 }}>
            <button type="button" className="btn btn-primary" onClick={handleCsvSync} disabled={!rosterCsv.trim()}>
              Sync Roster Now
            </button>
            {syncMsg && <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>{syncMsg}</span>}
          </div>
        </div>
      </main>
    </div>
  );
};
