/**
 * PROJECT RADAR — ADVISER SF2 SHEET & WEEKLY MALE/FEMALE CHART HELPER
 * Add this helper to the Adviser Google Apps Script project to generate
 * the SF2 Male/Female daily view + Weekly Male vs Female bar chart in Google Sheets.
 */
function buildAdviserSf2DailyAndWeeklySheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rosterSheet = ss.getSheetByName("MY_SECTION_ROSTER") || ss.getSheetByName("ROSTER") || ss.getSheets()[0];
  const logSheet = ss.getSheetByName("LIVE_ATTENDANCE") || ss.getSheetByName("ATTENDANCE_LOG");
  if (!rosterSheet || rosterSheet.getLastRow() < 2) {
    ss.toast("No roster rows found.", "RADAR SF2", 4);
    return;
  }

  const rData = rosterSheet.getDataRange().getDisplayValues();
  const headers = rData[0].map(function (h) { return String(h).toUpperCase().trim(); });
  const lrnCol = Math.max(0, headers.findIndex(function (h) { return h.includes("LRN"); }));
  const nameCol = Math.max(1, headers.findIndex(function (h) { return h.includes("NAME"); }));
  const sexCol = headers.findIndex(function (h) { return h.includes("SEX") || h.includes("GENDER"); });

  const males = [];
  const females = [];
  const unspecified = [];

  for (let r = 1; r < rData.length; r++) {
    const lrn = String(rData[r][lrnCol] || "").replace(/[^0-9]/g, "").trim();
    const name = String(rData[r][nameCol] || "").trim().toUpperCase();
    const rawSex = sexCol !== -1 ? String(rData[r][sexCol] || "").trim().toUpperCase() : "";
    if (!lrn) continue;
    const item = { lrn: lrn, name: name || ("STUDENT " + lrn) };
    if (rawSex === "M" || rawSex === "MALE") males.push(item);
    else if (rawSex === "F" || rawSex === "FEMALE") females.push(item);
    else unspecified.push(item);
  }

  males.sort(function (a, b) { return a.name.localeCompare(b.name); });
  females.sort(function (a, b) { return a.name.localeCompare(b.name); });
  unspecified.sort(function (a, b) { return a.name.localeCompare(b.name); });

  const tz = "Asia/Manila";
  const todayYmd = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  const todayMonth = todayYmd.slice(0, 7);
  const presentToday = {};
  const weekly = { 1: { m: 0, f: 0 }, 2: { m: 0, f: 0 }, 3: { m: 0, f: 0 }, 4: { m: 0, f: 0 } };
  const sexByLrn = {};
  males.forEach(function (s) { sexByLrn[s.lrn] = "MALE"; });
  females.forEach(function (s) { sexByLrn[s.lrn] = "FEMALE"; });

  if (logSheet && logSheet.getLastRow() >= 2) {
    const lData = logSheet.getRange(2, 1, logSheet.getLastRow() - 1, 7).getDisplayValues();
    const seenWeekLrnDay = {};
    for (let i = 0; i < lData.length; i++) {
      const ts = String(lData[i][0] || "").trim();
      const lrn = String(lData[i][1] || "").replace(/[^0-9]/g, "").trim();
      const scanType = String(lData[i][5] || "").trim().toUpperCase();
      if (!ts || !lrn || scanType !== "TIME IN") continue;
      const d = new Date(ts);
      if (isNaN(d.getTime())) continue;
      const ymd = Utilities.formatDate(d, tz, "yyyy-MM-dd");
      if (ymd === todayYmd) presentToday[lrn] = String(lData[i][6] || "ON TIME").trim().toUpperCase();
      if (ymd.indexOf(todayMonth) === 0) {
        const dayNum = Number(ymd.slice(8, 10));
        const w = dayNum <= 7 ? 1 : (dayNum <= 14 ? 2 : (dayNum <= 21 ? 3 : 4));
        const key = ymd + "_" + lrn;
        if (!seenWeekLrnDay[key]) {
          seenWeekLrnDay[key] = true;
          if (sexByLrn[lrn] === "MALE") weekly[w].m++;
          else if (sexByLrn[lrn] === "FEMALE") weekly[w].f++;
        }
      }
    }
  }

  let sf2 = ss.getSheetByName("SF2_DAILY_VIEW");
  if (!sf2) sf2 = ss.insertSheet("SF2_DAILY_VIEW");
  sf2.clear();

  const rows = [["GROUP", "LRN", "STUDENT NAME", "DAILY STATUS (" + todayYmd + ")"]];
  let mPres = 0, fPres = 0;
  males.forEach(function (s) {
    const st = presentToday[s.lrn] || "ABSENT";
    if (st !== "ABSENT") mPres++;
    rows.push(["MALE", s.lrn, s.name, st]);
  });
  females.forEach(function (s) {
    const st = presentToday[s.lrn] || "ABSENT";
    if (st !== "ABSENT") fPres++;
    rows.push(["FEMALE", s.lrn, s.name, st]);
  });
  unspecified.forEach(function (s) {
    rows.push(["UNSPECIFIED", s.lrn, s.name, presentToday[s.lrn] || "ABSENT"]);
  });

  rows.push(["", "", "", ""]);
  rows.push(["SUMMARY", "Male = " + mPres + "/" + males.length, "Female = " + fPres + "/" + females.length, "Total = " + (mPres + fPres) + "/" + (males.length + females.length)]);

  sf2.getRange(1, 1, rows.length, 4).setValues(rows);

  // Weekly comparison table & bar chart
  const chartTable = [
    ["Week", "Male", "Female"],
    ["Week 1", weekly[1].m, weekly[1].f],
    ["Week 2", weekly[2].m, weekly[2].f],
    ["Week 3", weekly[3].m, weekly[3].f],
    ["Week 4", weekly[4].m, weekly[4].f]
  ];
  sf2.getRange(1, 6, 5, 3).setValues(chartTable);

  const charts = sf2.getCharts();
  charts.forEach(function (c) { sf2.removeChart(c); });

  const chart = sf2.newChart()
    .setChartType(Charts.ChartType.COLUMN)
    .addRange(sf2.getRange(1, 6, 5, 3))
    .setPosition(7, 6, 0, 0)
    .setOption("title", "Weekly Attendance: Male vs Female (" + todayMonth + ")")
    .build();
  sf2.insertChart(chart);
  ss.toast("SF2 Daily View & Weekly Chart updated!", "RADAR SF2", 5);
}
