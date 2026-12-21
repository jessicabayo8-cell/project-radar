/**
 * PROJECT RADAR - GRADE LEVEL TERMINAL & INSTANT RELAY ENGINE (OPTIMIZED + HTML EMAIL DESIGN)
 * Las Piñas CAA National High School
 */

const MAIN_SYSTEM_URL = "https://script.google.com/macros/s/AKfycbyhrJhK8cZT1yeTB9JA9NA_Sobn-fKMm39XqyssKr3LvOFQQvTJBpy2lC4HlbFW92Tuwg/exec";

// Palitan ito depende sa folder: "GRADE 7 TERMINAL", "GRADE 8 TERMINAL", "GRADE 9 TERMINAL", o "GRADE 10 TERMINAL"
const TERMINAL_LABEL = "GRADE 9 TERMINAL";

// Live Vercel Parent Portal Base URL (fallback kung wala sa payload)
const PARENT_PORTAL_BASE_URL = "https://project-radar-lpcaanhs.vercel.app";

// ==========================================
// SMSGATE GATEWAY CONFIGURATION (UPDATED FROM APP)
// ==========================================
const SMSGATE_URL = "https://api.sms-gate.app/3rdparty/v1/message";
const SMSGATE_USER = "EOTX6W";
const SMSGATE_PASS = "qlunjshrbbatph";
const TIMEZONE = "Asia/Manila";

// Laging nagsisimula sa 09 (11 digits)
function formatPHMobileNumber(rawPhone) {
  if (!rawPhone) return "";
  let clean = String(rawPhone).replace(/[^0-9]/g, "").trim();
  if (!clean) return "";
  if (clean.startsWith("639") && clean.length === 12) return "0" + clean.substring(2);
  if (clean.startsWith("9") && clean.length === 10) return "0" + clean;
  if (clean.startsWith("09") && clean.length === 11) return clean;
  return clean;
}

function cleanLRN(val) {
  if (val === null || val === undefined) return "";
  return String(val).replace(/[^0-9]/g, "").trim();
}

// ==========================================
// PUNCTUALITY & CUT-OFF LOGIC
// ==========================================
function checkPunctualityTerminal(dateObj, grade, scanType) {
  const hours = Number(Utilities.formatDate(dateObj, TIMEZONE, "HH"));
  const minutes = Number(Utilities.formatDate(dateObj, TIMEZONE, "mm"));
  const totalMins = hours * 60 + minutes;
  const numGrade = Number(String(grade).replace(/[^0-9]/g, ""));
  const isMorningGrade = (numGrade === 7 || numGrade === 9);

  if (scanType === "TIME IN") {
    if (isMorningGrade) {
      return totalMins > 370 ? "LATE" : "ON TIME";
    } else {
      return totalMins > 770 ? "LATE" : "ON TIME";
    }
  } else if (scanType === "TIME OUT") {
    if (isMorningGrade) {
      return totalMins < 735 ? "EARLY DISMISSAL" : "ON TIME";
    } else {
      return totalMins < 1135 ? "EARLY DISMISSAL" : "ON TIME";
    }
  }
  return "ON TIME";
}

// ==========================================
// FAST O(1) DUPLICATE GUARD USING CACHESERVICE + SHEET FALLBACK
// ==========================================
function hasAlreadyScannedToday(logSheet, cleanLrn, cleanScanType, targetDateObj) {
  const targetDateStr = Utilities.formatDate(targetDateObj, TIMEZONE, "yyyy-MM-dd");
  const cache = CacheService.getScriptCache();
  const cacheKey = `SCAN_${targetDateStr}_${cleanLrn}_${cleanScanType}`;

  if (cache.get(cacheKey)) return true;

  const lastRow = logSheet.getLastRow();
  if (lastRow < 2) return false;

  const targetSlashStr = Utilities.formatDate(targetDateObj, TIMEZONE, "MM/dd/yyyy");
  const startRow = Math.max(2, lastRow - 1500);
  const data = logSheet.getRange(startRow, 1, lastRow - startRow + 1, 6).getDisplayValues();

  for (let i = data.length - 1; i >= 0; i--) {
    const rowTs = String(data[i][0] || "").trim();
    const rowLrn = cleanLRN(data[i][2]);
    const rowType = String(data[i][4] || "").trim().toUpperCase();

    if (rowLrn === cleanLrn && rowType === cleanScanType) {
      const rowDate = new Date(rowTs);
      const sameDay = (!isNaN(rowDate.getTime()) && Utilities.formatDate(rowDate, TIMEZONE, "yyyy-MM-dd") === targetDateStr)
        || rowTs.includes(targetSlashStr)
        || rowTs.startsWith(targetDateStr);
      if (sameDay) {
        cache.put(cacheKey, "1", 21600);
        return true;
      }
    }
  }
  return false;
}

