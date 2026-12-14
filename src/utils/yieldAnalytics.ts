import {
  AnswerKey,
  AnswerOption,
  MappedItemCompetency,
  QuestionCount,
  SavedScanResult,
} from '../types';

export interface DistractorChoiceStat {
  option: AnswerOption;
  count: number;
  percent: number;
  isCorrect: boolean;
  isTopWrong: boolean;
}

export interface ItemDistractorRow {
  question: number;
  correctOption: string;
  competency: string;
  totalResponses: number;
  correctCount: number;
  masteryPercent: number;
  blankOrMultiCount: number;
  choices: DistractorChoiceStat[];
  topWrongOption: string | null;
  topWrongPercent: number;
  rootCauseHint: string;
  remediationStrategy: string;
}

export interface CompetencyHeatmapRow {
  competency: string;
  itemNumbers: number[];
  avgMasteryPercent: number;
  status: 'Mastered' | 'Moving Towards Mastery' | 'Least Mastered';
  topDistractorSummary: string;
  rootCause: string;
  remediationPlan: string;
}

export interface PrePostStudentRow {
  studentKey: string;
  scanmoId: string;
  fullName: string;
  section: string;
  preScore: number;
  preTotal: number;
  prePercent: number;
  postScore: number;
  postTotal: number;
  postPercent: number;
  percentGain: number;
  status: 'Mastered (≥75%)' | 'Improved' | 'Needs Remediation';
}

export interface PrePostSummary {
  preQuizName: string;
  postQuizName: string;
  matchedCount: number;
  preMps: number;
  postMps: number;
  netMpsGain: number;
  improvedCount: number;
  masteredCount: number;
  needsRemediationCount: number;
  rows: PrePostStudentRow[];
}

export interface AtRiskLearner {
  id: string;
  scanmoId: string;
  fullName: string;
  section: string;
  score: number;
  total: number;
  percentage: number;
  missedItems: number[];
}

function diagnoseDistractor(
  correctOpt: string,
  topWrongOpt: string | null,
  topWrongPct: number,
  masteryPct: number,
): { rootCauseHint: string; remediationStrategy: string } {
  if (masteryPct >= 75) {
    return {
      rootCauseHint: 'Competency achieved by majority of learners.',
      remediationStrategy: 'Provide enrichment / peer-tutoring role for early finishers.',
    };
  }
  if (topWrongOpt && topWrongPct >= 30) {
    return {
      rootCauseHint: `Strong misconception: ${topWrongPct.toFixed(0)}% selected "${topWrongOpt}" instead of "${correctOpt || 'key'}".`,
      remediationStrategy: `Run a 10-minute error-analysis mini-lesson comparing Option ${topWrongOpt} vs. Option ${correctOpt || 'correct answer'} with guided examples.`,
    };
  }
  if (masteryPct < 50) {
    return {
      rootCauseHint: 'Responses scattered across options — foundational concept gap or unmastered prerequisite.',
      remediationStrategy: 'Re-teach core concept using scaffolded modeling (I Do – We Do – You Do) and a 5-item mastery drill.',
    };
  }
  return {
    rootCauseHint: 'Partial mastery — learners hesitate on nuanced wording or multi-step reasoning.',
    remediationStrategy: 'Conduct small-group guided practice and targeted think-aloud questioning.',
  };
}

