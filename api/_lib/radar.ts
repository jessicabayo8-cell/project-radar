import type { IncomingMessage, ServerResponse } from 'node:http';
import { RADAR_CONFIG } from './config.js';

export type ScanType = 'TIME IN' | 'TIME OUT';
export type SexType = 'MALE' | 'FEMALE' | 'UNSPECIFIED';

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
  payload?: {
    phone?: string;
    message?: string;
    email?: string;
    subject?: string;
    grade?: string;
    section?: string;
    scanType?: ScanType;
    punctuality?: string;
    relayUrl?: string;
  };
}

// Warm-instance idempotency cache & recent message log buffer
const processedEvents = new Map<string, { at: number; result: unknown }>();
const recentMessages: MessageLogEntry[] = [];

export function recordMessageLog(entry: MessageLogEntry): void {
  recentMessages.unshift(entry);
  if (recentMessages.length > 250) {
    recentMessages.length = 250;
  }
}

export function getRecentMessageLogs(): MessageLogEntry[] {
  return recentMessages;
}

export function setCors(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Radar-Admin-Token'
  );
}

export function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown
): void {
  setCors(res);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

export async function readJsonBody<T = Record<string, unknown>>(
  req: IncomingMessage
): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        if (!raw) {
          resolve({} as T);
          return;
        }
        resolve(JSON.parse(raw) as T);
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

export function getQueryParams(req: IncomingMessage): URLSearchParams {
  const url = req.url || '/';
  const idx = url.indexOf('?');
  if (idx === -1) return new URLSearchParams();
  return new URLSearchParams(url.slice(idx + 1));
}

export function cleanLrn(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).replace(/[^0-9]/g, '').trim();
}

export function cleanGrade(val: unknown): string {
  const str = String(val || '').trim();
  const match = str.match(/(?:grade|gr\.?|g)?\s*(7|8|9|10)\b/i);
  if (match) return match[1];
  const digits = str.replace(/[^0-9]/g, '');
  if (['7', '8', '9', '10'].includes(digits)) return digits;
  return '';
}

export function cleanSex(val: unknown): SexType {
  const s = String(val || '').trim().toUpperCase();
  if (s === 'M' || s === 'MALE' || s === 'BOY' || s === 'LALAKI') return 'MALE';
  if (s === 'F' || s === 'FEMALE' || s === 'GIRL' || s === 'BABAE') return 'FEMALE';
  return 'UNSPECIFIED';
}

export function formatPHMobileNumber(rawPhone: unknown): string {
  if (!rawPhone) return '';
  const clean = String(rawPhone).replace(/[^0-9]/g, '').trim();
  if (!clean) return '';
  if (clean.startsWith('639') && clean.length === 12) return '0' + clean.substring(2);
  if (clean.startsWith('9') && clean.length === 10) return '0' + clean;
  if (clean.startsWith('09') && clean.length === 11) return clean;
  return clean;
}

export function isValidPHMobile(phone: string): boolean {
  return /^09\d{9}$/.test(phone);
}

export function normalizeEmail(rawEmail: unknown): string {
  const trimmed = String(rawEmail || '').trim();
  if (!trimmed) return '';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed : '';
}

