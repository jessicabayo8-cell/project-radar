import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  dispatchSmsGate,
  formatPHMobileNumber,
  getManilaParts,
  getRecentMessageLogs,
  isAdminAuthorized,
  isValidPHMobile,
  readJsonBody,
  recordMessageLog,
  sendJson,
  setCors,
} from './_lib/radar.js';

interface SmsRequestBody {
  action?: 'send' | 'test' | 'retry';
  phone?: string;
  message?: string;
  lrn?: string;
  studentName?: string;
  logId?: string;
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
    const logs = getRecentMessageLogs();
    const sent = logs.filter((l) => l.status === 'SENT' || l.status === 'QUEUED').length;
    const failed = logs.filter((l) => l.status === 'FAILED').length;
    sendJson(res, 200, {
      success: true,
      summary: { total: logs.length, sent, failed },
      logs,
    });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { success: false, error: 'Method not allowed.' });
    return;
  }

  let body: SmsRequestBody;
  try {
    body = await readJsonBody<SmsRequestBody>(req);
  } catch {
    sendJson(res, 400, { success: false, error: 'Invalid JSON body.' });
    return;
  }

  const action = body.action || 'send';
  if ((action === 'test' || action === 'retry') && !isAdminAuthorized(req)) {
    sendJson(res, 401, { success: false, error: 'Unauthorized admin token.' });
    return;
  }

  if (action === 'retry' && body.logId) {
    const existing = getRecentMessageLogs().find((l) => l.id === body.logId);
    if (!existing || !existing.payload?.phone || !existing.payload?.message) {
      sendJson(res, 404, {
        success: false,
        error: 'Failed SMS log entry not found or missing original payload.',
      });
      return;
    }

    const retryRes = await dispatchSmsGate(
      existing.payload.phone,
      existing.payload.message
    );
    const manila = getManilaParts();
    recordMessageLog({
      id: `${existing.id}_retry_${Date.now()}`,
      timestamp: manila.timestampStr,
      lrn: existing.lrn,
      studentName: existing.studentName,
      channel: 'SMS',
      recipient: existing.recipient,
      status: retryRes.status,
      httpStatus: retryRes.httpStatus,
      details: retryRes.ok
        ? `RETRY OK (HTTP ${retryRes.httpStatus}): ${retryRes.responseBody}`
        : `RETRY FAILED (HTTP ${retryRes.httpStatus}): ${retryRes.error || retryRes.responseBody}`,
      payload: existing.payload,
    });

    sendJson(res, retryRes.ok ? 200 : 502, {
      success: retryRes.ok,
      ...retryRes,
    });
    return;
  }

  const normalizedPhone = formatPHMobileNumber(body.phone);
  if (!isValidPHMobile(normalizedPhone)) {
    sendJson(res, 400, {
      success: false,
      error: `Invalid PH mobile number "${body.phone || ''}". Must normalize to 09XXXXXXXXX (11 digits).`,
    });
    return;
  }

  const message =
    String(body.message || '').trim() ||
    `[LPCAANHS - Project RADAR] Diagnostic Test SMS (${getManilaParts().timestampStr}). SMSGate server-side relay is working.`;

  const result = await dispatchSmsGate(normalizedPhone, message);
  const manila = getManilaParts();

  recordMessageLog({
    id: `sms_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: manila.timestampStr,
    lrn: String(body.lrn || 'DIAGNOSTIC'),
    studentName: String(body.studentName || 'DIAGNOSTIC TEST'),
    channel: 'SMS',
    recipient: normalizedPhone,
    status: result.status,
    httpStatus: result.httpStatus,
    details: result.ok
      ? `HTTP ${result.httpStatus}: ${result.responseBody || 'Accepted by SMSGate'}`
      : `HTTP ${result.httpStatus}: ${result.error || result.responseBody}`,
    payload: { phone: normalizedPhone, message },
  });

  sendJson(res, result.ok ? 200 : 502, {
    success: result.ok,
    phone: normalizedPhone,
    ...result,
  });
}
