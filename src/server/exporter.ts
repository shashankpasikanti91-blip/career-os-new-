import PDFDocument from 'pdfkit';
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from 'docx';
import type { DocumentVersion } from '../types/career.ts';

export async function exportDocumentToPdfBuffer(docVersion: DocumentVersion): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const isCoverLetter = docVersion.docType === 'COVER_LETTER';
    const doc = new PDFDocument({
      margin: isCoverLetter ? 64 : 50,
      size: 'LETTER',
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    if (isCoverLetter) {
      // Formal Business Letter layout (clean serif/sans typography, no graphic decorations)
      const lines = docVersion.contentMarkdown.split('\n');
      for (const rawLine of lines) {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
          doc.moveDown(0.55);
          continue;
        }
        if (line.startsWith('# ')) {
          doc.font('Helvetica-Bold').fontSize(13).fillColor('#0F172A').text(line.slice(2).trim());
          doc.moveDown(0.35);
        } else if (line.startsWith('## ')) {
          doc.font('Helvetica-Bold').fontSize(11).fillColor('#1E293B').text(line.slice(3).trim());
          doc.moveDown(0.25);
        } else {
          doc
            .font('Helvetica')
            .fontSize(10.5)
            .fillColor('#1E293B')
            .text(line.replace(/\*\*/g, ''), { lineGap: 3.5, align: 'left' });
        }
      }
      doc.end();
      return;
    }

    // Resume / Application Document layout
    doc.font('Helvetica-Bold').fontSize(16).fillColor('#0F172A').text(docVersion.title, { align: 'left' });
    doc.moveDown(0.3);
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#64748B')
      .text(`${docVersion.docType.replace(/_/g, ' ')} · Template: ${docVersion.templateName} · Version ${docVersion.versionNumber}`);
    doc.moveDown(0.8);

    const lines = docVersion.contentMarkdown.split('\n');
    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (!line.trim()) {
        doc.moveDown(0.4);
        continue;
      }
      if (line.startsWith('# ')) {
        doc.font('Helvetica-Bold').fontSize(14).fillColor('#0F172A').text(line.slice(2).trim());
        doc.moveDown(0.25);
      } else if (line.startsWith('## ')) {
        doc.moveDown(0.3);
        doc.font('Helvetica-Bold').fontSize(11.5).fillColor('#EA580C').text(line.slice(3).trim());
        doc.moveDown(0.15);
      } else if (line.startsWith('### ')) {
        doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#1E293B').text(line.slice(4).trim());
      } else if (line.startsWith('- ') || line.startsWith('* ') || line.startsWith('• ')) {
        const cleanBullet = line.replace(/^[-*•]\s*/, '').replace(/\*\*/g, '');
        doc.font('Helvetica').fontSize(10).fillColor('#334155').text(`•  ${cleanBullet}`, { indent: 12 });
      } else {
        doc.font('Helvetica').fontSize(10).fillColor('#334155').text(line.replace(/\*\*/g, ''));
      }
    }

    doc.end();
  });
}

export async function exportDocumentToDocxBuffer(docVersion: DocumentVersion): Promise<Buffer> {
  const isCoverLetter = docVersion.docType === 'COVER_LETTER';
  const paragraphs: Paragraph[] = isCoverLetter
    ? []
    : [
        new Paragraph({
          text: docVersion.title,
          heading: HeadingLevel.TITLE,
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: `${docVersion.docType.replace(/_/g, ' ')} · Template: ${docVersion.templateName} · Version ${docVersion.versionNumber}`,
              color: '64748B',
              size: 18,
            }),
          ],
        }),
      ];

  const lines = docVersion.contentMarkdown.split('\n');
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      paragraphs.push(new Paragraph({ text: '' }));
      continue;
    }
    if (line.startsWith('# ')) {
      paragraphs.push(new Paragraph({ text: line.slice(2), heading: HeadingLevel.HEADING_1 }));
    } else if (line.startsWith('## ')) {
      paragraphs.push(new Paragraph({ text: line.slice(3), heading: HeadingLevel.HEADING_2 }));
    } else if (line.startsWith('### ')) {
      paragraphs.push(new Paragraph({ text: line.slice(4), heading: HeadingLevel.HEADING_3 }));
    } else if (line.startsWith('- ') || line.startsWith('* ') || line.startsWith('• ')) {
      paragraphs.push(
        new Paragraph({
          text: line.replace(/^[-*•]\s*/, '').replace(/\*\*/g, ''),
          bullet: { level: 0 },
        })
      );
    } else {
      paragraphs.push(
        new Paragraph({
          children: [new TextRun({ text: line.replace(/\*\*/g, ''), size: isCoverLetter ? 22 : 20 })],
          spacing: isCoverLetter ? { after: 140, line: 276 } : undefined,
        })
      );
    }
  }

  const docxFile = new Document({
    sections: [
      {
        properties: isCoverLetter
          ? {
              page: {
                margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
              },
            }
          : undefined,
        children: paragraphs,
      },
    ],
  });

  return Packer.toBuffer(docxFile);
}
