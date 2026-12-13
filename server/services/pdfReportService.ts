import PDFDocument from 'pdfkit';

export interface PdfReportInput {
  id: string;
  fileName: string;
  mediaType: string;
  modalityMode?: string;
  fileSizeBytes?: number | null;
  sha256?: string | null;
  sourceUrl?: string | null;
  modelStatus: string;
  classification: string;
  realProbability?: number | null;
  fakeProbability?: number | null;
  confidence?: number | null;
  visualScore?: number | null;
  audioScore?: number | null;
  avSyncScore?: number | null;
  avSyncOffsetMs?: number | null;
  avSyncOffsetFrames?: number | null;
  avSyncConfidence?: number | null;
  avSyncDistance?: number | null;
  avSyncHasFace?: boolean | null;
  avSyncTrackCount?: number | null;
  avSyncAdvisoryOnly?: boolean;
  avSyncStatus?: string | null;
  avSyncInterpretation?: string | null;
  avSyncModelVersion?: string | null;
  avSyncProvider?: string | null;
  visualModelVersion?: string | null;
  visualProvider?: string | null;
  audioModelVersion?: string | null;
  audioProvider?: string | null;
  processingTimeMs?: number | null;
  explanation: string;
  geminiContextSummary?: string | null;
  timestamp: string;
  generatedByEmail?: string | null;
}