function markScannedInCache(cleanLrn, cleanScanType, targetDateObj) {
  try {
    const targetDateStr = Utilities.formatDate(targetDateObj, TIMEZONE, "yyyy-MM-dd");
    CacheService.getScriptCache().put(`SCAN_${targetDateStr}_${cleanLrn}_${cleanScanType}`, "1", 21600);
  } catch (e) {}
}

// ==========================================
// CACHED ROSTER LOOKUP
// ==========================================
function getCachedRosterInfo(ss, cleanLrn) {
  const cache = CacheService.getScriptCache();
  const cachedJson = cache.get("TERMINAL_ROSTER_MAP");
  let rosterMap = null;

  if (cachedJson) {
    try { rosterMap = JSON.parse(cachedJson); } catch (e) {}
  }

  if (!rosterMap) {
    rosterMap = {};
    const rosterSheet = ss.getSheetByName("ROSTER");
    if (rosterSheet && rosterSheet.getLastRow() >= 2) {
      const rosterData = rosterSheet.getRange(2, 1, rosterSheet.getLastRow() - 1, 8).getDisplayValues();
      for (let i = 0; i < rosterData.length; i++) {
        const l = cleanLRN(rosterData[i][0]);
        if (l) {
          rosterMap[l] = {
            e: rosterData[i][4] || "",
            p: formatPHMobileNumber(rosterData[i][5] || ""),
            r: rosterData[i][7] || ""
          };
        }
      }
    }
    try {
      const serialized = JSON.stringify(rosterMap);
      if (serialized.length < 95000) cache.put("TERMINAL_ROSTER_MAP", serialized, 600);
    } catch (e) {}
  }

  return rosterMap[cleanLrn] || { e: "", p: "", r: "" };
}

function logTerminalMessage(timestamp, lrn, studentName, channel, recipient, status, details) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let msgSheet = ss.getSheetByName("MESSAGES_LOG");
    if (!msgSheet) {
      msgSheet = ss.insertSheet("MESSAGES_LOG");
      msgSheet.appendRow(["Timestamp", "LRN", "Student Name", "Channel", "Recipient", "Status", "Details"]);
      msgSheet.setFrozenRows(1);
    }
    msgSheet.appendRow([timestamp, lrn, studentName, channel, recipient || "N/A", status, details || ""]);
  } catch (err) {}
}

