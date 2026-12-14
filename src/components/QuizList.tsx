import { BookOpen, Calendar, FileText, Plus, Search, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { DEPARTMENT_OPTIONS, GRADE_LEVEL_OPTIONS, isSuperAdminRole } from '../config/accounts';
import { ASSESSMENT_TYPE_LABELS, AssessmentType, Quiz, QuestionCount, SavedScanResult } from '../types';
import { PublicUser } from './LoginPage';

interface QuizListProps {
  quizzes: Quiz[];
  results: SavedScanResult[];
  availableSections?: string[];
  currentUser: PublicUser;
  onSelectQuiz: (quiz: Quiz) => void;
  onCreateQuiz: () => void;
  onUpdateQuiz?: (quizId: string, patch: Partial<Quiz>) => void;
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

function getQuizPaperCount(quiz: Quiz, results: SavedScanResult[]): number {
  return results.filter((r) => r.testTitle === quiz.name).length;
}

export function QuizList({
  quizzes,
  results,
  availableSections = [],
  currentUser,
  onSelectQuiz,
  onCreateQuiz,
  onUpdateQuiz,
}: QuizListProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'date' | 'name' | 'papers'>('date');
  const [sectionFilter, setSectionFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [assignModalQuiz, setAssignModalQuiz] = useState<Quiz | null>(null);
  const [draftSections, setDraftSections] = useState<string[]>([]);
  const [assignSearch, setAssignSearch] = useState('');
  const isAdmin = isSuperAdminRole(currentUser.role);

  const openAssignModal = (quiz: Quiz) => {
    setAssignModalQuiz(quiz);
    setDraftSections(quiz.assignedClasses ?? []);
    setAssignSearch('');
  };

  const toggleDraftSection = (sec: string) => {
    setDraftSections((prev) =>
      prev.includes(sec) ? prev.filter((s) => s !== sec) : [...prev, sec],
    );
  };

  const saveAssignedSections = () => {
    if (!assignModalQuiz || !onUpdateQuiz) return;
    onUpdateQuiz(assignModalQuiz.id, {
      assignedClasses: draftSections.length > 0 ? draftSections : undefined,
    });
    setAssignModalQuiz(null);
  };

  const filterSections = useMemo(() => {
    const set = new Set<string>(availableSections);
    for (const qz of quizzes) {
      for (const s of qz.assignedClasses ?? []) set.add(s);
    }
    return Array.from(set).filter(Boolean).sort();
  }, [availableSections, quizzes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = quizzes.filter((quiz) => {
      if (q && !quiz.name.toLowerCase().includes(q)) return false;
      if (typeFilter !== 'ALL' && (quiz.assessmentType ?? 'quiz') !== typeFilter) return false;
      if (sectionFilter !== 'ALL') {
        const assigned = quiz.assignedClasses ?? [];
        const scannedSecs = results
          .filter((r) => r.testTitle === quiz.name)
          .map((r) => r.quizClass || r.section);
        const matchesAssigned = assigned.length === 0 || assigned.includes(sectionFilter);
        const matchesScanned = scannedSecs.includes(sectionFilter);
        if (!matchesAssigned && !matchesScanned) return false;
      }
      return true;
    });

    list = list.sort((a, b) => {
      if (sortBy === 'date') return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'papers')
        return getQuizPaperCount(b, results) - getQuizPaperCount(a, results);
      return 0;
    });

    return list;
  }, [quizzes, results, search, sortBy, sectionFilter, typeFilter]);

  return (
    <section>
      <div className="section-header no-print">
        <div>
          <h1 className="section-title">Quizzes</h1>
          <p className="section-desc">
            {isAdmin
              ? 'Admin view — showing quizzes across all departments and grade levels.'
              : [currentUser.department, currentUser.gradeLevel].filter(Boolean).length > 0
                ? `Showing quizzes for ${[currentUser.department, currentUser.gradeLevel].filter(Boolean).join(' • ')}.`
                : 'Showing your quizzes and assigned sections.'}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onCreateQuiz}>
          <Plus size={17} />
          <span>New Quiz</span>
        </button>
      </div>

      {/* Sort + Search bar */}
      <div className="quiz-list-toolbar">
        <div className="quiz-sort-wrap">
          <label className="quiz-sort-label">Sort</label>
          <select
            className="input quiz-sort-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'date' | 'name' | 'papers')}
          >
            <option value="date">Date</option>
            <option value="name">Name</option>
            <option value="papers">Papers</option>
          </select>
        </div>
        <div className="quiz-sort-wrap">
          <label className="quiz-sort-label">Type</label>
          <select
            className="input quiz-sort-select"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="ALL">All Types</option>
            <option value="pre_test">Pre-Test</option>
            <option value="post_test">Post-Test</option>
            <option value="long_quiz">Long Quiz</option>
            <option value="summative_test">Summative Test</option>
            <option value="term_exam">Term Exam</option>
            <option value="quiz">Quiz</option>
          </select>
        </div>
        {filterSections.length > 0 && (
          <div className="quiz-sort-wrap">
            <label className="quiz-sort-label">Section</label>
            <select
              className="input quiz-sort-select"
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
            >
              <option value="ALL">All Sections</option>
              {filterSections.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="quiz-search-wrap">
          <Search size={15} className="quiz-search-icon" />
          <input
            className="input quiz-search-input"
            type="search"
            placeholder="Search quizzes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state" style={{ marginTop: '2rem' }}>
          <BookOpen size={36} style={{ marginBottom: 10, opacity: 0.3 }} />
          <div style={{ fontWeight: 700, marginBottom: 4 }}>
            {quizzes.length === 0 ? 'No quizzes yet' : 'No matching quizzes'}
          </div>
          <div style={{ fontSize: '0.86rem' }}>
            {quizzes.length === 0
              ? 'Tap "+ New Quiz" to create your first quiz.'
              : 'Try a different search term.'}
          </div>
          {quizzes.length === 0 && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ marginTop: '1rem' }}
              onClick={onCreateQuiz}
            >
              <Plus size={16} />
              <span>New Quiz</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop ZipGrade-style All Quizzes Table */}
          <div className="web-quiz-table-wrap card">
            <table className="web-data-table">
              <thead>
                <tr>
                  <th>Department &amp; Grade</th>
                  <th>Class / Sections</th>
                  <th>Quiz Name</th>
                  <th>Date</th>
                  <th>Questions</th>
                  <th>Papers</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((quiz) => {
                  const paperCount = getQuizPaperCount(quiz, results);
                  const classes = getQuizClasses(quiz, results);
                  return (
                    <tr key={`tbl-${quiz.id}`}>
                      <td>
                        <span className="badge badge-neutral">
                          {[quiz.department || 'All', quiz.gradeLevel || 'All'].join(' • ')}
                        </span>
                      </td>
                      <td style={{ maxWidth: 280 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                          {quiz.assignedClasses && quiz.assignedClasses.length > 0 ? (
                            <span
                              className="badge"
                              style={{
                                background: '#dcfce7',
                                color: '#14532d',
                                border: '1px solid #86efac',
                                fontWeight: 700,
                              }}
                            >
                              Assigned: {quiz.assignedClasses.join(', ')}
                            </span>
                          ) : classes.length > 0 ? (
                            <span>{classes.join(', ')}</span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>All Sections</span>
                          )}
                          {onUpdateQuiz && (() => {
                            const hasAssigned = Boolean(
                              quiz.assignedClasses && quiz.assignedClasses.length > 0,
                            );
                            return (
                              <button
                                type="button"
                                className={`btn btn-sm ${hasAssigned ? 'btn-secondary' : 'btn-primary'}`}
                                style={{ padding: '0.25rem 0.65rem', fontSize: '0.76rem' }}
                                onClick={() => openAssignModal(quiz)}
                              >
                                <Users size={13} />
                                <span>{hasAssigned ? 'Edit Sections' : 'Assign Students'}</span>
                              </button>
                            );
                          })()}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="web-table-link-btn"
                            onClick={() => onSelectQuiz(quiz)}
                          >
                            {quiz.name}
                          </button>
                          {quiz.assessmentType && quiz.assessmentType !== 'quiz' && (
                            <span
                              className="badge"
                              style={{
                                background:
                                  quiz.assessmentType === 'pre_test'
                                    ? '#eff6ff'
                                    : quiz.assessmentType === 'post_test'
                                      ? '#ecfdf5'
                                      : quiz.assessmentType === 'term_exam'
                                        ? '#faf5ff'
                                        : '#fefce8',
                                color:
                                  quiz.assessmentType === 'pre_test'
                                    ? '#1d4ed8'
                                    : quiz.assessmentType === 'post_test'
                                      ? '#047857'
                                      : quiz.assessmentType === 'term_exam'
                                        ? '#7e22ce'
                                        : '#a16207',
                                border: '1px solid currentColor',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                              }}
                            >
                              {ASSESSMENT_TYPE_LABELS[quiz.assessmentType]}
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatDate(quiz.createdAt)}</td>
                      <td>{quiz.questionCount}</td>
                      <td>
                        <span className="badge badge-blue">{paperCount}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List (preserved) */}
          <div className="quiz-card-list mobile-quiz-card-list">
            {filtered.map((quiz) => {
              const paperCount = getQuizPaperCount(quiz, results);
              const classes = getQuizClasses(quiz, results);
              return (
                <button
                  key={quiz.id}
                  type="button"
                  className="quiz-list-card"
                  onClick={() => onSelectQuiz(quiz)}
                >
                  <div className="quiz-card-main">
                    <div className="quiz-card-name" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <span>{quiz.name}</span>
                      {quiz.assessmentType && quiz.assessmentType !== 'quiz' && (
                        <span
                          className="badge"
                          style={{
                            background: quiz.assessmentType === 'post_test' ? '#ecfdf5' : '#eff6ff',
                            color: quiz.assessmentType === 'post_test' ? '#047857' : '#1d4ed8',
                            fontSize: '0.68rem',
                            fontWeight: 700,
                          }}
                        >
                          {ASSESSMENT_TYPE_LABELS[quiz.assessmentType]}
                        </span>
                      )}
                    </div>
                    <div className="quiz-card-meta">
                      {(quiz.department || quiz.gradeLevel) && (
                        <span className="badge badge-neutral" style={{ marginRight: 6 }}>
                          {[quiz.department, quiz.gradeLevel].filter(Boolean).join(' • ')}
                        </span>
                      )}
                      {quiz.assignedClasses && quiz.assignedClasses.length > 0 ? (
                        <span
                          className="badge"
                          style={{
                            background: '#dcfce7',
                            color: '#14532d',
                            border: '1px solid #86efac',
                            fontWeight: 700,
                          }}
                        >
                          Assigned: {quiz.assignedClasses.join(', ')}
                        </span>
                      ) : classes.length > 0 ? (
                        <span className="quiz-card-classes">{classes.join(', ')}</span>
                      ) : (
                        <span className="quiz-card-classes quiz-card-no-classes">All Sections</span>
                      )}
                      {onUpdateQuiz && (() => {
                        const hasAssigned = Boolean(
                          quiz.assignedClasses && quiz.assignedClasses.length > 0,
                        );
                        return (
                          <span
                            role="button"
                            tabIndex={0}
                            className="badge"
                            style={{
                              marginLeft: 6,
                              cursor: 'pointer',
                              background: hasAssigned ? '#f1f5f9' : '#15803d',
                              color: hasAssigned ? '#334155' : '#ffffff',
                              border: hasAssigned ? '1px solid #cbd5e1' : 'none',
                              fontWeight: 700,
                              padding: '0.25rem 0.55rem',
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              openAssignModal(quiz);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.stopPropagation();
                                openAssignModal(quiz);
                              }
                            }}
                          >
                            <Users size={11} style={{ marginRight: 3 }} />
                            {hasAssigned ? 'Edit Sections' : 'Assign Students'}
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                  <div className="quiz-card-side">
                    <div className="quiz-card-papers">
                      <FileText size={13} />
                      <span>Papers: {paperCount}</span>
                    </div>
                    <div className="quiz-card-date">
                      <Calendar size={12} />
                      <span>{formatDate(quiz.createdAt)}</span>
                    </div>
                    <div className="quiz-card-qcount">
                      <span className="badge badge-blue">{quiz.questionCount}Q</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {assignModalQuiz && (
        <div className="modal-backdrop no-print" onClick={() => setAssignModalQuiz(null)}>
          <div className="modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title" style={{ margin: 0 }}>Assign Students / Sections</h2>
                <p style={{ margin: '0.15rem 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  {assignModalQuiz.name}
                </p>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setAssignModalQuiz(null)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ margin: '0 0 0.65rem', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              Tap the sections/classes that will take this exam, or choose <strong>All Sections</strong>:
            </p>
            {filterSections.length === 0 ? (
              <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
                No classes/sections uploaded yet. Go to <strong>Classes / Students</strong> to upload a class list first.
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', gap: '0.45rem', marginBottom: '0.65rem', flexWrap: 'wrap' }}>
                  <input
                    className="input"
                    type="search"
                    placeholder="Search section..."
                    value={assignSearch}
                    onChange={(e) => setAssignSearch(e.target.value)}
                    style={{ flex: 1, minWidth: 160, padding: '0.4rem 0.65rem' }}
                  />
                  <button
                    type="button"
                    className={`btn btn-sm ${draftSections.length === 0 ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => setDraftSections([])}
                  >
                    All Sections {draftSections.length === 0 ? '✓' : ''}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setDraftSections([...filterSections])}
                  >
                    Select All
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: 260, overflowY: 'auto', marginBottom: '1rem' }}>
                  {filterSections
                    .filter((sec) => !assignSearch.trim() || sec.toLowerCase().includes(assignSearch.trim().toLowerCase()))
                    .map((sec) => {
                      const active = draftSections.includes(sec);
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
                            fontWeight: 600,
                            fontSize: '0.88rem',
                          }}
                        >
                          <span>{sec}</span>
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={() => toggleDraftSection(sec)}
                            style={{ width: 18, height: 18, accentColor: '#15803d' }}
                          />
                        </label>
                      );
                    })}
                </div>
              </>
            )}
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setAssignModalQuiz(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={saveAssignedSections}>
                Save Assignment
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/* ─── New Quiz Modal ────────────────────────────────────────────────────── */
interface NewQuizModalProps {
  currentUser: PublicUser;
  availableSections?: string[];
  preTestOptions?: Quiz[];
  onClose: () => void;
  onCreate: (
    name: string,
    questionCount: QuestionCount,
    includeOptionE: boolean,
    department: string,
    gradeLevel: string,
    assignedClasses?: string[],
    assessmentType?: AssessmentType,
    pairedPreTestId?: string,
  ) => void;
}

const QC_OPTIONS: QuestionCount[] = [20, 25, 50, 60];

export function NewQuizModal({
  currentUser,
  availableSections = [],
  preTestOptions = [],
  onClose,
  onCreate,
}: NewQuizModalProps) {
  const [name, setName] = useState('');
  const [qCount, setQCount] = useState<QuestionCount>(25);
  const [includeOptionE, setIncludeOptionE] = useState(false);
  const [assessmentType, setAssessmentType] = useState<AssessmentType>('quiz');
  const [pairedPreTestId, setPairedPreTestId] = useState<string>('');
  const [department, setDepartment] = useState<string>(
    currentUser.department || DEPARTMENT_OPTIONS[0],
  );
  const [gradeLevel, setGradeLevel] = useState<string>(
    currentUser.gradeLevel || GRADE_LEVEL_OPTIONS[0],
  );
  const [assignedClasses, setAssignedClasses] = useState<string[]>([]);
  const [error, setError] = useState('');

  const toggleSection = (sec: string) => {
    setAssignedClasses((prev) =>
      prev.includes(sec) ? prev.filter((s) => s !== sec) : [...prev, sec],
    );
  };

  const handleCreate = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a quiz name.');
      return;
    }
    onCreate(
      trimmed,
      qCount,
      includeOptionE,
      department,
      gradeLevel,
      assignedClasses.length > 0 ? assignedClasses : undefined,
      assessmentType,
      assessmentType === 'post_test' && pairedPreTestId ? pairedPreTestId : undefined,
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">New Quiz</h2>
          <button type="button" className="modal-close-btn" onClick={onClose}>✕</button>
        </div>

        <div className="field">
          <label htmlFor="new-quiz-name">Quiz Name</label>
          <input
            id="new-quiz-name"
            className="input"
            type="text"
            placeholder="e.g. ENG9.ST2.T2.26-27"
            value={name}
            autoFocus
            onChange={(e) => { setName(e.target.value); setError(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter') handleCreate(); }}
          />
          {error && <span style={{ color: 'var(--red-text)', fontSize: '0.8rem' }}>{error}</span>}
        </div>

        <div className="field">
          <label htmlFor="new-quiz-type">Assessment Type</label>
          <select
            id="new-quiz-type"
            className="input"
            value={assessmentType}
            onChange={(e) => setAssessmentType(e.target.value as AssessmentType)}
          >
            <option value="quiz">Regular Quiz</option>
            <option value="pre_test">Pre-Test (Diagnostic)</option>
            <option value="post_test">Post-Test (Mastery / Gain)</option>
            <option value="long_quiz">Long Quiz</option>
            <option value="summative_test">Summative Test</option>
            <option value="term_exam">Term / Quarterly Exam</option>
          </select>
        </div>

        {assessmentType === 'post_test' && preTestOptions.length > 0 && (
          <div className="field">
            <label htmlFor="new-quiz-pretest">Pair with Pre-Test (for Yield Gain)</label>
            <select
              id="new-quiz-pretest"
              className="input"
              value={pairedPreTestId}
              onChange={(e) => setPairedPreTestId(e.target.value)}
            >
              <option value="">— Select Pre-Test (Optional) —</option>
              {preTestOptions.map((pt) => (
                <option key={pt.id} value={pt.id}>
                  {pt.name} ({pt.questionCount} items)
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="field">
          <label>Number of Questions</label>
          <div className="seg-control" role="group">
            {QC_OPTIONS.map((c) => (
              <button
                key={c}
                type="button"
                className={`seg-btn ${qCount === c ? 'active' : ''}`}
                onClick={() => setQCount(c)}
              >
                {c} Items
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label>Answer Choices</label>
          <div
            className="seg-control"
            style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}
            role="group"
          >
            <button
              type="button"
              className={`seg-btn ${!includeOptionE ? 'active' : ''}`}
              onClick={() => setIncludeOptionE(false)}
            >
              A – D (4 choices)
            </button>
            <button
              type="button"
              className={`seg-btn ${includeOptionE ? 'active' : ''}`}
              onClick={() => setIncludeOptionE(true)}
            >
              A – E (5 choices)
            </button>
          </div>
        </div>

        <div className="two-col-grid">
          <div className="field">
            <label htmlFor="new-quiz-dept">Department</label>
            <select
              id="new-quiz-dept"
              className="input"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            >
              {DEPARTMENT_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="new-quiz-grade">Grade Level</label>
            <select
              id="new-quiz-grade"
              className="input"
              value={gradeLevel}
              onChange={(e) => setGradeLevel(e.target.value)}
            >
              {GRADE_LEVEL_OPTIONS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
        </div>

        {availableSections.length > 0 && (
          <div className="field">
            <label>Assign to Section(s) (Optional — leave unselected for All Sections)</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.25rem' }}>
              <button
                type="button"
                className={`btn btn-sm ${assignedClasses.length === 0 ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setAssignedClasses([])}
              >
                All Sections
              </button>
              {availableSections.map((sec) => {
                const active = assignedClasses.includes(sec);
                return (
                  <button
                    key={sec}
                    type="button"
                    className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => toggleSection(sec)}
                  >
                    {sec} {active ? '✓' : ''}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={handleCreate}>
            <Plus size={16} />
            <span>Create Quiz</span>
          </button>
        </div>
      </div>
    </div>
  );
}
