export type ScanType = 'TIME IN' | 'TIME OUT';
export type ScanMode = 'AUTO' | 'TIME IN' | 'TIME OUT';
export type SexType = 'MALE' | 'FEMALE' | 'UNSPECIFIED';
export type TerminalSelection = 'ALL' | '7' | '8' | '9' | '10';

export interface RosterStudent {
  lrn: string;
  name: string;
  grade: string;
  section: string;
  sex: SexType;
  parentEmail: string;
  parentPhone: string;
  adviserEmail?: string;
  relayUrl?: string;
  photoUrl?: string;
}

export interface QueuedScan {
  id: string;
  eventId: string;
  lrn: string;
  studentName: string;
  grade: string;
  section: string;
  sex: SexType;
  scanType: ScanType;
  punctuality: string;
  timestamp: string;
  parentEmail: string;
  parentPhone: string;
  relayUrl: string;
  scannerPin: string;
  createdAt: number;
  retries: number;
  lastError?: string;
}

export interface ScanApiResponse {
  success: boolean;
  duplicate?: boolean;
  idempotentReplay?: boolean;
  eventId: string;
  scan?: {
    lrn: string;
    studentName: string;
    grade: string;
    section: string;
    sex: SexType;
    scanType: ScanType;
    punctuality: string;
    timestamp: string;
    parentEmail: string;
    parentPhone: string;
  };
  routing?: {
    gradeTerminal: { grade: string; urlConfigured: boolean; ok: boolean; status: number; error?: string };
    adviserRelay: { urlConfigured: boolean; ok: boolean; status: number; error?: string };
    masterHub: { ok: boolean; status: number; error?: string };
  };
  notifications?: {
    sms: {
      triggered: boolean;
      ok?: boolean;
      status: string;
      httpStatus?: number;
      responseBody?: string;
      error?: string;
      reason?: string;
      recipient?: string;
    };
    email: {
      recipient: string | null;
      status: string;
      details: string;
    };
  };
  error?: string;
}

export interface MessageLogEntry {
  id: string;
  timestamp: string;
  lrn: string;
  studentName: string;
  channel: 'SMS' | 'EMAIL' | 'DEPED EMAIL';
  recipient: string;
  status: 'SENT' | 'QUEUED' | 'FAILED' | 'SKIPPED';
  httpStatus?: number;
  details: string;
}

export interface AdviserFeedResponse {
  success: boolean;
  date: string;
  month: string;
  evaluationDaysCount: number;
  summary: {
    maleEnrolled: number;
    femaleEnrolled: number;
    unspecifiedEnrolled: number;
    totalEnrolled: number;
    malePresent: number;
    femalePresent: number;
    unspecifiedPresent: number;
    totalPresent: number;
  };
  groupedRoster: {
    male: Array<RosterStudent & { daily: { timeIn: string; timeOut: string; punctuality: string; present: boolean } }>;
    female: Array<RosterStudent & { daily: { timeIn: string; timeOut: string; punctuality: string; present: boolean } }>;
    unspecified: Array<RosterStudent & { daily: { timeIn: string; timeOut: string; punctuality: string; present: boolean } }>;
  };
  weeklyComparison: Array<{
    week: string;
    schoolDays: number;
    maleAttendance: number;
    femaleAttendance: number;
    maleRate: number;
    femaleRate: number;
  }>;
  arod: Array<{
    lrn: string;
    name: string;
    sex: SexType;
    absences: number;
    maxConsecutiveAbsences: number;
    attendancePct: number;
    reasons: string[];
  }>;
  perfectAttendance: Array<{
    lrn: string;
    name: string;
    sex: SexType;
    daysPresent: number;
    lateCount: number;
    zeroLate: boolean;
  }>;
}

export interface PrincipalFeedResponse {
  success: boolean;
  date: string;
  kpis: {
    totalEnrolled: number;
    totalPresent: number;
    totalAbsent: number;
    attendanceRate: number;
    currentlyInside: number;
    amInside: number;
    pmInside: number;
    lateCount: number;
    earlyDismissalCount: number;
  };
  gradeDistribution: Record<
    string,
    { enrolled: number; present: number; late: number; absent: number; inside: number }
  >;
  sections: Array<{
    grade: string;
    section: string;
    shift: 'AM' | 'PM';
    enrolled: number;
    present: number;
    late: number;
    absent: number;
    rate: number;
  }>;
  messagesHealth: {
    total: number;
    sent: number;
    failed: number;
    recent: MessageLogEntry[];
  };
  terminalHealth: Record<string, 'online' | 'standby'>;
  logs: Array<{
    timestamp: string;
    scannerPin: string;
    lrn: string;
    studentName: string;
    grade: string;
    section: string;
    scanType: 'TIME IN' | 'TIME OUT';
    punctuality: string;
  }>;
}
