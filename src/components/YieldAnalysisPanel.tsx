import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  BarChart3,
  ChevronDown,
  ChevronUp,
  FileText,
  Flame,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { ASSESSMENT_TYPE_LABELS, Quiz, SavedScanResult } from '../types';
import { buildRemediationPlanDocxBlob, buildResearchChapter4DocxBlob } from '../utils/docxExport';
import {
  computeAtRiskWatchlist,
  computeCompetencyHeatmap,
  computeDistractorAnalysis,
  computeKR20Reliability,
  computePairedResearchStats,
  computePrePostGain,
  computeProficiencyDistribution,
} from '../utils/yieldAnalytics';

interface YieldAnalysisPanelProps {
  quiz: Quiz;
  quizResults: SavedScanResult[];
  sectionName: string;
  mps: number;
  allQuizzes?: Quiz[];
  allResults?: SavedScanResult[];
  schoolName?: string;
  teacherName?: string;
}

export function YieldAnalysisPanel({
  quiz,
  quizResults,
  sectionName,
  mps,
  allQuizzes = [],
  allResults = [],
  schoolName,
  teacherName,
}: YieldAnalysisPanelProps) {
  const isPostTest =
    quiz.assessmentType === 'post_test' || /post[- ]?test/i.test(quiz.name);

  const baselineChoices = useMemo(
    () =>
      allQuizzes.filter(
        (q) =>
          q.id !== quiz.id &&
          (q.assessmentType === 'pre_test' || /pre[- ]?test/i.test(q.name)),
      ),
    [allQuizzes, quiz.id],
  );

  const [selectedPreId, setSelectedPreId] = useState<string>(() => {
    if (quiz.pairedPreTestId && allQuizzes.some((q) => q.id === quiz.pairedPreTestId)) {
      return quiz.pairedPreTestId;
    }
    const autoPre = allQuizzes.find(
      (q) =>
        q.id !== quiz.id &&
        (q.assessmentType === 'pre_test' || /pre[- ]?test/i.test(q.name)) &&
        (!quiz.department || q.department === quiz.department),
    );
    return autoPre?.id ?? '';
  });

  const [showWatchlist, setShowWatchlist] = useState(true);

  const distractorRows = useMemo(
    () =>
      computeDistractorAnalysis(
        quizResults,
        quiz.questionCount,
        quiz.answerKey,
        Boolean(quiz.includeOptionE),
        quiz.itemCompetencies,
      ),
    [quizResults, quiz.questionCount, quiz.answerKey, quiz.includeOptionE, quiz.itemCompetencies],
  );

  const heatmapRows = useMemo(
    () => computeCompetencyHeatmap(distractorRows),
    [distractorRows],
  );

  const atRiskLearners = useMemo(
    () => computeAtRiskWatchlist(quizResults, 75),
    [quizResults],
  );

  const preQuiz = useMemo(
    () => allQuizzes.find((q) => q.id === selectedPreId) ?? null,
    [allQuizzes, selectedPreId],
  );

  const prePostSummary = useMemo(() => {
    if (!isPostTest || !preQuiz) return null;
    const preRes = allResults.filter((r) => r.testTitle === preQuiz.name);
    return computePrePostGain(preQuiz.name, quiz.name, preRes, quizResults);
  }, [isPostTest, preQuiz, allResults, quiz.name, quizResults]);

  const proficiencyBuckets = useMemo(
    () => computeProficiencyDistribution(quizResults),
    [quizResults],
  );

  const kr20 = useMemo(
    () => computeKR20Reliability(quizResults, quiz.questionCount, quiz.answerKey),
    [quizResults, quiz.questionCount, quiz.answerKey],
  );

  const pairedStats = useMemo(
    () => computePairedResearchStats(prePostSummary),
    [prePostSummary],
  );

  const handleDownloadResearchDocx = () => {
    const blob = buildResearchChapter4DocxBlob({
      quizName: quiz.name,
      sectionName,
      schoolName,
      teacherName,
      mps,
      studentCount: quizResults.length,
      kr20,
      proficiency: proficiencyBuckets,
      pairedStats,
      preQuizName: preQuiz?.name,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = quiz.name.replace(/[^a-zA-Z0-9._-]+/g, '_');
    a.download = `${safeName}_KEYPOP_Research_Chapter4.docx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleDownloadRemediationPlan = () => {
    const assessmentLabel = ASSESSMENT_TYPE_LABELS[quiz.assessmentType ?? 'quiz'];
    const blob = buildRemediationPlanDocxBlob({
      quizName: quiz.name,
      assessmentLabel,
      sectionName,
      schoolName,
      teacherName,
      mps,
      studentCount: quizResults.length,
      heatmapRows,
      atRiskLearners,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = quiz.name.replace(/[^a-zA-Z0-9._-]+/g, '_');
    a.download = `${safeName}_KEYPOP_Remediation_Plan.docx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
      {/* ── MOBILE + WEBSITE: Pre-Test vs Post-Test Yield Gain Summary (Post-Test ONLY) ── */}
      {isPostTest && (
        <div className="card" style={{ padding: '1rem', borderColor: '#bbf7d0' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.6rem',
              marginBottom: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <TrendingUp size={18} style={{ color: '#15803d' }} />
              <h2 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800 }}>
                Pre-Test vs. Post-Test Yield Gain
              </h2>
            </div>
            <select
              className="input"
              style={{ maxWidth: 280, fontSize: '0.84rem' }}
              value={selectedPreId}
              onChange={(e) => setSelectedPreId(e.target.value)}
              aria-label="Compare against Pre-Test"
            >
              <option value="">
                {baselineChoices.length > 0 ? '— Select Pre-Test —' : '— No Pre-Test Created Yet —'}
              </option>
              {baselineChoices.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({ASSESSMENT_TYPE_LABELS[b.assessmentType ?? 'pre_test']})
                </option>
              ))}
            </select>
          </div>

          {prePostSummary && prePostSummary.matchedCount > 0 ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                gap: '0.6rem',
              }}
            >
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '0.65rem 0.8rem' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>PRE-TEST MPS</div>
                <div style={{ fontSize: '1.28rem', fontWeight: 800, color: '#1e293b' }}>
                  {prePostSummary.preMps.toFixed(2)}%
                </div>
              </div>
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: '0.65rem 0.8rem' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#15803d' }}>POST-TEST MPS</div>
                <div style={{ fontSize: '1.28rem', fontWeight: 800, color: '#14532d' }}>
                  {prePostSummary.postMps.toFixed(2)}%
                </div>
              </div>
              <div
                style={{
                  background: prePostSummary.netMpsGain >= 0 ? '#ecfdf5' : '#fef2f2',
                  border: `1px solid ${prePostSummary.netMpsGain >= 0 ? '#6ee7b7' : '#fecaca'}`,
                  borderRadius: 10,
                  padding: '0.65rem 0.8rem',
                }}
              >
                <div
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    color: prePostSummary.netMpsGain >= 0 ? '#047857' : '#b91c1c',
                  }}
                >
                  NET YIELD GAIN
                </div>
                <div
                  style={{
                    fontSize: '1.28rem',
                    fontWeight: 900,
                    color: prePostSummary.netMpsGain >= 0 ? '#065f46' : '#991b1b',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  <ArrowUpRight size={16} />
                  <span>
                    {prePostSummary.netMpsGain >= 0 ? '+' : ''}
                    {prePostSummary.netMpsGain.toFixed(2)}%
                  </span>
                </div>
              </div>
              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 10, padding: '0.65rem 0.8rem' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#1d4ed8' }}>IMPROVED LEARNERS</div>
                <div style={{ fontSize: '1.28rem', fontWeight: 800, color: '#1e3a8a' }}>
                  {prePostSummary.improvedCount} / {prePostSummary.matchedCount}
                </div>
              </div>
            </div>
          ) : prePostSummary && prePostSummary.matchedCount === 0 ? (
            <p style={{ margin: 0, fontSize: '0.84rem', color: '#b45309', fontWeight: 600 }}>
              No matching students found between <strong>{prePostSummary.preQuizName}</strong> and{' '}
              <strong>{prePostSummary.postQuizName}</strong> yet.
            </p>
          ) : (
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              {baselineChoices.length > 0
                ? 'Select a Pre-Test above to compare student growth and MPS yield gain.'
                : 'Create a Pre-Test quiz first (administered at the start of the term) to compare Pre-Test vs. Post-Test yield gain.'}
            </p>
          )}
        </div>
      )}

      {/* ── MOBILE + WEBSITE: DepEd K-12 Proficiency Distribution & KR-20 Reliability ── */}
      {quizResults.length > 0 && (
        <div className="card" style={{ padding: '1rem' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.5rem',
              marginBottom: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <BarChart3 size={18} style={{ color: '#1d4ed8' }} />
              <h2 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800 }}>
                DepEd Proficiency Distribution
              </h2>
            </div>
            <span className="badge badge-blue">
              KR-20 Reliability: {kr20.kr20 !== null ? kr20.kr20.toFixed(3) : '—'}
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {proficiencyBuckets.map((b) => (
              <div key={b.label} style={{ display: 'grid', gridTemplateColumns: 'minmax(140px, 190px) 1fr 78px', alignItems: 'center', gap: '0.55rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1e293b' }}>
                  {b.label} <span style={{ color: '#64748b', fontWeight: 500 }}>({b.range})</span>
                </div>
                <div style={{ height: 12, borderRadius: 999, background: '#f1f5f9', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${Math.max(b.count > 0 ? 4 : 0, b.percent)}%`,
                      height: '100%',
                      background: b.color,
                      borderRadius: 999,
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>
                <div className="mono-num" style={{ fontSize: '0.78rem', fontWeight: 700, textAlign: 'right', color: b.color }}>
                  {b.count} ({b.percent.toFixed(0)}%)
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── MOBILE + WEBSITE: At-Risk / Remediation Watchlist (< 75%) ── */}
      <div className="card" style={{ padding: '1rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <AlertTriangle size={18} style={{ color: atRiskLearners.length > 0 ? '#d97706' : '#15803d' }} />
            <h2 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800 }}>
              Remediation Watchlist (&lt; 75% Mastery)
            </h2>
            <span className={`badge ${atRiskLearners.length > 0 ? 'badge-amber' : 'badge-blue'}`}>
              {atRiskLearners.length} Learner{atRiskLearners.length === 1 ? '' : 's'}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowWatchlist((v) => !v)}
          >
            {showWatchlist ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            <span>{showWatchlist ? 'Hide' : 'Show'}</span>
          </button>
        </div>

        {showWatchlist && (
          <div style={{ marginTop: '0.75rem' }}>
            {atRiskLearners.length === 0 ? (
              <div style={{ fontSize: '0.86rem', color: '#15803d', fontWeight: 600 }}>
                All {quizResults.length} examinee(s) achieved 75% or higher mastery!
              </div>
            ) : (
              <div className="table-wrap">
                <table className="results-table">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Section</th>
                      <th>Score</th>
                      <th>%</th>
                      <th>Items Missed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {atRiskLearners.map((s) => (
                      <tr key={s.id}>
                        <td><strong>{s.fullName}</strong></td>
                        <td>{s.section}</td>
                        <td className="mono-num">{s.score}/{s.total}</td>
                        <td className="mono-num" style={{ color: '#b91c1c', fontWeight: 700 }}>
                          {s.percentage.toFixed(1)}%
                        </td>
                        <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          {s.missedItems.slice(0, 8).map((n) => `Q${n}`).join(', ')}
                          {s.missedItems.length > 8 ? ` (+${s.missedItems.length - 8})` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── WEBSITE ONLY: Deep Yield Profiling & Optimized Pedagogy ── */}
      <div className="web-only-section" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {/* 1. Competency Mastery Heatmap + 1-Click Remediation Plan DOCX */}
        <div className="card" style={{ padding: '1rem' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.6rem',
              marginBottom: '0.8rem',
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Flame size={18} style={{ color: '#dc2626' }} />
                <span>Yield Profiling — Competency Mastery Heatmap &amp; Remediation Plan</span>
              </h2>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Green (≥ 75% Mastered) &bull; Amber (50–74% Moving Towards Mastery) &bull; Red (&lt; 50% Least Mastered)
              </span>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={quizResults.length === 0}
              onClick={handleDownloadRemediationPlan}
            >
              <FileText size={14} />
              <span>Download Remediation Plan (DOCX)</span>
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
              gap: '0.65rem',
            }}
          >
            {heatmapRows.map((row) => {
              const palette =
                row.status === 'Mastered'
                  ? { bg: '#ecfdf5', border: '#86efac', text: '#14532d' }
                  : row.status === 'Moving Towards Mastery'
                    ? { bg: '#fefce8', border: '#fde047', text: '#854d0e' }
                    : { bg: '#fef2f2', border: '#fca5a5', text: '#991b1b' };
              return (
                <div
                  key={row.competency}
                  style={{
                    background: palette.bg,
                    border: `1px solid ${palette.border}`,
                    borderRadius: 12,
                    padding: '0.75rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: '0.74rem', fontWeight: 800, color: palette.text, textTransform: 'uppercase' }}>
                      {row.status}
                    </span>
                    <strong style={{ fontSize: '1.05rem', color: palette.text }}>
                      {row.avgMasteryPercent.toFixed(1)}%
                    </strong>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#0f172a', marginTop: 4 }}>
                    {row.competency}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: '#475569', marginTop: 4 }}>
                    Items: {row.itemNumbers.map((n) => `Q${n}`).join(', ')}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: '#334155', marginTop: 4 }}>
                    {row.topDistractorSummary}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 2. Item-Level Distractor Pattern Analyzer */}
        <div className="card" style={{ padding: '1rem' }}>
          <div style={{ marginBottom: '0.75rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
              Item-Level Distractor Pattern Analysis ({sectionName})
            </h2>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Shows exact option breakdown (A–{quiz.includeOptionE ? 'E' : 'D'}), top wrong distractor, and root-cause remediation hint.
            </span>
          </div>
          <div className="table-wrap">
            <table className="results-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Key</th>
                  <th>Mastery %</th>
                  {(quiz.includeOptionE ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D']).map((opt) => (
                    <th key={opt}>{opt}</th>
                  ))}
                  <th>Blank / Multi</th>
                  <th>Root-Cause &amp; Remediation Hint</th>
                </tr>
              </thead>
              <tbody>
                {distractorRows.map((row) => (
                  <tr key={`dist-${row.question}`}>
                    <td><strong>Q{row.question}</strong></td>
                    <td><span className="badge badge-blue">{row.correctOption}</span></td>
                    <td
                      className="mono-num"
                      style={{
                        fontWeight: 700,
                        color:
                          row.masteryPercent >= 75
                            ? '#15803d'
                            : row.masteryPercent >= 50
                              ? '#b45309'
                              : '#b91c1c',
                      }}
                    >
                      {row.masteryPercent.toFixed(1)}%
                    </td>
                    {row.choices.map((c) => (
                      <td
                        key={c.option}
                        className="mono-num"
                        style={{
                          background: c.isCorrect
                            ? '#dcfce7'
                            : c.isTopWrong && c.percent >= 25
                              ? '#fee2e2'
                              : undefined,
                          fontWeight: c.isCorrect || c.isTopWrong ? 700 : 400,
                          color: c.isCorrect ? '#14532d' : c.isTopWrong && c.percent >= 25 ? '#991b1b' : undefined,
                        }}
                      >
                        {c.count} ({c.percent.toFixed(0)}%)
                      </td>
                    ))}
                    <td className="mono-num">{row.blankOrMultiCount}</td>
                    <td style={{ fontSize: '0.8rem', minWidth: 220, whiteSpace: 'normal' }}>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{row.rootCauseHint}</div>
                      {row.masteryPercent < 75 && (
                        <div style={{ color: '#475569', marginTop: 2 }}>{row.remediationStrategy}</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 3. Pre-Test vs Post-Test Student-by-Student Gain Table (Website Only) */}
        {prePostSummary && prePostSummary.rows.length > 0 && (
          <div className="card" style={{ padding: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '0.75rem' }}>
              <Users size={18} style={{ color: '#1d4ed8' }} />
              <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
                Student Yield Gain Breakdown: {prePostSummary.preQuizName} &rarr; {prePostSummary.postQuizName}
              </h2>
            </div>
            <div className="table-wrap">
              <table className="results-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Section</th>
                    <th>Pre-Test</th>
                    <th>Post-Test</th>
                    <th>Yield Gain</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {prePostSummary.rows.map((r) => (
                    <tr key={r.studentKey}>
                      <td><strong>{r.fullName}</strong></td>
                      <td>{r.section}</td>
                      <td className="mono-num">{r.preScore}/{r.preTotal} ({r.prePercent.toFixed(1)}%)</td>
                      <td className="mono-num">{r.postScore}/{r.postTotal} ({r.postPercent.toFixed(1)}%)</td>
                      <td
                        className="mono-num"
                        style={{
                          fontWeight: 800,
                          color: r.percentGain >= 0 ? '#15803d' : '#b91c1c',
                        }}
                      >
                        {r.percentGain >= 0 ? '+' : ''}
                        {r.percentGain.toFixed(1)}%
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            r.status === 'Mastered (≥75%)'
                              ? 'badge-blue'
                              : r.status === 'Improved'
                                ? 'badge-neutral'
                                : 'badge-amber'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {/* 4. Division Research Statistical Suite (Website Only) */}
        {quizResults.length > 0 && (
          <div className="card" style={{ padding: '1rem', borderColor: '#bfdbfe', background: 'linear-gradient(180deg, #f8fafc 0%, #ffffff 100%)' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.6rem',
                marginBottom: '0.8rem',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Award size={18} style={{ color: '#1d4ed8' }} />
                  <span>Division Research Statistical Suite (KR-20, Paired t-test, Cohen&apos;s d &amp; Hake&apos;s g)</span>
                </h2>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Publication-grade reliability &amp; pre/post significance metrics ready for DepEd BERF / Action Research Chapter IV.
                </span>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleDownloadResearchDocx}
              >
                <FileText size={14} />
                <span>Download Research Chapter IV Stats (DOCX)</span>
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                gap: '0.65rem',
                marginBottom: pairedStats ? '0.85rem' : 0,
              }}
            >
              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 10, padding: '0.7rem 0.85rem' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#1d4ed8' }}>TEST RELIABILITY (KR-20)</div>
                <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#1e3a8a' }}>
                  {kr20.kr20 !== null ? kr20.kr20.toFixed(3) : '—'}
                </div>
                <div style={{ fontSize: '0.74rem', color: '#475569' }}>{kr20.interpretation}</div>
              </div>

              {pairedStats ? (
                <>
                  <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 10, padding: '0.7rem 0.85rem' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#047857' }}>HAKE&apos;S NORMALIZED GAIN (g)</div>
                    <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#065f46' }}>
                      {pairedStats.hakesGain.toFixed(3)}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#475569' }}>{pairedStats.hakesLabel}</div>
                  </div>
                  <div style={{ background: '#faf5ff', border: '1px solid #e9d5ff', borderRadius: 10, padding: '0.7rem 0.85rem' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#7e22ce' }}>PAIRED SAMPLES t-TEST</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#581c87' }}>
                      t({pairedStats.df}) = {pairedStats.tStat.toFixed(2)}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: pairedStats.isSignificant ? '#15803d' : '#64748b', fontWeight: 700 }}>
                      {pairedStats.pLabel} ({pairedStats.isSignificant ? 'Significant' : 'Not Sig.'})
                    </div>
                  </div>
                  <div style={{ background: '#fefce8', border: '1px solid #fde047', borderRadius: 10, padding: '0.7rem 0.85rem' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#a16207' }}>COHEN&apos;S d EFFECT SIZE</div>
                    <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#854d0e' }}>
                      {pairedStats.cohensD.toFixed(3)}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#475569' }}>{pairedStats.effectLabel}</div>
                  </div>
                </>
              ) : isPostTest ? (
                <div style={{ background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: 10, padding: '0.7rem 0.85rem', gridColumn: 'span 2' }}>
                  <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#475569' }}>
                    Paired t-test, Cohen&apos;s d &amp; Hake&apos;s Gain
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 2 }}>
                    Select a Pre-Test above with at least 2 matched learners to compute inferential statistics automatically.
                  </div>
                </div>
              ) : null}
            </div>

            {pairedStats && (
              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 10,
                  padding: '0.75rem 0.9rem',
                  fontSize: '0.84rem',
                  color: '#0f172a',
                  lineHeight: 1.5,
                }}
              >
                <strong style={{ color: '#14532d' }}>APA-Style Chapter IV Narrative:</strong>{' '}
                {pairedStats.apaSummary}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
