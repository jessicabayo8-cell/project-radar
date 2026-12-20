import type { IncomingMessage, ServerResponse } from 'node:http';
import { RADAR_CONFIG } from './_lib/config.js';
import {
  callGasGet,
  cleanGrade,
  cleanLrn,
  cleanSex,
  getManilaParts,
  getQueryParams,
  getRecentMessageLogs,
  sendJson,
  setCors,
  type SexType,
} from './_lib/radar.js';

interface RawLogRow {
  timestamp?: string;
  scannerPin?: string;
  lrn?: string;
  studentName?: string;
  name?: string;
  grade?: string;
  section?: string;
  scanType?: string;
  type?: string;
  punctuality?: string;
  status?: string;
}

interface NormalizedLog {
  timestamp: string;
  scannerPin: string;
  lrn: string;
  studentName: string;
  grade: string;
  section: string;
  scanType: 'TIME IN' | 'TIME OUT';
  punctuality: string;
  dateYmd: string;
  sortTs: number;
}

function toYmdManila(tsStr: string): string {
  if (!tsStr) return '';
  const isoMatch = tsStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const mdyMatch = tsStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (mdyMatch) {
    return `${mdyMatch[3]}-${mdyMatch[1].padStart(2, '0')}-${mdyMatch[2].padStart(2, '0')}`;
  }
  const parsed = new Date(tsStr);
  if (!isNaN(parsed.getTime())) {
    return getManilaParts(parsed).dateYmd;
  }
  return '';
}

function normalizeLogs(
  rows: RawLogRow[],
  rosterMap: Record<string, { name: string; grade: string; section: string; sex: SexType }>,
  fallbackGrade = ''
): NormalizedLog[] {
  const out: NormalizedLog[] = [];
  for (const r of rows) {
    const lrn = cleanLrn(r.lrn);
    const ts = String(r.timestamp || '').trim();
    if (!lrn || !ts) continue;
    const rawType = String(r.scanType || r.type || 'TIME IN').trim().toUpperCase();
    const scanType: 'TIME IN' | 'TIME OUT' =
      rawType.includes('OUT') ? 'TIME OUT' : 'TIME IN';
    const stu = rosterMap[lrn];
    const grade = stu?.grade || cleanGrade(r.grade) || fallbackGrade;
    const section = (stu?.section || String(r.section || 'UNASSIGNED')).trim().toUpperCase();
    const studentName = (stu?.name || String(r.studentName || r.name || `STUDENT ${lrn}`))
      .trim()
      .toUpperCase();
    const punctuality = String(r.punctuality || r.status || 'ON TIME')
      .trim()
      .toUpperCase();
    const dateYmd = toYmdManila(ts);
    const sortTs = Date.parse(ts) || 0;

    out.push({
      timestamp: ts,
      scannerPin: String(r.scannerPin || 'GATE').trim(),
      lrn,
      studentName,
      grade,
      section,
      scanType,
      punctuality,
      dateYmd,
      sortTs,
    });
  }
  return out;
}

