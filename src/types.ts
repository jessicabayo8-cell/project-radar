export type AnswerOption = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'T';

export const ANSWER_OPTIONS: readonly AnswerOption[] = ['A', 'B', 'C', 'D'] as const;
export const ANSWER_OPTIONS_5: readonly AnswerOption[] = ['A', 'B', 'C', 'D', 'E'] as const;
export const ANSWER_OPTIONS_6: readonly AnswerOption[] = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
export const TRUE_FALSE_OPTIONS: readonly AnswerOption[] = ['T', 'F'] as const;

export type TestSectionType = 'multiple_choice' | 'true_false' | 'matching';

export interface TestSection {
  id: string;
  title: string;
  type: TestSectionType;
  startQuestion: number;
  endQuestion: number;
  optionCount?: 4 | 5 | 6;
}

export function getAnswerOptions(includeOptionE?: boolean): readonly AnswerOption[] {
  return includeOptionE ? ANSWER_OPTIONS_5 : ANSWER_OPTIONS;
}

export type QuestionCount = 20 | 25 | 50 | 60;

export type AssessmentType =
  | 'quiz'
  | 'pre_test'
  | 'post_test'
  | 'long_quiz'
  | 'summative_test'
  | 'term_exam';

export const ASSESSMENT_TYPE_LABELS: Record<AssessmentType, string> = {
  pre_test: 'Pre-Test',
  post_test: 'Post-Test',
  long_quiz: 'Long Quiz',
  summative_test: 'Summative Test',
  term_exam: 'Term Exam',
  quiz: 'Quiz',
};
export const QUESTION_COUNT_OPTIONS: readonly QuestionCount[] = [20, 25, 50, 60] as const;

export type AnswerKey = Record<number, AnswerOption | null>;

export type NavTab = 'home' | 'quizzes' | 'classes' | 'students' | 'sheets' | 'reports' | 'account' | 'about';

export type MarkStatus = 'correct' | 'incorrect' | 'blank' | 'ambiguous';

export type ScanStatus = 'Scanned' | 'Needs Review';

export interface Point2D {
  x: number;
  y: number;
}

export interface CornerQuad {
  tl: Point2D;
  tr: Point2D;
  bl: Point2D;
  br: Point2D;
}

export interface StudentRecord {
  id: string;
  scanmoId: string;
  lrn: string;
  firstName: string;
  lastName: string;
  fullName: string;
  gradeLevel: string;
  section: string;
  quizClass: string;
  schoolId?: string;
  departments?: string[];
  addedByUserId?: string;
  updatedAt?: string;
}

export interface BubbleMeasurement {
  option: AnswerOption;
  darkness: number;
  fillRatio: number;
}

export interface IdDigitMeasurement {
  digit: number;
  darkness: number;
  fillRatio: number;
}

export interface IdColumnReadout {
  columnIndex: number;
  detectedDigit: number | null;
  status: 'ok' | 'blank' | 'ambiguous';
  digits: IdDigitMeasurement[];
}

export interface QuestionReadout {
  question: number;
  detected: AnswerOption | null;
  markedOptions: AnswerOption[];
  correctOption: AnswerOption | null;
  status: MarkStatus;
  confidence: number;
  bubbles: BubbleMeasurement[];
  overridden?: boolean;
}

export interface ScanAnalysis {
  questionCount: QuestionCount;
  detectedFormCount: QuestionCount | null;
  corners: CornerQuad;
  cornerConfidence: number;
  cornersAutoDetected: boolean;
  originalOverlayUrl: string;
  annotatedRectifiedUrl: string;
  detectedScanmoId: string | null;
  idColumnReadouts: IdColumnReadout[];
  readouts: QuestionReadout[];
  score: number;
  total: number;
  percentage: number;
  correctCount: number;
  incorrectCount: number;
  blankCount: number;
  ambiguousCount: number;
  status: ScanStatus;
  warnings: string[];
}

export interface SavedScanResult {
  id: string;
  scanmoId: string;
  lrn: string;
  firstName: string;
  lastName: string;
  fullName: string;
  gradeLevel: string;
  section: string;
  quizClass: string;
  testTitle: string;
  questionCount: QuestionCount;
  score: number;
  total: number;
  percentage: number;
  timestamp: string;
  status: ScanStatus;
  capturedImageUrl?: string;
  schoolId?: string;
  schoolName?: string;
  department?: string;
  scannedByUserId?: string;
  readouts: Array<{
    question: number;
    selected: AnswerOption | null;
    correct: AnswerOption | null;
    status: MarkStatus;
  }>;
}

export interface SheetMetadata {
  testTitle: string;
  subtitle: string;
  subject?: string;
  gradeSection?: string;
  questionCount: QuestionCount;
  includeOptionE?: boolean;
  sections?: TestSection[];
}

export interface CompetencyEntry {
  id: string;
  code?: string;
  competency: string;
  keywords: string[];
  term: string;
  sourceFile: string;
}

export interface CurriculumLawBank {
  id: string;
  term: string;
  subject?: string;
  fileName: string;
  uploadedAt: string;
  competencies: CompetencyEntry[];
}

export interface MappedItemCompetency {
  competency: string;
  code?: string;
  questionText?: string;
  sourceFile?: string;
  confidence?: number;
}

/** A single quiz stored in the system (like a ZipGrade quiz). */
export interface Quiz {
  id: string;
  name: string;
  questionCount: QuestionCount;
  includeOptionE?: boolean;
  assessmentType?: AssessmentType;
  pairedPreTestId?: string;
  subject?: string;
  sections?: TestSection[];
  department?: string;
  gradeLevel?: string;
  assignedClasses?: string[];
  term?: string;
  schoolYear?: string;
  schoolName?: string;
  subjectTeacher?: string;
  lawFileName?: string;
  assessmentFileName?: string;
  itemCompetencies?: Record<number, MappedItemCompetency>;
  answerKey: AnswerKey;
  createdAt: string;
  subtitle: string;
}

export interface EcrSectionLink {
  sheetUrl?: string;
  scriptUrl?: string;
}

export interface LockedStudentSession {
  id: string;
  quizId: string;
  quizName: string;
  studentId: string;
  fullName: string;
  gradeLevel: string;
  section: string;
  warningsCount: number;
  reason: string;
  lockedAt: string;
  status: 'locked' | 'unlocked';
  unlockedAt?: string;
}
