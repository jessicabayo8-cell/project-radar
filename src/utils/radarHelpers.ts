import type { ScanMode, ScanType } from '../types';

export function cleanLrn(val: unknown): string {
  return String(val ?? '').replace(/[^0-9]/g, '').trim();
}

export function maskLrn(rawLrn: string): string {
  const clean = cleanLrn(rawLrn);
  if (clean.length > 4) return `${clean.slice(0, -4)}****`;
  return clean ? '****' : '------------';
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

export function getManilaNow(): {
  dateYmd: string;
  dateMdy: string;
  time12: string;
  timestampStr: string;
  totalMins: number;
} {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const dateYmd = `${get('year')}-${get('month')}-${get('day')}`;
  const dateMdy = `${get('month')}/${get('day')}/${get('year')}`;
  const hour24 = Number(get('hour')) % 24;
  const minute = Number(get('minute'));
  const time12 = now.toLocaleTimeString('en-US', {
    timeZone: 'Asia/Manila',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  return {
    dateYmd,
    dateMdy,
    time12,
    timestampStr: `${dateMdy} ${time12}`,
    totalMins: hour24 * 60 + minute,
  };
}

export function determineScheduleScanType(grade: string, mode: ScanMode): ScanType {
  if (mode === 'TIME IN' || mode === 'TIME OUT') return mode;
  const { totalMins } = getManilaNow();
  const isMorning = grade === '7' || grade === '9';
  if (isMorning) {
    return totalMins < 10 * 60 + 30 ? 'TIME IN' : 'TIME OUT';
  }
  return totalMins < 15 * 60 ? 'TIME IN' : 'TIME OUT';
}

export function computeClientPunctuality(
  scanType: ScanType,
  grade: string
): { text: string; isLate: boolean; isEarly: boolean } {
  const { totalMins } = getManilaNow();
  const isMorning = grade === '7' || grade === '9';

  if (scanType === 'TIME IN') {
    if (isMorning) {
      return totalMins > 370
        ? { text: 'LATE ENTRY (AM)', isLate: true, isEarly: false }
        : { text: 'ON TIME (AM)', isLate: false, isEarly: false };
    }
    return totalMins > 770
      ? { text: 'LATE ENTRY (PM)', isLate: true, isEarly: false }
      : { text: 'ON TIME (PM)', isLate: false, isEarly: false };
  }

  if (isMorning) {
    return totalMins < 735
      ? { text: 'EARLY DISMISSAL', isLate: false, isEarly: true }
      : { text: 'ON TIME', isLate: false, isEarly: false };
  }
  return totalMins < 1135
    ? { text: 'EARLY DISMISSAL', isLate: false, isEarly: true }
    : { text: 'ON TIME', isLate: false, isEarly: false };
}

export function playScannerBeep(isWarning = false): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isWarning ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isWarning ? 440 : 920, ctx.currentTime);
    gain.gain.setValueAtTime(0.6, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.16);
  } catch {
    // Ignore audio context errors
  }
}
