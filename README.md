# Project RADAR — Las Piñas CAA National High School

**Real-Time Attendance Data and Automated Reporting (DepEd SDO Las Piñas)**  
Installable Hybrid PWA designed for **Vercel** + **Google Apps Script** with mandatory 3-way scan fan-out, server-side **SMSGate** & **DepEd Email** diagnostics, **SF2-ready Adviser Analytics**, and a mobile-first **Principal Monitoring App**.

---

## 1. Routes

### Frontend PWA Views
- `/scanner` (and `/`) — Gate Scanner with Grade-Level Terminal Selector (`All`, `7`, `8`, `9`, `10`), `AUTO` / `TIME IN` / `TIME OUT` mode, USB/Bluetooth barcode trap, live camera (`html5-qrcode`), and offline queue manager (`radar_offline_queue` in IndexedDB + `localStorage`).
- `/adviser` — Adviser SF2 Dashboard: Male/Female separated alphabetical daily roster, Weekly Male vs. Female Bar Graph (Chart.js), At-Risk of Dropping Out (AROD) identification, Perfect Attendance per month, Roster CSV sync (with `SEX` field), and **Test SMS / Test Email + Failed Messages Retry** diagnostic panel.
- `/portal` — Parent & Guardian LRN Portal (`?lrn=...`) querying Master Hub, Grade Terminal, and Adviser Relay.
- `/principal` — Mobile-first Principal Monitoring App (`Overview`, `Grades`, `Alerts`, `Logs`) with AM/PM inside-campus split, Grade 7–10 progress bars, section drill-down, and `MESSAGES_LOG` delivery health (`Sent` vs `Failed`).

### Vercel Serverless API Routes (`/api/*`)
- `POST /api/scan` — Mandatory 3-way fan-out (`Grade Terminal` + `Adviser Relay` + `Master Hub`) with idempotency (`eventId = YYYY-MM-DD_LRN_SCANTYPE`) and server-side SMSGate dispatch.
- `GET, POST /api/sms` — Server-side SMSGate dispatch (`09XXXXXXXXX` PH normalization), exact HTTP status & response body logging, and Failed SMS retry (`action: "retry"`).
- `GET, POST /api/roster` — Roster lookup (with `SEX` field) and section roster sync (`syncAdviserRoster`) to Grade Terminal + Master Hub (Upsert-at-End).
- `GET /api/history` — Deduplicated student history across Master Hub, Grade Terminal, and Adviser Relay.
- `GET /api/logs` — Principal live feed (`mode=principal`), Adviser SF2 analytics (`mode=adviser`), and `MESSAGES_LOG` (`mode=messages`).
- `GET, POST /api/diagnostics` — Admin-protected health check for all 5 GAS endpoints, SMSGate config, Test SMS, and Test Email.

---

## 2. Vercel Environment Variables

Configure these in **Vercel Project Settings → Environment Variables** (see `.env.example`):

| Variable | Required | Default / Example |
| --- | --- | --- |
| `RADAR_MAIN_SYSTEM_URL` | Yes | Master Hub Apps Script `/exec` URL |
| `RADAR_TERMINAL_7_URL` | Yes | Grade 7 Terminal Apps Script `/exec` URL |
| `RADAR_TERMINAL_8_URL` | Yes | Grade 8 Terminal Apps Script `/exec` URL |
| `RADAR_TERMINAL_9_URL` | Yes | Grade 9 Terminal Apps Script `/exec` URL |
| `RADAR_TERMINAL_10_URL` | Yes | Grade 10 Terminal Apps Script `/exec` URL |
| `RADAR_PHOTO_FOLDER_ID` | Yes | `1tfVa88dFjt-F4Xn-I2EGdbl7wCLAnMp4` |
| `SMSGATE_URL` | Yes | `https://api.sms-gate.app/3rdparty/v1/message` |
| `SMSGATE_USER` | Yes | SMSGate API username (server-side only) |
| `SMSGATE_PASS` | Yes | SMSGate API password (server-side only) |
| `RADAR_ADMIN_TOKEN` | Recommended | Secret token for `/api/diagnostics` and SMS retries |
| `RADAR_GATE_PASSCODE` | Optional | Gate station unlock passcode (default `0966`) |

---

## 3. Troubleshooting SMSGate & Automated Email Delivery

1. **Google Apps Script Web App Permissions:**
   - Open each Apps Script project (Master Hub, Grade 7–10 Terminals, and each Adviser Sheet).
   - Click **Deploy → Manage deployments → Edit**.
   - Ensure **Execute as: Me** and **Who has access: Anyone**.
   - Re-deploy a **New version** after any script edit.
2. **MailApp Authorization & Daily Quota:**
   - In the Adviser & Terminal Apps Script editors, run `testTeacherRelayEmail()` or `authorizeEmailPermission()` once manually and approve the Google permissions prompt.
   - Standard `@gmail.com` accounts allow ~100 recipients/day; Google Workspace / `@deped.gov.ph` accounts allow ~1,500 recipients/day.
   - Ensure `parentEmail` in the `ROSTER` sheet is trimmed and valid.
3. **SMSGate Android Device Connectivity:**
   - Verify the SMSGate Android app is running in the foreground/background with battery optimization disabled and mobile load/SMS plan active.
   - Use `/adviser` → **SMSGate & Email Delivery Diagnostics** (or `POST /api/diagnostics` with `action: "test_sms"`) to inspect the exact HTTP status code and response body returned by SMSGate.
   - Ensure parent numbers normalize to 11-digit `09XXXXXXXXX` format.

---

## 4. Verification Checklist

- [ ] **Grade Terminal:** Scan a Grade 9 learner on `/scanner` → verify `ATTENDANCE_LOG` in Grade 9 Terminal Sheet records the row with `ON TIME (AM)` / `LATE ENTRY (AM)` (`Asia/Manila`).
- [ ] **Adviser Sheet:** Verify `LIVE_ATTENDANCE` receives the relayed row, `MESSAGES_LOG` records `DEPED EMAIL` `SENT`, and `/adviser` displays Male/Female alphabetical grouping + Weekly Bar Graph + AROD + Perfect Attendance.
- [ ] **Master Hub:** Verify `ATTENDANCE_log` receives the scan and blocks a second `TIME IN` on the same day; verify `syncAdviserRoster` updates existing LRNs in place and appends new LRNs at the end.
- [ ] **SMSGate:** Trigger a `LATE` or `EARLY DISMISSAL` scan (or Test SMS in `/adviser`) and confirm HTTP `200`/`201`/`202` in `MESSAGES_LOG` and receipt on the parent phone.
- [ ] **Offline Queue:** Toggle offline in DevTools, scan a learner, confirm `Queue: 1` badge appears, reconnect, and verify automatic sequential flush without duplicate rows.