// ==========================================
// DESIGNED FILIPINO HTML EMAIL + PARENT PORTAL LINK
// ==========================================
function sendTerminalDesignedEmail(payload, studentName, grade, section, lrn, scanType, punctuality, timestamp, parentEmail) {
  const isTimeIn = scanType === "TIME IN";
  const isTardy = punctuality.indexOf("LATE") !== -1;
  const isEarly = punctuality.indexOf("EARLY") !== -1;
  const gradeSection = `Baitang ${grade} - ${section}`;
  const filipinoActivity = isTimeIn ? "PAGPASOK SA PAARALAN (TIME IN)" : "PAGLABAS SA PAARALAN (TIME OUT)";
  const filipinoStatus = isTardy
    ? "HULI SA ORAS (LATE ENTRY)"
    : (isEarly ? "MAAGANG PAGLABAS (EARLY DISMISSAL)" : "NASA TAMANG ORAS (ON TIME)");

  const headerBg = isTimeIn ? "#0f2b5c" : "#1e293b";
  const typeBadgeBg = isTimeIn ? "#dcfce7" : "#fee2e2";
  const typeBadgeColor = isTimeIn ? "#15803d" : "#b91c1c";
  const punctBadgeBg = isTardy ? "#fee2e2" : (isEarly ? "#fef3c7" : "#dcfce7");
  const punctBadgeColor = isTardy ? "#dc2626" : (isEarly ? "#d97706" : "#16a34a");
  const portalUrl = `${PARENT_PORTAL_BASE_URL}/portal?lrn=${encodeURIComponent(lrn)}`;

  const fallbackHtml = `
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
              <div style="font-size: 22px; font-weight: 900; color: #0f2b5c; line-height: 1.2; text-transform: uppercase;"><strong>${studentName}</strong></div>
              <div style="font-size: 14px; font-weight: 800; color: #1e3a8a; margin-top: 6px;"><strong>${gradeSection}</strong> &bull; LRN: <strong>${lrn}</strong></div>
            </div>
            <table style="width: 100%; border-collapse: collapse; font-size: 14px; border: 1.5px solid #cbd5e1;">
              <thead>
                <tr style="background-color: #0f2b5c; color: #ffffff;">
                  <th style="padding: 10px 14px; text-align: left; font-size: 12px; text-transform: uppercase;">Detalye</th>
                  <th style="padding: 10px 14px; text-align: right; font-size: 12px; text-transform: uppercase;">Opisyal na Tala</th>
                </tr>
              </thead>
              <tbody>
                <tr style="border-bottom: 1px solid #e2e8f0;">
                  <td style="padding: 11px 14px; color: #475569; font-weight: 700;">Baitang at Seksyon</td>
                  <td style="padding: 11px 14px; text-align: right; font-weight: 900; color: #0f2b5c;"><strong>${gradeSection}</strong></td>
                </tr>
                <tr style="border-bottom: 1px solid #e2e8f0; background-color: #f8fafc;">
                  <td style="padding: 11px 14px; color: #475569; font-weight: 700;">Uri ng Scan</td>
                  <td style="padding: 11px 14px; text-align: right;"><span style="background-color: ${typeBadgeBg}; color: ${typeBadgeColor}; font-weight: 900; padding: 5px 12px; border-radius: 6px; font-size: 12px; display: inline-block;"><strong>${scanType} &mdash; ${filipinoActivity}</strong></span></td>
                </tr>
                <tr style="border-bottom: 1px solid #e2e8f0;">
                  <td style="padding: 11px 14px; color: #475569; font-weight: 700;">Petsa at Oras</td>
                  <td style="padding: 11px 14px; text-align: right; font-weight: 900; color: #0f172a;"><strong>${timestamp}</strong></td>
                </tr>
                <tr style="background-color: #f8fafc;">
                  <td style="padding: 11px 14px; color: #475569; font-weight: 700;">Katayuan</td>
                  <td style="padding: 11px 14px; text-align: right;"><span style="background-color: ${punctBadgeBg}; color: ${punctBadgeColor}; font-weight: 900; padding: 5px 12px; border-radius: 6px; font-size: 12px; display: inline-block;"><strong>${filipinoStatus}</strong></span></td>
                </tr>
              </tbody>
            </table>
            <div style="margin-top: 22px; text-align: center;">
              <a href="${portalUrl}" target="_blank" rel="noopener noreferrer" style="display: inline-block; background-color: #0f2b5c; color: #ffffff; text-decoration: none; font-weight: 800; font-size: 14px; padding: 13px 24px; border-radius: 10px;">📲 Buksan ang Parent Attendance Portal</a>
              <p style="font-size: 11px; color: #64748b; margin: 10px 0 0 0; word-break: break-all;">Direktang link: <a href="${portalUrl}" style="color: #1d4ed8; font-weight: 700;">${portalUrl}</a></p>
            </div>
            <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 22px 0 12px 0;">
            <p style="font-size: 11px; color: #94a3b8; margin: 0; text-align: center;">Awtomatikong mensahe mula sa Project RADAR (Las Piñas CAA National High School). Huwag mag-reply sa email na ito.</p>
          </td>
        </tr>
      </table>
    </div>`;

  MailApp.sendEmail({
    to: parentEmail,
    subject: payload.emailSubject || `[LPCAANHS - Project RADAR] ${studentName} — ${scanType} (${filipinoStatus})`,
    body: payload.messageBody || `Las Piñas CAA National High School (Project RADAR): Si ${studentName} (${gradeSection}) ay nagtala ng ${filipinoActivity} noong ${timestamp} - Katayuan: ${filipinoStatus}.\n\nParent Portal: ${portalUrl}`,
    htmlBody: payload.htmlEmailBody || fallbackHtml
  });
}

