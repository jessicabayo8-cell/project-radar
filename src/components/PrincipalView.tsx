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
            borderRadius: 4,
          },
          {
            label: 'Late',
            data: ['7', '8', '9', '10'].map((g) => dist[g].late),
            backgroundColor: '#d97706',
            borderRadius: 4,
          },
          {
            label: 'Absent',
            data: ['7', '8', '9', '10'].map((g) => dist[g].absent),
            backgroundColor: '#dc2626',
            borderRadius: 4,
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
    <div style={{ paddingBottom: 88 }}>
      {/* Sticky Mobile App Sub-Header */}
      <div
        style={{
          position: 'sticky',
          top: 58,
          zIndex: 50,
          background: '#ffffff',
          borderBottom: '1.5px solid var(--border)',
          padding: '10px 14px',
        }}
      >
        <div
          style={{
            maxWidth: 720,
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div style={{ fontSize: '0.78rem', fontWeight: 900, color: 'var(--deped-blue)' }}>
              LPCAANHS PRINCIPAL MONITOR
            </div>
            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700 }}>
              Real-Time Executive Mobile Feed
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="date"
              className="input"
              style={{ padding: '6px 8px', fontSize: '0.74rem', width: 'auto' }}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <button
              type="button"
              className="pill pill-green"
              style={{ border: 'none', cursor: 'pointer', padding: '7px 10px' }}
              onClick={loadFeed}
            >
              <RefreshCw size={12} /> {syncing ? 'Syncing' : 'Live'}
            </button>
          </div>
        </div>
      </div>

      <div className="radar-container" style={{ maxWidth: 720, display: 'grid', gap: 12 }}>
        {/* OVERVIEW TAB */}
        {tab === 'overview' && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
              <div className="card">
                <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>ENROLLED</div>
                <div className="mono" style={{ fontSize: '1.6rem', fontWeight: 900, color: 'var(--deped-blue)' }}>
                  {feed?.kpis.totalEnrolled ?? 0}
                </div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700 }}>Grades 7–10</div>
              </div>

              <div className="card">
                <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>PRESENT TODAY</div>
                <div className="mono" style={{ fontSize: '1.6rem', fontWeight: 900, color: 'var(--success)' }}>
                  {feed?.kpis.totalPresent ?? 0}
                </div>
                <div style={{ fontSize: '0.68rem', color: 'var(--success)', fontWeight: 800 }}>
                  {feed?.kpis.attendanceRate ?? 0}% Rate
                </div>
              </div>

              <div className="card">
                <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>INSIDE CAMPUS</div>
                <div className="mono" style={{ fontSize: '1.6rem', fontWeight: 900, color: 'var(--sky-blue)' }}>
                  {feed?.kpis.currentlyInside ?? 0}
                </div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                  AM: {feed?.kpis.amInside ?? 0} • PM: {feed?.kpis.pmInside ?? 0}
                </div>
              </div>

              <div className="card">
                <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' }}>LATE ENTRIES</div>
                <div className="mono" style={{ fontSize: '1.6rem', fontWeight: 900, color: 'var(--deped-gold)' }}>
                  {feed?.kpis.lateCount ?? 0}
                </div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                  {feed?.kpis.earlyDismissalCount ?? 0} Early Out
                </div>
              </div>
            </div>

            {/* SMS & Email Delivery Health */}
            <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 900, color: 'var(--deped-blue)' }}>
                  SMS & EMAIL DELIVERY HEALTH
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                  Live MESSAGES_LOG status
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <span className="pill pill-green">Sent: {feed?.messagesHealth.sent ?? 0}</span>
                <span className={`pill ${(feed?.messagesHealth.failed ?? 0) > 0 ? 'pill-red' : 'pill-slate'}`}>
                  Failed: {feed?.messagesHealth.failed ?? 0}
                </span>
              </div>
            </div>

            {/* Terminal Connectivity */}
            <div className="card">
              <div className="card-title" style={{ marginBottom: 8 }}>Terminal Sync Status</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
                {['7', '8', '9', '10'].map((g) => {
                  const status = feed?.terminalHealth?.[g] || 'standby';
                  return (
                    <div
                      key={g}
                      className={`pill ${status === 'online' ? 'pill-green' : 'pill-gold'}`}
                      style={{ justifyContent: 'center', padding: '7px 10px' }}
                    >
                      Grade {g}: {status.toUpperCase()}
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* GRADES TAB */}
        {tab === 'grades' && (
          <>
            <div className="card">
              <div className="card-title" style={{ marginBottom: 10 }}>Grade 7–10 Attendance Progress</div>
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
                      <div style={{ height: 10, background: '#e2e8f0', borderRadius: 999, overflow: 'hidden' }}>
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
            </div>

            <div className="card">
              <RadarChart config={gradeChartConfig} height={220} />
            </div>

            {/* Collapsible Section Drill-Down */}
            <div className="card">
              <button
                type="button"
                onClick={() => setShowSections((v) => !v)}
                style={{
                  width: '100%',
                  border: 'none',
                  background: 'transparent',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                }}
              >
                <span className="card-title">Section Attendance Drill-Down ({feed?.sections.length ?? 0})</span>
                {showSections ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              </button>
              {showSections && (
                <div className="table-wrap" style={{ marginTop: 10 }}>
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
          </>
        )}

        {/* ALERTS TAB */}
        {tab === 'alerts' && (
          <>
            <div className="card" style={{ borderColor: '#fca5a5' }}>
              <div className="card-title" style={{ color: 'var(--danger)', marginBottom: 8 }}>
                <AlertTriangle size={17} /> Unaccounted & Delivery Alerts
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                <div style={{ background: '#fef2f2', padding: 10, borderRadius: 12 }}>
                  <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--danger)' }}>ABSENT TODAY</div>
                  <div className="mono" style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--danger)' }}>
                    {feed?.kpis.totalAbsent ?? 0}
                  </div>
                </div>
                <div style={{ background: '#fffbeb', padding: 10, borderRadius: 12 }}>
                  <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#b45309' }}>FAILED ALERTS</div>
                  <div className="mono" style={{ fontSize: '1.4rem', fontWeight: 900, color: '#b45309' }}>
                    {feed?.messagesHealth.failed ?? 0}
                  </div>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-title" style={{ marginBottom: 8 }}>Recent MESSAGES_LOG Delivery Status</div>
              <div style={{ display: 'grid', gap: 8 }}>
                {!feed || feed.messagesHealth.recent.length === 0 ? (
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    No SMS/Email dispatch logs recorded yet in this session.
                  </p>
                ) : (
                  feed.messagesHealth.recent.map((m) => (
                    <div
                      key={m.id}
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: 12,
                        padding: 10,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.78rem', fontWeight: 900 }}>
                          {m.studentName} • {m.channel}
                        </div>
                        <div className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          {m.recipient} • {m.timestamp}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', wordBreak: 'break-word' }}>
                          {m.details}
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                        <span className={`pill ${m.status === 'FAILED' ? 'pill-red' : m.status === 'QUEUED' ? 'pill-gold' : 'pill-green'}`}>
                          {m.status}
                        </span>
                        {m.status === 'FAILED' && m.channel === 'SMS' && (
                          <button
                            type="button"
                            className="btn btn-danger"
                            style={{ padding: '4px 8px', fontSize: '0.68rem' }}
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
          </>
        )}

        {/* LOGS TAB */}
        {tab === 'logs' && (
          <div className="card">
            <div style={{ display: 'grid', gap: 8, marginBottom: 10 }}>
              <input
                className="input"
                placeholder="Search learner name, LRN, or section..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <select
                className="select"
                value={gradeFilter}
                onChange={(e) => setGradeFilter(e.target.value)}
              >
                <option value="ALL">All Grades (7–10)</option>
                <option value="7">Grade 7</option>
                <option value="8">Grade 8</option>
                <option value="9">Grade 9</option>
                <option value="10">Grade 10</option>
              </select>
            </div>
            <div style={{ display: 'grid', gap: 8 }}>
              {filteredLogs.length === 0 ? (
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center', padding: 16 }}>
                  No matching gate logs found for {date}.
                </p>
              ) : (
                filteredLogs.slice(0, 80).map((l, idx) => (
                  <div
                    key={`${l.lrn}_${l.timestamp}_${idx}`}
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: 12,
                      padding: 10,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 900, color: 'var(--deped-blue)' }}>
                        {l.studentName}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                        G{l.grade} - {l.section} • <span className="mono">{l.timestamp}</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                      <span className={`pill ${l.scanType === 'TIME IN' ? 'pill-green' : 'pill-red'}`}>
                        {l.scanType}
                      </span>
                      <span className={`pill ${l.punctuality.includes('LATE') ? 'pill-red' : l.punctuality.includes('EARLY') ? 'pill-gold' : 'pill-slate'}`}>
                        {l.punctuality}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Mobile Navigation Bar */}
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
