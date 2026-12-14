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
