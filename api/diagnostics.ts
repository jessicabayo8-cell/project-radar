import type { IncomingMessage, ServerResponse } from 'node:http';
import { RADAR_CONFIG } from './_lib/config.js';
import {
  buildFilipinoEmailContent,
  callGasGet,
  callGasPost,
  dispatchSmsGate,
  formatPHMobileNumber,
  getManilaParts,
  getPublicBaseUrl,
  getRecentMessageLogs,
  isAdminAuthorized,
  isValidPHMobile,
  normalizeEmail,
  readJsonBody,
  recordMessageLog,
  sendJson,
  setCors,
} from './_lib/radar.js';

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

  if (!isAdminAuthorized(req)) {
    sendJson(res, 401, {
      success: false,
      error: 'Unauthorized. Provide valid X-Radar-Admin-Token.',
    });
    return;
  }

  if (req.method === 'GET') {
    const endpoints: Array<{ key: string; url: string }> = [
      { key: 'masterHub', url: RADAR_CONFIG.MAIN_SYSTEM_URL },
      { key: 'terminal7', url: RADAR_CONFIG.TERMINAL_URLS['7'] },
      { key: 'terminal8', url: RADAR_CONFIG.TERMINAL_URLS['8'] },
      { key: 'terminal9', url: RADAR_CONFIG.TERMINAL_URLS['9'] },
      { key: 'terminal10', url: RADAR_CONFIG.TERMINAL_URLS['10'] },
    ];

    const checks = await Promise.all(
      endpoints.map(async (ep) => {
        const start = Date.now();
        const r = await callGasGet(ep.url, { action: 'getLogs' }, 7000);
        return {
          key: ep.key,
          ok: r.ok,
          httpStatus: r.status,
          latencyMs: Date.now() - start,
          error: r.error || null,
        };
      })
    );

    const smsConfigured = Boolean(
      RADAR_CONFIG.SMSGATE_URL &&
        RADAR_CONFIG.SMSGATE_USER &&
        RADAR_CONFIG.SMSGATE_PASS
    );

    sendJson(res, 200, {
      success: true,
      timestamp: getManilaParts().timestampStr,
      smsgate: {
        url: RADAR_CONFIG.SMSGATE_URL,
        credentialsConfigured: smsConfigured,
        userPreview: RADAR_CONFIG.SMSGATE_USER
          ? `${RADAR_CONFIG.SMSGATE_USER.slice(0, 2)}***`
          : null,
      },
      gasEndpoints: checks,
      recentMessages: getRecentMessageLogs().slice(0, 30),
    });
    return;
  }

  if (req.method === 'POST') {
    let body: {
      action?: 'test_sms' | 'test_email' | 'verify_passcode';
      phone?: string;
      email?: string;
      relayUrl?: string;
      grade?: string;
      passcode?: string;
    };

    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { success: false, error: 'Invalid JSON body.' });
      return;
    }

    if (body.action === 'verify_passcode') {
      const ok = String(body.passcode || '') === RADAR_CONFIG.GATE_PASSCODE;
      sendJson(res, ok ? 200 : 401, { success: ok });
      return;
    }

    const manila = getManilaParts();

    if (body.action === 'test_sms') {
      const phone = formatPHMobileNumber(body.phone);
      if (!isValidPHMobile(phone)) {
        sendJson(res, 400, {
          success: false,
          error: 'Invalid PH mobile number. Expected 09XXXXXXXXX.',
        });
        return;
      }

      const msg = `[LPCAANHS - Project RADAR] Diagnostic Test SMS (${manila.timestampStr}). If you received this, SMSGate is connected.`;
      const smsRes = await dispatchSmsGate(phone, msg);

      recordMessageLog({
        id: `diag_sms_${Date.now()}`,
        timestamp: manila.timestampStr,
        lrn: 'DIAGNOSTIC',
        studentName: 'TEST SMS',
        channel: 'SMS',
        recipient: phone,
        status: smsRes.status,
        httpStatus: smsRes.httpStatus,
        details: smsRes.ok
          ? `TEST OK (HTTP ${smsRes.httpStatus}): ${smsRes.responseBody}`
          : `TEST FAILED (HTTP ${smsRes.httpStatus}): ${smsRes.error || smsRes.responseBody}`,
        payload: { phone, message: msg },
      });

      sendJson(res, smsRes.ok ? 200 : 502, {
        success: smsRes.ok,
        phone,
        ...smsRes,
      });
      return;
    }

    if (body.action === 'test_email') {
      const email = normalizeEmail(body.email);
      if (!email) {
        sendJson(res, 400, {
          success: false,
          error: 'Valid parentEmail / recipient email is required.',
        });
        return;
      }

      const emailBody = buildFilipinoEmailContent({
        lrn: '000000000000',
        studentName: 'DIAGNOSTIC TEST LEARNER',
        grade: body.grade || '9',
        section: 'DIPLOMACY',
        scanType: 'TIME IN',
        punctuality: 'ON TIME (AM)',
        timestamp: manila.timestampStr,
        portalBaseUrl: getPublicBaseUrl(req),
      });

      const targetRelay =
        body.relayUrl && body.relayUrl.startsWith('http')
          ? body.relayUrl
          : RADAR_CONFIG.TERMINAL_URLS[body.grade || '9'] ||
            RADAR_CONFIG.MAIN_SYSTEM_URL;

      const gasRes = await callGasPost(targetRelay, {
        timestamp: manila.timestampStr,
        lrn: '000000000000',
        studentName: 'DIAGNOSTIC TEST LEARNER',
        grade: body.grade || '9',
        section: 'DIPLOMACY',
        scanType: 'TIME IN',
        punctuality: 'ON TIME (AM)',
        parentEmail: email,
        relayUrl: '',
        fromMainSystem: false,
        messageBody: emailBody.messageBody,
        htmlEmailBody: emailBody.htmlEmailBody,
      });

      recordMessageLog({
        id: `diag_email_${Date.now()}`,
        timestamp: manila.timestampStr,
        lrn: 'DIAGNOSTIC',
        studentName: 'TEST EMAIL',
        channel: 'DEPED EMAIL',
        recipient: email,
        status: gasRes.ok ? 'SENT' : 'FAILED',
        httpStatus: gasRes.status,
        details: gasRes.ok
          ? `Diagnostic email dispatched via ${targetRelay}`
          : `Failed: ${gasRes.error || gasRes.rawText}`,
      });

      sendJson(res, gasRes.ok ? 200 : 502, {
        success: gasRes.ok,
        recipient: email,
        endpoint: targetRelay,
        httpStatus: gasRes.status,
        response: gasRes.data || gasRes.rawText,
        error: gasRes.error || null,
      });
      return;
    }

    sendJson(res, 400, { success: false, error: 'Unknown diagnostic action.' });
    return;
  }

  sendJson(res, 405, { success: false, error: 'Method not allowed.' });
}