export function generatePdfForensicReport(data: PdfReportInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const palette = {
      navy: '#10243D',
      navyDeep: '#0A192B',
      blue: '#1D4E78',
      cyan: '#36B9D6',
      cyanPale: '#E8F6FA',
      paper: '#F4F7FA',
      white: '#FFFFFF',
      ink: '#172B42',
      muted: '#5D7186',
      border: '#D7E2EC',
      borderBlue: '#BBD5E5',
    };
    const pageWidth = doc.page.width;
    const pageMargin = 48;
    const contentWidth = pageWidth - pageMargin * 2;
    const columnGap = 9;
    const columnWidth = (contentWidth - columnGap) / 2;

    const paintPage = (isFirstPage: boolean) => {
      const { width, height } = doc.page;
      doc.save();
      doc.rect(0, 0, width, height).fill(palette.paper);
      if (isFirstPage) {
        doc.rect(0, 0, width, 96).fill(palette.navy);
        doc.rect(0, 0, 5, 96).fill(palette.cyan);
        doc
          .moveTo(48, 87)
          .lineTo(width - 48, 87)
          .lineWidth(0.7)
          .strokeColor('#31516D')
          .stroke();
        doc
          .font('Helvetica-Bold')
          .fontSize(20)
          .fillColor(palette.white)
          .text('DeepGuard AI — Forensic Verification Report', 48, 23, {
            width: contentWidth,
          });
        doc
          .font('Helvetica')
          .fontSize(9.5)
          .fillColor('#B9CDDE')
          .text('Multimodal Deepfake Detection System · Audio-Visual Analysis Platform', 48, 55, {
            width: contentWidth,
          });
        doc
          .circle(width - 69, 31, 4)
          .fill(palette.cyan);
        doc
          .circle(width - 53, 31, 4)
          .fill('#6D9BB9');
        doc
          .circle(width - 37, 31, 4)
          .fill('#31516D');
      } else {
        doc.rect(0, 0, width, 5).fill(palette.cyan);
      }
      doc.restore();
      doc.y = isFirstPage ? 113 : pageMargin;
    };

    const addContinuationPage = () => {
      doc.addPage();
      paintPage(false);
    };

    const ensureSpace = (height: number) => {
      if (doc.y + height > doc.page.height - pageMargin) {
        addContinuationPage();
      }
    };

    const measureTextHeight = (text: string, width: number, size: number) => {
      doc.font('Helvetica').fontSize(size);
      return doc.heightOfString(text, { width, lineGap: 1 });
    };

    const measureLabelValueCard = (value: string, width: number) => {
      const innerWidth = width - 20;
      const valueHeight = measureTextHeight(value, innerWidth, 8.5);
      return Math.max(43, 8 + 9 + 3 + valueHeight + 8);
    };

    const drawLabelValueCard = (
      x: number,
      y: number,
      width: number,
      height: number,
      label: string,
      value: string
    ) => {
      doc
        .roundedRect(x, y, width, height, 5)
        .fillAndStroke(palette.white, palette.border);
      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .fillColor(palette.muted)
        .text(`${label}:`, x + 10, y + 7, { width: width - 20 });
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(palette.ink)
        .text(value, x + 10, y + 20, { width: width - 20, lineGap: 1 });
    };

    const drawLabelValueGrid = (
      rows: Array<[string, string]>,
      x = pageMargin,
      width = contentWidth,
      allowPageBreaks = true
    ) => {
      const gap = 9;
      const colWidth = (width - gap) / 2;
      let y = doc.y;
      for (let i = 0; i < rows.length; i += 2) {
        const left = rows[i];
        const right = rows[i + 1];
        const cardWidth = right ? colWidth : width;
        const leftHeight = measureLabelValueCard(left[1], cardWidth);
        const rightHeight = right ? measureLabelValueCard(right[1], colWidth) : 0;
        const rowHeight = Math.max(leftHeight, rightHeight);
        if (allowPageBreaks) {
          ensureSpace(rowHeight + 8);
          y = doc.y;
        }
        drawLabelValueCard(x, y, cardWidth, rowHeight, left[0], left[1]);
        if (right) {
          drawLabelValueCard(x + colWidth + gap, y, colWidth, rowHeight, right[0], right[1]);
        }
        y += rowHeight + 8;
        doc.y = y;
      }
      doc.y -= rows.length > 0 ? 8 : 0;
    };

    const drawSectionHeading = (title: string) => {
      ensureSpace(31);
      const y = doc.y;
      doc.roundedRect(pageMargin, y + 1, 3, 15, 1.5).fill(palette.cyan);
      doc
        .font('Helvetica-Bold')
        .fontSize(11.5)
        .fillColor(palette.navy)
        .text(title, pageMargin + 11, y, { width: contentWidth - 11 });
      doc
        .moveTo(pageMargin + 11, y + 21)
        .lineTo(pageMargin + contentWidth, y + 21)
        .lineWidth(0.6)
        .strokeColor(palette.border)
        .stroke();
      doc.y = y + 30;
    };

    const drawStatCard = (
      x: number,
      y: number,
      width: number,
      height: number,
      label: string,
      value: string,
      valueSize: number
    ) => {
      doc.roundedRect(x, y, width, height, 6).fillAndStroke(palette.white, palette.border);
      doc.roundedRect(x, y, 3, height, 1.5).fill(palette.cyan);
      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .fillColor(palette.muted)
        .text(`${label}:`, x + 10, y + 8, { width: width - 18 });
      doc
        .font('Helvetica-Bold')
        .fontSize(valueSize)
        .fillColor(palette.blue)
        .text(value, x + 10, y + 22, { width: width - 18, lineGap: 1 });
    };

    const statCardHeight = (label: string, value: string, width: number, valueSize: number) => {
      const innerWidth = width - 18;
      doc.font('Helvetica-Bold').fontSize(7.5);
      const labelHeight = doc.heightOfString(`${label}:`, { width: innerWidth });
      doc.font('Helvetica-Bold').fontSize(valueSize);
      const valueHeight = doc.heightOfString(value, { width: innerWidth, lineGap: 1 });
      return Math.max(54, 8 + labelHeight + 5 + valueHeight + 9);
    };

    paintPage(true);

    // Record Identification
    drawSectionHeading('1. Media & Record Metadata');
    const metaRows: Array<[string, string]> = [
      ['Analysis ID', data.id],
      ['File / Source Name', data.fileName],
      ['Media Type', `${data.mediaType}${data.modalityMode ? ` (${data.modalityMode})` : ''}`],
      ['Timestamp (UTC)', data.timestamp],
      ['Model Registry Status', data.modelStatus],
      ['File Size', typeof data.fileSizeBytes === 'number' ? `${data.fileSizeBytes.toLocaleString()} bytes` : 'N/A'],
      ['SHA-256 Fingerprint', data.sha256 || 'Not recorded'],
      ['Source URL', data.sourceUrl || 'Direct upload'],
      ['Generated By', data.generatedByEmail || 'Authenticated Analyst'],
    ];
    drawLabelValueGrid(metaRows);

    // Detection Output
    drawSectionHeading('2. Detection Model Assessment');
    const fmtScore = (val?: number | null) =>
      typeof val === 'number' && Number.isFinite(val)
        ? `${val.toFixed(1)}%`
        : 'Unavailable';

    const fmtNum = (val?: number | null, digits = 3, suffix = '') =>
      typeof val === 'number' && Number.isFinite(val)
        ? `${val.toFixed(digits)}${suffix}`
        : 'N/A';

    const avSyncInterpretation =
      data.avSyncInterpretation ||
      (typeof data.avSyncOffsetFrames === 'number' && Number.isFinite(data.avSyncOffsetFrames)
        ? data.avSyncOffsetFrames < 0
          ? 'Audio delayed relative to video (25 FPS = 40 ms/frame)'
          : data.avSyncOffsetFrames > 0
            ? 'Audio advanced relative to video (25 FPS = 40 ms/frame)'
            : 'Estimated offset is near zero (25 FPS = 40 ms/frame)'
        : 'N/A');

    const scoreRows: Array<[string, string]> = [
      ['Overall Classification', data.classification],
      ['Overall Confidence', fmtScore(data.confidence)],
      ['Real Probability', fmtScore(data.realProbability)],
      ['Fake Probability', fmtScore(data.fakeProbability)],
      [
        `Visual Detection (${data.visualModelVersion || 'ResNet18'})`,
        `${fmtScore(data.visualScore)}${data.visualProvider ? ` · ${data.visualProvider}` : ''}`,
      ],
      [
        `Audio Detection (${data.audioModelVersion || 'AudioCNN'})`,
        `${fmtScore(data.audioScore)}${data.audioProvider ? ` · ${data.audioProvider}` : ''}`,
      ],
      ['Processing Latency', typeof data.processingTimeMs === 'number' && Number.isFinite(data.processingTimeMs) ? `${data.processingTimeMs} ms` : 'N/A'],
    ];

    const classificationRow = scoreRows[0];
    const classificationHeight = Math.max(
      52,
      9 + measureTextHeight(`${classificationRow[0]}:`, contentWidth - 28, 8.5) +
        5 + measureTextHeight(classificationRow[1], contentWidth - 28, 14) + 10
    );
    ensureSpace(classificationHeight + 18);
    const classificationY = doc.y;
    doc
      .roundedRect(pageMargin, classificationY, contentWidth, classificationHeight, 7)
      .fillAndStroke(palette.navy, palette.navy);
    doc.roundedRect(pageMargin, classificationY, 4, classificationHeight, 2).fill(palette.cyan);
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor('#B9CDDE')
      .text(`${classificationRow[0]}:`, pageMargin + 14, classificationY + 9, {
        width: contentWidth - 28,
      });
    doc
      .font('Helvetica-Bold')
      .fontSize(14)
      .fillColor(palette.white)
      .text(classificationRow[1], pageMargin + 14, classificationY + 24, {
        width: contentWidth - 28,
      });
    doc.y = classificationY + classificationHeight + 9;

    const threeCardWidth = (contentWidth - columnGap * 2) / 3;
    const probabilityRows = scoreRows.slice(1, 4);
    const probabilityHeight = Math.max(
      ...probabilityRows.map(([label, value]) =>
        statCardHeight(label, value, threeCardWidth, 12.5)
      )
    );
    ensureSpace(probabilityHeight + 10);
    let statY = doc.y;
    probabilityRows.forEach(([label, value], index) => {
      drawStatCard(
        pageMargin + index * (threeCardWidth + columnGap),
        statY,
        threeCardWidth,
        probabilityHeight,
        label,
        value,
        12.5
      );
    });
    doc.y = statY + probabilityHeight + 9;

    const modalityRows = scoreRows.slice(4);
    const modalityHeight = Math.max(
      ...modalityRows.map(([label, value]) =>
        statCardHeight(label, value, threeCardWidth, 9.5)
      )
    );
    ensureSpace(modalityHeight);
    statY = doc.y;
    modalityRows.forEach(([label, value], index) => {
      drawStatCard(
        pageMargin + index * (threeCardWidth + columnGap),
        statY,
        threeCardWidth,
        modalityHeight,
        label,
        value,
        9.5
      );
    });
    doc.y = statY + modalityHeight;

    // AV-Sync Advisory Section
    addContinuationPage();
    drawSectionHeading('2b. Audio-Visual Synchronization (Advisory Only)');
    const avSyncRows: Array<[string, string]> = [
      ['AV-Sync Status', data.avSyncStatus || (typeof data.avSyncOffsetMs === 'number' ? 'available' : 'N/A')],
      ['Synchronization Offset (ms)', fmtNum(data.avSyncOffsetMs, 2, ' ms')],
      ['Offset (frames @ 25 FPS = 40 ms/frame)', fmtNum(data.avSyncOffsetFrames, 2)],
      ['Offset Interpretation', avSyncInterpretation],
      ['SyncNet Raw Confidence', fmtNum(data.avSyncConfidence, 4)],
      ['SyncNet Distance', fmtNum(data.avSyncDistance, 4)],
      ['Face Detection Status', data.avSyncHasFace === true ? 'Detected' : data.avSyncHasFace === false ? 'Not detected' : 'N/A'],
      ['Track Count', typeof data.avSyncTrackCount === 'number' && Number.isFinite(data.avSyncTrackCount) ? String(data.avSyncTrackCount) : 'N/A'],
      ['Model Version & Provider', `${data.avSyncModelVersion || 'SyncNet pretrained v2'} · ${data.avSyncProvider || 'local_syncnet'}`],
    ];

    const advisoryText =
      'Advisory Notice: SyncNet is an audio-visual correspondence and offset estimator, not a fake/real classifier. ' +
        'Negative offset = audio delayed relative to video; Positive offset = audio advanced relative to video (25 FPS = 40 ms/frame). ' +
        'Excluded from fake/real classification fusion.';
    const avInnerX = pageMargin + 11;
    const avInnerWidth = contentWidth - 22;
    const avColumnWidth = (avInnerWidth - columnGap) / 2;
    const avGridHeight = avSyncRows.reduce((total, row, index) => {
      if (index % 2 !== 0) return total;
      const right = avSyncRows[index + 1];
      const width = right ? avColumnWidth : avInnerWidth;
      const leftHeight = measureLabelValueCard(row[1], width);
      const rightHeight = right ? measureLabelValueCard(right[1], avColumnWidth) : 0;
      return total + Math.max(leftHeight, rightHeight) + 8;
    }, 0) - 8;
    const advisoryTextHeight = measureTextHeight(advisoryText, avInnerWidth - 24, 8);
    const advisoryCardHeight = Math.max(42, advisoryTextHeight + 18);
    const avPanelHeight = 12 + avGridHeight + 10 + advisoryCardHeight + 12;
    ensureSpace(avPanelHeight);
    const avPanelY = doc.y;
    doc
      .roundedRect(pageMargin, avPanelY, contentWidth, avPanelHeight, 8)
      .fillAndStroke(palette.cyanPale, palette.borderBlue);
    doc.roundedRect(pageMargin, avPanelY, 4, avPanelHeight, 2).fill(palette.cyan);
    doc.y = avPanelY + 11;
    drawLabelValueGrid(avSyncRows, avInnerX, avInnerWidth, false);
    doc.y += 10;
    const advisoryY = doc.y;
    doc
      .roundedRect(avInnerX, advisoryY, avInnerWidth, advisoryCardHeight, 5)
      .fillAndStroke('#D9EFF6', '#B8DFEB');
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor(palette.navy)
      .text(advisoryText, avInnerX + 12, advisoryY + 8, {
        width: avInnerWidth - 24,
        lineGap: 1,
      });
    doc.y = avPanelY + avPanelHeight + 15;

    // Explanation
    const explanationHeight = measureTextHeight(data.explanation, contentWidth - 24, 9.5);
    ensureSpace(explanationHeight + 47);
    drawSectionHeading('3. Technical Explanation');
    const explanationY = doc.y;
    const explanationPanelHeight = explanationHeight + 20;
    doc
      .roundedRect(pageMargin, explanationY, contentWidth, explanationPanelHeight, 6)
      .fillAndStroke(palette.white, palette.border);
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor(palette.ink)
      .text(data.explanation, pageMargin + 12, explanationY + 10, {
        width: contentWidth - 24,
        align: 'left',
        lineGap: 1,
      });
    doc.y = explanationY + explanationPanelHeight + 15;

    // Optional Gemini Contextual Notes
    if (data.geminiContextSummary) {
      const geminiNote =
        'Note: Gemini contextual observations describe general visual/audio traits only and are NOT a scientifically validated deepfake detector.';
      const geminiSummaryHeight = measureTextHeight(
        data.geminiContextSummary,
        contentWidth - 24,
        9.5
      );
      const geminiNoteHeight = measureTextHeight(geminiNote, contentWidth - 24, 8.5);
      const geminiPanelHeight = geminiSummaryHeight + geminiNoteHeight + 32;
      ensureSpace(geminiPanelHeight + 45);
      drawSectionHeading('4. Gemini Contextual Media Observations (Non-Diagnostic)');
      const geminiY = doc.y;
      doc
        .roundedRect(pageMargin, geminiY, contentWidth, geminiPanelHeight, 6)
        .fillAndStroke(palette.white, palette.border);
      doc
        .font('Helvetica')
        .fontSize(9.5)
        .fillColor(palette.ink)
        .text(data.geminiContextSummary, pageMargin + 12, geminiY + 10, {
          width: contentWidth - 24,
          align: 'left',
          lineGap: 1,
        });
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(palette.blue)
        .text(geminiNote, pageMargin + 12, geminiY + 14 + geminiSummaryHeight, {
          width: contentWidth - 24,
          lineGap: 1,
        });
      doc.y = geminiY + geminiPanelHeight + 15;
    }

    // Mandatory Scientific Disclaimer
    const limitationsText =
      'DeepGuard AI predictions are probabilistic AI-generated assessments and do NOT constitute guaranteed proof of authenticity or legal evidence. ' +
      'When validated deepfake model weights are unavailable, DeepGuard AI explicitly reports MODEL_NOT_CONFIGURED and refuses to fabricate scores. ' +
      'Human analyst verification and contextual corroboration remain mandatory before any moderation or investigative action.';
    const limitationsHeight = measureTextHeight(limitationsText, contentWidth - 24, 8.5);
    ensureSpace(limitationsHeight + 62);
    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor(palette.navy)
      .text('Important Verification Limitations', pageMargin, doc.y, {
        width: contentWidth,
      });
    doc.y += 21;
    const limitationsY = doc.y;
    const limitationsPanelHeight = limitationsHeight + 20;
    doc
      .roundedRect(pageMargin, limitationsY, contentWidth, limitationsPanelHeight, 6)
      .fillAndStroke('#EAF2F8', palette.borderBlue);
    doc.roundedRect(pageMargin, limitationsY, 4, limitationsPanelHeight, 2).fill(palette.blue);
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(palette.ink)
      .text(limitationsText, pageMargin + 12, limitationsY + 10, {
        width: contentWidth - 24,
        lineGap: 1,
      });

    doc.end();
  });
}
