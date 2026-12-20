import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart2,
  ChevronDown,
  ChevronUp,
  LayoutDashboard,
  ListChecks,
  RefreshCw,
} from 'lucide-react';
import type { PrincipalFeedResponse } from '../types';
import { getManilaNow } from '../utils/radarHelpers';
import { RadarChart } from './RadarChart';

type PrincipalTab = 'overview' | 'grades' | 'alerts' | 'logs';

export const PrincipalView: React.FC = () => {
  const [tab, setTab] = useState<PrincipalTab>('overview');
  const [date, setDate] = useState(() => getManilaNow().dateYmd);
  const [feed, setFeed] = useState<PrincipalFeedResponse | null>(null);
  const [syncing, setSyncing] = useState(false);

  const [showSections, setShowSections] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const loadFeed = useCallback(async () => {
    setSyncing(true);
    try {
      const resp = await fetch(`/api/logs?mode=principal&date=${encodeURIComponent(date)}`);
      const data = (await resp.json()) as PrincipalFeedResponse;
      if (data.success) setFeed(data);
    } finally {
      setSyncing(false);
    }
  }, [date]);

  useEffect(() => {
    loadFeed();
    const timer = window.setInterval(loadFeed, 10000);
    return () => window.clearInterval(timer);
  }, [loadFeed]);

  const gradeChartConfig = useMemo(() => {
    const dist = feed?.gradeDistribution || {
      '7': { enrolled: 0, present: 0, late: 0, absent: 0, inside: 0 },
      '8': { enrolled: 0, present: 0, late: 0, absent: 0, inside: 0 },
      '9': { enrolled: 0, present: 0, late: 0, absent: 0, inside: 0 },
      '10': { enrolled: 0, present: 0, late: 0, absent: 0, inside: 0 },
    };
    return {
      type: 'bar' as const,
      data: {
        labels: ['G7 (AM)', 'G8 (PM)', 'G9 (AM)', 'G10 (PM)'],
        datasets: [
          {
            label: 'On Time',
            data: ['7', '8', '9', '10'].map((g) => Math.max(0, dist[g].present - dist[g].late)),
            backgroundColor: '#16a34a',
            borderRadius: 5,
          },
          {
            label: 'Late',
            data: ['7', '8', '9', '10'].map((g) => dist[g].late),
            backgroundColor: '#d97706',
            borderRadius: 5,
          },
          {
            label: 'Absent',
            data: ['7', '8', '9', '10'].map((g) => dist[g].absent),
            backgroundColor: '#dc2626',
            borderRadius: 5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { stacked: true, grid: { display: false } },
          y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } },
        },
      },
    };
  }, [feed]);

  const punctualityDoughnutConfig = useMemo(() => {
    const present = feed?.kpis.totalPresent ?? 0;
    const late = feed?.kpis.lateCount ?? 0;
    const absent = feed?.kpis.totalAbsent ?? 0;
    const onTime = Math.max(0, present - late);
    return {
      type: 'doughnut' as const,
      data: {
        labels: ['On Time', 'Late', 'Absent'],
        datasets: [
          {
            data: [onTime, late, absent],
            backgroundColor: ['#16a34a', '#d97706', '#dc2626'],
            borderWidth: 2,
            borderColor: '#ffffff',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        plugins: {
          legend: { position: 'right' as const },
        },
      },
    };
  }, [feed]);

  const shiftStats = useMemo(() => {
    const d = feed?.gradeDistribution;
    const amEnrolled = (d?.['7']?.enrolled ?? 0) + (d?.['9']?.enrolled ?? 0);
    const amPresent = (d?.['7']?.present ?? 0) + (d?.['9']?.present ?? 0);
    const amLate = (d?.['7']?.late ?? 0) + (d?.['9']?.late ?? 0);
    const pmEnrolled = (d?.['8']?.enrolled ?? 0) + (d?.['10']?.enrolled ?? 0);
    const pmPresent = (d?.['8']?.present ?? 0) + (d?.['10']?.present ?? 0);
    const pmLate = (d?.['8']?.late ?? 0) + (d?.['10']?.late ?? 0);
    return {
      amEnrolled,
      amPresent,
      amLate,
      amPct: amEnrolled > 0 ? ((amPresent / amEnrolled) * 100).toFixed(1) : '0.0',
      pmEnrolled,
      pmPresent,
      pmLate,
      pmPct: pmEnrolled > 0 ? ((pmPresent / pmEnrolled) * 100).toFixed(1) : '0.0',
    };
  }, [feed]);

  const filteredLogs = useMemo(() => {
    const list = feed?.logs || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((l) => {
      if (gradeFilter !== 'ALL' && l.grade !== gradeFilter) return false;
      if (
        q &&
        !l.studentName.toLowerCase().includes(q) &&
        !l.lrn.includes(q) &&
        !l.section.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [feed, searchQuery, gradeFilter]);

  const handleRetrySms = async (logId: string) => {
    setRetryingId(logId);
    try {
      await fetch('/api/sms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'retry', logId }),
      });
      await loadFeed();
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="page-shell principal-shell">
      <header className="exec-header">
        <div className="exec-header-inner">
          <div className="brand-row">
            <div className="brand-crest">
              <img src="/icons/radar-logo.svg" alt="Project RADAR Logo" />
            </div>
            <div className="brand-copy">
              <div className="brand-eyebrow">DepEd SDO Las Piñas • Executive Monitor</div>
              <div className="brand-title">Las Piñas CAA National High School</div>
              <div className="brand-sub">Project RADAR — Principal Real-Time Command Center</div>
            </div>
          </div>

          <div className="header-actions">
            <input
              type="date"
              className="input"
              style={{ width: 'auto', padding: '7px 10px', fontSize: '0.78rem', background: '#ffffff' }}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <button type="button" className="btn btn-gold" style={{ padding: '8px 12px', fontSize: '0.78rem' }} onClick={loadFeed}>
              <RefreshCw size={14} /> {syncing ? 'Syncing...' : 'Live Sync'}
            </button>
          </div>
        </div>
      </header>

      <main className="page-container">
        {/* ROW 1: KPI RIBBON (Overview tab on mobile; always visible on laptop) */}
        <section className={`principal-kpi-grid ${tab !== 'overview' ? 'principal-hide-on-tab' : ''}`}>
          <div className="card card-accent-blue">
            <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>TOTAL ENROLLED</div>
            <div className="mono" style={{ fontSize: '1.75rem', fontWeight: 900, color: 'var(--deped-blue)' }}>
              {feed?.kpis.totalEnrolled ?? 0}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>Grades 7–10 Master Roster</div>
          </div>

          <div className="card card-accent-green">
            <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>PRESENT TODAY</div>
            <div className="mono" style={{ fontSize: '1.75rem', fontWeight: 900, color: 'var(--success)' }}>
              {feed?.kpis.totalPresent ?? 0}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--success)', fontWeight: 800 }}>
              {feed?.kpis.attendanceRate ?? 0}% Overall Rate
            </div>
          </div>

          <div className="card">
            <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>INSIDE CAMPUS</div>
            <div className="mono" style={{ fontSize: '1.75rem', fontWeight: 900, color: 'var(--sky-blue)' }}>
              {feed?.kpis.currentlyInside ?? 0}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>
              AM: {feed?.kpis.amInside ?? 0} • PM: {feed?.kpis.pmInside ?? 0}
            </div>
          </div>

          <div className="card card-accent-gold">
            <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>LATE ENTRIES</div>
            <div className="mono" style={{ fontSize: '1.75rem', fontWeight: 900, color: 'var(--deped-gold)' }}>
              {feed?.kpis.lateCount ?? 0}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>
              {feed?.kpis.earlyDismissalCount ?? 0} Early Dismissals
            </div>
          </div>

          <div className="card card-accent-red">
            <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>ABSENT / UNACCOUNTED</div>
            <div className="mono" style={{ fontSize: '1.75rem', fontWeight: 900, color: 'var(--danger)' }}>
              {feed?.kpis.totalAbsent ?? 0}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>
              No Gate Scan Recorded
            </div>
          </div>
        </section>

        {/* ROW 2: AM vs PM SHIFT PANELS (Overview tab on mobile; always visible on laptop) */}
        <section className={`principal-shift-grid ${tab !== 'overview' ? 'principal-hide-on-tab' : ''}`}>
          <div className="card" style={{ borderLeft: '6px solid var(--deped-gold)' }}>
            <div className="card-head">
              <div className="card-title">AM SHIFT (Grades 7 &amp; 9) • Cutoff 6:10 AM</div>
              <span className="pill pill-gold">{shiftStats.amPct}% PRESENT</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              <div style={{ background: '#f8fafc', padding: 10, borderRadius: 10, textAlign: 'center' }}>
                <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 900 }}>{shiftStats.amEnrolled}</div>
                <div style={{ fontSize: '0.66rem', fontWeight: 800, color: 'var(--text-muted)' }}>ENROLLED</div>
              </div>
              <div style={{ background: '#f0fdf4', padding: 10, borderRadius: 10, textAlign: 'center' }}>
                <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--success)' }}>{shiftStats.amPresent}</div>
                <div style={{ fontSize: '0.66rem', fontWeight: 800, color: 'var(--text-muted)' }}>PRESENT</div>
              </div>
              <div style={{ background: '#fffbeb', padding: 10, borderRadius: 10, textAlign: 'center' }}>
                <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--deped-gold)' }}>{shiftStats.amLate}</div>
                <div style={{ fontSize: '0.66rem', fontWeight: 800, color: 'var(--text-muted)' }}>LATE</div>
              </div>
            </div>
          </div>

          <div className="card" style={{ borderLeft: '6px solid var(--accent-blue)' }}>
            <div className="card-head">
              <div className="card-title">PM SHIFT (Grades 8 &amp; 10) • Cutoff 12:50 PM</div>
              <span className="pill pill-blue">{shiftStats.pmPct}% PRESENT</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              <div style={{ background: '#f8fafc', padding: 10, borderRadius: 10, textAlign: 'center' }}>
                <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 900 }}>{shiftStats.pmEnrolled}</div>
                <div style={{ fontSize: '0.66rem', fontWeight: 800, color: 'var(--text-muted)' }}>ENROLLED</div>
              </div>
              <div style={{ background: '#f0fdf4', padding: 10, borderRadius: 10, textAlign: 'center' }}>
                <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--success)' }}>{shiftStats.pmPresent}</div>
                <div style={{ fontSize: '0.66rem', fontWeight: 800, color: 'var(--text-muted)' }}>PRESENT</div>
              </div>
              <div style={{ background: '#fffbeb', padding: 10, borderRadius: 10, textAlign: 'center' }}>
                <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--deped-gold)' }}>{shiftStats.pmLate}</div>
                <div style={{ fontSize: '0.66rem', fontWeight: 800, color: 'var(--text-muted)' }}>LATE</div>
              </div>
            </div>
          </div>
        </section>

        {/* ROW 3: 3-COLUMN WORKSPACE ON LAPTOP (TAB-FILTERED ON MOBILE) */}
        <section className="principal-main-3col">
          {/* COL 1: GRAPHS & GRADE PROGRESS */}
          <div className={`card ${tab !== 'grades' ? 'principal-hide-on-tab' : ''}`} style={{ display: 'grid', gap: 14 }}>
            <div className="card-title">Grade 7–10 Analytics</div>
            <div style={{ display: 'grid', gap: 10 }}>
              {['7', '8', '9', '10'].map((g) => {
                const info = feed?.gradeDistribution?.[g] || {
                  enrolled: 0,
                  present: 0,
                  late: 0,
                  absent: 0,
                  inside: 0,
                };
                const pct = info.enrolled > 0 ? Math.round((info.present / info.enrolled) * 100) : 0;
                return (
                  <div key={g}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', fontWeight: 800, marginBottom: 4 }}>
                      <span>Grade {g} ({g === '7' || g === '9' ? 'AM' : 'PM'})</span>
                      <span>{info.present} / {info.enrolled} ({pct}%)</span>
                    </div>
                    <div style={{ height: 9, background: '#e2e8f0', borderRadius: 999, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          background: pct >= 85 ? '#16a34a' : pct >= 65 ? '#d97706' : '#dc2626',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <RadarChart config={gradeChartConfig} height={200} />
            <RadarChart config={punctualityDoughnutConfig} height={180} />
          </div>

          {/* COL 2: LIVE GATE LOGS */}
          <div className={`card ${tab !== 'logs' ? 'principal-hide-on-tab' : ''}`} style={{ display: 'grid', gap: 10 }}>
            <div className="card-head" style={{ marginBottom: 0 }}>
              <div className="card-title">Real-Time Gate Stream</div>
              <span className="pill pill-green">{filteredLogs.length} Logs</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8 }}>
              <input
                className="input"
                placeholder="Search learner, LRN, or section..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <select
                className="select"
                style={{ width: 'auto' }}
                value={gradeFilter}
                onChange={(e) => setGradeFilter(e.target.value)}
              >
                <option value="ALL">All Grades</option>
                <option value="7">G7</option>
                <option value="8">G8</option>
                <option value="9">G9</option>
                <option value="10">G10</option>
              </select>
            </div>
            <div className="table-wrap" style={{ maxHeight: 460 }}>
              <table className="radar-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Learner</th>
                    <th>Action</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        No gate logs recorded for {date}.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.slice(0, 100).map((l, idx) => (
                      <tr key={`${l.lrn}_${l.timestamp}_${idx}`}>
                        <td className="mono" style={{ fontSize: '0.72rem' }}>{l.timestamp}</td>
                        <td>
                          <strong>{l.studentName}</strong>
                          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>G{l.grade} - {l.section}</div>
                        </td>
                        <td>
                          <span className={`pill ${l.scanType === 'TIME IN' ? 'pill-green' : 'pill-red'}`}>
                            {l.scanType}
                          </span>
                        </td>
                        <td>
                          <span className={`pill ${l.punctuality.includes('LATE') ? 'pill-red' : l.punctuality.includes('EARLY') ? 'pill-gold' : 'pill-slate'}`}>
                            {l.punctuality}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* COL 3: SECTION DRILL-DOWN + MESSAGES HEALTH */}
          <div style={{ display: 'grid', gap: 14 }}>
            <div className={`card ${tab !== 'grades' ? 'principal-hide-on-tab' : ''}`}>
              <button
                type="button"
                onClick={() => setShowSections((v) => !v)}
                style={{ width: '100%', border: 'none', background: 'transparent', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
              >
                <span className="card-title">Section Monitor ({feed?.sections.length ?? 0})</span>
                {showSections ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              </button>
              {showSections && (
                <div className="table-wrap" style={{ marginTop: 10, maxHeight: 320 }}>
                  <table className="radar-table">
                    <thead>
                      <tr>
                        <th>Section</th>
                        <th>Present</th>
                        <th>Late</th>
                        <th>Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(feed?.sections || []).map((sec) => (
                        <tr key={`${sec.grade}-${sec.section}`}>
                          <td><strong>G{sec.grade} - {sec.section}</strong></td>
                          <td>{sec.present} / {sec.enrolled}</td>
                          <td>{sec.late}</td>
                          <td>
                            <span className={`pill ${sec.rate >= 85 ? 'pill-green' : sec.rate >= 65 ? 'pill-gold' : 'pill-red'}`}>
                              {sec.rate}%
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className={`card ${tab !== 'alerts' ? 'principal-hide-on-tab' : ''}`}>
              <div className="card-head">
                <div className="card-title">
                  <AlertTriangle size={16} /> SMS &amp; Email Health
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <span className="pill pill-green">Sent: {feed?.messagesHealth.sent ?? 0}</span>
                  <span className={`pill ${(feed?.messagesHealth.failed ?? 0) > 0 ? 'pill-red' : 'pill-slate'}`}>
                    Failed: {feed?.messagesHealth.failed ?? 0}
                  </span>
                </div>
              </div>
              <div style={{ display: 'grid', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
                {!feed || feed.messagesHealth.recent.length === 0 ? (
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    No SMS/Email dispatch logs recorded yet.
                  </p>
                ) : (
                  feed.messagesHealth.recent.map((m) => (
                    <div key={m.id} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.76rem', fontWeight: 900 }}>{m.studentName} • {m.channel}</div>
                        <div className="mono" style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{m.recipient} • {m.timestamp}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span className={`pill ${m.status === 'FAILED' ? 'pill-red' : m.status === 'QUEUED' ? 'pill-gold' : 'pill-green'}`}>
                          {m.status}
                        </span>
                        {m.status === 'FAILED' && m.channel === 'SMS' && (
                          <button
                            type="button"
                            className="btn btn-danger"
                            style={{ padding: '3px 8px', fontSize: '0.66rem' }}
                            disabled={retryingId === m.id}
                            onClick={() => handleRetrySms(m.id)}
                          >
                            {retryingId === m.id ? '...' : 'Retry'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav className="principal-bottom-nav" aria-label="Principal Mobile Navigation">
        {(
          [
            ['overview', 'Overview', LayoutDashboard],
            ['grades', 'Grades', BarChart2],
            ['alerts', 'Alerts', Activity],
            ['logs', 'Logs', ListChecks],
          ] as Array<[PrincipalTab, string, React.ComponentType<{ size?: number }>]>
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            className={`principal-tab-btn ${tab === key ? 'active' : ''}`}
            onClick={() => setTab(key)}
          >
            <Icon size={18} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
};