export function getManilaParts(dateInput?: string | Date): {
  dateObj: Date;
  dateYmd: string;
  dateMdy: string;
  timeStr: string;
  timestampStr: string;
  totalMins: number;
} {
  let dateObj = dateInput ? new Date(dateInput) : new Date();
  if (isNaN(dateObj.getTime())) {
    dateObj = new Date();
  }

  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: RADAR_CONFIG.TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = fmt.formatToParts(dateObj);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour24 = Number(get('hour')) % 24;
  const minute = Number(get('minute'));

  const time12 = dateObj.toLocaleTimeString('en-US', {
    timeZone: RADAR_CONFIG.TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const dateYmd = `${year}-${month}-${day}`;
  const dateMdy = `${month}/${day}/${year}`;
  return {
    dateObj,
    dateYmd,
    dateMdy,
    timeStr: time12,
    timestampStr: `${dateMdy} ${time12}`,
    totalMins: hour24 * 60 + minute,
  };
}

export function computePunctuality(
  totalMins: number,
  grade: string,
  scanType: ScanType
): { text: string; isLate: boolean; isEarly: boolean } {
  const isMorning = grade === '7' || grade === '9';

  if (scanType === 'TIME IN') {
    if (isMorning) {
      // Morning Shift: 6:10 AM (370 mins) on time; 6:11 AM+ (371+) LATE
      return totalMins > 370
        ? { text: 'LATE ENTRY (AM)', isLate: true, isEarly: false }
        : { text: 'ON TIME (AM)', isLate: false, isEarly: false };
    }
    // Afternoon Shift: 12:50 PM (770 mins) on time; 12:51 PM+ (771+) LATE
    return totalMins > 770
      ? { text: 'LATE ENTRY (PM)', isLate: true, isEarly: false }
      : { text: 'ON TIME (PM)', isLate: false, isEarly: false };
  }

  // TIME OUT
  if (isMorning) {
    // Morning Early Dismissal before 12:15 PM (735 mins)
    return totalMins < 735
      ? { text: 'EARLY DISMISSAL', isLate: false, isEarly: true }
      : { text: 'ON TIME', isLate: false, isEarly: false };
  }
  // Afternoon Early Dismissal before 6:55 PM (1135 mins)
  return totalMins < 1135
    ? { text: 'EARLY DISMISSAL', isLate: false, isEarly: true }
    : { text: 'ON TIME', isLate: false, isEarly: false };
}

export function buildEventId(
  dateYmd: string,
  lrn: string,
  scanType: ScanType
): string {
  return `${dateYmd}_${lrn}_${scanType}`;
}

export function checkIdempotency(eventId: string): {
  hit: boolean;
  result?: unknown;
} {
  const now = Date.now();
  const existing = processedEvents.get(eventId);
  if (existing && now - existing.at < 24 * 60 * 60 * 1000) {
    return { hit: true, result: existing.result };
  }
  return { hit: false };
}

export function storeIdempotency(eventId: string, result: unknown): void {
  processedEvents.set(eventId, { at: Date.now(), result });
  if (processedEvents.size > 5000) {
    const firstKey = processedEvents.keys().next().value;
    if (firstKey) processedEvents.delete(firstKey);
  }
}

export interface GasResponse<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T | null;
  rawText: string;
  error?: string;
}

function parseJsonOrJsonp<T>(rawText: string): T | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const match = trimmed.match(/^[a-zA-Z_$][a-zA-Z0-9_$]*\(([\s\S]*)\);?\s*$/);
    if (match && match[1]) {
      try {
        return JSON.parse(match[1]) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function callGasGet<T = Record<string, unknown>>(
  baseUrl: string,
  params: Record<string, string>,
  timeoutMs = 15000
): Promise<GasResponse<T>> {
  if (!baseUrl || !baseUrl.startsWith('http')) {
    return { ok: false, status: 0, data: null, rawText: '', error: 'Missing GAS URL' };
  }
  const qs = new URLSearchParams(params).toString();
  const url = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}${qs}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
    });
    const rawText = await resp.text();
    const data = parseJsonOrJsonp<T>(rawText);
    const ok = resp.ok && data !== null && (data as Record<string, unknown>).success !== false;
    return {
      ok,
      status: resp.status,
      data,
      rawText: rawText.slice(0, 500),
      error: ok ? undefined : `GAS HTTP ${resp.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      rawText: '',
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function callGasPost<T = Record<string, unknown>>(
  baseUrl: string,
  payload: unknown,
  timeoutMs = 12000
): Promise<GasResponse<T>> {
  if (!baseUrl || !baseUrl.startsWith('http')) {
    return { ok: false, status: 0, data: null, rawText: '', error: 'Missing GAS URL' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: controller.signal,
    });
    const rawText = await resp.text();
    let data: T | null = null;
    try {
      data = JSON.parse(rawText) as T;
    } catch {
      // Non-JSON response (e.g., GAS HTML permission prompt)
    }
    const logicalSuccess =
      data !== null ? (data as Record<string, unknown>).success !== false : false;
    const ok = resp.ok && logicalSuccess;
    return {
      ok,
      status: resp.status,
      data,
      rawText: rawText.slice(0, 500),
      error: ok
        ? undefined
        : (data && String((data as Record<string, unknown>).error || '')) ||
          `GAS HTTP ${resp.status}: ${rawText.slice(0, 160)}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      rawText: '',
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface SmsDispatchResult {
  ok: boolean;
  status: 'SENT' | 'QUEUED' | 'FAILED' | 'SKIPPED';
  httpStatus: number;
  responseBody: string;
  error?: string;
}

export async function dispatchSmsGate(
  phoneRaw: string,
  message: string
): Promise<SmsDispatchResult> {
  const phone = formatPHMobileNumber(phoneRaw);
  if (!isValidPHMobile(phone)) {
    return {
      ok: false,
      status: 'SKIPPED',
      httpStatus: 0,
      responseBody: '',
      error: `Invalid PH mobile format: "${phoneRaw}" (expected 09XXXXXXXXX)`,
    };
  }

  const { SMSGATE_URL, SMSGATE_USER, SMSGATE_PASS } = RADAR_CONFIG;
  if (!SMSGATE_USER || !SMSGATE_PASS) {
    return {
      ok: false,
      status: 'FAILED',
      httpStatus: 0,
      responseBody: '',
      error:
        'Missing SMSGATE_USER or SMSGATE_PASS environment variables on Vercel.',
    };
  }

  // Normalize SMSGate URL: the Android app shows /mobile/v1, while 3rd-party send endpoint is /3rdparty/v1/message
  let targetSmsUrl = (SMSGATE_URL || 'https://api.sms-gate.app/3rdparty/v1/message').trim().replace(/\/+$/, '');
  if (targetSmsUrl.endsWith('/mobile/v1')) {
    targetSmsUrl = targetSmsUrl.replace(/\/mobile\/v1$/, '/3rdparty/v1/message');
  } else if (targetSmsUrl.endsWith('/3rdparty/v1')) {
    targetSmsUrl = `${targetSmsUrl}/message`;
  }

  const authHeader =
    'Basic ' + Buffer.from(`${SMSGATE_USER}:${SMSGATE_PASS}`).toString('base64');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const resp = await fetch(targetSmsUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      body: JSON.stringify({
        textMessage: { text: message },
        phoneNumbers: [phone],
      }),
      signal: controller.signal,
    });

    const responseBody = await resp.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = JSON.parse(responseBody) as Record<string, unknown>;
    } catch {
      // plain text body
    }

    if (!resp.ok) {
      return {
        ok: false,
        status: 'FAILED',
        httpStatus: resp.status,
        responseBody: responseBody.slice(0, 500),
        error: `SMSGate returned HTTP ${resp.status}`,
      };
    }

    const stateStr = String(parsed?.state || parsed?.status || '').toUpperCase();
    const mappedStatus: 'SENT' | 'QUEUED' =
      stateStr.includes('PEND') || stateStr.includes('QUEUE') ? 'QUEUED' : 'SENT';

    return {
      ok: true,
      status: mappedStatus,
      httpStatus: resp.status,
      responseBody: responseBody.slice(0, 500),
    };
  } catch (err) {
    return {
      ok: false,
      status: 'FAILED',
      httpStatus: 0,
      responseBody: '',
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export function buildFilipinoSmsText(params: {
  studentName: string;
  grade: string;
  section: string;
  timestamp: string;
  punctuality: string;
}): string {
  const gradeSection = `Baitang ${params.grade} - ${params.section}`;
  const isTardy = params.punctuality.toUpperCase().includes('LATE');
  if (isTardy) {
    return `[LPCAANHS] Abiso mula sa Las Piñas CAA National High School:\n\nMagandang araw po. Ipinagbibigay-alam namin na ang inyong anak na si ${params.studentName} (${gradeSection}) ay pumasok nang HULI (LATE ENTRY) ngayong ${params.timestamp}.\n\nMangyaring paalalahanan siya na pumasok sa tamang oras. Salamat po. (Awtomatikong mensahe, huwag mag-reply)`;
  }
  return `[LPCAANHS] Mahalagang Abiso mula sa Las Piñas CAA National High School:\n\nMagandang araw po. Ipinagbibigay-alam namin na ang inyong anak na si ${params.studentName} (${gradeSection}) ay lumabas ng paaralan nang MAAGA (EARLY DISMISSAL) ngayong ${params.timestamp}.\n\nMangyaring alamin at tiyakin ang kanyang kinaroroonan. Salamat po. (Awtomatikong mensahe, huwag mag-reply)`;
}

export function getPublicBaseUrl(req: IncomingMessage): string {
  if (process.env.RADAR_PUBLIC_URL) {
    return process.env.RADAR_PUBLIC_URL.replace(/\/+$/, '');
  }
  const proto =
    String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(
    req.headers['x-forwarded-host'] || req.headers.host || ''
  )
    .split(',')[0]
    .trim();
  return host ? `${proto}://${host}` : '';
}

export function buildFilipinoEmailContent(params: {
  lrn: string;
  studentName: string;
  grade: string;
  section: string;
  scanType: ScanType;
  punctuality: string;
  timestamp: string;
  portalBaseUrl?: string;
}): { subject: string; messageBody: string; htmlEmailBody: string } {
  const isTimeIn = params.scanType === 'TIME IN';
  const isTardy = params.punctuality.toUpperCase().includes('LATE');
  const isEarly = params.punctuality.toUpperCase().includes('EARLY');
  const gradeSection = `Baitang ${params.grade} - ${params.section}`;
  const filipinoActivity = isTimeIn
    ? 'PAGPASOK SA PAARALAN (TIME IN)'
    : 'PAGLABAS SA PAARALAN (TIME OUT)';
  const filipinoStatus = isTardy
    ? 'HULI SA ORAS (LATE ENTRY)'
    : isEarly
      ? 'MAAGANG PAGLABAS (EARLY DISMISSAL)'
      : 'NASA TAMANG ORAS (ON TIME)';

  const headerBg = isTimeIn ? '#0f2b5c' : '#1e293b';
  const typeBadgeBg = isTimeIn ? '#dcfce7' : '#fee2e2';
  const typeBadgeColor = isTimeIn ? '#15803d' : '#b91c1c';
  const punctBadgeBg = isTardy ? '#fee2e2' : isEarly ? '#fef3c7' : '#dcfce7';
  const punctBadgeColor = isTardy ? '#dc2626' : isEarly ? '#d97706' : '#16a34a';

  const base = (params.portalBaseUrl || '').replace(/\/+$/, '');
  const portalUrl = base
    ? `${base}/portal?lrn=${encodeURIComponent(params.lrn)}`
    : '';

  const subject = `[LPCAANHS - Project RADAR] ${params.studentName} — ${params.scanType} (${filipinoStatus})`;
  const messageBody =
    `Las Piñas CAA National High School (Project RADAR): Magandang araw po. Si ${params.studentName} (${gradeSection}) ay nagtala ng ${filipinoActivity} noong ${params.timestamp} - Katayuan: ${filipinoStatus}.` +
    (portalUrl ? `\n\nTingnan ang buong attendance record sa Parent Portal: ${portalUrl}` : '');

  const portalSectionHtml = portalUrl
    ? `
      <div style="margin-top: 22px; text-align: center;">
        <a href="${portalUrl}" target="_blank" rel="noopener noreferrer" style="display: inline-block; background-color: #0f2b5c; color: #ffffff; text-decoration: none; font-weight: 800; font-size: 14px; padding: 13px 24px; border-radius: 10px; letter-spacing: 0.3px;">
          📲 Buksan ang Parent Attendance Portal
        </a>
        <p style="font-size: 11px; color: #64748b; margin: 10px 0 0 0; word-break: break-all;">
          Direktang link: <a href="${portalUrl}" style="color: #1d4ed8; font-weight: 700;">${portalUrl}</a>
        </p>
      </div>`
    : '';

  const htmlEmailBody = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; background-color: #f1f5f9; padding: 20px 10px; color: #0f172a; width: 100%; box-sizing: border-box;">
      <table role="presentation" style="width: 100%; max-width: 640px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; overflow: hidden; border: 2px solid #cbd5e1; border-collapse: collapse;">
        <tr>
          <td style="background-color: ${headerBg}; padding: 22px 24px; color: #ffffff; border-bottom: 4px solid #f59e0b;">
            <div style="font-size: 11px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; color: #fbbf24; margin-bottom: 4px;">DepEd SDO Las Piñas</div>
            <h2 style="margin: 0; font-size: 19px; font-weight: 900;">Las Piñas CAA National High School</h2>
            <p style="margin: 4px 0 0 0; font-size: 12px; color: #e2e8f0; font-weight: 600;">Project RADAR — Opisyal na Abiso ng Attendance</p>
          </td>
        </tr>
        <tr>
          <td style="padding: 24px;">
            <p style="font-size: 14px; color: #334155; margin: 0 0 16px 0; line-height: 1.6;">
              Mahal na Magulang / Tagapag-alaga,<br><br>
              Magandang araw po. Ipinagbibigay-alam namin ang naitalang gate attendance ng inyong anak:
            </p>

            <div style="width: 100%; box-sizing: border-box; background-color: #eff6ff; border: 2px solid #0f2b5c; border-radius: 12px; padding: 16px 18px; margin-bottom: 18px;">
              <div style="font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.8px; color: #475569; margin-bottom: 4px;">Pangalan ng Mag-aaral</div>
              <div style="font-size: 22px; font-weight: 900; color: #0f2b5c; line-height: 1.2; text-transform: uppercase;"><strong>${params.studentName}</strong></div>
              <div style="font-size: 14px; font-weight: 800; color: #1e3a8a; margin-top: 6px;"><strong>${gradeSection}</strong> &bull; LRN: <strong>${params.lrn}</strong></div>
            </div>

            <table style="width: 100%; border-collapse: collapse; font-size: 14px; border: 1.5px solid #cbd5e1; border-radius: 10px;">
              <thead>
                <tr style="background-color: #0f2b5c; color: #ffffff;">
                  <th style="padding: 10px 14px; text-align: left; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px;">Detalye</th>
                  <th style="padding: 10px 14px; text-align: right; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px;">Opisyal na Tala</th>
                </tr>
              </thead>
              <tbody>
                <tr style="border-bottom: 1px solid #e2e8f0;">
                  <td style="padding: 11px 14px; color: #475569; font-weight: 700;">Baitang at Seksyon</td>
                  <td style="padding: 11px 14px; text-align: right; font-weight: 900; color: #0f2b5c;"><strong>${gradeSection}</strong></td>
                </tr>
                <tr style="border-bottom: 1px solid #e2e8f0; background-color: #f8fafc;">
                  <td style="padding: 11px 14px; color: #475569; font-weight: 700;">Uri ng Scan</td>
                  <td style="padding: 11px 14px; text-align: right;">
                    <span style="background-color: ${typeBadgeBg}; color: ${typeBadgeColor}; font-weight: 900; padding: 5px 12px; border-radius: 6px; font-size: 12px; display: inline-block;"><strong>${params.scanType} &mdash; ${filipinoActivity}</strong></span>
                  </td>
                </tr>
                <tr style="border-bottom: 1px solid #e2e8f0;">
                  <td style="padding: 11px 14px; color: #475569; font-weight: 700;">Petsa at Oras</td>
                  <td style="padding: 11px 14px; text-align: right; font-weight: 900; color: #0f172a;"><strong>${params.timestamp}</strong></td>
                </tr>
                <tr style="background-color: #f8fafc;">
                  <td style="padding: 11px 14px; color: #475569; font-weight: 700;">Katayuan</td>
                  <td style="padding: 11px 14px; text-align: right;">
                    <span style="background-color: ${punctBadgeBg}; color: ${punctBadgeColor}; font-weight: 900; padding: 5px 12px; border-radius: 6px; font-size: 12px; display: inline-block;"><strong>${filipinoStatus}</strong></span>
                  </td>
                </tr>
              </tbody>
            </table>

            ${portalSectionHtml}

            <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 22px 0 12px 0;">
            <p style="font-size: 11px; color: #94a3b8; margin: 0; text-align: center;">
              Awtomatikong mensahe mula sa Project RADAR (Las Piñas CAA National High School). Huwag mag-reply sa email na ito.
            </p>
          </td>
        </tr>
      </table>
    </div>`;

  return { subject, messageBody, htmlEmailBody };
}

export function isAdminAuthorized(req: IncomingMessage): boolean {
  if (!RADAR_CONFIG.ADMIN_TOKEN) return true;
  const headerToken = req.headers['x-radar-admin-token'];
  const authHeader = req.headers['authorization'];
  if (headerToken === RADAR_CONFIG.ADMIN_TOKEN) return true;
  if (authHeader === `Bearer ${RADAR_CONFIG.ADMIN_TOKEN}`) return true;
  return false;
}
