import {
  Download,
  FileText,
  Image as ImageIcon,
  Trash2,
  X,
} from 'lucide-react';
import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnswerKey,
  QuestionCount,
  Quiz,
  SavedScanResult,
} from '../types';
import { buildMpsLmsDocxBlob, DocxImageAsset } from '../utils/docxExport';
import { buildAllSectionsMpsLms } from '../utils/mpsLmsReport';

interface DocxReportModalProps {
  quiz?: Quiz;
  quizName: string;
  subject?: string;
  gradeLevel?: string;
  defaultDepartment?: string;
  defaultTeacherName?: string;
  defaultSchoolName?: string;
  questionCount: QuestionCount;
  answerKey: AnswerKey;
  results: SavedScanResult[];
  initialSection?: string;
  teacherId?: string;
  onSaveQuizCurriculum?: (quizId: string, patch: Partial<Quiz>) => void;
  onClose: () => void;
}

const TERM_OPTIONS = [
  'Term 1',
  'Term 2',
  'Term 3',
];

function normalizeTermOption(raw?: string): string {
  const s = String(raw ?? '').trim();
  if (/2/.test(s)) return 'Term 2';
  if (/3/.test(s)) return 'Term 3';
  return 'Term 1';
}

async function readBannerImageFile(file: File): Promise<DocxImageAsset> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = rawUrl;
  });

  const maxW = 1400;
  const scale = img.width > maxW ? maxW / img.width : 1;
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl: rawUrl, width: img.width, height: img.height };

  const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
  if (!isPng) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(img, 0, 0, w, h);
  const dataUrl = isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.92);
  return { dataUrl, width: w, height: h };
}