export function computeDistractorAnalysis(
  results: SavedScanResult[],
  questionCount: QuestionCount,
  answerKey: AnswerKey,
  includeOptionE = false,
  itemCompetencies?: Record<number, MappedItemCompetency>,
): ItemDistractorRow[] {
  const opts: AnswerOption[] = includeOptionE ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
  const totalResponses = results.length;
  const rows: ItemDistractorRow[] = [];

  for (let q = 1; q <= questionCount; q++) {
    const correctOpt = answerKey[q] ?? '';
    const mapped = itemCompetencies?.[q];
    const competency =
      mapped?.competency?.trim() ||
      `Items ${Math.floor((q - 1) / 5) * 5 + 1}–${Math.min(questionCount, Math.floor((q - 1) / 5) * 5 + 5)}`;

    const counts: Record<string, number> = {};
    for (const o of opts) counts[o] = 0;
    let correctCount = 0;
    let blankOrMultiCount = 0;

    for (const r of results) {
      const ro = r.readouts?.find((item) => item.question === q);
      const sel = ro?.selected ?? null;
      if (!sel || !opts.includes(sel)) {
        blankOrMultiCount += 1;
      } else {
        counts[sel] = (counts[sel] ?? 0) + 1;
      }
      if (ro?.status === 'correct' || (correctOpt && sel === correctOpt)) {
        correctCount += 1;
      }
    }

    let topWrongOpt: string | null = null;
    let topWrongCount = 0;
    for (const o of opts) {
      if (o === correctOpt) continue;
      if ((counts[o] ?? 0) > topWrongCount) {
        topWrongCount = counts[o] ?? 0;
        topWrongOpt = o;
      }
    }

    const masteryPercent = totalResponses > 0 ? (correctCount / totalResponses) * 100 : 0;
    const topWrongPercent = totalResponses > 0 ? (topWrongCount / totalResponses) * 100 : 0;
    const choices: DistractorChoiceStat[] = opts.map((o) => {
      const c = counts[o] ?? 0;
      return {
        option: o,
        count: c,
        percent: totalResponses > 0 ? (c / totalResponses) * 100 : 0,
        isCorrect: o === correctOpt,
        isTopWrong: o === topWrongOpt && topWrongCount > 0,
      };
    });

    const diag = diagnoseDistractor(correctOpt, topWrongOpt, topWrongPercent, masteryPercent);

    rows.push({
      question: q,
      correctOption: correctOpt || '—',
      competency,
      totalResponses,
      correctCount,
      masteryPercent,
      blankOrMultiCount,
      choices,
      topWrongOption: topWrongCount > 0 ? topWrongOpt : null,
      topWrongPercent,
      rootCauseHint: diag.rootCauseHint,
      remediationStrategy: diag.remediationStrategy,
    });
  }

  return rows;
}

export function computeCompetencyHeatmap(rows: ItemDistractorRow[]): CompetencyHeatmapRow[] {
  const byComp = new Map<string, ItemDistractorRow[]>();
  for (const r of rows) {
    const list = byComp.get(r.competency) ?? [];
    list.push(r);
    byComp.set(r.competency, list);
  }

  const out: CompetencyHeatmapRow[] = [];
  for (const [competency, items] of byComp.entries()) {
    const avgMasteryPercent =
      items.reduce((acc, it) => acc + it.masteryPercent, 0) / Math.max(1, items.length);
    const status: CompetencyHeatmapRow['status'] =
      avgMasteryPercent >= 75
        ? 'Mastered'
        : avgMasteryPercent >= 50
          ? 'Moving Towards Mastery'
          : 'Least Mastered';

    const worstItem = [...items].sort((a, b) => a.masteryPercent - b.masteryPercent)[0];
    const topDistractorSummary =
      worstItem?.topWrongOption && worstItem.topWrongPercent > 0
        ? `Q${worstItem.question}: ${worstItem.topWrongPercent.toFixed(0)}% chose "${worstItem.topWrongOption}" (Key: ${worstItem.correctOption})`
        : 'No single dominant distractor';

    out.push({
      competency,
      itemNumbers: items.map((i) => i.question),
      avgMasteryPercent,
      status,
      topDistractorSummary,
      rootCause: worstItem?.rootCauseHint ?? '',
      remediationPlan: worstItem?.remediationStrategy ?? '',
    });
  }

  return out.sort((a, b) => a.avgMasteryPercent - b.avgMasteryPercent);
}