function getSchoolDaysInMonthUpTo(monthYm: string, maxYmd: string): string[] {
  const [yStr, mStr] = monthYm.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!year || !month) return [];
  const daysInMonth = new Date(year, month, 0).getDate();
  const result: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const ymd = `${yStr}-${mStr}-${String(d).padStart(2, '0')}`;
    if (ymd > maxYmd) break;
    const dow = new Date(`${ymd}T12:00:00+08:00`).getDay();
    if (dow >= 1 && dow <= 5) result.push(ymd);
  }
  return result;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method === 'OPTIONS') {
    setCors(res);
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'GET') {
    sendJson(res, 405, { success: false, error: 'Method not allowed.' });
    return;
  }

  const params = getQueryParams(req);
  const mode = String(params.get('mode') || 'principal').toLowerCase();
  const manilaNow = getManilaParts();
  const targetDate = String(params.get('date') || manilaNow.dateYmd).trim();
  const targetMonth = String(params.get('month') || targetDate.slice(0, 7)).trim();
  const filterGrade = cleanGrade(params.get('grade'));
  const filterSection = String(params.get('section') || '').trim().toUpperCase();

  if (mode === 'messages') {
    const logs = getRecentMessageLogs();
    sendJson(res, 200, {
      success: true,
      summary: {
        total: logs.length,
        sent: logs.filter((l) => l.status === 'SENT' || l.status === 'QUEUED').length,
        failed: logs.filter((l) => l.status === 'FAILED').length,
      },
      logs,
    });
    return;
  }

  // Fetch rosters from Master Hub + all 4 Grade Terminals in parallel so no LRN is ever missing
  const grades = ['7', '8', '9', '10'];
  const [rosterRes, ...termRosterRes] = await Promise.all([
    callGasGet<{
      success?: boolean;
      roster?: Record<string, Record<string, unknown>>;
    }>(RADAR_CONFIG.MAIN_SYSTEM_URL, { action: 'getRoster' }, 10000),
    ...grades.map((g) =>
      callGasGet<{
        success?: boolean;
        roster?: Record<string, Record<string, unknown>>;
      }>(RADAR_CONFIG.TERMINAL_URLS[g], { action: 'getRoster', grade: g }, 9000).then(
        (r) => ({ grade: g, res: r })
      )
    ),
  ]);

  const rosterMap: Record<
    string,
    { lrn: string; name: string; grade: string; section: string; sex: SexType }
  > = {};

  const ingestLogRoster = (
    raw: Record<string, Record<string, unknown>> | undefined,
    fallbackGrade = ''
  ) => {
    if (!raw) return;
    for (const [k, info] of Object.entries(raw)) {
      const lrn = cleanLrn(k || info?.lrn);
      if (lrn.length < 4) continue;
      const g = cleanGrade(info?.grade) || fallbackGrade;
      if (!g) continue;
      const existing = rosterMap[lrn];
      const parsedSex = cleanSex(info?.sex || info?.gender);
      rosterMap[lrn] = {
        lrn,
        name: String(info?.name || existing?.name || `STUDENT ${lrn}`).trim().toUpperCase(),
        grade: g || existing?.grade || '',
        section: String(info?.section || existing?.section || 'UNASSIGNED').trim().toUpperCase(),
        sex: parsedSex !== 'UNSPECIFIED' ? parsedSex : existing?.sex || 'UNSPECIFIED',
      };
    }
  };

  for (const item of termRosterRes) {
    ingestLogRoster(item.res.data?.roster, item.grade);
  }
  ingestLogRoster(rosterRes.data?.roster);

  // Fetch logs from Master Hub + 4 Grade Terminals in parallel
  const dateParam = mode === 'adviser' ? '' : targetDate;

  const [mainLogsRes, ...termLogsRes] = await Promise.all([
    callGasGet<{ success?: boolean; logs?: RawLogRow[] }>(
      RADAR_CONFIG.MAIN_SYSTEM_URL,
      dateParam ? { action: 'getLogs', date: dateParam } : { action: 'getLogs' },
      10000
    ),
    ...grades.map((g) =>
      callGasGet<{ success?: boolean; logs?: RawLogRow[] }>(
        RADAR_CONFIG.TERMINAL_URLS[g],
        dateParam
          ? { action: 'getLogs', date: dateParam, grade: g }
          : { action: 'getLogs', grade: g },
        9000
      ).then((r) => ({ grade: g, res: r }))
    ),
  ]);

  const terminalHealth: Record<string, 'online' | 'standby'> = {
    master: mainLogsRes.ok ? 'online' : 'standby',
  };

  const allRawNormalized: NormalizedLog[] = [];
  if (Array.isArray(mainLogsRes.data?.logs)) {
    allRawNormalized.push(...normalizeLogs(mainLogsRes.data.logs, rosterMap));
  }
  for (const item of termLogsRes) {
    terminalHealth[item.grade] = item.res.ok ? 'online' : 'standby';
    if (Array.isArray(item.res.data?.logs)) {
      allRawNormalized.push(
        ...normalizeLogs(item.res.data.logs, rosterMap, item.grade)
      );
    }
  }

  // Deduplicate logs
  const seen = new Set<string>();
  const dedupLogs: NormalizedLog[] = [];
  for (const log of allRawNormalized) {
    const key = `${log.lrn}|${log.scanType}|${log.timestamp}`;
    if (seen.has(key)) continue;
    seen.add(key);
    dedupLogs.push(log);
  }
  dedupLogs.sort((a, b) => b.sortTs - a.sortTs);

  // ADVISER MODE (SF2-Ready Male/Female grouping, Weekly Bar Graph, AROD, Perfect Attendance)
  if (mode === 'adviser') {
    const consecThreshold = Math.max(1, Number(params.get('consecThreshold') || 3));
    const cumThreshold = Math.max(1, Number(params.get('cumThreshold') || 5));
    const pctThreshold = Math.max(1, Number(params.get('pctThreshold') || 20));

    const sectionStudents = Object.values(rosterMap).filter((st) => {
      if (filterGrade && st.grade !== filterGrade) return false;
      if (filterSection && st.section !== filterSection) return false;
      return true;
    });

    const sortAlpha = (
      a: { name: string },
      b: { name: string }
    ) => a.name.localeCompare(b.name);

    const maleStudents = sectionStudents.filter((s) => s.sex === 'MALE').sort(sortAlpha);
    const femaleStudents = sectionStudents.filter((s) => s.sex === 'FEMALE').sort(sortAlpha);
    const unspecifiedStudents = sectionStudents
      .filter((s) => s.sex === 'UNSPECIFIED')
      .sort(sortAlpha);

    // Daily status for targetDate
    const dailyLogs = dedupLogs.filter((l) => l.dateYmd === targetDate);
    const dailyByLrn: Record<
      string,
      { timeIn: string; timeOut: string; punctuality: string; present: boolean }
    > = {};
    for (const l of dailyLogs) {
      if (!dailyByLrn[l.lrn]) {
        dailyByLrn[l.lrn] = { timeIn: '', timeOut: '', punctuality: 'ABSENT', present: false };
      }
      dailyByLrn[l.lrn].present = true;
      if (l.scanType === 'TIME IN' && !dailyByLrn[l.lrn].timeIn) {
        dailyByLrn[l.lrn].timeIn = l.timestamp;
        dailyByLrn[l.lrn].punctuality = l.punctuality;
      } else if (l.scanType === 'TIME OUT') {
        dailyByLrn[l.lrn].timeOut = l.timestamp;
      }
    }

    const malePresent = maleStudents.filter((s) => dailyByLrn[s.lrn]?.present).length;
    const femalePresent = femaleStudents.filter((s) => dailyByLrn[s.lrn]?.present).length;
    const unspecifiedPresent = unspecifiedStudents.filter(
      (s) => dailyByLrn[s.lrn]?.present
    ).length;

    // Monthly analytics for Weekly Male vs Female bar graph, AROD, and Perfect Attendance
    const monthLogs = dedupLogs.filter(
      (l) => l.dateYmd.startsWith(targetMonth) && l.scanType === 'TIME IN'
    );
    const presentDaysByLrn: Record<string, Set<string>> = {};
    const lateDaysByLrn: Record<string, Set<string>> = {};
    const activeDatesInMonthSet = new Set<string>();

    for (const l of monthLogs) {
      activeDatesInMonthSet.add(l.dateYmd);
      if (!presentDaysByLrn[l.lrn]) presentDaysByLrn[l.lrn] = new Set();
      presentDaysByLrn[l.lrn].add(l.dateYmd);
      if (l.punctuality.includes('LATE')) {
        if (!lateDaysByLrn[l.lrn]) lateDaysByLrn[l.lrn] = new Set();
        lateDaysByLrn[l.lrn].add(l.dateYmd);
      }
    }

    // School days in month up to today (or active logged dates if none yet)
    const schoolDays = getSchoolDaysInMonthUpTo(targetMonth, manilaNow.dateYmd);
    const evaluationDays =
      schoolDays.length > 0
        ? schoolDays
        : Array.from(activeDatesInMonthSet).sort();

    // Weekly Male vs Female comparison (Weeks 1..4)
    const weeklyComparison = [1, 2, 3, 4].map((w) => {
      const startDay = (w - 1) * 7 + 1;
      const endDay = w === 4 ? 31 : w * 7;
      const weekDates = evaluationDays.filter((ymd) => {
        const dayNum = Number(ymd.slice(8, 10));
        return dayNum >= startDay && dayNum <= endDay;
      });
      let maleCount = 0;
      let femaleCount = 0;
      for (const ymd of weekDates) {
        maleCount += maleStudents.filter((s) => presentDaysByLrn[s.lrn]?.has(ymd)).length;
        femaleCount += femaleStudents.filter((s) => presentDaysByLrn[s.lrn]?.has(ymd)).length;
      }
      const denomMale = maleStudents.length * Math.max(1, weekDates.length);
      const denomFemale = femaleStudents.length * Math.max(1, weekDates.length);
      return {
        week: `Week ${w}`,
        schoolDays: weekDates.length,
        maleAttendance: maleCount,
        femaleAttendance: femaleCount,
        maleRate: denomMale > 0 ? Math.round((maleCount / denomMale) * 100) : 0,
        femaleRate: denomFemale > 0 ? Math.round((femaleCount / denomFemale) * 100) : 0,
      };
    });

    // AROD & Perfect Attendance
    const arodList: Array<{
      lrn: string;
      name: string;
      sex: SexType;
      absences: number;
      maxConsecutiveAbsences: number;
      attendancePct: number;
      reasons: string[];
    }> = [];

    const perfectAttendanceList: Array<{
      lrn: string;
      name: string;
      sex: SexType;
      daysPresent: number;
      lateCount: number;
      zeroLate: boolean;
    }> = [];

    const totalEvalDays = evaluationDays.length;

    for (const st of [...maleStudents, ...femaleStudents, ...unspecifiedStudents]) {
      const pSet = presentDaysByLrn[st.lrn] || new Set<string>();
      const lSet = lateDaysByLrn[st.lrn] || new Set<string>();
      let absences = 0;
      let maxConsec = 0;
      let curConsec = 0;

      for (const ymd of evaluationDays) {
        if (pSet.has(ymd)) {
          curConsec = 0;
        } else {
          absences++;
          curConsec++;
          if (curConsec > maxConsec) maxConsec = curConsec;
        }
      }

      const attendancePct =
        totalEvalDays > 0
          ? Math.round(((totalEvalDays - absences) / totalEvalDays) * 100)
          : 100;
      const absenceRate = totalEvalDays > 0 ? (absences / totalEvalDays) * 100 : 0;

      const reasons: string[] = [];
      if (maxConsec >= consecThreshold) {
        reasons.push(`${maxConsec} consecutive absences`);
      }
      if (absences >= cumThreshold) {
        reasons.push(`${absences} cumulative absences`);
      }
      if (totalEvalDays >= 5 && absenceRate >= pctThreshold) {
        reasons.push(`${absenceRate.toFixed(0)}% absence rate`);
      }

      if (reasons.length > 0 && activeDatesInMonthSet.size > 0) {
        arodList.push({
          lrn: st.lrn,
          name: st.name,
          sex: st.sex,
          absences,
          maxConsecutiveAbsences: maxConsec,
          attendancePct,
          reasons,
        });
      }

      if (absences === 0) {
        perfectAttendanceList.push({
          lrn: st.lrn,
          name: st.name,
          sex: st.sex,
          daysPresent: pSet.size,
          lateCount: lSet.size,
          zeroLate: lSet.size === 0,
        });
      }
    }

    sendJson(res, 200, {
      success: true,
      mode: 'adviser',
      date: targetDate,
      month: targetMonth,
      evaluationDaysCount: totalEvalDays,
      summary: {
        maleEnrolled: maleStudents.length,
        femaleEnrolled: femaleStudents.length,
        unspecifiedEnrolled: unspecifiedStudents.length,
        totalEnrolled: sectionStudents.length,
        malePresent,
        femalePresent,
        unspecifiedPresent,
        totalPresent: malePresent + femalePresent + unspecifiedPresent,
      },
      groupedRoster: {
        male: maleStudents.map((s) => ({
          ...s,
          daily: dailyByLrn[s.lrn] || {
            timeIn: '',
            timeOut: '',
            punctuality: 'ABSENT',
            present: false,
          },
        })),
        female: femaleStudents.map((s) => ({
          ...s,
          daily: dailyByLrn[s.lrn] || {
            timeIn: '',
            timeOut: '',
            punctuality: 'ABSENT',
            present: false,
          },
        })),
        unspecified: unspecifiedStudents.map((s) => ({
          ...s,
          daily: dailyByLrn[s.lrn] || {
            timeIn: '',
            timeOut: '',
            punctuality: 'ABSENT',
            present: false,
          },
        })),
      },
      weeklyComparison,
      arod: arodList,
      perfectAttendance: perfectAttendanceList,
    });
    return;
  }

  // PRINCIPAL MONITORING MODE
  const todayLogs = dedupLogs.filter((l) => l.dateYmd === targetDate);
  const studentStatus: Record<
    string,
    {
      present: boolean;
      inside: boolean;
      late: boolean;
      early: boolean;
      timeIn: string;
      timeOut: string;
    }
  > = {};

  // Chronological order for accurate inside-campus state
  const chrono = [...todayLogs].sort((a, b) => a.sortTs - b.sortTs);
  for (const l of chrono) {
    if (!studentStatus[l.lrn]) {
      studentStatus[l.lrn] = {
        present: false,
        inside: false,
        late: false,
        early: false,
        timeIn: '',
        timeOut: '',
      };
    }
    const st = studentStatus[l.lrn];
    st.present = true;
    if (l.scanType === 'TIME IN') {
      if (!st.timeIn) st.timeIn = l.timestamp;
      st.inside = true;
      if (l.punctuality.includes('LATE')) st.late = true;
    } else {
      st.timeOut = l.timestamp;
      st.inside = false;
      if (l.punctuality.includes('EARLY')) st.early = true;
    }
  }

  const gradeDistribution: Record<
    string,
    { enrolled: number; present: number; late: number; absent: number; inside: number }
  > = {
    '7': { enrolled: 0, present: 0, late: 0, absent: 0, inside: 0 },
    '8': { enrolled: 0, present: 0, late: 0, absent: 0, inside: 0 },
    '9': { enrolled: 0, present: 0, late: 0, absent: 0, inside: 0 },
    '10': { enrolled: 0, present: 0, late: 0, absent: 0, inside: 0 },
  };

  const sectionMap: Record<
    string,
    {
      grade: string;
      section: string;
      shift: 'AM' | 'PM';
      enrolled: number;
      present: number;
      late: number;
      absent: number;
      rate: number;
    }
  > = {};

  let totalEnrolled = 0;
  let totalPresent = 0;
  let totalInside = 0;
  let amInside = 0;
  let pmInside = 0;
  let totalLate = 0;
  let totalEarly = 0;

  for (const stu of Object.values(rosterMap)) {
    totalEnrolled++;
    const g = stu.grade;
    const isAM = g === '7' || g === '9';
    const secKey = `${g}|${stu.section}`;
    if (!sectionMap[secKey]) {
      sectionMap[secKey] = {
        grade: g,
        section: stu.section,
        shift: isAM ? 'AM' : 'PM',
        enrolled: 0,
        present: 0,
        late: 0,
        absent: 0,
        rate: 0,
      };
    }
    sectionMap[secKey].enrolled++;
    if (gradeDistribution[g]) gradeDistribution[g].enrolled++;

    const st = studentStatus[stu.lrn];
    if (st?.present) {
      totalPresent++;
      sectionMap[secKey].present++;
      if (gradeDistribution[g]) gradeDistribution[g].present++;
      if (st.inside) {
        totalInside++;
        if (isAM) amInside++;
        else pmInside++;
        if (gradeDistribution[g]) gradeDistribution[g].inside++;
      }
      if (st.late) {
        totalLate++;
        sectionMap[secKey].late++;
        if (gradeDistribution[g]) gradeDistribution[g].late++;
      }
      if (st.early) totalEarly++;
    } else {
      sectionMap[secKey].absent++;
      if (gradeDistribution[g]) gradeDistribution[g].absent++;
    }
  }

  const sections = Object.values(sectionMap)
    .map((sec) => ({
      ...sec,
      rate: sec.enrolled > 0 ? Math.round((sec.present / sec.enrolled) * 100) : 0,
    }))
    .sort((a, b) => Number(a.grade) - Number(b.grade) || a.section.localeCompare(b.section));

  const msgLogs = getRecentMessageLogs();
  const msgSent = msgLogs.filter((m) => m.status === 'SENT' || m.status === 'QUEUED').length;
  const msgFailed = msgLogs.filter((m) => m.status === 'FAILED').length;

  sendJson(res, 200, {
    success: true,
    mode: 'principal',
    date: targetDate,
    kpis: {
      totalEnrolled,
      totalPresent,
      totalAbsent: Math.max(0, totalEnrolled - totalPresent),
      attendanceRate:
        totalEnrolled > 0 ? Number(((totalPresent / totalEnrolled) * 100).toFixed(1)) : 0,
      currentlyInside: totalInside,
      amInside,
      pmInside,
      lateCount: totalLate,
      earlyDismissalCount: totalEarly,
    },
    gradeDistribution,
    sections,
    messagesHealth: {
      total: msgLogs.length,
      sent: msgSent,
      failed: msgFailed,
      recent: msgLogs.slice(0, 40),
    },
    terminalHealth,
    logs: todayLogs.slice(0, 200),
  });
}
