import type { IncomingMessage, ServerResponse } from 'node:http';
import { RADAR_CONFIG } from './_lib/config.js';
import {
  buildEventId,
  buildFilipinoEmailContent,
  buildFilipinoSmsText,
  callGasGet,
  callGasPost,
  checkIdempotency,
  cleanGrade,
  cleanLrn,
  cleanSex,
  computePunctuality,
  dispatchSmsGate,
  formatPHMobileNumber,
  getManilaParts,
  getPublicBaseUrl,
  isValidPHMobile,
  normalizeEmail,
  readJsonBody,
  recordMessageLog,
  sendJson,
  setCors,
  storeIdempotency,
  type ScanType,
} from './_lib/radar.js';

interface ScanRequestBody {
  lrn?: string;
  studentName?: string;
  grade?: string;
  section?: string;
  sex?: string;
  scanType?: string;
  punctuality?: string;
  timestamp?: string;
  parentEmail?: string;
  parentPhone?: string;
  relayUrl?: string;
  scannerPin?: string;
  eventId?: string;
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

  if (req.method !== 'POST') {
    sendJson(res, 405, { success: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  let body: ScanRequestBody;
  try {
    body = await readJsonBody<ScanRequestBody>(req);
  } catch {
    sendJson(res, 400, { success: false, error: 'Invalid JSON request body.' });
    return;
  }

  const lrn = cleanLrn(body.lrn);
  if (lrn.length < 4) {
    sendJson(res, 400, {
      success: false,
      error: 'Valid LRN (at least 4 digits) is required.',
    });
    return;
  }

  const scanType: ScanType =
    String(body.scanType || 'TIME IN').trim().toUpperCase() === 'TIME OUT'
      ? 'TIME OUT'
      : 'TIME IN';

  const manila = getManilaParts(body.timestamp);
  const timestamp = body.timestamp ? String(body.timestamp).trim() : manila.timestampStr;
  const eventId = body.eventId || buildEventId(manila.dateYmd, lrn, scanType);

  // Server-side idempotency guard
  const cached = checkIdempotency(eventId);
  if (cached.hit) {
    sendJson(res, 200, {
      ...(cached.result as Record<string, unknown>),
      duplicate: true,
      idempotentReplay: true,
      eventId,
    });
    return;
  }

  // Enrich student metadata from Master Hub roster if any critical fields are missing
  let studentName = String(body.studentName || '').trim().toUpperCase();
  let grade = cleanGrade(body.grade);
  let section = String(body.section || '').trim().toUpperCase();
  let sex = cleanSex(body.sex);
  let parentEmail = normalizeEmail(body.parentEmail);
  let parentPhone = formatPHMobileNumber(body.parentPhone);
  let relayUrl = String(body.relayUrl || '').trim();

  if (!studentName || !grade || !section || !parentEmail || !parentPhone || !relayUrl) {
    const rosterRes = await callGasGet<{
      success?: boolean;
      roster?: Record<string, Record<string, unknown>>;
    }>(RADAR_CONFIG.MAIN_SYSTEM_URL, { action: 'getRoster' }, 8000);

    let matched = rosterRes.data?.roster?.[lrn];
    if (!matched) {
      const termUrlsToTry = grade && RADAR_CONFIG.TERMINAL_URLS[grade]
        ? [RADAR_CONFIG.TERMINAL_URLS[grade]]
        : Object.values(RADAR_CONFIG.TERMINAL_URLS);
      const termResults = await Promise.all(
        termUrlsToTry.map((u) =>
          callGasGet<{ success?: boolean; roster?: Record<string, Record<string, unknown>> }>(
            u,
            { action: 'getRoster' },
            6000
          )
        )
      );
      for (const tr of termResults) {
        if (tr.data?.roster?.[lrn]) {
          matched = tr.data.roster[lrn];
          break;
        }
      }
    }

    if (matched) {
      if (!studentName) {
        studentName = String(matched.name || matched.studentName || '').trim().toUpperCase();
      }
      if (!grade) grade = cleanGrade(matched.grade);
      if (!section) section = String(matched.section || '').trim().toUpperCase();
      if (sex === 'UNSPECIFIED') sex = cleanSex(matched.sex || matched.gender);
      if (!parentEmail) parentEmail = normalizeEmail(matched.parentEmail || matched.email);
      if (!parentPhone) parentPhone = formatPHMobileNumber(matched.parentPhone || matched.phone);
      if (!relayUrl) relayUrl = String(matched.relayUrl || '').trim();
    }
  }

  if (!studentName) studentName = `STUDENT ${lrn}`;
  const computedPunct = computePunctuality(manila.totalMins, grade, scanType);
  const punctuality = body.punctuality
    ? String(body.punctuality).trim().toUpperCase()
    : computedPunct.text;

  const isTardy = punctuality.includes('LATE');
  const isEarly = punctuality.includes('EARLY');
  const scannerPin = String(body.scannerPin || `GATE-${grade || 'MAIN'}`).trim();

  const emailContent = buildFilipinoEmailContent({
    lrn,
    studentName,
    grade: grade || '?',
    section: section || 'UNASSIGNED',
    scanType,
    punctuality,
    timestamp,
    portalBaseUrl: getPublicBaseUrl(req),
  });

  const terminalUrl = grade ? RADAR_CONFIG.TERMINAL_URLS[grade] || '' : '';

  // Base payload shared across 3-way fan-out
  const basePayload = {
    eventId,
    timestamp,
    scannerPin,
    lrn,
    studentName,
    grade,
    section,
    sex,
    scanType,
    punctuality,
    parentEmail,
    parentPhone,
    relayUrl,
  };

  // MANDATORY 3-WAY FAN-OUT:
  // 1) Grade Level Terminal (fromMainSystem: true prevents GAS from double-sending SMS/Main)
  // 2) Adviser Sheet / Relay (logs to LIVE_ATTENDANCE + sends Filipino DepEd email + logs MESSAGES_LOG)
  // 3) Master Hub (fromTerminal: true logs to ATTENDANCE_log with daily duplicate guard)
  const terminalPromise = terminalUrl
    ? callGasPost(terminalUrl, {
        ...basePayload,
        fromMainSystem: true,
      })
    : Promise.resolve({
        ok: false,
        status: 0,
        data: null,
        rawText: '',
        error: `No Grade Terminal URL configured for grade "${grade || 'unknown'}"`,
      });

  const adviserPromise =
    relayUrl && relayUrl.startsWith('http')
      ? callGasPost(relayUrl, {
          ...basePayload,
          fromTerminal: true,
          messageBody: emailContent.messageBody,
          htmlEmailBody: emailContent.htmlEmailBody,
        })
      : Promise.resolve({
          ok: false,
          status: 0,
          data: null,
          rawText: '',
          error: 'No Adviser relayUrl configured for this learner',
        });

  const masterPromise = callGasPost(RADAR_CONFIG.MAIN_SYSTEM_URL, {
    ...basePayload,
    fromTerminal: true,
  });

  // Server-side SMSGate dispatch for LATE / EARLY DISMISSAL
  const shouldSendSms = (isTardy || isEarly) && isValidPHMobile(parentPhone);
  const smsMessage = shouldSendSms
    ? buildFilipinoSmsText({
        studentName,
        grade: grade || '?',
        section: section || 'UNASSIGNED',
        timestamp,
        punctuality,
      })
    : '';

  const smsPromise = shouldSendSms
    ? dispatchSmsGate(parentPhone, smsMessage)
    : Promise.resolve(null);

  const [terminalResult, adviserResult, masterResult, smsResult] =
    await Promise.all([
      terminalPromise,
      adviserPromise,
      masterPromise,
      smsPromise,
    ]);

  // Email delivery tracking + fallback when Adviser Relay failed or is missing
  let emailStatus: 'SENT' | 'FAILED' | 'SKIPPED' = 'SKIPPED';
  let emailDetails = 'No parentEmail on record';

  if (parentEmail) {
    if (adviserResult.ok) {
      emailStatus = 'SENT';
      emailDetails = `Sent via Adviser Relay (${scanType} - ${punctuality})`;
    } else if (terminalUrl) {
      // Fallback: trigger Grade Terminal email dispatch without relayUrl so it sends MailApp fallback
      const fallbackRes = await callGasPost(terminalUrl, {
        ...basePayload,
        relayUrl: '',
        fromMainSystem: false,
        fromTerminal: true,
      });
      if (fallbackRes.ok) {
        emailStatus = 'SENT';
        emailDetails = `Sent via Grade ${grade} Terminal Fallback (${adviserResult.error || 'Adviser relay unavailable'})`;
      } else {
        emailStatus = 'FAILED';
        emailDetails = `Adviser Relay failed (${adviserResult.error}); Terminal fallback failed (${fallbackRes.error})`;
      }
    } else {
      emailStatus = 'FAILED';
      emailDetails = adviserResult.error || 'Adviser Relay unavailable and no Grade Terminal fallback';
    }

    recordMessageLog({
      id: `${eventId}_EMAIL`,
      timestamp,
      lrn,
      studentName,
      channel: 'DEPED EMAIL',
      recipient: parentEmail,
      status: emailStatus,
      httpStatus: adviserResult.status || undefined,
      details: emailDetails,
      payload: {
        email: parentEmail,
        subject: emailContent.subject,
        grade,
        section,
        scanType,
        punctuality,
        relayUrl,
      },
    });
  }

  // Record SMSGate result accurately (never fake DISPATCHED on non-2xx)
  let smsStatusPayload: Record<string, unknown> = {
    triggered: shouldSendSms,
    status: shouldSendSms ? 'FAILED' : 'SKIPPED',
    reason: shouldSendSms
      ? ''
      : !isTardy && !isEarly
        ? 'Punctuality is ON TIME (SMS alerts trigger on LATE or EARLY DISMISSAL)'
        : 'Missing or invalid PH mobile number (expected 09XXXXXXXXX)',
  };

  if (smsResult) {
    smsStatusPayload = {
      triggered: true,
      ok: smsResult.ok,
      status: smsResult.status,
      httpStatus: smsResult.httpStatus,
      responseBody: smsResult.responseBody,
      error: smsResult.error,
      recipient: parentPhone,
    };

    recordMessageLog({
      id: `${eventId}_SMS`,
      timestamp,
      lrn,
      studentName,
      channel: 'SMS',
      recipient: parentPhone,
      status: smsResult.status,
      httpStatus: smsResult.httpStatus,
      details: smsResult.ok
        ? `HTTP ${smsResult.httpStatus}: ${smsResult.responseBody || 'Accepted by SMSGate'}`
        : `HTTP ${smsResult.httpStatus}: ${smsResult.error || smsResult.responseBody}`,
      payload: {
        phone: parentPhone,
        message: smsMessage,
        grade,
        section,
        scanType,
        punctuality,
      },
    });
  }

  const isDuplicateFromSheets = Boolean(
    (terminalResult.data as Record<string, unknown> | null)?.duplicate ||
      (adviserResult.data as Record<string, unknown> | null)?.duplicate ||
      (masterResult.data as Record<string, unknown> | null)?.duplicate
  );

  const responsePayload = {
    success: terminalResult.ok || adviserResult.ok || masterResult.ok,
    duplicate: isDuplicateFromSheets,
    eventId,
    scan: {
      lrn,
      studentName,
      grade,
      section,
      sex,
      scanType,
      punctuality,
      timestamp,
      parentEmail,
      parentPhone,
    },
    routing: {
      gradeTerminal: {
        grade,
        urlConfigured: Boolean(terminalUrl),
        ok: terminalResult.ok,
        status: terminalResult.status,
        error: terminalResult.error,
      },
      adviserRelay: {
        urlConfigured: Boolean(relayUrl),
        ok: adviserResult.ok,
        status: adviserResult.status,
        error: adviserResult.error,
      },
      masterHub: {
        ok: masterResult.ok,
        status: masterResult.status,
        error: masterResult.error,
      },
    },
    notifications: {
      sms: smsStatusPayload,
      email: {
        recipient: parentEmail || null,
        status: emailStatus,
        details: emailDetails,
      },
    },
  };

  const allTargetsOk =
    (!terminalUrl || terminalResult.ok) &&
    (!relayUrl || adviserResult.ok) &&
    masterResult.ok;

  if (allTargetsOk) {
    storeIdempotency(eventId, responsePayload);
  }

  sendJson(res, responsePayload.success ? 200 : 502, responsePayload);
}