function studentIdentityKey(r: SavedScanResult): string {
  const id = (r.scanmoId ?? '').trim();
  if (id && id !== '0000' && id !== '—') return `id:${id}`;
  const lrn = (r.lrn ?? '').trim();
  if (lrn) return `lrn:${lrn}`;
  return `name:${(r.fullName ?? '').trim().toLowerCase()}`;
}

export function computePrePostGain(
  preQuizName: string,
  postQuizName: string,
  preResults: SavedScanResult[],
  postResults: SavedScanResult[],
): PrePostSummary {
  const preByStudent = new Map<string, SavedScanResult>();
  for (const r of preResults) {
    preByStudent.set(studentIdentityKey(r), r);
  }

  const rows: PrePostStudentRow[] = [];
  for (const post of postResults) {
    const key = studentIdentityKey(post);
    const pre = preByStudent.get(key);
    if (!pre) continue;
    const gain = post.percentage - pre.percentage;
    const status: PrePostStudentRow['status'] =
      post.percentage >= 75
        ? 'Mastered (≥75%)'
        : gain > 0
          ? 'Improved'
          : 'Needs Remediation';
    rows.push({
      studentKey: key,
      scanmoId: post.scanmoId || pre.scanmoId || '—',
      fullName: post.fullName || pre.fullName,
      section: post.quizClass || post.section || pre.quizClass || pre.section || '—',
      preScore: pre.score,
      preTotal: pre.total,
      prePercent: pre.percentage,
      postScore: post.score,
      postTotal: post.total,
      postPercent: post.percentage,
      percentGain: gain,
      status,
    });
  }

  rows.sort((a, b) => a.fullName.localeCompare(b.fullName));

  const preMps =
    rows.length > 0
      ? rows.reduce((s, r) => s + r.prePercent, 0) / rows.length
      : preResults.length > 0
        ? preResults.reduce((s, r) => s + r.percentage, 0) / preResults.length
        : 0;
  const postMps =
    rows.length > 0
      ? rows.reduce((s, r) => s + r.postPercent, 0) / rows.length
      : postResults.length > 0
        ? postResults.reduce((s, r) => s + r.percentage, 0) / postResults.length
        : 0;

  return {
    preQuizName,
    postQuizName,
    matchedCount: rows.length,
    preMps,
    postMps,
    netMpsGain: postMps - preMps,
    improvedCount: rows.filter((r) => r.percentGain > 0).length,
    masteredCount: rows.filter((r) => r.postPercent >= 75).length,
    needsRemediationCount: rows.filter((r) => r.postPercent < 75).length,
    rows,
  };
}

export function computeAtRiskWatchlist(results: SavedScanResult[], thresholdPct = 75): AtRiskLearner[] {
  return results
    .filter((r) => r.percentage < thresholdPct)
    .map((r) => ({
      id: r.id,
      scanmoId: r.scanmoId || '—',
      fullName: r.fullName || 'Unnamed Student',
      section: r.quizClass || r.section || '—',
      score: r.score,
      total: r.total,
      percentage: r.percentage,
      missedItems: (r.readouts ?? [])
        .filter((ro) => ro.status !== 'correct')
        .map((ro) => ro.question),
    }))
    .sort((a, b) => a.percentage - b.percentage || a.fullName.localeCompare(b.fullName));
}

export interface ProficiencyBucket {
  label: string;
  range: string;
  count: number;
  percent: number;
  color: string;
  bg: string;
}

