import {
  ArrowLeft,
  BarChart2,
  BookOpen,
  Calendar,
  Camera,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Info,
  Layers,
  Link2,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { AnswerKey, Quiz, SavedScanResult, StudentRecord } from '../types';
import { buildSectionScoresDocxBlob } from '../utils/docxExport';
import { exportZipGradeCsv } from '../utils/zipgradeExport';
import { computeGroupMpsLms } from '../utils/mpsLmsReport';
import { AnswerKeyEditor } from './AnswerKeyEditor';
import { DocxReportModal } from './DocxReportModal';
import { EcrSyncModal } from './EcrSyncModal';
import { FullScreenScanner } from './FullScreenScanner';
import { QuizStatisticsCard } from './QuizStatisticsCard';
import { ResultsTable } from './ResultsTable';
import { ScanAndGrade } from './ScanAndGrade';
import { StudentOnlineLinksModal } from './StudentOnlineLinksModal';
import { SubjectGradeSummaryCard } from './SubjectGradeSummaryCard';
import { YieldAnalysisPanel } from './YieldAnalysisPanel';

type QuizView = 'menu' | 'edit-key' | 'scan' | 'review' | 'analysis' | 'upload-scan';

interface QuizMenuProps {
  quiz: Quiz;
  allQuizzes?: Quiz[];
  allResults?: SavedScanResult[];
  teacherId?: string;
  isAdmin?: boolean;
  defaultDepartment?: string;
  defaultGradeLevel?: string;
  defaultTeacherName?: string;
  defaultSchoolName?: string;
  results: SavedScanResult[];
  students: StudentRecord[];
  onBack: () => void;
  onUpdateAnswerKey: (quizId: string, key: AnswerKey) => void;
  onUpdateIncludeOptionE: (quizId: string, includeE: boolean) => void;
  onUpdateQuiz?: (quizId: string, patch: Partial<Quiz>) => void;
  onSaveResult: (result: SavedScanResult) => void;
  onReplaceResult?: (oldId: string, newResult: SavedScanResult) => void;
  onUpsertStudent?: (student: StudentRecord) => void;
  isOnline?: boolean;
  pendingCount?: number;
  isSyncing?: boolean;
  onDeleteResult: (id: string) => void;
  onClearResults: (quizId: string) => void;
  onDeleteQuiz: (quizId: string) => void;
  onLoadSampleRoster: () => void;
  onOpenDownloadsHub?: (section?: string) => void;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function getQuizClasses(quiz: Quiz, results: SavedScanResult[]): string[] {
  const quizResults = results.filter((r) => r.testTitle === quiz.name);
  const sections = new Set<string>(quiz.assignedClasses ?? []);
  for (const r of quizResults) {
    if (r.quizClass || r.section) sections.add(r.quizClass || r.section);
  }
  return Array.from(sections).sort();
}

export function QuizMenu({
  quiz,
  allQuizzes = [],
  allResults = [],
  teacherId,
  isAdmin = false,
  defaultDepartment,
  defaultGradeLevel,
  defaultTeacherName,
  defaultSchoolName,
  results,
  students,
  onBack,
  onUpdateAnswerKey,
  onUpdateIncludeOptionE,
  onUpdateQuiz,
  onSaveResult,
  onReplaceResult,
  onUpsertStudent,
  isOnline = true,
  pendingCount = 0,
  isSyncing = false,
  onDeleteResult,
  onClearResults,
  onDeleteQuiz,
  onLoadSampleRoster,
  onOpenDownloadsHub,
}: QuizMenuProps) {
  const [view, setView] = useState<QuizView>('menu');
  const [detailTab, setDetailTab] = useState<'details' | 'statistics'>('details');
  const [sectionFilter, setSectionFilter] = useState<string>('ALL');
  const [fsOpen, setFsOpen] = useState(false);
  const [studentLinksOpen, setStudentLinksOpen] = useState(false);
  const [ecrModalOpen, setEcrModalOpen] = useState(false);
  const [docxModalOpen, setDocxModalOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDeleteResult, setConfirmDeleteResult] = useState<SavedScanResult | null>(null);

  const quizResults = results.filter((r) => r.testTitle === quiz.name);
  const classes = getQuizClasses(quiz, results);
  const allRosterSections = Array.from(
    new Set([
      ...students.map((s) => (s.quizClass || s.section || '').trim()).filter(Boolean),
      ...(quiz.assignedClasses ?? []),
    ]),
  ).sort();
  const assignedClasses = quiz.assignedClasses ?? [];
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignSearch, setAssignSearch] = useState('');

  const handleDownloadScoresDocx = (targetSection?: string) => {
    const sec = targetSection ?? (sectionFilter !== 'ALL' ? sectionFilter : 'All Sections');
    const secStudents =
      sec === 'All Sections'
        ? students
        : students.filter((s) => (s.quizClass || s.section || '').trim() === sec);
    const secResults =
      sec === 'All Sections'
        ? quizResults
        : quizResults.filter((r) => (r.quizClass || r.section || '').trim() === sec);

    const resultById = new Map<string, SavedScanResult>();
    const resultByName = new Map<string, SavedScanResult>();
    for (const r of secResults) {
      if (r.scanmoId) resultById.set(r.scanmoId, r);
      if (r.fullName) resultByName.set(r.fullName.trim().toLowerCase(), r);
    }
    const usedIds = new Set<string>();
    const rows = secStudents.map((s) => {
      const m =
        (s.scanmoId ? resultById.get(s.scanmoId) : undefined) ??
        resultByName.get(s.fullName.trim().toLowerCase());
      if (m) usedIds.add(m.id);
      return {
        scanmoId: s.scanmoId,
        lrn: s.lrn || '—',
        fullName: s.fullName,
        score: m ? m.score : null,
        total: m ? m.total : quiz.questionCount,
        percentage: m ? m.percentage : null,
        status: m ? m.status : 'Not Scanned',
      };
    });
    for (const r of secResults) {
      if (usedIds.has(r.id)) continue;
      rows.push({
        scanmoId: r.scanmoId || '—',
        lrn: r.lrn || '—',
        fullName: r.fullName || `ID ${r.scanmoId}`,
        score: r.score,
        total: r.total || quiz.questionCount,
        percentage: r.percentage,
        status: r.status,
      });
    }

    const blob = buildSectionScoresDocxBlob({
      quizTitle: quiz.name,
      sectionName: sec,
      gradeLevel: quiz.gradeLevel || defaultGradeLevel,
      subject: quiz.subject || defaultDepartment,
      teacherName: defaultTeacherName,
      schoolName: defaultSchoolName,
      totalItems: quiz.questionCount,
      rows,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${quiz.name.replace(/[^a-zA-Z0-9._-]+/g, '_')}_${sec.replace(/[^a-zA-Z0-9._-]+/g, '_')}_Scores_A4.docx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleToggleAssignedSection = (sec: string) => {
    if (!onUpdateQuiz) return;
    const next = assignedClasses.includes(sec)
      ? assignedClasses.filter((s) => s !== sec)
      : [...assignedClasses, sec];
    onUpdateQuiz(quiz.id, { assignedClasses: next.length > 0 ? next : undefined });
  };
  const filteredResults = (
    sectionFilter === 'ALL'
      ? quizResults
      : quizResults.filter((r) => (r.quizClass || r.section) === sectionFilter)
  )
    .slice()
    .sort((a, b) =>
      (a.fullName || `${a.firstName} ${a.lastName}` || '').localeCompare(
        b.fullName || `${b.firstName} ${b.lastName}` || '',
        undefined,
        { sensitivity: 'base' },
      ),
    );
  const keyReadyCount = Object.values(quiz.answerKey).filter(Boolean).length;

  // Desktop summary statistics
  const scores = filteredResults.map((r) => r.score);
  const pcts = filteredResults.map((r) => r.percentage);
  const minScore = scores.length ? Math.min(...scores) : 0;
  const maxScore = scores.length ? Math.max(...scores) : 0;
  const avgScore = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  const avgPct = pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : 0;
  const sortedScores = [...scores].sort((a, b) => a - b);
  const mid = Math.floor(sortedScores.length / 2);
  const medianScore =
    sortedScores.length === 0
      ? 0
      : sortedScores.length % 2 === 1
        ? sortedScores[mid]
        : (sortedScores[mid - 1] + sortedScores[mid]) / 2;
  const variance =
    scores.length > 0
      ? scores.reduce((sum, s) => sum + Math.pow(s - avgScore, 2), 0) / scores.length
      : 0;
  const stdDev = Math.sqrt(variance);

  // Score distribution buckets (0-20, 21-40, 41-60, 61-80, 81-100) — gap-free
  const distBuckets = [
    { label: '0–20%', count: 0 },
    { label: '21–40%', count: 0 },
    { label: '41–60%', count: 0 },
    { label: '61–80%', count: 0 },
    { label: '81–100%', count: 0 },
  ];
  for (const p of pcts) {
    if (p <= 20) distBuckets[0].count += 1;
    else if (p <= 40) distBuckets[1].count += 1;
    else if (p <= 60) distBuckets[2].count += 1;
    else if (p <= 80) distBuckets[3].count += 1;
    else distBuckets[4].count += 1;
  }
  const maxBucketCount = Math.max(1, ...distBuckets.map((b) => b.count));

  const handleExportQuizCsv = () => {
    exportZipGradeCsv('full', filteredResults, quiz.name, quiz.questionCount, quiz.answerKey, quiz.createdAt);
  };

  /* ─── Full-screen camera scanner overlay ─────────────────────────── */
  if (fsOpen) {
    return (
      <FullScreenScanner
        questionCount={quiz.questionCount}
        includeOptionE={Boolean(quiz.includeOptionE)}
        sections={quiz.sections}
        answerKey={quiz.answerKey}
        testTitle={quiz.name}
        students={students}
        existingResults={results}
        isOnline={isOnline}
        pendingCount={pendingCount}
        isSyncing={isSyncing}
        onSaveResult={(r) => {
          onSaveResult({ ...r, testTitle: quiz.name });
        }}
        onReplaceResult={(oldId, newR) => {
          if (onReplaceResult) {
            onReplaceResult(oldId, { ...newR, testTitle: quiz.name });
          } else {
            onSaveResult({ ...newR, testTitle: quiz.name });
          }
        }}
        onUpsertStudent={onUpsertStudent}
        onExit={() => setFsOpen(false)}
      />
    );
  }

  /* ─── Edit Key sub-view ───────────────────────────────────────────── */
  if (view === 'edit-key') {
    return (
      <section>
        <div className="section-header no-print">
          <button type="button" className="btn btn-secondary" onClick={() => setView('menu')}>
            <ArrowLeft size={16} />
            <span>Back to Quiz</span>
          </button>
          <h1 className="section-title" style={{ flex: 1, textAlign: 'center' }}>
            Edit Key — {quiz.name}
          </h1>
        </div>
        <AnswerKeyEditor
          questionCount={quiz.questionCount}
          onChangeQuestionCount={() => {}}
          answerKey={quiz.answerKey}
          onChange={(next) => onUpdateAnswerKey(quiz.id, next)}
          hideQuestionCountSelector
          includeOptionE={Boolean(quiz.includeOptionE)}
          onChangeIncludeOptionE={(includeE) => onUpdateIncludeOptionE(quiz.id, includeE)}
          sections={quiz.sections}
        />
    </section>
    );
  }

  /* ─── Upload/Photo scan sub-view ─────────────────────────────────── */
  if (view === 'upload-scan') {
    return (
      <section>
        <div className="section-header no-print">
          <button type="button" className="btn btn-secondary" onClick={() => setView('menu')}>
            <ArrowLeft size={16} />
            <span>Back to Quiz</span>
          </button>
          <h1 className="section-title" style={{ flex: 1, textAlign: 'center' }}>
            Upload Scan — {quiz.name}
          </h1>
        </div>
        <ScanAndGrade
          questionCount={quiz.questionCount}
          includeOptionE={Boolean(quiz.includeOptionE)}
          sections={quiz.sections}
          onChangeIncludeOptionE={(includeE) => onUpdateIncludeOptionE(quiz.id, includeE)}
          onChangeQuestionCount={() => {}}
          answerKey={quiz.answerKey}
          onChangeAnswerKey={(next) => onUpdateAnswerKey(quiz.id, next)}
          testTitle={quiz.name}
          students={students}
          onLoadSampleRoster={onLoadSampleRoster}
          onSaveResult={(r) => onSaveResult({ ...r, testTitle: quiz.name })}
          onGoToResults={() => setView('review')}
        />
    </section>
    );
  }

  /* ─── Review Papers sub-view ─────────────────────────────────────── */
  if (view === 'review') {
    return (
      <section>
        <div className="section-header no-print" style={{ marginBottom: '0.75rem' }}>
          <button type="button" className="btn btn-secondary" onClick={() => setView('menu')}>
            <ArrowLeft size={16} />
            <span>Back to Quiz</span>
          </button>
          <h1 className="section-title" style={{ flex: 1, textAlign: 'center' }}>
            Review Papers — {quiz.name}
          </h1>
        </div>
        <ResultsTable
          results={quizResults}
          students={students}
          questionCount={quiz.questionCount}
          quizName={quiz.name}
          answerKey={quiz.answerKey}
          onDeleteResult={onDeleteResult}
          onClearAll={() => onClearResults(quiz.id)}
          onGoToScanner={() => setFsOpen(true)}
          onUpdateResult={
            onReplaceResult
              ? (updated) => onReplaceResult(updated.id, updated)
              : undefined
          }
        />
    </section>
    );
  }

  /* ─── Item Analysis sub-view ─────────────────────────────────────── */
  if (view === 'analysis') {
    const iaReport = computeGroupMpsLms(
      sectionFilter === 'ALL' ? 'All Sections' : sectionFilter,
      filteredResults,
      quiz.questionCount,
      quiz.answerKey,
      quiz.itemCompetencies,
    );
    return (
      <section>
        <div className="section-header no-print" style={{ marginBottom: '0.75rem' }}>
          <button type="button" className="btn btn-secondary" onClick={() => setView('menu')}>
            <ArrowLeft size={16} />
            <span>Back to Quiz</span>
          </button>
          <h1 className="section-title" style={{ flex: 1, textAlign: 'center' }}>
            Item Analysis — {quiz.name}
          </h1>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={filteredResults.length === 0}
            onClick={() => setDocxModalOpen(true)}
          >
            <FileText size={14} />
            <span>Download A4 DOCX</span>
          </button>
        </div>

        <div className="card" style={{ marginBottom: '1rem', padding: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
                DepEd Item Analysis ({iaReport.sectionName})
              </h2>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                N = {iaReport.studentCount} &bull; MPS = <strong>{iaReport.mps.toFixed(2)}%</strong> ({iaReport.mpsDescriptive}) &bull; Upper/Lower 27% Group = {iaReport.items[0]?.groupSize27 ?? 0}
              </span>
            </div>
          </div>

          <div className="table-wrap">
            <table className="results-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Key</th>
                  <th>Upper (27%)</th>
                  <th>Lower (27%)</th>
                  <th>Difficulty Index</th>
                  <th>Discrim. Index</th>
                  <th>Evaluation / Recommendation</th>
                </tr>
              </thead>
              <tbody>
                {iaReport.items.map((it) => {
                  const recStyle =
                    it.recommendation === 'Accept the Item'
                      ? { background: '#dcfce7', color: '#15803d', fontWeight: 700 }
                      : it.recommendation === 'Revise the Item'
                        ? { background: '#fef3c7', color: '#92400e', fontWeight: 700 }
                        : { background: '#fee2e2', color: '#b91c1c', fontWeight: 700 };
                  return (
                    <tr key={it.question}>
                      <td><strong>{it.question}</strong></td>
                      <td><strong>{it.correctOption}</strong></td>
                      <td className="mono-num">{it.upperCorrect}</td>
                      <td className="mono-num">{it.lowerCorrect}</td>
                      <td className="mono-num">
                        {it.difficultyIndex.toFixed(2)} ({it.difficultyInterpretation})
                      </td>
                      <td className="mono-num">
                        {it.discriminationIndex.toFixed(2)} ({it.discriminationInterpretation})
                      </td>
                      <td style={recStyle}>{it.recommendation}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <QuizStatisticsCard
          results={quizResults}
          questionCount={quiz.questionCount}
          quizName={quiz.name}
          answerKey={quiz.answerKey}
          quizCreated={quiz.createdAt}
        />

        <YieldAnalysisPanel
          quiz={quiz}
          quizResults={filteredResults}
          sectionName={iaReport.sectionName}
          mps={iaReport.mps}
          allQuizzes={allQuizzes}
          allResults={allResults}
          schoolName={defaultSchoolName}
          teacherName={defaultTeacherName}
        />

        <div style={{ marginTop: '1rem' }}>
          <SubjectGradeSummaryCard
            isAdmin={isAdmin}
            defaultSubject={quiz.subject || quiz.department || defaultDepartment}
            schoolName={defaultSchoolName}
            defaultTeacherName={defaultTeacherName}
            defaultGradeLevel={quiz.gradeLevel || defaultGradeLevel}
            localQuizzes={[quiz]}
            localResults={results}
            localStudents={students}
          />
        </div>

        {docxModalOpen && (
          <DocxReportModal
            quiz={quiz}
            quizName={quiz.name}
            subject={quiz.subject || quiz.department || defaultDepartment}
            gradeLevel={quiz.gradeLevel || defaultGradeLevel}
            defaultDepartment={defaultDepartment}
            defaultTeacherName={defaultTeacherName}
            defaultSchoolName={defaultSchoolName}
            questionCount={quiz.questionCount}
            answerKey={quiz.answerKey}
            results={quizResults}
            initialSection={sectionFilter}
            teacherId={teacherId}
            onSaveQuizCurriculum={onUpdateQuiz}
            onClose={() => setDocxModalOpen(false)}
          />
        )}
    </section>
    );
  }

  /* ─── Main Quiz Menu ─────────────────────────────────────────────── */
  return (
    <>
      {/* ── DESKTOP ZIPGRADE-STYLE QUIZ DETAIL DASHBOARD (>= 769px) ── */}
      <section className="web-quiz-detail-dashboard">
        <div className="web-quiz-detail-header">
          <div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onBack} style={{ marginBottom: '0.6rem' }}>
              <ArrowLeft size={15} />
              <span>All Quizzes</span>
            </button>
            <h1 className="web-quiz-detail-title">
              Quiz: <strong>{quiz.name}</strong>
            </h1>
            <div className="web-quiz-detail-sub">
              <span>
                Class:{' '}
                <strong>
                  {[quiz.department, quiz.gradeLevel].filter(Boolean).join(' • ') || 'All Classes'}
                  {classes.length > 0 ? ` — ${classes.join(', ')}` : ''}
                </strong>
              </span>
            </div>

            {classes.length > 0 && (
              <div className="web-filter-links">
                <button
                  type="button"
                  className={`web-filter-link ${sectionFilter === 'ALL' ? 'active' : ''}`}
                  onClick={() => setSectionFilter('ALL')}
                >
                  All Sections ({quizResults.length})
                </button>
                {classes.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    className={`web-filter-link ${sectionFilter === sec ? 'active' : ''}`}
                    onClick={() => setSectionFilter(sec)}
                  >
                    Filter for {sec}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="web-quiz-detail-grid">
          {/* Left Column: Details, Key, Statistics, Item Analysis */}
          <div className="web-quiz-detail-col">
            <div className="card">
              <div className="web-panel-head">
                <h2>QUIZ DETAILS</h2>
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                  {onUpdateQuiz && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        setAssignSearch('');
                        setAssignModalOpen(true);
                      }}
                      title="Assign sections or students to this exam"
                    >
                      <Users size={13} />
                      <span>Assign Students</span>
                    </button>
                  )}
                  {teacherId && (
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={() => setStudentLinksOpen(true)}
                      title="Pick a student & copy their personalized online answer sheet link"
                    >
                      <Link2 size={13} />
                      <span>Student Links</span>
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setView('edit-key')}>
                    <Edit3 size={13} />
                    <span>Edit Key</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-sm"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 size={13} />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
              <table className="web-kv-table">
                <tbody>
                  <tr>
                    <td>Name</td>
                    <td><strong>{quiz.name}</strong></td>
                  </tr>
                  <tr>
                    <td>Answer Sheet</td>
                    <td>{quiz.questionCount} Questions{quiz.includeOptionE ? ' (A–E)' : ' (A–D)'}</td>
                  </tr>
                  <tr>
                    <td>Date</td>
                    <td>{formatDate(quiz.createdAt)}</td>
                  </tr>
                  <tr>
                    <td>Department / Grade</td>
                    <td>{[quiz.department, quiz.gradeLevel].filter(Boolean).join(' • ') || '—'}</td>
                  </tr>
                  <tr>
                    <td>Assigned Sections</td>
                    <td>
                      {allRosterSections.length === 0 ? (
                        <span style={{ color: 'var(--text-muted)' }}>All Sections (no classes uploaded yet)</span>
                      ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                          <button
                            type="button"
                            className={`btn btn-sm ${assignedClasses.length === 0 ? 'btn-primary' : 'btn-secondary'}`}
                            style={{ padding: '0.2rem 0.55rem', fontSize: '0.75rem' }}
                            onClick={() => onUpdateQuiz?.(quiz.id, { assignedClasses: undefined })}
                          >
                            All Sections
                          </button>
                          {allRosterSections.map((sec) => {
                            const active = assignedClasses.includes(sec);
                            return (
                              <button
                                key={sec}
                                type="button"
                                className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                                style={{ padding: '0.2rem 0.55rem', fontSize: '0.75rem' }}
                                onClick={() => handleToggleAssignedSection(sec)}
                              >
                                {sec} {active ? '✓' : ''}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="card">
              <div className="web-panel-head">
                <h2>ANSWER KEY</h2>
                <button type="button" className="btn btn-soft btn-sm" onClick={() => setView('edit-key')}>
                  <Edit3 size={13} />
                  <span>Edit Answer Keys</span>
                </button>
              </div>
              <table className="web-kv-table">
                <tbody>
                  <tr>
                    <td>Items Configured</td>
                    <td>
                      <strong>{keyReadyCount} / {quiz.questionCount}</strong>
                      {keyReadyCount < quiz.questionCount && (
                        <span className="badge badge-amber" style={{ marginLeft: 8 }}>Incomplete</span>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td>Answer Key Labels</td>
                    <td>{quiz.includeOptionE ? 'A B C D E' : 'A B C D'}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="card">
              <div className="web-panel-head">
                <h2>QUIZ STATISTICS</h2>
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setEcrModalOpen(true)}
                    title="Push scores directly to Google Sheets eCR"
                  >
                    <FileSpreadsheet size={13} />
                    <span>Sync to eCR</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    disabled={filteredResults.length === 0}
                    onClick={() => setDocxModalOpen(true)}
                    title="View MPS & Least Mastered Skills and download A4 DOCX"
                  >
                    <FileText size={13} />
                    <span>MPS / LMS (DOCX)</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={filteredResults.length === 0}
                    onClick={handleExportQuizCsv}
                  >
                    <Download size={13} />
                    <span>CSV</span>
                  </button>
                </div>
              </div>
              <table className="web-kv-table">
                <tbody>
                  <tr><td>Number of Papers</td><td><strong>{filteredResults.length}</strong></td></tr>
                  <tr><td>Possible Points</td><td><strong>{quiz.questionCount}</strong></td></tr>
                  <tr><td>Minimum</td><td>{minScore}</td></tr>
                  <tr><td>Maximum</td><td>{maxScore}</td></tr>
                  <tr><td>Average</td><td><strong>{avgScore.toFixed(1)} ({avgPct.toFixed(1)}%)</strong></td></tr>
                  <tr><td>Median</td><td>{medianScore.toFixed(1)}</td></tr>
                  <tr><td>Std. Dev.</td><td>{stdDev.toFixed(2)}</td></tr>
                </tbody>
              </table>
            </div>

            <div className="card">
              <div className="web-panel-head">
                <h2>ITEM ANALYSIS</h2>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setView('analysis')}
                >
                  <BarChart2 size={13} />
                  <span>Full Analysis</span>
                </button>
              </div>
              {filteredResults.length === 0 ? (
                <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-muted)' }}>
                  Scan papers on your phone to generate item analysis.
                </p>
              ) : (
                <div style={{ maxHeight: 340, overflowY: 'auto' }}>
                  <table className="web-data-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Key</th>
                        <th># Correct</th>
                        <th>% Correct</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from({ length: quiz.questionCount }, (_, i) => {
                        const q = i + 1;
                        const keyAns = quiz.answerKey[q] ?? '—';
                        const correctCount = filteredResults.filter((r) => {
                          const ro = r.readouts.find((item) => item.question === q);
                          return ro?.selected && ro.selected === keyAns;
                        }).length;
                        const pct = filteredResults.length
                          ? Math.round((correctCount / filteredResults.length) * 100)
                          : 0;
                        return (
                          <tr key={q}>
                            <td><strong>{q}</strong></td>
                            <td>{keyAns}</td>
                            <td>{correctCount}</td>
                            <td>{pct}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Score Distribution & Graded Papers */}
          <div className="web-quiz-detail-col">
            <div className="card">
              <div className="web-panel-head">
                <h2>SCORE DISTRIBUTION</h2>
                <span className="badge badge-blue">{filteredResults.length} papers</span>
              </div>
              <div className="web-dist-chart">
                {distBuckets.map((b) => {
                  const barPct = Math.round((b.count / maxBucketCount) * 100);
                  return (
                    <div key={b.label} className="web-dist-col">
                      <span className="web-dist-count">{b.count}</span>
                      <div className="web-dist-bar-wrap">
                        <div
                          className="web-dist-bar"
                          style={{ height: `${Math.max(b.count > 0 ? 10 : 2, barPct)}%` }}
                        />
                      </div>
                      <span className="web-dist-label">{b.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="card">
              <div className="web-panel-head">
                <h2>GRADED PAPERS</h2>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() =>
                      onOpenDownloadsHub ? onOpenDownloadsHub(sectionFilter) : handleDownloadScoresDocx()
                    }
                    title="Open Downloads Center for this quiz"
                  >
                    <Download size={13} />
                    <span>Downloads</span>
                  </button>
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => setView('upload-scan')}>
                    <Layers size={13} />
                    <span>Upload Sheet</span>
                  </button>
                  <button type="button" className="btn btn-primary btn-sm mobile-only-section" onClick={() => setFsOpen(true)}>
                    <Camera size={13} />
                    <span>Scan</span>
                  </button>
                </div>
              </div>

              {filteredResults.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                  No graded papers yet. Scan sheets on your mobile phone or upload a photo to grade.
                </div>
              ) : (
                <div style={{ overflowX: 'auto', maxHeight: 540, overflowY: 'auto' }}>
                  <table className="web-data-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Name</th>
                        <th>Section</th>
                        <th>Pts</th>
                        <th>%</th>
                        <th>Time</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredResults.map((r) => (
                        <tr key={r.id}>
                          <td><strong>{r.scanmoId || r.lrn || '—'}</strong></td>
                          <td>{r.fullName || `${r.firstName} ${r.lastName}`.trim() || 'Unknown'}</td>
                          <td>{r.quizClass || r.section || '—'}</td>
                          <td><strong>{r.score}/{r.total}</strong></td>
                          <td>{r.percentage}%</td>
                          <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            {new Date(r.timestamp).toLocaleString()}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-danger-ghost btn-sm"
                              onClick={() => setConfirmDeleteResult(r)}
                              title="Delete result"
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
    </section>

      {/* ── MOBILE QUIZ MENU (<= 768px — PRESERVED) ── */}
      <section className="quiz-menu-shell mobile-quiz-menu-shell">
      {/* Top bar */}
      <div className="quiz-menu-topbar no-print">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>
          <ArrowLeft size={16} />
          <span className="nav-label">Quizzes</span>
        </button>
        <h1 className="quiz-menu-title">Quiz Menu</h1>
        {onUpdateQuiz ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setAssignSearch('');
              setAssignModalOpen(true);
            }}
          >
            <Users size={14} />
            <span>Assign</span>
          </button>
        ) : (
          <div style={{ width: 80 }} />
        )}
      </div>

      {/* Detail / Statistics tabs */}
      <div className="quiz-menu-detail-tabs no-print">
        <button
          type="button"
          className={`quiz-detail-tab ${detailTab === 'details' ? 'active' : ''}`}
          onClick={() => setDetailTab('details')}
        >
          <Info size={15} />
          <span>DETAILS</span>
        </button>
        <button
          type="button"
          className={`quiz-detail-tab ${detailTab === 'statistics' ? 'active' : ''}`}
          onClick={() => setDetailTab('statistics')}
        >
          <BarChart2 size={15} />
          <span>STATISTICS</span>
        </button>
      </div>

      {/* Detail panel */}
      <div className="quiz-menu-info-card">
        {detailTab === 'details' ? (
          <div className="quiz-detail-grid">
            <div className="quiz-detail-row">
              <span className="quiz-detail-label">Name</span>
              <span className="quiz-detail-value quiz-detail-name">{quiz.name}</span>
            </div>
            <div className="quiz-detail-row">
              <span className="quiz-detail-label">Assigned</span>
              <span className="quiz-detail-value">
                {allRosterSections.length === 0 ? (
                  <span>All Sections</span>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${assignedClasses.length === 0 ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ padding: '0.15rem 0.45rem', fontSize: '0.72rem' }}
                      onClick={() => onUpdateQuiz?.(quiz.id, { assignedClasses: undefined })}
                    >
                      All
                    </button>
                    {allRosterSections.map((sec) => {
                      const active = assignedClasses.includes(sec);
                      return (
                        <button
                          key={sec}
                          type="button"
                          className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                          style={{ padding: '0.15rem 0.45rem', fontSize: '0.72rem' }}
                          onClick={() => handleToggleAssignedSection(sec)}
                        >
                          {sec} {active ? '✓' : ''}
                        </button>
                      );
                    })}
                  </div>
                )}
              </span>
            </div>
            <div className="quiz-detail-row">
              <span className="quiz-detail-label">Classes</span>
              <span className="quiz-detail-value">
                {classes.length > 0 ? classes.join(', ') : <em style={{ opacity: 0.5 }}>None yet</em>}
              </span>
            </div>
            <div className="quiz-detail-row">
              <span className="quiz-detail-label">Date</span>
              <span className="quiz-detail-value">
                <Calendar size={13} style={{ marginRight: 4 }} />
                {formatDate(quiz.createdAt)}
              </span>
            </div>
            <div className="quiz-detail-row">
              <span className="quiz-detail-label">Papers</span>
              <span className="quiz-detail-value">{quizResults.length}</span>
            </div>
            <div className="quiz-detail-row">
              <span className="quiz-detail-label">Questions</span>
              <span className="quiz-detail-value">{quiz.questionCount}</span>
            </div>
            <div className="quiz-detail-row">
              <span className="quiz-detail-label">Answer Key</span>
              <span className="quiz-detail-value">
                {keyReadyCount}/{quiz.questionCount} set
                {keyReadyCount < quiz.questionCount && (
                  <span className="badge badge-amber" style={{ marginLeft: 6 }}>Incomplete</span>
                )}
              </span>
            </div>
          </div>
        ) : (
          <div style={{ padding: '0.5rem 0' }}>
            {quizResults.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '1.5rem', opacity: 0.5, fontSize: '0.9rem' }}>
                No papers scanned yet.
              </div>
            ) : (
              <QuizStatisticsCard
                results={quizResults}
                questionCount={quiz.questionCount}
                quizName={quiz.name}
                answerKey={quiz.answerKey}
                quizCreated={quiz.createdAt}
                compact
              />
            )}
          </div>
        )}
      </div>

      {/* Action buttons — ZipGrade style */}
      <div className="quiz-menu-actions">
        <button
          type="button"
          className="quiz-action-btn"
          onClick={() => setView('edit-key')}
        >
          <div className="quiz-action-icon"><Edit3 size={22} /></div>
          <span>EDIT KEY</span>
        </button>

        <button
          type="button"
          className="quiz-action-btn quiz-action-primary"
          onClick={() => setFsOpen(true)}
        >
          <div className="quiz-action-icon"><Camera size={22} /></div>
          <span>SCAN PAPERS</span>
        </button>

        <button
          type="button"
          className="quiz-action-btn"
          onClick={() => setView('upload-scan')}
        >
          <div className="quiz-action-icon"><Layers size={22} /></div>
          <span>UPLOAD & SCAN</span>
        </button>

        <button
          type="button"
          className="quiz-action-btn"
          onClick={() => setView('review')}
        >
          <div className="quiz-action-icon">
            <BookOpen size={22} />
            {quizResults.length > 0 && (
              <span className="quiz-action-badge">{quizResults.length}</span>
            )}
          </div>
          <span>REVIEW PAPERS</span>
        </button>

        <button
          type="button"
          className="quiz-action-btn"
          onClick={() => setView('analysis')}
        >
          <div className="quiz-action-icon"><BarChart2 size={22} /></div>
          <span>ITEM ANALYSIS</span>
        </button>

        {teacherId && (
          <button
            type="button"
            className="quiz-action-btn"
            onClick={() => setStudentLinksOpen(true)}
          >
            <div className="quiz-action-icon"><Link2 size={22} /></div>
            <span>ONLINE LINKS</span>
          </button>
        )}

        <button
          type="button"
          className="quiz-action-btn"
          onClick={() =>
            onOpenDownloadsHub ? onOpenDownloadsHub(sectionFilter) : handleDownloadScoresDocx()
          }
        >
          <div className="quiz-action-icon"><Download size={22} /></div>
          <span>DOWNLOADS</span>
        </button>

        <button
          type="button"
          className="quiz-action-btn"
          onClick={() => setView('review')}
        >
          <div className="quiz-action-icon"><Tag size={22} /></div>
          <span>TAG REPORT</span>
        </button>
      </div>

      {/* danger zone & modals */}
      {studentLinksOpen && teacherId && (
        <StudentOnlineLinksModal
          quiz={quiz}
          teacherId={teacherId}
          students={students}
          onClose={() => setStudentLinksOpen(false)}
        />
      )}

      {/* Danger zone */}
      <div className="quiz-danger-zone no-print">
        {!confirmDelete ? (
          <button
            type="button"
            className="btn btn-danger-ghost btn-sm"
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 size={14} />
            <span>Delete Quiz</span>
          </button>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.84rem', color: 'var(--red-text)', fontWeight: 600 }}>
              Delete "{quiz.name}" and all {quizResults.length} paper(s)?
            </span>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'var(--red-text)', color: '#fff', border: 'none' }}
              onClick={() => { onClearResults(quiz.id); onDeleteQuiz(quiz.id); onBack(); }}
            >
              <Trash2 size={13} />
              <span>Yes, Delete</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setConfirmDelete(false)}
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </section>

      {ecrModalOpen && (
        <EcrSyncModal
          quiz={quiz}
          teacherId={teacherId}
          results={quizResults}
          activeSectionFilter={sectionFilter}
          onClose={() => setEcrModalOpen(false)}
        />
      )}

      {confirmDeleteResult && (
        <div className="modal-backdrop no-print" role="dialog" aria-modal="true" onClick={() => setConfirmDeleteResult(null)}>
          <div className="modal-card" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.08rem', fontWeight: 800 }}>
              Delete Scanned Paper?
            </h3>
            <p style={{ margin: '0 0 1rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              Are you sure you want to delete the result for{' '}
              <strong>{confirmDeleteResult.fullName || confirmDeleteResult.scanmoId}</strong>?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmDeleteResult(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  onDeleteResult(confirmDeleteResult.id);
                  setConfirmDeleteResult(null);
                }}
              >
                <Trash2 size={14} />
                <span>Yes, Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Shared Delete Confirmation Modal (works on both Desktop & Mobile) */}
      {confirmDelete && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: 420 }}>
            <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.15rem', fontWeight: 800 }}>
              Delete Quiz?
            </h3>
            <p style={{ margin: '0 0 1.25rem', fontSize: '0.92rem', color: 'var(--text-secondary)' }}>
              Delete <strong>{quiz.name}</strong> and all {quizResults.length} scanned papers?
              This action cannot be undone.
            </p>
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn"
                style={{ background: 'var(--red-text)', color: '#fff', border: 'none' }}
                onClick={() => { onClearResults(quiz.id); onDeleteQuiz(quiz.id); onBack(); }}
              >
                <Trash2 size={14} />
                <span>Yes, Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {docxModalOpen && (
        <DocxReportModal
          quiz={quiz}
          quizName={quiz.name}
          subject={quiz.subject || quiz.department || defaultDepartment}
          gradeLevel={quiz.gradeLevel || defaultGradeLevel}
          defaultDepartment={defaultDepartment}
          defaultTeacherName={defaultTeacherName}
          defaultSchoolName={defaultSchoolName}
          questionCount={quiz.questionCount}
          answerKey={quiz.answerKey}
          results={quizResults}
          initialSection={sectionFilter}
          teacherId={teacherId}
          onSaveQuizCurriculum={onUpdateQuiz}
          onClose={() => setDocxModalOpen(false)}
        />
      )}

      {assignModalOpen && (
        <div className="modal-backdrop no-print" onClick={() => setAssignModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title" style={{ margin: 0 }}>Assign Students / Sections</h2>
                <p style={{ margin: '0.15rem 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  {quiz.name}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => setAssignModalOpen(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
              {allRosterSections.length === 0 ? (
                <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                  No classes/sections uploaded yet. Go to <strong>Students / Classes</strong> to upload your class list first.
                </p>
              ) : (
                <>
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <input
                      className="input"
                      type="search"
                      placeholder="Search section..."
                      value={assignSearch}
                      onChange={(e) => setAssignSearch(e.target.value)}
                      style={{ flex: 1, minWidth: 150, padding: '0.4rem 0.65rem' }}
                    />
                    <button
                      type="button"
                      className={`btn btn-sm ${assignedClasses.length === 0 ? 'btn-primary' : 'btn-outline'}`}
                      onClick={() => onUpdateQuiz?.(quiz.id, { assignedClasses: undefined })}
                    >
                      All Sections {assignedClasses.length === 0 ? '✓' : ''}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onUpdateQuiz?.(quiz.id, { assignedClasses: [...allRosterSections] })}
                    >
                      Select All
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: 280, overflowY: 'auto' }}>
                    {allRosterSections
                      .filter((sec) => !assignSearch.trim() || sec.toLowerCase().includes(assignSearch.trim().toLowerCase()))
                      .map((sec) => {
                        const active = assignedClasses.includes(sec);
                        const stuCount = students.filter((s) => (s.quizClass || s.section || '').trim() === sec).length;
                        return (
                          <label
                            key={sec}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '0.55rem 0.75rem',
                              borderRadius: 10,
                              border: '1px solid',
                              borderColor: active ? '#15803d' : 'var(--border)',
                              background: active ? '#f0fdf4' : '#ffffff',
                              cursor: 'pointer',
                              fontSize: '0.88rem',
                            }}
                          >
                            <div>
                              <strong>{sec}</strong>
                              <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                {stuCount} student{stuCount === 1 ? '' : 's'}
                              </span>
                            </div>
                            <input
                              type="checkbox"
                              checked={active}
                              onChange={() => handleToggleAssignedSection(sec)}
                              style={{ width: 18, height: 18, accentColor: '#15803d' }}
                            />
                          </label>
                        );
                      })}
                  </div>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setAssignModalOpen(false)}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