// ==========================================
// CORE SCAN PROCESSOR
// ==========================================
function executeScanProcessing(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let logSheet = ss.getSheetByName("ATTENDANCE_LOG") || ss.getSheetByName("LIVE_ATTENDANCE");
    if (!logSheet) {
      logSheet = ss.insertSheet("ATTENDANCE_LOG");
      logSheet.appendRow(["Timestamp", "Scanner PIN", "LRN", "Student Name", "Scan Type", "Status"]);
      logSheet.setFrozenRows(1);
    }

    const now = new Date();
    const timestamp = payload.timestamp || Utilities.formatDate(now, TIMEZONE, "MM/dd/yyyy hh:mm:ss a");
    const lrn = cleanLRN(payload.lrn);
    const studentName = payload.studentName || "";
    const grade = payload.grade || "";
    const section = payload.section || "";
    const scanType = String(payload.scanType || "TIME IN").trim().toUpperCase();
    const scanDateObj = payload.timestamp ? new Date(payload.timestamp) : now;

    if (hasAlreadyScannedToday(logSheet, lrn, scanType, scanDateObj)) {
      lock.releaseLock();
      return {
        success: true,
        duplicate: true,
        message: `Naka-record na ang ${scanType} para kay ${studentName} ngayong araw.`
      };
    }

    const punctuality = payload.punctuality || checkPunctualityTerminal(scanDateObj, grade, scanType);

    let parentEmail = payload.parentEmail || "";
    let parentPhone = formatPHMobileNumber(payload.parentPhone || "");
    let specificRelayUrl = payload.relayUrl || "";

    if (!parentEmail || !parentPhone || !specificRelayUrl) {
      const cachedInfo = getCachedRosterInfo(ss, lrn);
      if (!parentEmail) parentEmail = cachedInfo.e;
      if (!parentPhone) parentPhone = cachedInfo.p;
      if (!specificRelayUrl) specificRelayUrl = cachedInfo.r;
    }

    // 1. LOCAL LOGGING SA GRADE LEVEL TERMINAL SHEET
    logSheet.appendRow([timestamp, TERMINAL_LABEL, lrn, studentName, scanType, punctuality]);
    markScannedInCache(lrn, scanType, scanDateObj);
    SpreadsheetApp.flush();
    lock.releaseLock();

    const gradeSectionText = `Baitang ${grade} - ${section}`;
    const isTardy = punctuality.includes("LATE");
    const isEarlyDismissal = punctuality.includes("EARLY");
    const hasAdviserRelay = Boolean(specificRelayUrl && specificRelayUrl.startsWith("http"));

    // 2. DESIGNED HTML EMAIL FALLBACK: IPADALA MULA SA TERMINAL KUNG WALANG WORKING ADVISER RELAY URL
    if (!hasAdviserRelay && !payload.fromMainSystem && parentEmail && parentEmail.includes("@")) {
      try {
        sendTerminalDesignedEmail(payload, studentName, grade, section, lrn, scanType, punctuality, timestamp, parentEmail);
        logTerminalMessage(timestamp, lrn, studentName, "EMAIL", parentEmail, "SENT (FALLBACK)", `Terminal Dispatch (${scanType})`);
      } catch (mailErr) {
        logTerminalMessage(timestamp, lrn, studentName, "EMAIL", parentEmail, "FAILED", mailErr.toString());
      }
    }

    // 3. URGENT SMSGATE ALERT (LATE ENTRY & EARLY DISMISSAL) — 09 FORMAT
    if (!payload.fromMainSystem && (isTardy || isEarlyDismissal) && parentPhone.startsWith("09") && parentPhone.length === 11) {
      const alertMessage = isTardy
        ? `[LPCAANHS] Abiso mula sa Las Piñas CAA National High School:\n\nMagandang araw po. Ipinagbibigay-alam namin na ang inyong anak na si ${studentName} (${gradeSectionText}) ay pumasok nang HULI (LATE ENTRY) ngayong ${timestamp}.\n\nMangyaring paalalahanan siya na pumasok sa tamang oras. Salamat po. (Awtomatikong mensahe, huwag mag-reply)`
        : `[LPCAANHS] Mahalagang Abiso mula sa Las Piñas CAA National High School:\n\nMagandang araw po. Ipinagbibigay-alam namin na ang inyong anak na si ${studentName} (${gradeSectionText}) ay lumabas ng paaralan nang MAAGA (EARLY DISMISSAL) ngayong ${timestamp}.\n\nMangyaring alamin at tiyakin ang kanyang kinaroroonan. Salamat po. (Awtomatikong mensahe, huwag mag-reply)`;

      try {
        const smsResp = UrlFetchApp.fetch(SMSGATE_URL, {
          method: "post",
          contentType: "application/json",
          headers: { "Authorization": "Basic " + Utilities.base64Encode(SMSGATE_USER + ":" + SMSGATE_PASS) },
          payload: JSON.stringify({ textMessage: { text: alertMessage }, phoneNumbers: [parentPhone] }),
          muteHttpExceptions: true
        });
        logTerminalMessage(timestamp, lrn, studentName, "SMS", parentPhone, "DISPATCHED (" + smsResp.getResponseCode() + ")", `Alert: ${punctuality}`);
      } catch (smsErr) {
        logTerminalMessage(timestamp, lrn, studentName, "SMS", parentPhone, "FAILED", smsErr.toString());
      }
    }

    const relayPayload = {
      timestamp: timestamp,
      scannerPin: TERMINAL_LABEL,
      lrn: lrn,
      studentName: studentName,
      grade: grade,
      section: section,
      scanType: scanType,
      punctuality: punctuality,
      parentEmail: parentEmail,
      parentPhone: parentPhone,
      fromTerminal: true
    };

    // 4. RELAY SA ADVISER DASHBOARD (MAGLILISTA SA LIVE_ATTENDANCE + MAGPAPADALA NG DEPED EMAIL)
    if (hasAdviserRelay) {
      try {
        UrlFetchApp.fetch(specificRelayUrl, {
          method: "post",
          contentType: "application/json",
          payload: JSON.stringify(relayPayload),
          muteHttpExceptions: true,
          followRedirects: true
        });
      } catch (adviserRelayErr) {
        Logger.log("Adviser Sheet Relay Error: " + adviserRelayErr.toString());
      }
    }

    // 5. DUAL POST + GET RELAY SA MAIN SYSTEM (ATTENDANCE_log)
    if (!payload.fromMainSystem && MAIN_SYSTEM_URL && !MAIN_SYSTEM_URL.includes("PASTE_YOUR")) {
      try {
        const mainResp = UrlFetchApp.fetch(MAIN_SYSTEM_URL, {
          method: "post",
          contentType: "application/json",
          payload: JSON.stringify(relayPayload),
          muteHttpExceptions: true,
          followRedirects: true
        });

        let mainOk = false;
        try {
          mainOk = Boolean(JSON.parse(mainResp.getContentText()).success);
        } catch (parseErr) {}

        if (!mainOk) {
          const fallbackQuery =
            `${MAIN_SYSTEM_URL}?action=relayScan` +
            `&timestamp=${encodeURIComponent(timestamp)}` +
            `&scannerPin=${encodeURIComponent(TERMINAL_LABEL)}` +
            `&lrn=${encodeURIComponent(lrn)}` +
            `&studentName=${encodeURIComponent(studentName)}` +
            `&grade=${encodeURIComponent(grade)}` +
            `&section=${encodeURIComponent(section)}` +
            `&scanType=${encodeURIComponent(scanType)}` +
            `&punctuality=${encodeURIComponent(punctuality)}` +
            `&_t=${Date.now()}`;
          UrlFetchApp.fetch(fallbackQuery, { method: "get", muteHttpExceptions: true, followRedirects: true });
        }
      } catch (relayErr) {
        Logger.log("Main System Relay Error: " + relayErr.toString());
      }
    }

    return { success: true };

  } catch (err) {
    try { lock.releaseLock(); } catch (e) {}
    return { success: false, error: err.toString() };
  }
}

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (payload.action === "syncAdviserRoster" || payload.students) {
      const section = String(payload.section || "").trim().toUpperCase();
      const grade = String(payload.grade || "9").trim();
      const adviserEmail = payload.adviserEmail || "";
      const relayUrl = payload.relayUrl || "";
      const incomingStudents = payload.students || [];

      let rosterSheet = ss.getSheetByName("ROSTER");
      if (!rosterSheet) {
        rosterSheet = ss.insertSheet("ROSTER");
        rosterSheet.appendRow(["LRN", "Student Name", "Grade", "Section", "Parent Email", "Parent Phone", "Adviser Email", "Relay URL"]);
        rosterSheet.setFrozenRows(1);
      }

      const lock = LockService.getScriptLock();
      lock.waitLock(15000);

      const uniqueIncomingMap = new Map();
      incomingStudents.forEach(st => {
        const cleanLrn = cleanLRN(st.lrn);
        if (cleanLrn.length >= 3) {
          uniqueIncomingMap.set(cleanLrn, {
            lrn: cleanLrn,
            name: String(st.name || "").trim().toUpperCase(),
            grade: String(st.grade || grade).trim(),
            section: String(st.section || section).trim().toUpperCase(),
            parentEmail: String(st.parentEmail || st.email || "").trim(),
            parentPhone: formatPHMobileNumber(st.parentPhone || st.phone || "")
          });
        }
      });

      const lastRow = rosterSheet.getLastRow();
      if (lastRow >= 2) {
        const values = rosterSheet.getRange(1, 1, lastRow, 8).getDisplayValues();
        for (let r = values.length - 1; r >= 1; r--) {
          if (String(values[r][3]).trim().toUpperCase() === section) {
            rosterSheet.deleteRow(r + 1);
          }
        }
      }

      const rowsToInsert = Array.from(uniqueIncomingMap.values()).map(st => [
        st.lrn, st.name, st.grade, st.section, st.parentEmail, st.parentPhone, adviserEmail, relayUrl
      ]);

      if (rowsToInsert.length > 0) {
        const startRow = rosterSheet.getLastRow() + 1;
        rosterSheet.getRange(startRow, 1, rowsToInsert.length, 8).setValues(rowsToInsert);
        rosterSheet.getRange(startRow, 6, rowsToInsert.length, 1).setNumberFormat("@");
      }

      const updatedLastRow = rosterSheet.getLastRow();
      if (updatedLastRow >= 3) {
        rosterSheet.getRange(2, 1, updatedLastRow - 1, 8).sort([{ column: 2, ascending: true }]);
      }

      SpreadsheetApp.flush();
      CacheService.getScriptCache().remove("TERMINAL_ROSTER_MAP");
      lock.releaseLock();

      let mainRelaySuccess = false;
      if (MAIN_SYSTEM_URL && !MAIN_SYSTEM_URL.includes("PASTE_YOUR")) {
        try {
          const resp = UrlFetchApp.fetch(MAIN_SYSTEM_URL, {
            method: "post",
            contentType: "application/json",
            payload: JSON.stringify(payload),
            muteHttpExceptions: true,
            followRedirects: true
          });
          mainRelaySuccess = JSON.parse(resp.getContentText()).success || false;
        } catch (err) {}
      }

      return ContentService.createTextOutput(JSON.stringify({ success: true, count: rowsToInsert.length, mainSystemRelay: mainRelaySuccess }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    const result = executeScanProcessing(payload);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, error: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const params = e && e.parameter ? e.parameter : {};
    const callback = params.callback;

    if (params.action === "scan") {
      const scanResult = executeScanProcessing(params);
      const jsonOutput = JSON.stringify(scanResult);
      if (callback) return ContentService.createTextOutput(callback + "(" + jsonOutput + ")").setMimeType(ContentService.MimeType.JAVASCRIPT);
      return ContentService.createTextOutput(jsonOutput).setMimeType(ContentService.MimeType.JSON);
    }

    if (params.action === "getLogs") {
      const targetDate = String(params.date || "").trim();
      const targetDateObj = targetDate ? new Date(targetDate) : new Date();
      const targetYmd = !isNaN(targetDateObj.getTime()) ? Utilities.formatDate(targetDateObj, TIMEZONE, "yyyy-MM-dd") : "";
      const targetMdy = !isNaN(targetDateObj.getTime()) ? Utilities.formatDate(targetDateObj, TIMEZONE, "MM/dd/yyyy") : targetDate;

      const rosterLookup = {};
      const rosterSheet = ss.getSheetByName("ROSTER");
      if (rosterSheet && rosterSheet.getLastRow() >= 2) {
        const rVals = rosterSheet.getRange(2, 1, rosterSheet.getLastRow() - 1, 4).getDisplayValues();
        for (let r = 0; r < rVals.length; r++) {
          const rLrn = cleanLRN(rVals[r][0]);
          if (rLrn) {
            rosterLookup[rLrn] = {
              name: String(rVals[r][1] || "").trim(),
              grade: String(rVals[r][2] || "").replace(/[^0-9]/g, "").trim(),
              section: String(rVals[r][3] || "").trim().toUpperCase()
            };
          }
        }
      }

      const logSheet = ss.getSheetByName("ATTENDANCE_LOG") || ss.getSheetByName("LIVE_ATTENDANCE") || ss.getSheetByName("ATTENDANCE_log");
      const logs = [];
      const fallbackGrade = String(TERMINAL_LABEL).replace(/[^0-9]/g, "").trim();

      if (logSheet && logSheet.getLastRow() >= 2) {
        const numCols = Math.min(Math.max(logSheet.getLastColumn(), 6), 9);
        const vals = logSheet.getRange(2, 1, logSheet.getLastRow() - 1, numCols).getDisplayValues();

        for (let i = 0; i < vals.length; i++) {
          const tsStr = String(vals[i][0] || "").trim();
          if (!tsStr) continue;

          if (targetDate) {
            const parsedTs = new Date(tsStr);
            const isSameDay = (!isNaN(parsedTs.getTime()) && Utilities.formatDate(parsedTs, TIMEZONE, "yyyy-MM-dd") === targetYmd)
              || (targetMdy && tsStr.indexOf(targetMdy) !== -1)
              || (targetYmd && tsStr.indexOf(targetYmd) !== -1)
              || (tsStr.indexOf(targetDate) !== -1);
            if (!isSameDay) continue;
          }

          const colBLrn = cleanLRN(vals[i][1]);
          const colCLrn = cleanLRN(vals[i][2]);

          if (colBLrn.length >= 4 && !colBLrn.startsWith("09")) {
            const stuInfo = rosterLookup[colBLrn] || {};
            logs.push({
              timestamp: tsStr, lrn: colBLrn,
              studentName: String(vals[i][2] || stuInfo.name || "").trim(),
              grade: stuInfo.grade || String(vals[i][3] || fallbackGrade).replace(/[^0-9]/g, "").trim(),
              section: stuInfo.section || String(vals[i][4] || "").trim().toUpperCase(),
              scanType: String(vals[i][5] || "").trim().toUpperCase(),
              punctuality: String(vals[i][6] || "ON TIME").trim().toUpperCase()
            });
          } else if (colCLrn.length >= 4) {
            const stuInfo = rosterLookup[colCLrn] || {};
            logs.push({
              timestamp: tsStr, scannerPin: String(vals[i][1] || TERMINAL_LABEL).trim(), lrn: colCLrn,
              studentName: String(vals[i][3] || stuInfo.name || "").trim(),
              grade: stuInfo.grade || fallbackGrade, section: stuInfo.section || "",
              scanType: String(vals[i][4] || "").trim().toUpperCase(),
              punctuality: String(vals[i][5] || "ON TIME").trim().toUpperCase()
            });
          }
        }
      }

      const logsOut = JSON.stringify({ success: true, terminal: TERMINAL_LABEL, logs: logs });
      if (callback) return ContentService.createTextOutput(callback + "(" + logsOut + ")").setMimeType(ContentService.MimeType.JAVASCRIPT);
      return ContentService.createTextOutput(logsOut).setMimeType(ContentService.MimeType.JSON);
    }

    if (params.action === "getStudentHistory") {
      const targetLrn = cleanLRN(params.lrn);
      const logSheet = ss.getSheetByName("ATTENDANCE_LOG") || ss.getSheetByName("LIVE_ATTENDANCE") || ss.getSheetByName("ATTENDANCE_log");
      const history = [];

      if (logSheet && logSheet.getLastRow() >= 2) {
        const numCols = Math.min(Math.max(logSheet.getLastColumn(), 6), 7);
        const vals = logSheet.getRange(2, 1, logSheet.getLastRow() - 1, numCols).getDisplayValues();
        for (let i = vals.length - 1; i >= 0; i--) {
          const colBLrn = cleanLRN(vals[i][1]);
          const colCLrn = cleanLRN(vals[i][2]);
          if (colBLrn === targetLrn) {
            history.push({
              timestamp: String(vals[i][0] || "").trim(), lrn: colBLrn,
              studentName: String(vals[i][2] || "").trim(), grade: String(vals[i][3] || "").trim(),
              section: String(vals[i][4] || "").trim(), scanType: String(vals[i][5] || "").trim(),
              status: String(vals[i][6] || "").trim(), scannerPin: TERMINAL_LABEL
            });
          } else if (colCLrn === targetLrn) {
            history.push({
              timestamp: String(vals[i][0] || "").trim(), scannerPin: String(vals[i][1] || TERMINAL_LABEL).trim(),
              lrn: colCLrn, studentName: String(vals[i][3] || "").trim(),
              scanType: String(vals[i][4] || "").trim(), status: String(vals[i][5] || "").trim()
            });
          }
        }
      }

      const out = JSON.stringify({ success: true, history: history });
      if (callback) return ContentService.createTextOutput(callback + "(" + out + ")").setMimeType(ContentService.MimeType.JAVASCRIPT);
      return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
    }

    const rosterSheet = ss.getSheetByName("ROSTER");
    if (!rosterSheet || rosterSheet.getLastRow() < 2) {
      const emptyRes = JSON.stringify({ success: true, roster: {} });
      if (callback) return ContentService.createTextOutput(callback + "(" + emptyRes + ")").setMimeType(ContentService.MimeType.JAVASCRIPT);
      return ContentService.createTextOutput(emptyRes).setMimeType(ContentService.MimeType.JSON);
    }

    const data = rosterSheet.getRange(2, 1, rosterSheet.getLastRow() - 1, 8).getDisplayValues();
    const rosterObj = {};
    data.forEach(row => {
      const cleanLrn = cleanLRN(row[0]);
      if (cleanLrn) {
        rosterObj[cleanLrn] = {
          lrn: cleanLrn, name: row[1] || "",
          grade: String(row[2] || "").replace(/[^0-9]/g, "").trim(),
          section: String(row[3] || "").trim().toUpperCase(),
          parentEmail: row[4] || "", parentPhone: formatPHMobileNumber(row[5] || ""),
          adviserEmail: row[6] || "", relayUrl: row[7] || ""
        };
      }
    });

    const output = JSON.stringify({ success: true, roster: rosterObj });
    if (callback) return ContentService.createTextOutput(callback + "(" + output + ")").setMimeType(ContentService.MimeType.JAVASCRIPT);
    return ContentService.createTextOutput(output).setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, error: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function authorizeEmailPermission() {
  const myEmail = Session.getActiveUser().getEmail();
  MailApp.sendEmail(myEmail, "RADAR Terminal Email Authorized", "Authorized for " + TERMINAL_LABEL);
}