export function computeProficiencyDistribution(results: SavedScanResult[]): ProficiencyBucket[] {
  const n = results.length;
  const counts = { o: 0, vs: 0, s: 0, fs: 0, dnm: 0 };
  for (const r of results) {
    const p = r.percentage;
    if (p >= 90) counts.o += 1;
    else if (p >= 85) counts.vs += 1;
    else if (p >= 80) counts.s += 1;
    else if (p >= 75) counts.fs += 1;
    else counts.dnm += 1;
  }
  const pct = (c: number) => (n > 0 ? (c / n) * 100 : 0);
  return [
    { label: 'Outstanding', range: '90–100%', count: counts.o, percent: pct(counts.o), color: '#14532d', bg: '#bbf7d0' },
    { label: 'Very Satisfactory', range: '85–89%', count: counts.vs, percent: pct(counts.vs), color: '#15803d', bg: '#dcfce7' },
    { label: 'Satisfactory', range: '80–84%', count: counts.s, percent: pct(counts.s), color: '#1d4ed8', bg: '#dbeafe' },
    { label: 'Fairly Satisfactory', range: '75–79%', count: counts.fs, percent: pct(counts.fs), color: '#a16207', bg: '#fef9c3' },
    { label: 'Did Not Meet Expectations', range: '< 75%', count: counts.dnm, percent: pct(counts.dnm), color: '#991b1b', bg: '#fee2e2' },
  ];
}

export interface KR20Result {
  kr20: number | null;
  interpretation: string;
  itemCount: number;
  sampleSize: number;
}

export function computeKR20Reliability(
  results: SavedScanResult[],
  questionCount: QuestionCount,
  answerKey: AnswerKey,
): KR20Result {
  const n = results.length;
  if (n < 2 || questionCount < 2) {
    return {
      kr20: null,
      interpretation: 'Needs at least 2 graded papers',
      itemCount: questionCount,
      sampleSize: n,
    };
  }

  const scores = results.map((r) => r.score);
  const mean = scores.reduce((a, b) => a + b, 0) / n;
  const totalVariance =
    scores.reduce((acc, s) => acc + (s - mean) * (s - mean), 0) / (n - 1);

  if (totalVariance <= 1e-9) {
    return {
      kr20: null,
      interpretation: 'Zero score variance (all learners scored identically)',
      itemCount: questionCount,
      sampleSize: n,
    };
  }

  let sumPQ = 0;
  for (let q = 1; q <= questionCount; q++) {
    const correctOpt = answerKey[q] ?? '';
    let correctCount = 0;
    for (const r of results) {
      const ro = r.readouts?.find((item) => item.question === q);
      if (ro?.status === 'correct' || (correctOpt && ro?.selected === correctOpt)) {
        correctCount += 1;
      }
    }
    const p = correctCount / n;
    sumPQ += p * (1 - p);
  }

  const k = questionCount;
  const rawKr20 = (k / (k - 1)) * (1 - sumPQ / totalVariance);
  const kr20 = Math.max(-1, Math.min(1, rawKr20));

  let interpretation = 'Low Reliability — Revise weak items';
  if (kr20 >= 0.9) interpretation = 'Excellent Reliability (≥ 0.90)';
  else if (kr20 >= 0.8) interpretation = 'High Reliability (0.80–0.89)';
  else if (kr20 >= 0.7) interpretation = 'Acceptable Classroom Reliability (0.70–0.79)';
  else if (kr20 >= 0.6) interpretation = 'Moderate / Marginal (0.60–0.69)';

  return { kr20, interpretation, itemCount: questionCount, sampleSize: n };
}

function logGamma(z: number): number {
  const cof = [
    76.18009172947146,
    -86.50532032941677,
    24.01409824083091,
    -1.231739572450155,
    0.1208650973866179e-2,
    -0.5395239384953e-5,
  ];
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) {
    y += 1;
    ser += cof[j] / y;
  }
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betacf(a: number, b: number, x: number): number {
  const MAXIT = 120;
  const EPS = 3e-7;
  const FPMIN = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function twoTailedStudentTPValue(tAbs: number, df: number): number {
  if (!Number.isFinite(tAbs) || df <= 0) return 1;
  if (tAbs === 0) return 1;
  const x = df / (df + tAbs * tAbs);
  const a = df / 2;
  const b = 0.5;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) {
    return Math.min(1, Math.max(0, bt * betacf(a, b, x) / a));
  }
  return Math.min(1, Math.max(0, 1 - (bt * betacf(b, a, 1 - x)) / b));
}

