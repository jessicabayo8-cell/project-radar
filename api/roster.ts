import type { IncomingMessage, ServerResponse } from 'node:http';
import { RADAR_CONFIG } from './_lib/config.js';
import {
  callGasGet,
  callGasPost,
  cleanGrade,
  cleanLrn,
  cleanSex,
  formatPHMobileNumber,
  getQueryParams,
  normalizeEmail,
  readJsonBody,
  sendJson,
  setCors,
  type SexType,
} from './_lib/radar.js';

export interface RosterStudent {
  lrn: string;
  name: string;
  grade: string;
  section: string;
  sex: SexType;
  parentEmail: string;
  parentPhone: string;
  adviserEmail: string;
  relayUrl: string;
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

  if (req.method === 'GET') {
    const params = getQueryParams(req);
    const filterGrade = cleanGrade(params.get('grade'));
    const filterSection = String(params.get('section') || '').trim().toUpperCase();

    const gradesToCheck = filterGrade ? [filterGrade] : ['7', '8', '9', '10'];

    const [masterRes, ...termResults] = await Promise.all([
      callGasGet<{
        success?: boolean;
        roster?: Record<string, Record<string, unknown>>;
      }>(RADAR_CONFIG.MAIN_SYSTEM_URL, { action: 'getRoster' }, 10000),
      ...gradesToCheck.map((g) =>
        callGasGet<{
          success?: boolean;
          roster?: Record<string, Record<string, unknown>>;
        }>(RADAR_CONFIG.TERMINAL_URLS[g], { action: 'getRoster', grade: g }, 9000).then(
          (r) => ({ g, r })
        )
      ),
    ]);

    const rosterMap: Record<string, RosterStudent> = {};

    const ingestRoster = (
      rawRoster: Record<string, Record<string, unknown>> | undefined,
      fallbackGrade = ''
    ) => {
      if (!rawRoster) return;
      for (const [rawKey, info] of Object.entries(rawRoster)) {
        const lrn = cleanLrn(rawKey || info?.lrn);
        if (lrn.length < 4) continue;
        const grade = cleanGrade(info?.grade) || fallbackGrade;
        const section = String(info?.section || '').trim().toUpperCase();
        const existing = rosterMap[lrn];
        rosterMap[lrn] = {
          lrn,
          name: String(info?.name || existing?.name || `STUDENT ${lrn}`)
            .trim()
            .toUpperCase(),
          grade: grade || existing?.grade || '',
          section: section || existing?.section || 'UNASSIGNED',
          sex:
            cleanSex(info?.sex || info?.gender) !== 'UNSPECIFIED'
              ? cleanSex(info?.sex || info?.gender)
              : existing?.sex || 'UNSPECIFIED',
          parentEmail:
            normalizeEmail(info?.parentEmail || info?.email) ||
            existing?.parentEmail ||
            '',
          parentPhone:
            formatPHMobileNumber(info?.parentPhone || info?.phone) ||
            existing?.parentPhone ||
            '',
          adviserEmail:
            normalizeEmail(info?.adviserEmail) || existing?.adviserEmail || '',
          relayUrl: String(info?.relayUrl || existing?.relayUrl || '').trim(),
        };
      }
    };

    // Merge Grade Terminals first, then Master Hub (so Master Hub enriches without dropping any Grade Terminal LRN)
    for (const { g, r } of termResults) {
      ingestRoster(r.data?.roster, g);
    }
    ingestRoster(masterRes.data?.roster);

    const filtered: Record<string, RosterStudent> = {};
    for (const [lrn, st] of Object.entries(rosterMap)) {
      if (filterGrade && st.grade !== filterGrade) continue;
      if (filterSection && st.section !== filterSection) continue;
      filtered[lrn] = st;
    }

    sendJson(res, 200, {
      success: true,
      count: Object.keys(filtered).length,
      roster: filtered,
      sourceOk: masterRes.ok,
    });
    return;
  }

  if (req.method === 'POST') {
    let body: {
      section?: string;
      grade?: string;
      adviserEmail?: string;
      relayUrl?: string;
      students?: Array<Record<string, unknown>>;
    };

    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { success: false, error: 'Invalid JSON body.' });
      return;
    }

    const grade = cleanGrade(body.grade);
    const section = String(body.section || '').trim().toUpperCase();
    const students = Array.isArray(body.students) ? body.students : [];

    if (!grade || !section || students.length === 0) {
      sendJson(res, 400, {
        success: false,
        error: 'grade (7-10), section, and non-empty students array are required.',
      });
      return;
    }

    const normalizedStudents = students
      .map((st) => {
        const lrn = cleanLrn(st.lrn);
        if (lrn.length < 4) return null;
        return {
          lrn,
          name: String(st.name || `STUDENT ${lrn}`).trim().toUpperCase(),
          grade: cleanGrade(st.grade) || grade,
          section: String(st.section || section).trim().toUpperCase(),
          sex: cleanSex(st.sex || st.gender),
          parentEmail: normalizeEmail(st.parentEmail || st.email),
          parentPhone: formatPHMobileNumber(st.parentPhone || st.phone),
        };
      })
      .filter(Boolean);

    const payload = {
      action: 'syncAdviserRoster',
      grade,
      section,
      adviserEmail: normalizeEmail(body.adviserEmail),
      relayUrl: String(body.relayUrl || '').trim(),
      students: normalizedStudents,
    };

    const terminalUrl = RADAR_CONFIG.TERMINAL_URLS[grade];
    const [termRes, masterRes] = await Promise.all([
      terminalUrl ? callGasPost(terminalUrl, payload) : Promise.resolve(null),
      callGasPost(RADAR_CONFIG.MAIN_SYSTEM_URL, payload),
    ]);

    sendJson(res, masterRes.ok || termRes?.ok ? 200 : 502, {
      success: Boolean(masterRes.ok || termRes?.ok),
      count: normalizedStudents.length,
      gradeTerminal: termRes ? { ok: termRes.ok, error: termRes.error } : null,
      masterHub: { ok: masterRes.ok, error: masterRes.error },
    });
    return;
  }

  sendJson(res, 405, { success: false, error: 'Method not allowed.' });
}