export function DocxReportModal({
  quiz,
  quizName,
  subject,
  gradeLevel,
  defaultDepartment,
  defaultTeacherName,
  defaultSchoolName,
  questionCount,
  answerKey,
  results,
  initialSection = 'ALL',
  teacherId = 'default',
  onSaveQuizCurriculum,
  onClose,
}: DocxReportModalProps) {
  const headerKey = `keypop.docxHeaderFooter.${teacherId}`;

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 768px)').matches : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 768px)');
    const onChange = () => setIsMobileViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const savedCfg = (() => {
    try {
      const raw = localStorage.getItem(headerKey);
      return raw
        ? (JSON.parse(raw) as {
            headerLine1?: string;
            headerLine2?: string;
            footerText?: string;
            teacherPosition?: string;
            principalName?: string;
            principalPosition?: string;
            headerImage?: DocxImageAsset | null;
            footerImage?: DocxImageAsset | null;
          })
        : {};
    } catch {
      return {};
    }
  })();

  const [selectedSection, setSelectedSection] = useState<string>(initialSection);
  const [learningArea, setLearningArea] = useState<string>(
    subject?.trim() || quiz?.department?.trim() || defaultDepartment?.trim() || '',
  );
  const [gradeLevelText, setGradeLevelText] = useState<string>(
    gradeLevel?.trim() ||
      quiz?.gradeLevel?.trim() ||
      results.find((r) => r.gradeLevel && r.gradeLevel !== 'Unassigned')?.gradeLevel ||
      '',
  );
  const [term, setTerm] = useState<string>(() => normalizeTermOption(quiz?.term));
  const [schoolYear, setSchoolYear] = useState<string>(quiz?.schoolYear || '2026–2027');
  const [schoolName, setSchoolName] = useState<string>(
    quiz?.schoolName || defaultSchoolName || '',
  );
  const [subjectTeacher, setSubjectTeacher] = useState<string>(
    quiz?.subjectTeacher || defaultTeacherName || '',
  );
  const [teacherPosition, setTeacherPosition] = useState<string>(
    savedCfg.teacherPosition ?? 'Subject Teacher',
  );
  const [principalName, setPrincipalName] = useState<string>(savedCfg.principalName ?? '');
  const [principalPosition, setPrincipalPosition] = useState<string>(
    savedCfg.principalPosition ?? 'Principal I',
  );

  const [headerLine1, setHeaderLine1] = useState<string>(
    savedCfg.headerLine1 ?? 'Department of Education',
  );
  const [headerLine2, setHeaderLine2] = useState<string>(savedCfg.headerLine2 ?? '');
  const [footerText, setFooterText] = useState<string>(
    savedCfg.footerText ?? 'Prepared via KeyPop • Assessment & Item Analysis Report',
  );
  const [headerImage, setHeaderImage] = useState<DocxImageAsset | null>(
    savedCfg.headerImage ?? null,
  );
  const [footerImage, setFooterImage] = useState<DocxImageAsset | null>(
    savedCfg.footerImage ?? null,
  );

  const hdrInputRef = useRef<HTMLInputElement | null>(null);
  const ftrInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!teacherId || teacherId === 'default') return;
    let cancelled = false;
    fetch(`/api/sync?userId=${encodeURIComponent(teacherId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (data.docxHeaderFooter) {
          const cfg = data.docxHeaderFooter;
          if (cfg.headerLine1 !== undefined) setHeaderLine1(cfg.headerLine1);
          if (cfg.headerLine2 !== undefined) setHeaderLine2(cfg.headerLine2);
          if (cfg.footerText !== undefined) setFooterText(cfg.footerText);
          if (cfg.teacherPosition !== undefined) setTeacherPosition(cfg.teacherPosition);
          if (cfg.principalName !== undefined) setPrincipalName(cfg.principalName);
          if (cfg.principalPosition !== undefined) setPrincipalPosition(cfg.principalPosition);
        }
        if (quiz?.id && Array.isArray(data.quizzes)) {
          const remoteQuiz = (data.quizzes as Quiz[]).find((q) => q.id === quiz.id);
          if (remoteQuiz) {
            if (remoteQuiz.term) setTerm(normalizeTermOption(remoteQuiz.term));
            if (remoteQuiz.schoolYear) setSchoolYear(remoteQuiz.schoolYear);
            if (remoteQuiz.schoolName) setSchoolName(remoteQuiz.schoolName);
            if (remoteQuiz.subjectTeacher) setSubjectTeacher(remoteQuiz.subjectTeacher);
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [teacherId, quiz?.id]);

  const { overall, sections } = useMemo(
    () =>
      buildAllSectionsMpsLms(
        results,
        questionCount,
        answerKey,
        undefined,
        learningArea.trim() || subject || quiz?.department || defaultDepartment,
      ),
    [results, questionCount, answerKey, learningArea, subject, quiz?.department, defaultDepartment],
  );

  const exportSections =
    selectedSection === 'ALL'
      ? sections
      : sections.filter((s) => s.sectionName === selectedSection);

  const activePreview =
    selectedSection === 'ALL'
      ? overall
      : sections.find((s) => s.sectionName === selectedSection) ?? overall;

  const lmsItemsPreview = useMemo(
    () =>
      activePreview.items
        .filter((it) => it.totalCount > 0 && it.masteryPercent < 75)
        .sort((a, b) => a.masteryPercent - b.masteryPercent),
    [activePreview.items],
  );

  const persistQuizMeta = (patch: Partial<Quiz>) => {
    if (quiz?.id && onSaveQuizCurriculum) {
      onSaveQuizCurriculum(quiz.id, patch);
    }
  };

  const persistConfig = (
    nextHdrImg: DocxImageAsset | null,
    nextFtrImg: DocxImageAsset | null,
  ) => {
    // Save full config (including header/footer images) ONLY locally on this phone/device
    const localPayload = {
      headerLine1: headerLine1.trim(),
      headerLine2: headerLine2.trim(),
      footerText: footerText.trim(),
      teacherPosition: teacherPosition.trim(),
      principalName: principalName.trim(),
      principalPosition: principalPosition.trim(),
      headerImage: nextHdrImg,
      footerImage: nextFtrImg,
    };
    try {
      localStorage.setItem(headerKey, JSON.stringify(localPayload));
    } catch {
      // ignore storage quota
    }
    // Sync ONLY lightweight text fields to cloud database (never images)
    if (teacherId && teacherId !== 'default') {
      const cloudTextPayload = {
        headerLine1: headerLine1.trim(),
        headerLine2: headerLine2.trim(),
        footerText: footerText.trim(),
        teacherPosition: teacherPosition.trim(),
        principalName: principalName.trim(),
        principalPosition: principalPosition.trim(),
      };
      void fetch(`/api/sync?userId=${encodeURIComponent(teacherId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docxHeaderFooter: cloudTextPayload }),
      }).catch(() => {});
    }
  };

  const handleImageUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    target: 'header' | 'footer',
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const asset = await readBannerImageFile(file);
      if (target === 'header') {
        setHeaderImage(asset);
        persistConfig(asset, footerImage);
      } else {
        setFooterImage(asset);
        persistConfig(headerImage, asset);
      }
    } catch {
      // ignore invalid file
    }
  };

  const handleDownloadDocx = () => {
    persistConfig(headerImage, footerImage);
    persistQuizMeta({
      subject: learningArea.trim() || undefined,
      gradeLevel: gradeLevelText.trim() || undefined,
      term,
      schoolYear,
      schoolName,
      subjectTeacher,
    });

    const blob = buildMpsLmsDocxBlob({
      quizName,
      subject: learningArea.trim() || subject || quiz?.department || defaultDepartment,
      gradeLevel: gradeLevelText.trim() || gradeLevel,
      term,
      schoolName: schoolName.trim(),
      schoolYear: schoolYear.trim(),
      subjectTeacher: subjectTeacher.trim(),
      teacherPosition: teacherPosition.trim(),
      principalName: principalName.trim(),
      principalPosition: principalPosition.trim(),
      questionCount,
      sections: exportSections.length > 0 ? exportSections : [overall],
      overall: selectedSection === 'ALL' ? overall : undefined,
      headerFooter: {
        headerLine1: headerLine1.trim(),
        headerLine2: headerLine2.trim(),
        footerText: footerText.trim(),
        headerImage,
        footerImage,
      },
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = `${quizName}-${selectedSection === 'ALL' ? 'All-Sections' : selectedSection}`
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, '-');
    link.href = url;
    link.download = `${safeName}-MPS-LMS-A4.docx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="MPS, Item Analysis & Least Mastered Competencies A4 DOCX Report"
      onClick={onClose}
    >
      <div
        className="card"
        style={{
          maxWidth: isMobileViewport ? '100%' : 'min(1080px, 95vw)',
          width: isMobileViewport ? '100%' : '95%',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: '1.25rem 1.4rem',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileText size={20} style={{ color: '#16365d' }} />
            <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800 }}>
              MPS, Item Analysis &amp; LMS Report (A4 DOCX)
            </h3>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="field">
          <label htmlFor="docx-sec">Section Scope</label>
          <select
            id="docx-sec"
            className="input"
            value={selectedSection}
            onChange={(e) => setSelectedSection(e.target.value)}
          >
            <option value="ALL">All Sections ({sections.length}) — Full Breakdown</option>
            {sections.map((s) => (
              <option key={s.sectionName} value={s.sectionName}>
                {s.sectionName} (MPS: {s.mps.toFixed(2)}% • N={s.studentCount})
              </option>
            ))}
          </select>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '0.6rem',
            marginBottom: '0.65rem',
          }}
        >
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-area">Learning Area (Department)</label>
            <input
              id="docx-area"
              className="input"
              type="text"
              value={learningArea}
              onChange={(e) => setLearningArea(e.target.value)}
              onBlur={() => persistQuizMeta({ subject: learningArea.trim() || undefined })}
              placeholder="e.g., English, Mathematics, Science"
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-grade">Grade Level</label>
            <input
              id="docx-grade"
              className="input"
              type="text"
              value={gradeLevelText}
              onChange={(e) => setGradeLevelText(e.target.value)}
              onBlur={() => persistQuizMeta({ gradeLevel: gradeLevelText.trim() || undefined })}
              placeholder="e.g., Grade 7, Grade 9"
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-term">Term</label>
            <select
              id="docx-term"
              className="input"
              value={term}
              onChange={(e) => {
                setTerm(e.target.value);
                persistQuizMeta({ term: e.target.value });
              }}
            >
              {TERM_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-sy">School Year</label>
            <input
              id="docx-sy"
              className="input"
              type="text"
              value={schoolYear}
              onChange={(e) => setSchoolYear(e.target.value)}
              onBlur={() => persistQuizMeta({ schoolYear })}
              placeholder="2026–2027"
            />
          </div>
        </div>

        <div className="field" style={{ marginBottom: '0.65rem' }}>
          <label htmlFor="docx-school">School Name</label>
          <input
            id="docx-school"
            className="input"
            type="text"
            value={schoolName}
            onChange={(e) => setSchoolName(e.target.value)}
            onBlur={() => persistQuizMeta({ schoolName })}
            placeholder="e.g., Las Piñas CAA National High School"
          />
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '0.6rem',
            marginBottom: '0.85rem',
          }}
        >
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-teacher">Subject Teacher</label>
            <input
              id="docx-teacher"
              className="input"
              type="text"
              value={subjectTeacher}
              onChange={(e) => setSubjectTeacher(e.target.value)}
              onBlur={() => persistQuizMeta({ subjectTeacher })}
              placeholder="e.g., Randy A. de Guzman"
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-tpos">Teacher Position</label>
            <input
              id="docx-tpos"
              className="input"
              type="text"
              value={teacherPosition}
              onChange={(e) => setTeacherPosition(e.target.value)}
              onBlur={() => persistConfig(headerImage, footerImage)}
              placeholder="e.g., Teacher I / Teacher III"
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-principal">Principal / School Head</label>
            <input
              id="docx-principal"
              className="input"
              type="text"
              value={principalName}
              onChange={(e) => setPrincipalName(e.target.value)}
              onBlur={() => persistConfig(headerImage, footerImage)}
              placeholder="e.g., Dr. Juan A. Dela Cruz"
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-ppos">Principal Position</label>
            <input
              id="docx-ppos"
              className="input"
              type="text"
              value={principalPosition}
              onChange={(e) => setPrincipalPosition(e.target.value)}
              onBlur={() => persistConfig(headerImage, footerImage)}
              placeholder="e.g., Principal II"
            />
          </div>
        </div>

        {/* Live MPS + Least Mastered Items Preview */}
        <div
          style={{
            background: '#f0fdf4',
            border: '1px solid #bbf7d0',
            borderRadius: 12,
            padding: '0.85rem',
            marginBottom: '0.9rem',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.5rem', textAlign: 'center', marginBottom: '0.75rem' }}>
            <div>
              <div style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 700 }}>STUDENTS</div>
              <strong style={{ fontSize: '1.15rem', color: '#0f172a' }}>{activePreview.studentCount}</strong>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 700 }}>MEAN</div>
              <strong style={{ fontSize: '1.15rem', color: '#0f172a' }}>{activePreview.meanScore.toFixed(2)}</strong>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', color: '#15803d', fontWeight: 800 }}>MPS</div>
              <strong style={{ fontSize: '1.15rem', color: '#15803d' }}>{activePreview.mps.toFixed(2)}%</strong>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 700 }}>PASS &ge;75%</div>
              <strong style={{ fontSize: '1.15rem', color: '#0f172a' }}>{activePreview.passingRate.toFixed(0)}%</strong>
            </div>
          </div>

          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#991b1b', marginBottom: '0.35rem' }}>
            Least Mastered Items (&lt;75% Mastery • {lmsItemsPreview.length} items):
          </div>
          {activePreview.studentCount === 0 ? (
            <div style={{ fontSize: '0.82rem', color: '#64748b' }}>No scanned papers yet.</div>
          ) : lmsItemsPreview.length === 0 ? (
            <div style={{ fontSize: '0.82rem', color: '#15803d', fontWeight: 700 }}>
              All items reached 75%+ mastery!
            </div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {lmsItemsPreview.slice(0, 10).map((it) => (
                <span
                  key={it.question}
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#991b1b',
                    borderRadius: 8,
                    padding: '0.2rem 0.5rem',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                  }}
                >
                  Item #{it.question} ({it.masteryPercent.toFixed(0)}%)
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Custom Header & Footer Images (Website Only, Local-Only) + Text for A4 DOCX */}
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.85rem', marginBottom: '0.9rem' }}>
          <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.6rem' }}>
            Document Header &amp; Footer (A4 Size)
          </div>

          <div className="web-only-section">
            <div style={{ fontSize: '0.74rem', color: '#15803d', fontWeight: 700, marginBottom: '0.45rem' }}>
              Website Only &bull; Saved locally on this laptop/PC only (never uploaded to the cloud database)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.65rem', marginBottom: '0.75rem' }}>
            <div style={{ border: '1px dashed var(--border-strong)', borderRadius: 10, padding: '0.65rem', background: 'var(--bg-subtle)' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                Header Image (.png / .jpg / .jpeg)
              </div>
              {headerImage ? (
                <div>
                  <img
                    src={headerImage.dataUrl}
                    alt="Header Preview"
                    style={{ width: '100%', maxHeight: 68, objectFit: 'contain', background: '#fff', borderRadius: 6, marginBottom: '0.4rem' }}
                  />
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => hdrInputRef.current?.click()}>
                      Change
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      onClick={() => {
                        setHeaderImage(null);
                        persistConfig(null, footerImage);
                      }}
                    >
                      <Trash2 size={13} />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className="btn btn-soft btn-sm" onClick={() => hdrInputRef.current?.click()}>
                  <ImageIcon size={14} />
                  <span>Upload Header Image</span>
                </button>
              )}
              <input
                ref={hdrInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                style={{ display: 'none' }}
                onChange={(e) => void handleImageUpload(e, 'header')}
              />
            </div>

            <div style={{ border: '1px dashed var(--border-strong)', borderRadius: 10, padding: '0.65rem', background: 'var(--bg-subtle)' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                Footer Image (.png / .jpg / .jpeg)
              </div>
              {footerImage ? (
                <div>
                  <img
                    src={footerImage.dataUrl}
                    alt="Footer Preview"
                    style={{ width: '100%', maxHeight: 68, objectFit: 'contain', background: '#fff', borderRadius: 6, marginBottom: '0.4rem' }}
                  />
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => ftrInputRef.current?.click()}>
                      Change
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      onClick={() => {
                        setFooterImage(null);
                        persistConfig(headerImage, null);
                      }}
                    >
                      <Trash2 size={13} />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className="btn btn-soft btn-sm" onClick={() => ftrInputRef.current?.click()}>
                  <ImageIcon size={14} />
                  <span>Upload Footer Image</span>
                </button>
              )}
              <input
                ref={ftrInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                style={{ display: 'none' }}
                onChange={(e) => void handleImageUpload(e, 'footer')}
              />
            </div>
          </div>
          </div>

          <div className="field">
            <label htmlFor="docx-h1">Header Line 1 (Optional Text)</label>
            <input
              id="docx-h1"
              className="input"
              type="text"
              placeholder="e.g., Department of Education • Sample High School"
              value={headerLine1}
              onChange={(e) => setHeaderLine1(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="docx-h2">Header Line 2 (Optional Text)</label>
            <input
              id="docx-h2"
              className="input"
              type="text"
              placeholder="e.g., English 9 • SY 2026–2027 • Randy A. de Guzman"
              value={headerLine2}
              onChange={(e) => setHeaderLine2(e.target.value)}
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-ft">Footer Text (Optional Text)</label>
            <input
              id="docx-ft"
              className="input"
              type="text"
              placeholder="e.g., Prepared by: Randy A. de Guzman"
              value={footerText}
              onChange={(e) => setFooterText(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={results.length === 0}
            onClick={handleDownloadDocx}
          >
            <Download size={16} />
            <span>Download A4 DOCX</span>
          </button>
        </div>
      </div>
    </div>
  );
}