export interface PairedResearchStats {
  n: number;
  preMeanPct: number;
  postMeanPct: number;
  meanDiffPct: number;
  sdDiffPct: number;
  hakesGain: number;
  hakesLabel: 'High Gain (g ≥ 0.70)' | 'Medium Gain (0.30 ≤ g < 0.70)' | 'Low Gain (g < 0.30)';
  tStat: number;
  df: number;
  pValue: number;
  pLabel: string;
  isSignificant: boolean;
  cohensD: number;
  effectLabel: 'Large Effect (|d| ≥ 0.80)' | 'Medium Effect (0.50 ≤ |d| < 0.80)' | 'Small Effect (|d| < 0.50)';
  apaSummary: string;
}

export function computePairedResearchStats(summary: PrePostSummary | null): PairedResearchStats | null {
  if (!summary || summary.rows.length < 2) return null;
  const n = summary.rows.length;
  const diffs = summary.rows.map((r) => r.postPercent - r.prePercent);
  const preMeanPct = summary.rows.reduce((s, r) => s + r.prePercent, 0) / n;
  const postMeanPct = summary.rows.reduce((s, r) => s + r.postPercent, 0) / n;
  const meanDiffPct = diffs.reduce((a, b) => a + b, 0) / n;

  const varianceDiff =
    diffs.reduce((acc, d) => acc + (d - meanDiffPct) * (d - meanDiffPct), 0) / (n - 1);
  const sdDiffPct = Math.sqrt(Math.max(0, varianceDiff));
  const se = sdDiffPct / Math.sqrt(n);
  const tStat = se > 1e-9 ? meanDiffPct / se : 0;
  const df = n - 1;
  const pValue = se > 1e-9 ? twoTailedStudentTPValue(Math.abs(tStat), df) : meanDiffPct === 0 ? 1 : 0;
  const pLabel =
    pValue < 0.001 ? 'p < 0.001' : pValue < 0.01 ? `p = ${pValue.toFixed(3)}` : `p = ${pValue.toFixed(3)}`;
  const isSignificant = pValue < 0.05;

  const cohensD = sdDiffPct > 1e-9 ? meanDiffPct / sdDiffPct : 0;
  const absD = Math.abs(cohensD);
  const effectLabel: PairedResearchStats['effectLabel'] =
    absD >= 0.8
      ? 'Large Effect (|d| ≥ 0.80)'
      : absD >= 0.5
        ? 'Medium Effect (0.50 ≤ |d| < 0.80)'
        : 'Small Effect (|d| < 0.50)';

  const denom = 100 - preMeanPct;
  const hakesGain = denom > 1e-6 ? (postMeanPct - preMeanPct) / denom : 0;
  const hakesLabel: PairedResearchStats['hakesLabel'] =
    hakesGain >= 0.7
      ? 'High Gain (g ≥ 0.70)'
      : hakesGain >= 0.3
        ? 'Medium Gain (0.30 ≤ g < 0.70)'
        : 'Low Gain (g < 0.30)';

  const apaSummary = `A paired-samples t-test (n = ${n}) showed ${
    isSignificant ? 'a statistically significant' : 'no statistically significant'
  } difference from Pre-Test (M = ${preMeanPct.toFixed(2)}%) to Post-Test (M = ${postMeanPct.toFixed(
    2,
  )}%), t(${df}) = ${tStat.toFixed(2)}, ${pLabel}, Cohen's d = ${cohensD.toFixed(
    2,
  )} (${effectLabel}), with Hake's normalized gain g = ${hakesGain.toFixed(2)} (${hakesLabel}).`;

  return {
    n,
    preMeanPct,
    postMeanPct,
    meanDiffPct,
    sdDiffPct,
    hakesGain,
    hakesLabel,
    tStat,
    df,
    pValue,
    pLabel,
    isSignificant,
    cohensD,
    effectLabel,
    apaSummary,
  };
}
