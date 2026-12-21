/**
 * PROJECT RADAR — GRADE TERMINAL HTML EMAIL + PARENT PORTAL LINK PATCH
 *
 * Replace the `MailApp.sendEmail({...})` block inside `executeScanProcessing(payload)`
 * in your Grade 7, 8, 9, and 10 Terminal Apps Script (`TerminalCode.gs`) with this function,
 * then click Deploy -> Manage deployments -> Edit -> New version -> Deploy.
 *
 * Why: The original TerminalCode.gs only sent plain text `body` without `htmlBody`.
 * This sends the full-width table HTML email with bold Student Name, Grade & Section,
 * TIME IN / TIME OUT, Status, and clickable Parent Portal link.
 */
function sendTerminalDesignedEmail(payload, studentName, grade, section, lrn, scanType, punctuality, timestamp, parentEmail) {
  const isTimeIn = scanType === "TIME IN";
  const isTardy = punctuality.indexOf("LATE") !== -1;
  const isEarly = punctuality.indexOf("EARLY") !== -1;
  const gradeSection = "Baitang " + grade + " - " + section;
  const filipinoActivity = isTimeIn ? "PAGPASOK SA PAARALAN (TIME IN)" : "PAGLABAS SA PAARALAN (TIME OUT)";
  const filipinoStatus = isTardy
    ? "HULI SA ORAS (LATE ENTRY)"
    : (isEarly ? "MAAGANG PAGLABAS (EARLY DISMISSAL)" : "NASA TAMANG ORAS (ON TIME)");

  const headerBg = isTimeIn ? "#0f2b5c" : "#1e293b";
  const typeBadgeBg = isTimeIn ? "#dcfce7" : "#fee2e2";
  const typeBadgeColor = isTimeIn ? "#15803d" : "#b91c1c";
  const punctBadgeBg = isTardy ? "#fee2e2" : (isEarly ? "#fef3c7" : "#dcfce7");
  const punctBadgeColor = isTardy ? "#dc2626" : (isEarly ? "#d97706" : "#16a34a");

  // Update this fallback URL to your live Vercel domain if needed
  const portalUrl = "https://project-radar-lpcaanhs.vercel.app/portal?lrn=" + encodeURIComponent(lrn);

  const fallbackHtml =
    '<div style="font-family: \'Segoe UI\', Arial, sans-serif; background-color: #f1f5f9; padding: 20px 10px; color: #0f172a; width: 100%; box-sizing: border-box;">' +
      '<table role="presentation" style="width: 100%; max-width: 640px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; overflow: hidden; border: 2px solid #cbd5e1; border-collapse: collapse;">' +
        '<tr><td style="background-color: ' + headerBg + '; padding: 22px 24px; color: #ffffff; border-bottom: 4px solid #f59e0b;">' +
          '<div style="font-size: 11px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; color: #fbbf24; margin-bottom: 4px;">DepEd SDO Las Piñas</div>' +
          '<h2 style="margin: 0; font-size: 19px; font-weight: 900;">Las Piñas CAA National High School</h2>' +
          '<p style="margin: 4px 0 0 0; font-size: 12px; color: #e2e8f0; font-weight: 600;">Project RADAR — Opisyal na Abiso ng Attendance</p>' +
        '</td></tr>' +
        '<tr><td style="padding: 24px;">' +
          '<p style="font-size: 14px; color: #334155; margin: 0 0 16px 0; line-height: 1.6;">Mahal na Magulang / Tagapag-alaga,<br><br>Magandang araw po. Ipinagbibigay-alam namin ang naitalang gate attendance ng inyong anak:</p>' +
          '<div style="width: 100%; box-sizing: border-box; background-color: #eff6ff; border: 2px solid #0f2b5c; border-radius: 12px; padding: 16px 18px; margin-bottom: 18px;">' +
            '<div style="font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.8px; color: #475569; margin-bottom: 4px;">Pangalan ng Mag-aaral</div>' +
            '<div style="font-size: 22px; font-weight: 900; color: #0f2b5c; line-height: 1.2; text-transform: uppercase;"><strong>' + studentName + '</strong></div>' +
            '<div style="font-size: 14px; font-weight: 800; color: #1e3a8a; margin-top: 6px;"><strong>' + gradeSection + '</strong> &bull; LRN: <strong>' + lrn + '</strong></div>' +
          '</div>' +
          '<table style="width: 100%; border-collapse: collapse; font-size: 14px; border: 1.5px solid #cbd5e1;">' +
            '<thead><tr style="background-color: #0f2b5c; color: #ffffff;">' +
              '<th style="padding: 10px 14px; text-align: left; font-size: 12px; text-transform: uppercase;">Detalye</th>' +
              '<th style="padding: 10px 14px; text-align: right; font-size: 12px; text-transform: uppercase;">Opisyal na Tala</th>' +
            '</tr></thead>' +
            '<tbody>' +
              '<tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 11px 14px; color: #475569; font-weight: 700;">Baitang at Seksyon</td><td style="padding: 11px 14px; text-align: right; font-weight: 900; color: #0f2b5c;"><strong>' + gradeSection + '</strong></td></tr>' +
              '<tr style="border-bottom: 1px solid #e2e8f0; background-color: #f8fafc;"><td style="padding: 11px 14px; color: #475569; font-weight: 700;">Uri ng Scan</td><td style="padding: 11px 14px; text-align: right;"><span style="background-color: ' + typeBadgeBg + '; color: ' + typeBadgeColor + '; font-weight: 900; padding: 5px 12px; border-radius: 6px; font-size: 12px; display: inline-block;"><strong>' + scanType + ' &mdash; ' + filipinoActivity + '</strong></span></td></tr>' +
              '<tr style="border-bottom: 1px solid #e2e8f0;"><td style="padding: 11px 14px; color: #475569; font-weight: 700;">Petsa at Oras</td><td style="padding: 11px 14px; text-align: right; font-weight: 900; color: #0f172a;"><strong>' + timestamp + '</strong></td></tr>' +
              '<tr style="background-color: #f8fafc;"><td style="padding: 11px 14px; color: #475569; font-weight: 700;">Katayuan</td><td style="padding: 11px 14px; text-align: right;"><span style="background-color: ' + punctBadgeBg + '; color: ' + punctBadgeColor + '; font-weight: 900; padding: 5px 12px; border-radius: 6px; font-size: 12px; display: inline-block;"><strong>' + filipinoStatus + '</strong></span></td></tr>' +
            '</tbody>' +
          '</table>' +
          '<div style="margin-top: 22px; text-align: center;">' +
            '<a href="' + portalUrl + '" target="_blank" style="display: inline-block; background-color: #0f2b5c; color: #ffffff; text-decoration: none; font-weight: 800; font-size: 14px; padding: 13px 24px; border-radius: 10px;">📲 Buksan ang Parent Attendance Portal</a>' +
          '</div>' +
        '</td></tr>' +
      '</table>' +
    '</div>';

  MailApp.sendEmail({
    to: parentEmail,
    subject: payload.emailSubject || ("[LPCAANHS - Project RADAR] " + studentName + " — " + scanType + " (" + filipinoStatus + ")"),
    body: payload.messageBody || ("Las Piñas CAA National High School (Project RADAR): Si " + studentName + " (" + gradeSection + ") ay nagtala ng " + filipinoActivity + " noong " + timestamp + " - Katayuan: " + filipinoStatus + "."),
    htmlBody: payload.htmlEmailBody || fallbackHtml
  });
}
