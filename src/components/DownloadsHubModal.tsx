import { ChangeEvent, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  FolderDown,
  HardDriveDownload,
  Image as ImageIcon,
  Printer,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  AnswerKey,
  EcrSectionLink,
  QuestionCount,
  Quiz,
  SavedScanResult,
  SheetMetadata,
  StudentRecord,
} from '../types';
import {
  buildRemediationPlanDocxBlob,
  buildResearchChapter4DocxBlob,
  buildSectionScoresDocxBlob,
  buildSubjectDataStatisticsDocxBlob,
  DocxImageAsset,
  SectionScoreDocxRow,
} from '../utils/docxExport';
import { exportLocalSheetsToFolder } from '../utils/localSheetDb';
import {
  computeAtRiskWatchlist,
  computeCompetencyHeatmap,
  computeDistractorAnalysis,
  computeKR20Reliability,
  computePairedResearchStats,
  computePrePostGain,
  computeProficiencyDistribution,
} from '../utils/yieldAnalytics';
import { exportZipGradeCsv } from '../utils/zipgradeExport';

interface DownloadsHubModalProps {
  userId: string;
  teacherName: string;
  schoolName?: string;
  department?: string;
  gradeLevel?: string;
  quizzes: Quiz[];
  results: SavedScanResult[];
  students: StudentRecord[];
  sheetMeta: SheetMetadata;
  answerKey: AnswerKey;
  ecrSheetUrl?: string;
  ecrScriptUrl?: string;
  ecrSectionLinks?: Record<string, EcrSectionLink>;
  initialQuizName?: string;
  initialSection?: string;
  onOpenMpsDocxModal: (quiz: Quiz, section: string) => void;
  onGoToAnswerSheets: () => void;
  onClose: () => void;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function csvEscape(v: string): string {
  const s = String(v ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function DownloadsHubModal({
  userId,
  teacherName,
  schoolName,
  department,
  gradeLevel,
  quizzes,
  results,
  students,
  sheetMeta,
  answerKey,
  ecrSheetUrl = '',
  ecrScriptUrl = '',
  ecrSectionLinks = {},
  initialQuizName,
  initialSection = 'ALL',
  onOpenMpsDocxModal,
  onGoToAnswerSheets,
  onClose,
}: DownloadsHubModalProps) {
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const headerKey = `keypop.docxHeaderFooter.${userId || 'default'}`;
  const hdrInputRef = useRef<HTMLInputElement | null>(null);
  const ftrInputRef = useRef<HTMLInputElement | null>(null);

  const [localHf, setLocalHf] = useState<{
    headerImage?: DocxImageAsset | null;
    footerImage?: DocxImageAsset | null;
  }>(() => {
    try {
      const raw = localStorage.getItem(headerKey);
      return raw ? (JSON.parse(raw) as { headerImage?: DocxImageAsset | null; footerImage?: DocxImageAsset | null }) : {};
    } catch {
      return {};
    }
  });

  const saveLocalHeaderFooterImages = (
    nextHeader: DocxImageAsset | null,
    nextFooter: DocxImageAsset | null,
  ) => {
    setLocalHf({ headerImage: nextHeader, footerImage: nextFooter });
    try {
      const raw = localStorage.getItem(headerKey);
      const prev = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      localStorage.setItem(
        headerKey,
        JSON.stringify({ ...prev, headerImage: nextHeader, footerImage: nextFooter }),
      );
    } catch {
      // ignore localStorage quota error
    }
  };

  const handleLocalImageUpload = (
    e: ChangeEvent<HTMLInputElement>,
    kind: 'header' | 'footer',
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const img = new Image();
      img.onload = () => {
        const asset: DocxImageAsset = {
          dataUrl,
          width: img.naturalWidth || 900,
          height: img.naturalHeight || 160,
        };
        if (kind === 'header') {
          saveLocalHeaderFooterImages(asset, localHf.footerImage ?? null);
          setStatusMsg('Header image saved locally on this device (not uploaded to cloud DB).');
        } else {
          saveLocalHeaderFooterImages(localHf.headerImage ?? null, asset);
          setStatusMsg('Footer image saved locally on this device (not uploaded to cloud DB).');
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const quizOptions = useMemo(() => {
    const list: Quiz[] = [...quizzes];
    const knownNames = new Set(list.map((q) => q.name));
    for (const r of results) {
      if (r.testTitle && !knownNames.has(r.testTitle)) {
        knownNames.add(r.testTitle);
        list.push({
          id: `virtual-${r.testTitle}`,
          name: r.testTitle,
          subtitle: sheetMeta.subtitle || 'Multiple Choice',
          questionCount: (r.questionCount || r.total || 20) as QuestionCount,
          answerKey: answerKey,
          createdAt: r.timestamp,
          gradeLevel,
          subject: department,
        });
      }
    }
    if (list.length === 0) {
      list.push({
        id: 'default-quiz',
        name: sheetMeta.testTitle || 'Exam',
        subtitle: sheetMeta.subtitle || 'Multiple Choice',
        questionCount: sheetMeta.questionCount || 20,
        answerKey,
        createdAt: new Date().toISOString(),
        gradeLevel,
        subject: department,
      });
    }
    return list;
  }, [quizzes, results, answerKey, sheetMeta, gradeLevel, department]);

  const [selectedQuizId, setSelectedQuizId] = useState<string>(() => {
    if (initialQuizName) {
      const match = quizOptions.find((q) => q.name === initialQuizName);
      if (match) return match.id;
    }
    return quizOptions[0]?.id ?? '';
  });

  const selectedQuiz =
    quizOptions.find((q) => q.id === selectedQuizId) ?? quizOptions[0];

  const sectionOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) {
      const sec = (s.quizClass || s.section || '').trim();
      if (sec) set.add(sec);
    }
    for (const r of results) {
      const sec = (r.quizClass || r.section || '').trim();
      if (sec && sec !== 'Unassigned') set.add(sec);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [students, results]);

  const [selectedSection, setSelectedSection] = useState<string>(initialSection);

  const filteredQuizResults = useMemo(() => {
    const byQuiz = results.filter((r) => r.testTitle === selectedQuiz?.name);
    if (selectedSection === 'ALL') return byQuiz;
    return byQuiz.filter(
      (r) => (r.quizClass || r.section || 'Unassigned') === selectedSection,
    );
  }, [results, selectedQuiz, selectedSection]);

  const filteredStudents = useMemo(() => {
    if (selectedSection === 'ALL') return students;
    return students.filter(
      (s) => (s.quizClass || s.section || 'Unassigned') === selectedSection,
    );
  }, [students, selectedSection]);

  const handleDownloadScoresDocx = () => {
    if (!selectedQuiz) return;
    const sectionLabel =
      selectedSection === 'ALL' ? 'All Sections' : selectedSection;

    const resultByStudentId = new Map<string, SavedScanResult>();
    const resultByName = new Map<string, SavedScanResult>();
    for (const r of filteredQuizResults) {
      if (r.scanmoId && r.scanmoId !== '—') {
        resultByStudentId.set(r.scanmoId.trim(), r);
      }
      resultByName.set((r.fullName || '').trim().toLowerCase(), r);
    }

    const rows: SectionScoreDocxRow[] = [];
    const seenResultIds = new Set<string>();

    for (const s of filteredStudents) {
      const match =
        (s.scanmoId ? resultByStudentId.get(s.scanmoId.trim()) : undefined) ??
        resultByName.get((s.fullName || '').trim().toLowerCase());
      if (match) seenResultIds.add(match.id);
      rows.push({
        scanmoId: s.scanmoId || '—',
        lrn: s.lrn || '—',
        fullName: s.fullName,
        score: match ? match.score : null,
        total: match ? match.total : selectedQuiz.questionCount,
        percentage: match ? match.percentage : null,
        status: match ? match.status : 'Not Yet Scanned',
      });
    }

    for (const r of filteredQuizResults) {
      if (seenResultIds.has(r.id)) continue;
      rows.push({
        scanmoId: r.scanmoId || '—',
        lrn: r.lrn || '—',
        fullName: r.fullName,
        score: r.score,
        total: r.total,
        percentage: r.percentage,
        status: r.status,
      });
    }

    if (rows.length === 0) {
      setStatusMsg('No student scores or roster entries found for that selection.');
      return;
    }

    const blob = buildSectionScoresDocxBlob({
      quizTitle: selectedQuiz.name,
      sectionName: sectionLabel,
      gradeLevel: selectedQuiz.gradeLevel || gradeLevel,
      subject: selectedQuiz.subject || selectedQuiz.department || department,
      teacherName,
      schoolName,
      totalItems: selectedQuiz.questionCount,
      rows,
    });
    const safeQuiz = selectedQuiz.name.replace(/[^a-z0-9._-]+/gi, '_');
    const safeSec = sectionLabel.replace(/[^a-z0-9._-]+/gi, '_');
    triggerBlobDownload(blob, `${safeQuiz}_${safeSec}_Scores_A4.docx`);
    setStatusMsg(`Downloaded Scores A4 DOCX for ${selectedQuiz.name} (${sectionLabel}).`);
  };

  const handleDownloadRemediationPlanDocx = () => {
    if (!selectedQuiz) return;
    if (filteredQuizResults.length === 0) {
      setStatusMsg('No graded papers found for the selected Exam & Section.');
      return;
    }
    const distractorRows = computeDistractorAnalysis(
      filteredQuizResults,
      selectedQuiz.questionCount,
      selectedQuiz.answerKey,
      Boolean(selectedQuiz.includeOptionE),
      selectedQuiz.itemCompetencies,
    );
    const heatmapRows = computeCompetencyHeatmap(distractorRows);
    const atRiskLearners = computeAtRiskWatchlist(filteredQuizResults, 75);
    const mps =
      filteredQuizResults.reduce((acc, r) => acc + r.percentage, 0) /
      Math.max(1, filteredQuizResults.length);
    const blob = buildRemediationPlanDocxBlob({
      quizName: selectedQuiz.name,
      assessmentLabel: selectedQuiz.assessmentType || 'Assessment',
      sectionName: selectedSection === 'ALL' ? 'All Sections' : selectedSection,
      schoolName,
      teacherName,
      mps,
      studentCount: filteredQuizResults.length,
      heatmapRows,
      atRiskLearners,
    });
    const safeQuiz = selectedQuiz.name.replace(/[^a-z0-9._-]+/gi, '_');
    triggerBlobDownload(blob, `${safeQuiz}_KEYPOP_Remediation_Plan.docx`);
    setStatusMsg(`Downloaded Remediation Plan A4 DOCX for ${selectedQuiz.name}.`);
  };

  const handleDownloadResearchChapter4Docx = () => {
    if (!selectedQuiz) return;
    if (filteredQuizResults.length === 0) {
      setStatusMsg('No graded papers found for the selected Exam & Section.');
      return;
    }
    const mps =
      filteredQuizResults.reduce((acc, r) => acc + r.percentage, 0) /
      Math.max(1, filteredQuizResults.length);
    const kr20 = computeKR20Reliability(
      filteredQuizResults,
      selectedQuiz.questionCount,
      selectedQuiz.answerKey,
    );
    const proficiency = computeProficiencyDistribution(filteredQuizResults);
    const preQuiz = selectedQuiz.pairedPreTestId
      ? quizzes.find((q) => q.id === selectedQuiz.pairedPreTestId)
      : quizzes.find(
          (q) =>
            q.id !== selectedQuiz.id &&
            (q.assessmentType === 'pre_test' || /pre[- ]?test/i.test(q.name)),
        );
    const prePost =
      preQuiz && (selectedQuiz.assessmentType === 'post_test' || /post[- ]?test/i.test(selectedQuiz.name))
        ? computePrePostGain(
            preQuiz.name,
            selectedQuiz.name,
            results.filter((r) => r.testTitle === preQuiz.name),
            filteredQuizResults,
          )
        : null;
    const pairedStats = computePairedResearchStats(prePost);
    const blob = buildResearchChapter4DocxBlob({
      quizName: selectedQuiz.name,
      sectionName: selectedSection === 'ALL' ? 'All Sections' : selectedSection,
      schoolName,
      teacherName,
      mps,
      studentCount: filteredQuizResults.length,
      kr20,
      proficiency,
      pairedStats,
      preQuizName: preQuiz?.name,
    });
    const safeQuiz = selectedQuiz.name.replace(/[^a-z0-9._-]+/gi, '_');
    triggerBlobDownload(blob, `${safeQuiz}_KEYPOP_Research_Chapter4.docx`);
    setStatusMsg(`Downloaded Division Research Chapter IV DOCX for ${selectedQuiz.name}.`);
  };

  const handleDownloadDataStatsDocx = () => {
    if (!selectedQuiz) return;
    if (filteredQuizResults.length === 0) {
      setStatusMsg('No graded papers found for the selected Exam & Section.');
      return;
    }
    const calcGroup = (arr: SavedScanResult[]) => {
      const n = arr.length;
      if (n === 0) return { examinees: 0, meanScore: 0, mps: 0, stdDevScore: 0 };
      const meanScore = arr.reduce((a, r) => a + r.score, 0) / n;
      const mps = arr.reduce((a, r) => a + r.percentage, 0) / n;
      const variance =
        n > 1 ? arr.reduce((a, r) => a + (r.score - meanScore) ** 2, 0) / n : 0;
      return { examinees: n, meanScore, mps, stdDevScore: Math.sqrt(variance) };
    };
    const byGrade = new Map<string, SavedScanResult[]>();
    const bySec = new Map<string, { gradeLevel: string; section: string; items: SavedScanResult[] }>();
    for (const r of filteredQuizResults) {
      const g = r.gradeLevel || selectedQuiz.gradeLevel || 'Unassigned';
      const sec = r.quizClass || r.section || 'Unassigned';
      byGrade.set(g, [...(byGrade.get(g) ?? []), r]);
      const k = `${g}::${sec}`;
      const entry = bySec.get(k) ?? { gradeLevel: g, section: sec, items: [] };
      entry.items.push(r);
      bySec.set(k, entry);
    }
    const overallStat = calcGroup(filteredQuizResults);
    const gradeStats = Array.from(byGrade.entries()).map(([gl, arr]) => ({
      gradeLevel: gl,
      ...calcGroup(arr),
      rank: null as number | null,
      deviationFromOverallMean: null as number | null,
    }));
    const sortedGrades = [...gradeStats].sort((a, b) => b.mps - a.mps);
    sortedGrades.forEach((g, idx) => {
      g.rank = idx + 1;
      g.deviationFromOverallMean = g.meanScore - overallStat.meanScore;
    });
    const secRows = Array.from(bySec.values())
      .map((entry) => ({
        gradeLevel: entry.gradeLevel,
        section: entry.section,
        ...calcGroup(entry.items),
        rankGradewide: null as number | null,
        rankSchoolwide: null as number | null,
      }))
      .sort((a, b) => b.mps - a.mps);
    secRows.forEach((s, idx) => {
      s.rankSchoolwide = idx + 1;
      s.rankGradewide =
        secRows.filter((x) => x.gradeLevel === s.gradeLevel && x.mps > s.mps).length + 1;
    });

    const blob = buildSubjectDataStatisticsDocxBlob({
      subject: selectedQuiz.subject || selectedQuiz.department || department || 'General',
      schoolName,
      grades: gradeStats,
      overall: {
        gradeLevel: 'Overall',
        ...overallStat,
        rank: null,
        deviationFromOverallMean: null,
      },
      sectionRows: secRows,
    });
    const safeQuiz = selectedQuiz.name.replace(/[^a-z0-9._-]+/gi, '_');
    triggerBlobDownload(blob, `${safeQuiz}_Data_and_Statistics_A4.docx`);
    setStatusMsg(`Downloaded Data & Statistics A4 DOCX for ${selectedQuiz.name}.`);
  };

  const handleDownloadCsv = (format: 'full' | 'standard') => {
    if (!selectedQuiz) return;
    if (filteredQuizResults.length === 0) {
      setStatusMsg('No graded papers found for the selected Exam & Section.');
      return;
    }
    const label =
      selectedSection === 'ALL'
        ? selectedQuiz.name
        : `${selectedQuiz.name}-${selectedSection}`;
    exportZipGradeCsv(
      format,
      filteredQuizResults,
      label,
      selectedQuiz.questionCount,
      selectedQuiz.answerKey,
      selectedQuiz.createdAt,
    );
    setStatusMsg(
      `Downloaded ${format === 'full' ? 'Full' : 'Standard'} CSV (${filteredQuizResults.length} paper${filteredQuizResults.length === 1 ? '' : 's'}).`,
    );
  };

  const handleDownloadStudentRosterCsv = () => {
    if (filteredStudents.length === 0) {
      setStatusMsg('No students found for the selected section.');
      return;
    }
    const headers = ['Full Name', 'Student ID', 'LRN', 'Grade Level', 'Section'];
    const lines = [
      headers.map(csvEscape).join(','),
      ...filteredStudents.map((s) =>
        [
          s.fullName,
          s.scanmoId,
          s.lrn || '',
          s.gradeLevel || '',
          s.quizClass || s.section || '',
        ]
          .map(csvEscape)
          .join(','),
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const secSlug =
      selectedSection === 'ALL'
        ? 'all-sections'
        : selectedSection.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase();
    triggerBlobDownload(blob, `keypop-students-${secSlug}.csv`);
    setStatusMsg(`Downloaded Student Roster CSV (${filteredStudents.length} students).`);
  };

  const handleDownloadRosterTemplate = () => {
    const csv = [
      'Full Name,Student ID,LRN,Grade Level,Section',
      'Dela Cruz, Juan M.,1001,123456789012,Grade 9,Rizal',
      'Santos, Maria Clara,1002,123456789013,Grade 9,Rizal',
    ].join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    triggerBlobDownload(blob, 'keypop-roster-template.csv');
    setStatusMsg('Downloaded Blank Roster Template CSV.');
  };

  const handleSaveScannedSheetsToFolder = async () => {
    setBusyAction('sheets-folder');
    try {
      const res = await exportLocalSheetsToFolder(userId, results);
      if (res.savedCount === 0) {
        setStatusMsg('No scanned sheet photos stored on this device yet.');
      } else if (res.mode === 'folder') {
        setStatusMsg(`Saved ${res.savedCount} scanned answer sheet image(s) to your chosen folder.`);
      } else {
        setStatusMsg(`Downloaded archive of ${res.savedCount} scanned answer sheet(s).`);
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Folder export cancelled.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadWorkspaceBackup = () => {
    const payload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      userId,
      students,
      results,
      sheetMeta,
      answerKey,
      quizzes,
      ecrSheetUrl,
      ecrScriptUrl,
      ecrSectionLinks,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const dateStr = new Date().toISOString().slice(0, 10);
    triggerBlobDownload(blob, `keypop-backup-${dateStr}.json`);
    setStatusMsg('Downloaded full KeyPop workspace backup (.json).');
  };

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Downloads Center"
      onClick={onClose}
    >
      <div
        className="card"
        style={{
          maxWidth: 'min(1120px, 96vw)',
          width: '96%',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: '1.45rem 1.65rem',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '0.75rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Download size={20} style={{ color: '#15803d' }} />
              <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>
                Downloads Center
              </h2>
            </div>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.84rem', color: '#475569' }}>
              All printable reports, spreadsheets, rosters, answer sheets, and backups in one place.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            aria-label="Close Downloads Center"
          >
            <X size={16} />
          </button>
        </div>

        {/* Exam & Section Filter Bar */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '0.7rem',
            padding: '0.8rem',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 12,
            marginBottom: '1rem',
          }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
            Exam / Quiz
            <select
              className="input"
              value={selectedQuiz?.id ?? ''}
              onChange={(e) => setSelectedQuizId(e.target.value)}
            >
              {quizOptions.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name} ({q.questionCount} items)
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
            Class / Section
            <select
              className="input"
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
            >
              <option value="ALL">All Sections ({students.length} students)</option>
              {sectionOptions.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
          </label>
        </div>

        {statusMsg && (
          <div
            style={{
              marginBottom: '0.9rem',
              padding: '0.6rem 0.85rem',
              borderRadius: 10,
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              color: '#065f46',
              fontSize: '0.84rem',
              fontWeight: 600,
            }}
          >
            {statusMsg}
          </div>
        )}

        {/* Organized Download Categories (2-Column Responsive Grid on Laptop/Website) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
            gap: '0.95rem',
          }}
        >
          {/* 1. Printable A4 DOCX Reports */}
          <div style={{ border: '1px solid #bfdbfe', background: '#f8fafc', borderRadius: 12, padding: '1rem', gridColumn: '1 / -1' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.35rem' }}>
              <FileText size={18} style={{ color: '#1d4ed8' }} />
              <strong style={{ fontSize: '0.98rem', color: '#0f172a' }}>
                1. All Printable Reports (A4 DOCX)
              </strong>
            </div>
            <p style={{ margin: '0 0 0.75rem', fontSize: '0.82rem', color: '#475569' }}>
              Every A4 Word report for <strong>{selectedQuiz?.name}</strong> ({selectedSection === 'ALL' ? 'All Sections' : selectedSection}) — ready to print or submit.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleDownloadScoresDocx}
              >
                <FileText size={14} />
                <span>Student Scores (A4 DOCX)</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  if (!selectedQuiz) return;
                  onClose();
                  onOpenMpsDocxModal(selectedQuiz, selectedSection);
                }}
              >
                <FileText size={14} />
                <span>MPS, Item Analysis &amp; SMART LMS (DOCX)</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleDownloadDataStatsDocx}
              >
                <BarChart3 size={14} />
                <span>Data &amp; Statistics Rankings (A4 DOCX)</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleDownloadRemediationPlanDocx}
              >
                <FileText size={14} />
                <span>Remediation Plan (A4 DOCX)</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleDownloadResearchChapter4Docx}
              >
                <Award size={14} />
                <span>Division Research Chapter IV (A4 DOCX)</span>
              </button>
            </div>
          </div>

          {/* 2. Spreadsheets & Student Rosters */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: '0.9rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.35rem' }}>
              <FileSpreadsheet size={17} style={{ color: '#15803d' }} />
              <strong style={{ fontSize: '0.95rem', color: '#0f172a' }}>
                2. Spreadsheets &amp; Student Rosters (CSV)
              </strong>
            </div>
            <p style={{ margin: '0 0 0.7rem', fontSize: '0.8rem', color: '#64748b' }}>
              Excel / Google Sheets compatible CSV files ({filteredQuizResults.length} graded paper{filteredQuizResults.length === 1 ? '' : 's'} matching filter).
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleDownloadCsv('full')}
              >
                <FileSpreadsheet size={14} />
                <span>Exam Results — Full CSV</span>
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => handleDownloadCsv('standard')}
              >
                <FileSpreadsheet size={14} />
                <span>Exam Results — Standard CSV</span>
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleDownloadStudentRosterCsv}
              >
                <Users size={14} />
                <span>Student Roster CSV</span>
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleDownloadRosterTemplate}
              >
                <Download size={14} />
                <span>Blank Roster Template</span>
              </button>
            </div>
          </div>

          {/* 3. Printable Answer Sheets */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: '0.9rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.35rem' }}>
              <Printer size={17} style={{ color: '#7c3aed' }} />
              <strong style={{ fontSize: '0.95rem', color: '#0f172a' }}>
                3. Answer Sheets (4-Up A4 DOCX / PDF / PNG)
              </strong>
            </div>
            <p style={{ margin: '0 0 0.7rem', fontSize: '0.8rem', color: '#64748b' }}>
              Generate and download 20, 25, 50, or 60-item 4-up A4 answer sheets with pre-filled student names and IDs.
            </p>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                onClose();
                onGoToAnswerSheets();
              }}
            >
              <Printer size={14} />
              <span>Open Answer Sheets Downloads</span>
            </button>
          </div>

          {/* 4. Device Backups & Scanned Sheet Photos */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: '0.9rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.35rem' }}>
              <HardDriveDownload size={17} style={{ color: '#b45309' }} />
              <strong style={{ fontSize: '0.95rem', color: '#0f172a' }}>
                4. Scanned Sheet Photos &amp; Full Backup
              </strong>
            </div>
            <p style={{ margin: '0 0 0.7rem', fontSize: '0.8rem', color: '#64748b' }}>
              Save scanned paper photos to your device folder or download a full JSON backup of your account data.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={busyAction === 'sheets-folder'}
                onClick={() => void handleSaveScannedSheetsToFolder()}
              >
                <FolderDown size={14} />
                <span>
                  {busyAction === 'sheets-folder'
                    ? 'Saving...'
                    : 'Save Scanned Sheets to Folder'}
                </span>
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleDownloadWorkspaceBackup}
              >
                <HardDriveDownload size={14} />
                <span>Full Workspace Backup (.json)</span>
              </button>
            </div>
          </div>
          {/* 5. Website Only: Local Header & Footer Images for A4 DOCX */}
          <div className="web-only-section" style={{ border: '1px solid #bbf7d0', background: '#f0fdf4', borderRadius: 12, padding: '1rem', gridColumn: '1 / -1' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.35rem' }}>
              <ImageIcon size={18} style={{ color: '#15803d' }} />
              <strong style={{ fontSize: '0.96rem', color: '#14532d' }}>
                5. School Header &amp; Footer Images (Website Only &bull; Local Device Storage)
              </strong>
            </div>
            <p style={{ margin: '0 0 0.7rem', fontSize: '0.8rem', color: '#166534' }}>
              Upload your DepEd / School Header and Footer banner images here. Images are saved <strong>strictly locally on this computer</strong> so they never fill up the cloud database.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem' }}>
              <div style={{ background: '#ffffff', border: '1px dashed #86efac', borderRadius: 10, padding: '0.7rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.4rem' }}>Header Banner (.png / .jpg)</div>
                {localHf.headerImage ? (
                  <div>
                    <img src={localHf.headerImage.dataUrl} alt="Header Preview" style={{ width: '100%', maxHeight: 62, objectFit: 'contain', marginBottom: '0.4rem' }} />
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => hdrInputRef.current?.click()}>Change</button>
                      <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => saveLocalHeaderFooterImages(null, localHf.footerImage ?? null)}>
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
                <input ref={hdrInputRef} type="file" accept=".png,.jpg,.jpeg,image/png,image/jpeg" style={{ display: 'none' }} onChange={(e) => handleLocalImageUpload(e, 'header')} />
              </div>

              <div style={{ background: '#ffffff', border: '1px dashed #86efac', borderRadius: 10, padding: '0.7rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.4rem' }}>Footer Banner (.png / .jpg)</div>
                {localHf.footerImage ? (
                  <div>
                    <img src={localHf.footerImage.dataUrl} alt="Footer Preview" style={{ width: '100%', maxHeight: 62, objectFit: 'contain', marginBottom: '0.4rem' }} />
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => ftrInputRef.current?.click()}>Change</button>
                      <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => saveLocalHeaderFooterImages(localHf.headerImage ?? null, null)}>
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
                <input ref={ftrInputRef} type="file" accept=".png,.jpg,.jpeg,image/png,image/jpeg" style={{ display: 'none' }} onChange={(e) => handleLocalImageUpload(e, 'footer')} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
