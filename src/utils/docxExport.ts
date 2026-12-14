import { SectionMpsLmsReport } from './mpsLmsReport';
import {
  AtRiskLearner,
  CompetencyHeatmapRow,
  KR20Result,
  PairedResearchStats,
  ProficiencyBucket,
} from './yieldAnalytics';

export interface DocxImageAsset {
  dataUrl: string;
  width: number;
  height: number;
}

export interface DocxHeaderFooterConfig {
  headerLine1: string;
  headerLine2: string;
  footerText: string;
  headerImage?: DocxImageAsset | null;
  footerImage?: DocxImageAsset | null;
}

function escapeXml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wParagraph(
  text: string,
  opts?: {
    bold?: boolean;
    italic?: boolean;
    keepNext?: boolean;
    sizeHalfPt?: number;
    color?: string;
    align?: 'left' | 'center' | 'right';
    spaceAfter?: number;
  },
): string {
  const alignXml = opts?.align ? `<w:jc w:val="${opts.align}"/>` : '';
  const keepNextXml = opts?.keepNext ? '<w:keepNext/>' : '';
  const spacingXml =
    opts?.spaceAfter !== undefined
      ? `<w:spacing w:after="${opts.spaceAfter}"/>`
      : '<w:spacing w:after="80"/>';
  const sz = opts?.sizeHalfPt ?? 22; // 22 half-pt = 11 pt Bookman Old Style
  const rPr = [
    '<w:rFonts w:ascii="Bookman Old Style" w:hAnsi="Bookman Old Style" w:cs="Bookman Old Style"/>',
    opts?.bold ? '<w:b/>' : '',
    opts?.italic ? '<w:i/>' : '',
    `<w:color w:val="${opts?.color ?? '000000'}"/>`,
    `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`,
  ].join('');
  return `<w:p><w:pPr>${keepNextXml}${spacingXml}${alignXml}</w:pPr><w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
}

function dataUrlToBytes(dataUrl: string): { ext: 'png' | 'jpg'; bytes: Uint8Array } | null {
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
  if (!match) return null;
  const ext = match[1].toLowerCase() === 'png' ? 'png' : 'jpg';
  const bin = atob(match[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return { ext, bytes };
}

function wDrawingParagraph(
  rId: string,
  docPrId: number,
  name: string,
  imgW: number,
  imgH: number,
): string {
  // Full A4 printable width (~6.77 in = 6187440 EMU), max height ~1.35 in (1234440 EMU)
  const maxW = 6187440;
  const maxH = 1234440;
  const aspect = imgH / Math.max(1, imgW);
  let cx = maxW;
  let cy = Math.round(cx * aspect);
  if (cy > maxH) {
    cy = maxH;
    cx = Math.round(cy / Math.max(0.01, aspect));
  }

  return `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="40"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${docPrId}" name="${escapeXml(name)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${escapeXml(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

function wTable(
  headers: string[],
  rows: string[][],
  colWidthsTwips?: number[],
  opts?: {
    lastRowBold?: boolean;
    centerCols?: number[];
    fontSizeHalfPt?: number;
  },
): string {
  const totalW = 9746; // A4 width (11906) - 2*1080 margins
  const widths =
    colWidthsTwips && colWidthsTwips.length === headers.length
      ? colWidthsTwips
      : headers.map(() => Math.floor(totalW / headers.length));
  const bodySize = opts?.fontSizeHalfPt ?? 22; // 11 pt Bookman Old Style
  const centerSet = new Set(opts?.centerCols ?? []);

  const tblPr = `<w:tblPr><w:tblW w:w="${totalW}" w:type="dxa"/><w:tblBorders>
    <w:top w:val="single" w:sz="8" w:space="0" w:color="000000"/>
    <w:left w:val="single" w:sz="8" w:space="0" w:color="000000"/>
    <w:bottom w:val="single" w:sz="8" w:space="0" w:color="000000"/>
    <w:right w:val="single" w:sz="8" w:space="0" w:color="000000"/>
    <w:insideH w:val="single" w:sz="6" w:space="0" w:color="000000"/>
    <w:insideV w:val="single" w:sz="6" w:space="0" w:color="000000"/>
  </w:tblBorders></w:tblPr>`;

  const gridCols = widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');

  const makeRow = (cells: string[], isHeader: boolean, isBoldRow = false) => {
    const trPr = `<w:trPr><w:cantSplit/>${isHeader ? '<w:tblHeader/>' : ''}</w:trPr>`;
    const tds = cells
      .map((val, idx) => {
        const w = widths[idx] ?? 1500;
        const align = isHeader || centerSet.has(idx) ? 'center' : 'left';
        const lines = String(val ?? '').split('\n');
        const cellParas = lines
          .map((line, lineIdx) =>
            wParagraph(line, {
              bold: isHeader || isBoldRow || (lines.length > 1 && lineIdx === 0),
              italic: lines.length > 1 && lineIdx > 0,
              sizeHalfPt: lineIdx > 0 ? Math.max(18, bodySize - 2) : bodySize,
              color: '000000',
              align,
              spaceAfter: lineIdx < lines.length - 1 ? 30 : 0,
            }),
          )
          .join('');
        return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/><w:tcMar><w:top w:w="75" w:type="dxa"/><w:bottom w:w="75" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tcMar><w:vAlign w:val="center"/></w:tcPr>${cellParas}</w:tc>`;
      })
      .join('');
    return `<w:tr>${trPr}${tds}</w:tr>`;
  };

  const headRow = makeRow(headers, true, false);
  const bodyRows = rows
    .map((r, i) => makeRow(r, false, Boolean(opts?.lastRowBold && i === rows.length - 1)))
    .join('');

  return `<w:tbl>${tblPr}<w:tblGrid>${gridCols}</w:tblGrid>${headRow}${bodyRows}</w:tbl>`;
}

function wBanner(title: string, subtitle?: string): string {
  const totalW = 9746;
  const subXml = subtitle
    ? wParagraph(subtitle, { bold: true, sizeHalfPt: 22, color: '000000', align: 'center', spaceAfter: 0 })
    : '';
  return `<w:tbl><w:tblPr><w:tblW w:w="${totalW}" w:type="dxa"/><w:tblBorders>
    <w:top w:val="single" w:sz="12" w:space="0" w:color="000000"/>
    <w:left w:val="single" w:sz="8" w:space="0" w:color="000000"/>
    <w:bottom w:val="single" w:sz="12" w:space="0" w:color="000000"/>
    <w:right w:val="single" w:sz="8" w:space="0" w:color="000000"/>
    <w:insideH w:val="none"/><w:insideV w:val="none"/>
  </w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="${totalW}"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="${totalW}" w:type="dxa"/><w:tcMar><w:top w:w="120" w:type="dxa"/><w:bottom w:w="120" w:type="dxa"/><w:left w:w="140" w:type="dxa"/><w:right w:w="140" w:type="dxa"/></w:tcMar></w:tcPr>${wParagraph(title, { bold: true, sizeHalfPt: 26, color: '000000', align: 'center', spaceAfter: subtitle ? 20 : 0 })}${subXml}</w:tc></w:tr></w:tbl>`;
}

function wMetaGrid(pairs: Array<[string, string, string, string]>): string {
  const totalW = 9746;
  const widths = [1750, 3123, 1850, 3023];
  const gridCols = widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');
  const rows = pairs
    .map(([l1, v1, l2, v2]) => {
      const cells = [
        { text: l1, bold: true, borderBottom: false, align: 'left' as const },
        { text: v1 || ' ', bold: false, borderBottom: true, align: 'left' as const },
        { text: l2, bold: true, borderBottom: false, align: 'left' as const },
        { text: v2 || ' ', bold: false, borderBottom: true, align: 'left' as const },
      ];
      return `<w:tr>${cells
        .map((c, idx) => {
          const bdr = c.borderBottom
            ? '<w:tcBorders><w:bottom w:val="single" w:sz="6" w:space="0" w:color="000000"/></w:tcBorders>'
            : '<w:tcBorders><w:bottom w:val="none"/></w:tcBorders>';
          return `<w:tc><w:tcPr><w:tcW w:w="${widths[idx]}" w:type="dxa"/>${bdr}<w:tcMar><w:top w:w="50" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tcMar></w:tcPr>${wParagraph(c.text, { bold: c.bold, sizeHalfPt: 22, color: '000000', align: c.align, spaceAfter: 0 })}</w:tc>`;
        })
        .join('')}</w:tr>`;
    })
    .join('');

  return `<w:tbl><w:tblPr><w:tblW w:w="${totalW}" w:type="dxa"/><w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders></w:tblPr><w:tblGrid>${gridCols}</w:tblGrid>${rows}</w:tbl>`;
}

function wSignatureBlock(opts: {
  teacherName?: string;
  teacherPosition?: string;
  principalName?: string;
  principalPosition?: string;
}): string {
  const totalW = 9746;
  const colW = 4873;
  const todayStr = new Date().toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const tName = opts.teacherName?.trim() || '______________________________';
  const tPos = opts.teacherPosition?.trim() || 'Subject Teacher';
  const pName = opts.principalName?.trim() || '______________________________';
  const pPos = opts.principalPosition?.trim() || 'Principal / School Head';

  const leftCell = [
    wParagraph('Prepared by:', { bold: true, keepNext: true, sizeHalfPt: 22, spaceAfter: 160 }),
    wParagraph(tName, { bold: true, keepNext: true, sizeHalfPt: 22, spaceAfter: 20 }),
    wParagraph(tPos, { italic: true, keepNext: true, sizeHalfPt: 20, spaceAfter: 60 }),
    wParagraph(`Date: ${todayStr}`, { sizeHalfPt: 20, spaceAfter: 0 }),
  ].join('');

  const rightCell = [
    wParagraph('Noted by:', { bold: true, keepNext: true, sizeHalfPt: 22, spaceAfter: 160 }),
    wParagraph(pName, { bold: true, keepNext: true, sizeHalfPt: 22, spaceAfter: 20 }),
    wParagraph(pPos, { italic: true, keepNext: true, sizeHalfPt: 20, spaceAfter: 60 }),
    wParagraph('Date: ________________', { sizeHalfPt: 20, spaceAfter: 0 }),
  ].join('');

  return `<w:tbl><w:tblPr><w:tblW w:w="${totalW}" w:type="dxa"/><w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="${colW}"/><w:gridCol w:w="${colW}"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/></w:tcPr>${leftCell}</w:tc><w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/></w:tcPr>${rightCell}</w:tc></w:tr></w:tbl>`;
}

function wPageBreak(): string {
  return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
}

// ── Minimal Pure-TS ZIP (STORE method 0 + CRC32) ─────────────────────────────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipBlob(files: Array<{ name: string; content: string | Uint8Array }>): Blob {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const dataBytes = typeof f.content === 'string' ? enc.encode(f.content) : f.content;
    const crc = crc32(dataBytes);

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, dataBytes);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);

    centralParts.push(cd);
    offset += lh.length + dataBytes.length;
  }

  let cdSize = 0;
  for (const c of centralParts) cdSize += c.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, eocd] as BlobPart[], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

const DEFAULT_STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Bookman Old Style" w:hAnsi="Bookman Old Style" w:cs="Bookman Old Style"/>
        <w:sz w:val="22"/>
        <w:szCs w:val="22"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
  </w:style>
</w:styles>`;

const ROOT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

function buildDocxPackageBlob(opts: {
  documentXml: string;
  extraRels?: string[];
  extraContentTypeOverrides?: string[];
  includeMediaTypes?: boolean;
  extraFiles?: Array<{ name: string; content: string | Uint8Array }>;
}): Blob {
  const mediaTypes = opts.includeMediaTypes
    ? `
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Default Extension="jpeg" ContentType="image/jpeg"/>`
    : '';
  const extraOverrides = (opts.extraContentTypeOverrides ?? []).join('\n  ');
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>${mediaTypes}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>${extraOverrides ? `\n  ${extraOverrides}` : ''}
</Types>`;

  const docRelsList = [
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
    ...(opts.extraRels ?? []),
  ];
  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${docRelsList.join('\n  ')}
</Relationships>`;

  return buildZipBlob([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: ROOT_RELS_XML },
    { name: 'word/_rels/document.xml.rels', content: docRelsXml },
    { name: 'word/styles.xml', content: DEFAULT_STYLES_XML },
    { name: 'word/document.xml', content: opts.documentXml },
    ...(opts.extraFiles ?? []),
  ]);
}

function inferGradeLevelFromSections(sections: SectionMpsLmsReport[]): string {
  for (const s of sections) {
    const fromResult = s.results.find((r) => r.gradeLevel && r.gradeLevel !== 'Unassigned')?.gradeLevel;
    if (fromResult) return fromResult;
    const m = s.sectionName.match(/^(?:Grade\s*)?(\d{1,2})\s*[-–]/i);
    if (m) return `Grade ${m[1]}`;
  }
  return '';
}

export function buildMpsLmsDocxBlob(params: {
  quizName: string;
  subject?: string;
  gradeLevel?: string;
  term?: string;
  schoolName?: string;
  schoolYear?: string;
  subjectTeacher?: string;
  teacherPosition?: string;
  principalName?: string;
  principalPosition?: string;
  questionCount: number;
  sections: SectionMpsLmsReport[];
  overall?: SectionMpsLmsReport;
  headerFooter: DocxHeaderFooterConfig;
}): Blob {
  const {
    quizName,
    subject,
    gradeLevel,
    term,
    schoolName,
    schoolYear,
    subjectTeacher,
    teacherPosition,
    principalName,
    principalPosition,
    questionCount,
    sections,
    overall,
    headerFooter,
  } = params;

  const bodyParts: string[] = [];
  const cleanSubject = subject?.trim() || '—';
  const cleanGrade = gradeLevel?.trim() || inferGradeLevelFromSections(sections) || '—';
  const cleanTerm = term?.trim()
    ? /2/.test(term)
      ? 'Term 2'
      : /3/.test(term)
        ? 'Term 3'
        : 'Term 1'
    : 'Term 1';
  const cleanSchool = schoolName?.trim() || headerFooter.headerLine2 || headerFooter.headerLine1 || '—';
  const cleanSy = schoolYear?.trim() || '2026–2027';
  const cleanTeacher = subjectTeacher?.trim() || '—';
  const sigOpts = { teacherName: subjectTeacher, teacherPosition, principalName, principalPosition };

  // ── PAGE 1: MEAN PERCENTAGE SCORE (MPS) — Summary per Section ────────────
  bodyParts.push(wBanner('MEAN PERCENTAGE SCORE (MPS)', 'Summary per Section'));
  bodyParts.push(wParagraph('', { spaceAfter: 80 }));
  bodyParts.push(
    wMetaGrid([
      ['School:', cleanSchool, 'School Year:', cleanSy],
      ['Learning Area:', cleanSubject, 'Grade Level:', cleanGrade],
      ['Term:', cleanTerm, 'Test:', quizName],
    ]),
  );
  bodyParts.push(wParagraph('', { spaceAfter: 100 }));

  if (sections.length > 0) {
    const mpsRows = sections.map((s) => {
      const totalScore = s.results.reduce((acc, r) => acc + r.score, 0);
      return [
        s.sectionName,
        String(s.studentCount),
        String(questionCount),
        String(totalScore),
        `${s.meanScore.toFixed(2)} (${s.stdDev.toFixed(2)})`,
        `${s.passingCount} (${s.passingRate.toFixed(0)}%)`,
        `${s.mps.toFixed(2)}%`,
        s.mpsDescriptive,
      ];
    });

    const agg = overall ?? sections[0];
    const totalLearners = sections.reduce((acc, s) => acc + s.studentCount, 0);
    const grandTotalScore = sections.reduce(
      (acc, s) => acc + s.results.reduce((a, r) => a + r.score, 0),
      0,
    );
    mpsRows.push([
      'Total / Average',
      String(totalLearners),
      String(questionCount),
      String(grandTotalScore),
      `${agg.meanScore.toFixed(2)} (${agg.stdDev.toFixed(2)})`,
      `${agg.passingCount} (${agg.passingRate.toFixed(0)}%)`,
      `${agg.mps.toFixed(2)}%`,
      agg.mpsDescriptive,
    ]);

    bodyParts.push(
      wTable(
        [
          'Section',
          'N',
          'Items',
          'Total Score',
          'Mean (SD)',
          'Pass >=75%',
          'MPS (%)',
          'Descriptive Equivalent',
        ],
        mpsRows,
        [1550, 560, 640, 960, 1280, 1100, 960, 2696],
        { lastRowBold: true, centerCols: [1, 2, 3, 4, 5, 6], fontSizeHalfPt: 22 },
      ),
    );
    bodyParts.push(wParagraph('', { spaceAfter: 100 }));
  }

  // Structured DepEd 7-Band & MPS Legend
  bodyParts.push(
    wParagraph('LEGEND: HOW TO READ THE MEAN PERCENTAGE SCORE (MPS)', {
      bold: true,
      sizeHalfPt: 22,
      spaceAfter: 50,
    }),
  );
  bodyParts.push(
    wTable(
      ['96–100%', '86–95%', '66–85%', '35–65%', '15–34%', '5–14%', '0–4%'],
      [
        [
          'Mastered',
          'Closely Approximating Mastery',
          'Moving Towards Mastery',
          'Average Mastery',
          'Low Mastery',
          'Very Low Mastery',
          'Absolutely No Mastery',
        ],
      ],
      [1150, 1650, 1550, 1350, 1250, 1350, 1446],
      { centerCols: [0, 1, 2, 3, 4, 5, 6], fontSizeHalfPt: 20 },
    ),
  );
  bodyParts.push(wParagraph('', { spaceAfter: 60 }));
  bodyParts.push(
    wTable(
      ['Indicator', 'Meaning & Formula'],
      [
        ['Mean (SD)', 'Average score (Total Score ÷ N) and Standard Deviation (spread of scores).'],
        ['MPS (%)', '(Mean ÷ No. of Items) × 100 = [Total Score ÷ (N × Items)] × 100.'],
        ['Pass >=75%', 'Count and percentage of learners who scored at least 75% of total items.'],
      ],
      [2200, 7546],
      { fontSizeHalfPt: 20 },
    ),
  );
  bodyParts.push(wParagraph('', { spaceAfter: 120 }));
  bodyParts.push(wSignatureBlock(sigOpts));

  // ── PAGE 2+: ITEM ANALYSIS & LEAST MASTERED COMPETENCIES (Per Section / Overall) ─
  const reportTargets = sections.length === 1 ? sections : overall ? [overall] : sections;

  reportTargets.forEach((sec) => {
    const gradeSecLabel =
      sections.length > 1 && sec.sectionName.startsWith('All Sections')
        ? `${cleanGrade} (All Sections)`
        : `${cleanGrade !== '—' ? `${cleanGrade} - ` : ''}${sec.sectionName}`;

    // ITEM ANALYSIS PAGE
    bodyParts.push(wPageBreak());
    bodyParts.push(wBanner('ITEM ANALYSIS'));
    bodyParts.push(wParagraph('', { spaceAfter: 80 }));
    bodyParts.push(
      wMetaGrid([
        ['Learning Area:', cleanSubject, 'Grade & Section:', gradeSecLabel],
        ['Term:', cleanTerm, 'Test:', quizName],
        ['Subject Teacher:', cleanTeacher, 'Total Items:', String(questionCount)],
      ]),
    );
    bodyParts.push(wParagraph('', { spaceAfter: 80 }));

    bodyParts.push(
      wTable(
        ['No. of Learners Who Took the Test', String(sec.studentCount), 'Mastery Level (%)', '75%'],
        [],
        [3800, 1746, 2600, 1600],
        { fontSizeHalfPt: 22 },
      ),
    );
    bodyParts.push(wParagraph('', { spaceAfter: 70 }));

    const iaRows = sec.items.map((it) => [
      String(it.question),
      it.correctOption,
      it.learningCompetency,
      `${it.correctCount} (${it.masteryPercent.toFixed(1)}%)`,
      `${it.upperCorrect} / ${it.lowerCorrect}`,
      `${it.difficultyIndex.toFixed(2)} (${it.difficultyInterpretation})`,
      `${it.discriminationIndex.toFixed(2)} (${it.discriminationInterpretation}) • ${it.recommendation}`,
    ]);
    bodyParts.push(
      wTable(
        [
          'Item',
          'Key',
          'Learning Competency',
          'Correct (%)',
          'U27 / L27',
          'Diff. (P)',
          'Disc. (D) & Evaluation',
        ],
        iaRows,
        [580, 560, 2850, 1180, 980, 1300, 2296],
        { centerCols: [0, 1, 3, 4], fontSizeHalfPt: 20 },
      ),
    );
    bodyParts.push(wParagraph('', { spaceAfter: 80 }));
    bodyParts.push(
      wParagraph('LEGEND: HOW TO READ THE ITEM ANALYSIS', {
        bold: true,
        sizeHalfPt: 22,
        spaceAfter: 40,
      }),
    );
    bodyParts.push(
      wTable(
        ['Indicator', 'Interpretation Guide'],
        [
          ['U27 / L27', `Correct counts in Kelley's Upper 27% vs. Lower 27% groups (N = ${sec.items[0]?.groupSize27 ?? 0} per group).`],
          ['Correct (%)', 'Mastery level: >=75% Mastered | 50–74.9% Nearly Mastered | <50% Least Mastered.'],
          ['Difficulty (P)', '0.76–1.00 Easy | 0.26–0.75 Average (Ideal) | 0.00–0.25 Difficult.'],
          ['Discrim. (D)', '>=0.35 Very Good | 0.25–0.34 Good Item | 0.15–0.24 Marginal | <0.15 Poor Question.'],
          ['Evaluation', 'Accept (good D & moderate P) | Revise (marginal or extreme P) | Reject (poor D).'],
        ],
        [2200, 7546],
        { fontSizeHalfPt: 20 },
      ),
    );
    bodyParts.push(wParagraph('', { spaceAfter: 120 }));
    bodyParts.push(wSignatureBlock(sigOpts));

    // LEAST MASTERED SKILLS (LMS) PAGE — Clear Item-Level Table (No Learning Competency)
    bodyParts.push(wPageBreak());
    bodyParts.push(wBanner('LEAST MASTERED SKILLS (LMS)', 'Items Below 75% Mastery & Intervention Plan'));
    bodyParts.push(wParagraph('', { spaceAfter: 80 }));
    bodyParts.push(
      wMetaGrid([
        ['Learning Area:', cleanSubject, 'Grade & Section:', gradeSecLabel],
        ['Term:', cleanTerm, 'Test:', quizName],
        ['Subject Teacher:', cleanTeacher, 'School Year:', cleanSy],
      ]),
    );
    bodyParts.push(wParagraph('', { spaceAfter: 100 }));

    const lmsItems = sec.items
      .filter((it) => it.totalCount > 0 && it.masteryPercent < 75)
      .sort((a, b) => a.masteryPercent - b.masteryPercent);

    const lmsPlanRows =
      lmsItems.length > 0
        ? lmsItems.map((it) => {
            const pct = it.masteryPercent;
            const status =
              pct < 50 ? 'Least Mastered (<50%)' : 'Nearly Mastered (50–74.9%)';
            const intervention =
              pct < 35
                ? `Reteach Item #${it.question} concept with step-by-step guided examples and re-assess (target >=75%).`
                : pct < 55
                  ? `Conduct small-group remediation and practice drills on Item #${it.question} (target >=75%).`
                  : `Review Item #${it.question} misconceptions with follow-up seatwork (target >=75%).`;
            const remarks =
              pct < 35
                ? 'Needs Reteach'
                : pct < 55
                  ? 'Needs Remediation'
                  : 'For Follow-up';
            return [
              `Item #${it.question} (Key: ${it.correctOption || '—'})`,
              `${it.correctCount} / ${it.totalCount}`,
              `${pct.toFixed(1)}%`,
              status,
              intervention,
              remarks,
            ];
          })
        : [
            [
              'All Items',
              `${sec.studentCount} / ${sec.studentCount}`,
              '75.0%+',
              'Mastered',
              'All items reached the 75% mastery threshold. Proceed to enrichment activities.',
              'Mastered',
            ],
          ];

    bodyParts.push(
      wTable(
        [
          'Item # (LMS)',
          'Correct / Total',
          '% Correct',
          'Mastery Status',
          'Suggested Intervention / Remediation',
          'Remarks',
        ],
        lmsPlanRows,
        [1350, 1050, 950, 1750, 3296, 1350],
        { centerCols: [0, 1, 2, 5], fontSizeHalfPt: 21 },
      ),
    );
    bodyParts.push(wParagraph('', { spaceAfter: 80 }));
    bodyParts.push(
      wParagraph('LEGEND: HOW TO IDENTIFY LEAST MASTERED SKILLS (LMS)', {
        bold: true,
        sizeHalfPt: 22,
        spaceAfter: 40,
      }),
    );
    bodyParts.push(
      wTable(
        ['Indicator', 'Meaning & Action'],
        [
          ['Item # (LMS)', 'Any test item where fewer than 75% of students answered correctly, ranked from lowest % correct to highest.'],
          ['Mastery Status', 'Least Mastered (<50% correct) | Nearly Mastered (50–74.9% correct) | Mastered (75%+ correct).'],
          ['Remarks', 'Needs Reteach (<35%) | Needs Remediation (35–54.9%) | For Follow-up (55–74.9%).'],
        ],
        [2200, 7546],
        { fontSizeHalfPt: 20 },
      ),
    );
    bodyParts.push(wParagraph('', { spaceAfter: 120 }));
    bodyParts.push(wSignatureBlock(sigOpts));
  });

  const mediaFiles: Array<{ name: string; content: string | Uint8Array }> = [];

  // Optional Header Image
  const hdrDecoded = headerFooter.headerImage
    ? dataUrlToBytes(headerFooter.headerImage.dataUrl)
    : null;
  const hdrRelXml = hdrDecoded
    ? `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/header_img.${hdrDecoded.ext}"/>
</Relationships>`
    : '';
  if (hdrDecoded) {
    mediaFiles.push({
      name: `word/media/header_img.${hdrDecoded.ext}`,
      content: hdrDecoded.bytes,
    });
    mediaFiles.push({ name: 'word/_rels/header1.xml.rels', content: hdrRelXml });
  }

  // Optional Footer Image
  const ftrDecoded = headerFooter.footerImage
    ? dataUrlToBytes(headerFooter.footerImage.dataUrl)
    : null;
  const ftrRelXml = ftrDecoded
    ? `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdImg2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/footer_img.${ftrDecoded.ext}"/>
</Relationships>`
    : '';
  if (ftrDecoded) {
    mediaFiles.push({
      name: `word/media/footer_img.${ftrDecoded.ext}`,
      content: ftrDecoded.bytes,
    });
    mediaFiles.push({ name: 'word/_rels/footer1.xml.rels', content: ftrRelXml });
  }

  const topMargin = hdrDecoded ? 1800 : 1152;
  const botMargin = ftrDecoded ? 1700 : 1152;

  const sectPr = `<w:sectPr>
    <w:headerReference w:type="default" r:id="rId1"/>
    <w:footerReference w:type="default" r:id="rId2"/>
    <w:pgSz w:w="11906" w:h="16838"/>
    <w:pgMar w:top="${topMargin}" w:right="1080" w:bottom="${botMargin}" w:left="1080" w:header="432" w:footer="432" w:gutter="0"/>
  </w:sectPr>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>${bodyParts.join('')}${sectPr}</w:body>
</w:document>`;

  const hdrDrawing =
    hdrDecoded && headerFooter.headerImage
      ? wDrawingParagraph(
          'rIdImg1',
          1,
          'HeaderBanner',
          headerFooter.headerImage.width,
          headerFooter.headerImage.height,
        )
      : '';
  const headerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  ${hdrDrawing}
  ${headerFooter.headerLine1 ? wParagraph(headerFooter.headerLine1, { bold: true, sizeHalfPt: 18, color: '14532D', align: 'center', spaceAfter: 20 }) : ''}
  ${headerFooter.headerLine2 ? wParagraph(headerFooter.headerLine2, { sizeHalfPt: 16, color: '475569', align: 'center', spaceAfter: 40 }) : ''}
  ${!hdrDrawing && !headerFooter.headerLine1 && !headerFooter.headerLine2 ? wParagraph('', { spaceAfter: 0 }) : ''}
</w:hdr>`;

  const ftrDrawing =
    ftrDecoded && headerFooter.footerImage
      ? wDrawingParagraph(
          'rIdImg2',
          2,
          'FooterBanner',
          headerFooter.footerImage.width,
          headerFooter.footerImage.height,
        )
      : '';
  const footerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  ${ftrDrawing}
  ${headerFooter.footerText ? wParagraph(headerFooter.footerText, { sizeHalfPt: 16, color: '64748B', align: 'center', spaceAfter: 0 }) : !ftrDrawing ? wParagraph('KeyPop Assessment Report • A4', { sizeHalfPt: 16, color: '64748B', align: 'center', spaceAfter: 0 }) : ''}
</w:ftr>`;

  return buildDocxPackageBlob({
    documentXml,
    includeMediaTypes: true,
    extraContentTypeOverrides: [
      '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>',
      '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>',
    ],
    extraRels: [
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>',
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>',
    ],
    extraFiles: [
      { name: 'word/header1.xml', content: headerXml },
      { name: 'word/footer1.xml', content: footerXml },
      ...mediaFiles,
    ],
  });
}

/**
 * Builds a multi-page A4 .docx where each page is a full-bleed 4-Up A4 image (210mm x 297mm),
 * ideal for printing pre-filled student answer sheets (4 students per A4 page).
 */
export function buildMultiPageImageDocxBlob(
  pages: Array<{ dataUrl: string; width: number; height: number }>,
): Blob {
  const mediaFiles: Array<{ name: string; content: string | Uint8Array }> = [];
  const rels: string[] = [];
  const bodyParts: string[] = [];

  // Proportional A4 image with equal margins on all 4 sides, never overflowing onto blank pages
  const cx = 7200000;
  const cy = 10184000;

  pages.forEach((p, idx) => {
    const decoded = dataUrlToBytes(p.dataUrl);
    if (!decoded) return;
    const rId = `rIdPage${idx + 1}`;
    const docPrId = idx + 10;
    const fileName = `page_${idx + 1}.${decoded.ext}`;
    mediaFiles.push({ name: `word/media/${fileName}`, content: decoded.bytes });
    rels.push(
      `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${fileName}"/>`,
    );
    const pageBreakProp = idx > 0 ? '<w:pageBreakBefore/>' : '';
    bodyParts.push(
      `<w:p><w:pPr>${pageBreakProp}<w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${docPrId}" name="AnswerSheetPage${idx + 1}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="AnswerSheetPage${idx + 1}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`,
    );
  });

  const sectPr = `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="240" w:right="240" w:bottom="240" w:left="240" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>${bodyParts.join('')}${sectPr}</w:body>
</w:document>`;

  return buildDocxPackageBlob({
    documentXml,
    includeMediaTypes: true,
    extraRels: rels,
    extraFiles: mediaFiles,
  });
}

export interface SectionScoreDocxRow {
  scanmoId: string;
  lrn: string;
  fullName: string;
  score: number | null;
  total: number;
  percentage: number | null;
  status: string;
}

/**
 * Builds a clean, ready-to-print A4 Portrait .docx listing Student Scores per Section.
 */
export function buildSectionScoresDocxBlob(params: {
  quizTitle: string;
  sectionName: string;
  gradeLevel?: string;
  subject?: string;
  teacherName?: string;
  schoolName?: string;
  totalItems: number;
  rows: SectionScoreDocxRow[];
}): Blob {
  const {
    quizTitle,
    sectionName,
    gradeLevel,
    subject,
    teacherName,
    schoolName,
    totalItems,
    rows,
  } = params;

  const sortedRows = [...rows].sort((a, b) =>
    (a.fullName || '').localeCompare(b.fullName || ''),
  );
  const scoredRows = sortedRows.filter((r) => r.score !== null);
  const scores = scoredRows.map((r) => r.score ?? 0);
  const meanScore =
    scores.length > 0
      ? (scores.reduce((sum, s) => sum + s, 0) / scores.length).toFixed(2)
      : '0.00';
  const mps =
    scoredRows.length > 0 && totalItems > 0
      ? (
          (scoredRows.reduce((sum, r) => sum + (r.score ?? 0), 0) /
            (scoredRows.length * totalItems)) *
          100
        ).toFixed(2)
      : '0.00';
  const highest = scores.length > 0 ? Math.max(...scores) : 0;
  const lowest = scores.length > 0 ? Math.min(...scores) : 0;
  const dateLabel = new Date().toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const bodyParts: string[] = [];

  if (schoolName) {
    bodyParts.push(
      wParagraph(schoolName.toUpperCase(), {
        bold: true,
        sizeHalfPt: 22,
        align: 'center',
        spaceAfter: 20,
      }),
    );
  }
  bodyParts.push(
    wParagraph('STUDENT SCORES REPORT (PER SECTION)', {
      bold: true,
      sizeHalfPt: 26,
      color: '14532D',
      align: 'center',
      spaceAfter: 40,
    }),
  );
  bodyParts.push(
    wParagraph(`${quizTitle}  •  ${sectionName}${gradeLevel ? ` (${gradeLevel})` : ''}`, {
      bold: true,
      sizeHalfPt: 22,
      align: 'center',
      spaceAfter: 120,
    }),
  );

  // Info & Summary grid (9740 twips usable A4 portrait width)
  bodyParts.push(
    wTable(
      ['Subject', 'Total Items', 'Scored / Total', 'Mean Score', 'MPS (%)', 'High / Low'],
      [
        [
          subject || '—',
          `${totalItems} items`,
          `${scoredRows.length} / ${sortedRows.length}`,
          meanScore,
          `${mps}%`,
          scoredRows.length > 0 ? `${highest} / ${lowest}` : '—',
        ],
      ],
      [1840, 1300, 1650, 1500, 1550, 1900],
      { centerCols: [1, 2, 3, 4, 5], fontSizeHalfPt: 18 },
    ),
  );

  bodyParts.push(wParagraph('', { spaceAfter: 80 }));

  const tableRows = sortedRows.map((r, idx) => {
    const pct = r.percentage !== null ? `${r.percentage.toFixed(1)}%` : '—';
    const scoreStr = r.score !== null ? `${r.score} / ${r.total || totalItems}` : '—';
    let remarks = 'Not Scanned';
    if (r.percentage !== null) {
      remarks =
        r.percentage >= 75
          ? 'Mastered'
          : r.percentage >= 50
            ? 'Nearly Mastered'
            : 'Needs Remediation';
    }
    return [
      String(idx + 1),
      r.scanmoId || '—',
      r.lrn || '—',
      r.fullName || '—',
      scoreStr,
      pct,
      remarks,
    ];
  });

  if (tableRows.length === 0) {
    tableRows.push(['—', '—', '—', 'No student scores recorded yet', '—', '—', '—']);
  }

  bodyParts.push(
    wTable(
      ['#', 'KeyPop ID', 'LRN', 'Learner Name', 'Score', 'Percent', 'Remarks'],
      tableRows,
      [520, 1100, 1450, 2950, 1120, 1020, 1580],
      { centerCols: [0, 1, 4, 5], fontSizeHalfPt: 18 },
    ),
  );

  bodyParts.push(wParagraph('', { spaceAfter: 140 }));
  bodyParts.push(
    wParagraph(`Prepared by: ${teacherName || '_______________________'}        Date: ${dateLabel}`, {
      bold: true,
      sizeHalfPt: 20,
      spaceAfter: 40,
    }),
  );

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyParts.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="540" w:footer="540" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return buildDocxPackageBlob({ documentXml });
}

export interface SubjectGradeDocxRow {
  gradeLevel: string;
  examinees: number;
  meanScore: number;
  mps: number;
  stdDevScore: number;
  rank: number | null;
  deviationFromOverallMean: number | null;
}

export interface SubjectSectionDocxRow {
  gradeLevel: string;
  section: string;
  examinees: number;
  meanScore: number;
  mps: number;
  stdDevScore: number;
  rankGradewide: number | null;
  rankSchoolwide: number | null;
}

/**
 * Builds an A4 Portrait .docx matching the school DATA AND STATISTICS format:
 *   1. Data and Statistics: By Grade Level (Grade 7-10 + Overall, N, Mean, MPS, SD, RANK, Deviation from Overall Mean)
 *   2. Data, Statistics and Rankings: By Section (Grade Level, Section, N, Mean, MPS, SD, Rank gradewide, Rank schoolwide)
 */
export function buildSubjectDataStatisticsDocxBlob(params: {
  subject: string;
  termLabel?: string;
  schoolYear?: string;
  schoolName?: string;
  grades: SubjectGradeDocxRow[];
  overall: SubjectGradeDocxRow;
  sectionRows: SubjectSectionDocxRow[];
}): Blob {
  const {
    subject,
    termLabel = 'Term 1',
    schoolYear = '2026-2027',
    schoolName,
    grades,
    overall,
    sectionRows,
  } = params;

  const bodyParts: string[] = [];

  if (schoolName) {
    bodyParts.push(
      wParagraph(schoolName.toUpperCase(), {
        bold: true,
        sizeHalfPt: 21,
        align: 'center',
        spaceAfter: 20,
      }),
    );
  }
  bodyParts.push(
    wParagraph('TERM ASSESSMENT — DATA AND STATISTICS', {
      bold: true,
      sizeHalfPt: 26,
      color: '14532D',
      align: 'center',
      spaceAfter: 20,
    }),
  );
  bodyParts.push(
    wParagraph(`${subject}  •  ${termLabel}, SY ${schoolYear}`, {
      bold: true,
      sizeHalfPt: 22,
      align: 'center',
      spaceAfter: 120,
    }),
  );

  // Table 1: Data and Statistics: By Grade Level
  bodyParts.push(
    wParagraph('Data and Statistics: By Grade Level', {
      bold: true,
      sizeHalfPt: 22,
      color: '16365D',
      keepNext: true,
      spaceAfter: 40,
    }),
  );

  const fmtNum = (n: number, d = 2) => n.toFixed(d);
  const fmtDev = (d: number | null) =>
    d === null ? '—' : `${d >= 0 ? '+' : ''}${d.toFixed(2)}`;

  const gradeTableRows = [...grades, overall].map((g, idx) => {
    const isOverall = idx === grades.length;
    const label = isOverall ? 'Overall' : g.gradeLevel.replace(/^Grade\s+/i, '');
    return [
      label,
      String(g.examinees),
      g.examinees > 0 ? fmtNum(g.meanScore) : '—',
      g.examinees > 0 ? fmtNum(g.mps) : '—',
      g.examinees > 0 ? fmtNum(g.stdDevScore) : '—',
      isOverall ? '—' : g.rank !== null ? fmtNum(g.rank) : '—',
      isOverall ? '—' : fmtDev(g.deviationFromOverallMean),
    ];
  });

  bodyParts.push(
    wTable(
      [
        'Grade Level',
        'N',
        'Mean',
        'MPS',
        'SD',
        'RANK',
        'Deviation from Overall Mean',
      ],
      gradeTableRows,
      [1300, 950, 1200, 1200, 1200, 1250, 2646],
      { centerCols: [0, 1, 2, 3, 4, 5, 6], fontSizeHalfPt: 20 },
    ),
  );

  bodyParts.push(wParagraph('', { spaceAfter: 140 }));

  // Table 2: Data, Statistics and Rankings: By Section
  bodyParts.push(
    wParagraph('Data, Statistics and Rankings: By Section', {
      bold: true,
      sizeHalfPt: 22,
      color: '16365D',
      keepNext: true,
      spaceAfter: 40,
    }),
  );

  const fmtRank = (r: number | null) =>
    r === null ? '—' : Number.isInteger(r) ? String(r) : r.toFixed(1);

  const secTableRows =
    sectionRows.length > 0
      ? sectionRows.map((s) => [
          s.gradeLevel.replace(/^Grade\s+/i, ''),
          s.section,
          String(s.examinees),
          s.examinees > 0 ? fmtNum(s.meanScore) : '—',
          s.examinees > 0 ? fmtNum(s.mps) : '—',
          s.examinees > 0 ? fmtNum(s.stdDevScore) : '—',
          fmtRank(s.rankGradewide),
          fmtRank(s.rankSchoolwide),
        ])
      : [['—', 'No section data recorded yet', '0', '—', '—', '—', '—', '—']];

  bodyParts.push(
    wTable(
      [
        'Grade Level',
        'Section',
        'N',
        'Mean',
        'MPS',
        'SD',
        'Rank gradewide',
        'Rank schoolwide',
      ],
      secTableRows,
      [950, 2150, 750, 1050, 1050, 1000, 1396, 1400],
      { centerCols: [0, 2, 3, 4, 5, 6, 7], fontSizeHalfPt: 19 },
    ),
  );

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyParts.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="540" w:footer="540" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return buildDocxPackageBlob({ documentXml });
}

export function buildRemediationPlanDocxBlob(params: {
  quizName: string;
  assessmentLabel: string;
  sectionName: string;
  schoolName?: string;
  teacherName?: string;
  mps: number;
  studentCount: number;
  heatmapRows: CompetencyHeatmapRow[];
  atRiskLearners: AtRiskLearner[];
}): Blob {
  const {
    quizName,
    assessmentLabel,
    sectionName,
    schoolName,
    teacherName,
    mps,
    studentCount,
    heatmapRows,
    atRiskLearners,
  } = params;

  const bodyParts: string[] = [];
  bodyParts.push(
    wParagraph('PROJECT KEYPOP — OPTIMIZED PEDAGOGY REMEDIATION PLAN', {
      bold: true,
      align: 'center',
      sizeHalfPt: 26,
      color: '14532D',
      spaceAfter: 60,
    }),
  );
  bodyParts.push(
    wParagraph('Knowledge Evaluation and Yield Profiling for Optimized Pedagogy', {
      italic: true,
      align: 'center',
      sizeHalfPt: 20,
      color: '475569',
      spaceAfter: 140,
    }),
  );
  if (schoolName) {
    bodyParts.push(wParagraph(`School: ${schoolName}`, { bold: true, sizeHalfPt: 21, spaceAfter: 40 }));
  }
  bodyParts.push(
    wParagraph(`Assessment: ${quizName} (${assessmentLabel})   |   Section: ${sectionName}`, {
      bold: true,
      sizeHalfPt: 21,
      spaceAfter: 40,
    }),
  );
  bodyParts.push(
    wParagraph(
      `Examinees (N): ${studentCount}   |   Overall MPS: ${mps.toFixed(2)}%   |   Generated: ${new Date().toLocaleDateString()}`,
      { sizeHalfPt: 20, color: '334155', spaceAfter: 160 },
    ),
  );

  bodyParts.push(
    wParagraph('I. Competency Mastery & Root-Cause Remediation Matrix', {
      bold: true,
      sizeHalfPt: 22,
      color: '1E293B',
      spaceAfter: 80,
    }),
  );

  const priorityRows = heatmapRows.filter((r) => r.avgMasteryPercent < 75);
  const matrixRows = (priorityRows.length > 0 ? priorityRows : heatmapRows).map((r) => [
    r.competency,
    r.itemNumbers.map((n) => `Q${n}`).join(', '),
    `${r.avgMasteryPercent.toFixed(1)}% (${r.status})`,
    `${r.topDistractorSummary}\n${r.rootCause}`,
    r.remediationPlan,
  ]);

  bodyParts.push(
    wTable(
      ['Competency / Cluster', 'Items', 'Mastery', 'Distractor & Root Cause', 'Actionable Remediation Strategy'],
      matrixRows.length > 0
        ? matrixRows
        : [['All Competencies', '—', '≥ 75%', 'No least-mastered skills detected.', 'Continue enrichment activities.']],
      [2000, 1100, 1450, 2600, 2596],
      { centerCols: [2], fontSizeHalfPt: 18 },
    ),
  );

  bodyParts.push(
    wParagraph(`II. Learners Requiring Targeted Remediation (< 75% Score) — Total: ${atRiskLearners.length}`, {
      bold: true,
      sizeHalfPt: 22,
      color: '1E293B',
      spaceAfter: 80,
    }),
  );

  const riskRows =
    atRiskLearners.length > 0
      ? atRiskLearners.map((s, idx) => [
          String(idx + 1),
          s.fullName,
          s.section,
          `${s.score}/${s.total} (${s.percentage.toFixed(1)}%)`,
          s.missedItems.slice(0, 12).map((n) => `Q${n}`).join(', ') +
            (s.missedItems.length > 12 ? ` (+${s.missedItems.length - 12} more)` : ''),
        ])
      : [['—', 'No learners below 75%', '—', '—', 'All learners met passing mastery.']];

  bodyParts.push(
    wTable(
      ['#', 'Learner Name', 'Section', 'Score (%)', 'Missed Items to Review'],
      riskRows,
      [550, 2600, 1700, 1500, 3396],
      { centerCols: [0, 3], fontSizeHalfPt: 18 },
    ),
  );

  if (teacherName) {
    bodyParts.push(
      wParagraph(`Prepared by: ${teacherName}`, {
        bold: true,
        sizeHalfPt: 20,
        spaceAfter: 40,
      }),
    );
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyParts.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="540" w:footer="540" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return buildDocxPackageBlob({ documentXml });
}

export function buildResearchChapter4DocxBlob(params: {
  quizName: string;
  sectionName: string;
  schoolName?: string;
  teacherName?: string;
  mps: number;
  studentCount: number;
  kr20: KR20Result;
  proficiency: ProficiencyBucket[];
  pairedStats: PairedResearchStats | null;
  preQuizName?: string;
}): Blob {
  const {
    quizName,
    sectionName,
    schoolName,
    teacherName,
    mps,
    studentCount,
    kr20,
    proficiency,
    pairedStats,
    preQuizName,
  } = params;

  const bodyParts: string[] = [];
  bodyParts.push(
    wParagraph('PROJECT KEYPOP — DIVISION RESEARCH STATISTICAL REPORT', {
      bold: true,
      align: 'center',
      sizeHalfPt: 26,
      color: '14532D',
      spaceAfter: 60,
    }),
  );
  bodyParts.push(
    wParagraph('Knowledge Evaluation and Yield Profiling for Optimized Pedagogy (Chapter IV Statistical Summary)', {
      italic: true,
      align: 'center',
      sizeHalfPt: 20,
      color: '475569',
      spaceAfter: 140,
    }),
  );
  if (schoolName) {
    bodyParts.push(wParagraph(`School: ${schoolName}`, { bold: true, sizeHalfPt: 21, spaceAfter: 40 }));
  }
  bodyParts.push(
    wParagraph(`Assessment: ${quizName}   |   Section: ${sectionName}   |   N = ${studentCount}   |   MPS = ${mps.toFixed(2)}%`, {
      bold: true,
      sizeHalfPt: 20,
      spaceAfter: 140,
    }),
  );

  bodyParts.push(
    wParagraph('I. Instrument Reliability (Kuder-Richardson Formula 20)', {
      bold: true,
      sizeHalfPt: 22,
      color: '1E293B',
      spaceAfter: 80,
    }),
  );
  bodyParts.push(
    wTable(
      ['Items (k)', 'Examinees (N)', 'KR-20 Coefficient', 'Interpretation'],
      [[String(kr20.itemCount), String(kr20.sampleSize), kr20.kr20 !== null ? kr20.kr20.toFixed(3) : '—', kr20.interpretation]],
      [1500, 1500, 2200, 4546],
      { centerCols: [0, 1, 2], fontSizeHalfPt: 19 },
    ),
  );

  bodyParts.push(
    wParagraph('II. DepEd K–12 Proficiency Level Distribution', {
      bold: true,
      sizeHalfPt: 22,
      color: '1E293B',
      spaceAfter: 80,
    }),
  );
  bodyParts.push(
    wTable(
      ['Descriptor', 'Grading Scale', 'Frequency (f)', 'Percentage (%)'],
      proficiency.map((b) => [b.label, b.range, String(b.count), `${b.percent.toFixed(1)}%`]),
      [3500, 2100, 2000, 2146],
      { centerCols: [1, 2, 3], fontSizeHalfPt: 19 },
    ),
  );

  if (pairedStats) {
    bodyParts.push(
      wParagraph(`III. Pre-Test vs. Post-Test Statistical Significance (${preQuizName ?? 'Pre-Test'} → ${quizName})`, {
        bold: true,
        sizeHalfPt: 22,
        color: '1E293B',
        spaceAfter: 80,
      }),
    );
    bodyParts.push(
      wTable(
        ['Metric', 'Value', 'Interpretation'],
        [
          ['Matched Learners (n)', String(pairedStats.n), 'Learners with both Pre-Test & Post-Test scores'],
          ['Pre-Test Mean (%)', `${pairedStats.preMeanPct.toFixed(2)}%`, 'Baseline performance'],
          ['Post-Test Mean (%)', `${pairedStats.postMeanPct.toFixed(2)}%`, 'Post-intervention performance'],
          ['Mean Gain (Δ%)', `${pairedStats.meanDiffPct >= 0 ? '+' : ''}${pairedStats.meanDiffPct.toFixed(2)}% (SD = ${pairedStats.sdDiffPct.toFixed(2)})`, 'Average learner improvement'],
          ["Hake's Normalized Gain (g)", pairedStats.hakesGain.toFixed(3), pairedStats.hakesLabel],
          ['Paired Samples t-test', `t(${pairedStats.df}) = ${pairedStats.tStat.toFixed(3)}, ${pairedStats.pLabel}`, pairedStats.isSignificant ? 'Statistically Significant (p < 0.05)' : 'Not Significant (p ≥ 0.05)'],
          ["Cohen's d Effect Size", pairedStats.cohensD.toFixed(3), pairedStats.effectLabel],
        ],
        [2700, 2800, 4246],
        { centerCols: [1], fontSizeHalfPt: 18 },
      ),
    );
    bodyParts.push(
      wParagraph('APA-Style Narrative (Ready for Chapter IV):', {
        bold: true,
        sizeHalfPt: 20,
        color: '14532D',
        spaceAfter: 40,
      }),
    );
    bodyParts.push(
      wParagraph(pairedStats.apaSummary, {
        sizeHalfPt: 20,
        color: '0F172A',
        spaceAfter: 140,
      }),
    );
  }

  if (teacherName) {
    bodyParts.push(wParagraph(`Prepared by: ${teacherName}`, { bold: true, sizeHalfPt: 20, spaceAfter: 40 }));
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyParts.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="540" w:footer="540" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return buildDocxPackageBlob({ documentXml });
}
