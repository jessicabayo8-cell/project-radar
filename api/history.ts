import type { IncomingMessage, ServerResponse } from 'node:http';
import { RADAR_CONFIG } from './_lib/config.js';
import {
  callGasGet,
  cleanGrade,
  cleanLrn,
  getQueryParams,
  sendJson,
  setCors,
} from './_lib/radar.js';

interface HistoryItem {
  timestamp: string;
  scannerPin: string;
  lrn: string;
  studentName: string;
  grade: string;
  section: string;
  scanType: string;
  status: string;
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
  const lrn = cleanLrn(params.get('lrn'));
  if (lrn.length < 4) {
    sendJson(res, 400, {
      success: false,
      error: 'Valid LRN query parameter is required.',
      history: [],
    });
    return;
  }

  // 1. Fetch from Main System first to get student profile, photoUrl, and relayUrl
  const mainRes = await callGasGet<{
    success?: boolean;
    student?: Record<string, unknown>;
    photoUrl?: string;
    history?: Array<Record<string, unknown>>;
  }>(
    RADAR_CONFIG.MAIN_SYSTEM_URL,
    { action: 'getStudentHistory', lrn },
    10000
  );

  const studentProfile = mainRes.data?.student || null;
  const photoUrl =
    String(mainRes.data?.photoUrl || studentProfile?.photoUrl || '').trim();
  const detectedGrade = cleanGrade(studentProfile?.grade);
  const adviserRelayUrl = String(studentProfile?.relayUrl || '').trim();

  // 2. Query Grade Terminal (matched grade or all 4) + Adviser Relay in parallel
  const secondaryRequests: Array<
    Promise<{
      data: {
        success?: boolean;
        student?: Record<string, unknown>;
        history?: Array<Record<string, unknown>>;
      } | null;
    }>
  > = [];

  if (detectedGrade && RADAR_CONFIG.TERMINAL_URLS[detectedGrade]) {
    secondaryRequests.push(
      callGasGet(
        RADAR_CONFIG.TERMINAL_URLS[detectedGrade],
        { action: 'getStudentHistory', lrn },
        8000
      )
    );
  } else {
    for (const url of Object.values(RADAR_CONFIG.TERMINAL_URLS)) {
      secondaryRequests.push(
        callGasGet(url, { action: 'getStudentHistory', lrn }, 7000)
      );
    }
  }

  if (adviserRelayUrl && adviserRelayUrl.startsWith('http')) {
    secondaryRequests.push(
      callGasGet(adviserRelayUrl, { action: 'getStudentHistory', lrn }, 8000)
    );
  }

  const secondaryResults = await Promise.all(secondaryRequests);

  const sources: Array<Array<Record<string, unknown>>> = [];
  if (Array.isArray(mainRes.data?.history)) {
    sources.push(mainRes.data.history);
  }

  let resolvedStudent = studentProfile;
  for (const r of secondaryResults) {
    if (r.data?.success) {
      if (!resolvedStudent && r.data.student) {
        resolvedStudent = r.data.student;
      }
      if (Array.isArray(r.data.history)) {
        sources.push(r.data.history);
      }
    }
  }

  // Strict sheet-only merge & deduplicate
  const seen = new Set<string>();
  const merged: HistoryItem[] = [];

  for (const arr of sources) {
    for (const item of arr) {
      const itemLrn = cleanLrn(item.lrn);
      if (itemLrn && itemLrn !== lrn) continue;

      const ts = String(item.timestamp || '').trim();
      const sType = String(item.scanType || '').trim().toUpperCase();
      const pin = String(item.scannerPin || 'GATE SCANNER').trim();

      if (!ts || (sType !== 'TIME IN' && sType !== 'TIME OUT')) continue;
      if (pin.toUpperCase().includes('SYSTEM AUTO')) continue;

      const dedupKey = `${ts}_${sType}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      merged.push({
        timestamp: ts,
        scannerPin: pin,
        lrn,
        studentName: String(
          item.studentName || resolvedStudent?.name || `STUDENT ${lrn}`
        )
          .trim()
          .toUpperCase(),
        grade: cleanGrade(item.grade || resolvedStudent?.grade),
        section: String(item.section || resolvedStudent?.section || '')
          .trim()
          .toUpperCase(),
        scanType: sType,
        status: String(item.status || item.punctuality || 'ON TIME')
          .trim()
          .toUpperCase(),
      });
    }
  }

  merged.sort((a, b) => {
    const tA = Date.parse(a.timestamp);
    const tB = Date.parse(b.timestamp);
    if (!isNaN(tA) && !isNaN(tB)) return tB - tA;
    return 0;
  });

  sendJson(res, 200, {
    success: true,
    lrn,
    student: resolvedStudent
      ? {
          ...resolvedStudent,
          lrn,
          photoUrl: photoUrl || resolvedStudent.photoUrl || '',
        }
      : null,
    photoUrl,
    history: merged,
  });
}
