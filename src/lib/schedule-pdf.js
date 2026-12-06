import 'server-only';
import PDFDocument from 'pdfkit';

const margin = 38;
const ink = '#172820';
const line = '#85948B';
const padding = 5;

function rowHeight(doc, values, widths, bold = false) {
  doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
  return Math.max(...values.map((value, index) =>
    doc.heightOfString(value, { width: widths[index] - 2 * padding }))) + 2 * padding;
}

function drawRow(doc, y, values, widths, { height, fill, bold = false, center = false }) {
  let x = margin;
  doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
  values.forEach((value, index) => {
    const width = widths[index];
    doc.rect(x, y, width, height).fillAndStroke(fill, line);
    const options = { width: width - 2 * padding, align: center ? 'center' : 'left' };
    const textHeight = doc.heightOfString(value, options);
    doc.fillColor(ink).text(value, x + padding, y + (height - textHeight) / 2, options);
    x += width;
  });
  return y + height;
}

function columnWidths(width, count) {
  if (count === 2) return [width - 105, 105];
  const responsible = count === 3 ? 142 : 104;
  const phone = count === 7 ? 74 : 76;
  const name = (width - responsible) / ((count - 1) / 2) - phone;
  return Array.from({ length: count }, (_, index) => index === count - 1 ? responsible : index % 2 ? phone : name);
}

export async function schedulePdf(shifts) {
  const doc = new PDFDocument({
    size: 'A4', margins: { top: margin, bottom: margin, left: margin, right: margin },
    autoFirstPage: false, bufferPages: true, info: { Title: 'Escala de limpeza' },
  });
  const chunks = [];
  const output = new Promise((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });

  function addPage(shift) {
    doc.addPage();
    doc.lineWidth(0.5);
    const width = doc.page.width - 2 * margin;
    doc.fillColor('#225641').font('Helvetica-Bold').fontSize(9).text('ESCALA DE LIMPEZA', margin, margin, { width });
    doc.fillColor(ink).fontSize(19).text(shift.name, margin, doc.y + 5, { width });
    doc.font('Helvetica').fontSize(10).text(shift.label, margin, doc.y + 4, { width });
    return doc.y + 16;
  }

  for (const shift of shifts) {
    let y = addPage(shift);
    const pageWidth = doc.page.width - 2 * margin;
    const bottom = doc.page.height - margin - 16;
    if (!shift.sections.length) doc.fontSize(10).text('Sem setores ou voluntários neste turno.', margin, y);
    for (const section of shift.sections) {
      const widths = columnWidths(pageWidth, section.headers.length);
      const title = [section.title.toLocaleUpperCase('pt-BR')];
      const titleHeight = rowHeight(doc, title, [pageWidth], true) + 3;
      const headerHeight = rowHeight(doc, section.headers, widths, true);
      const heights = section.rows.map((row) => rowHeight(doc, row, widths));
      function drawHeader(position) {
        position = drawRow(doc, position, title, [pageWidth],
          { height: titleHeight, fill: `#${section.color}`, bold: true, center: true });
        return drawRow(doc, position, section.headers, widths,
          { height: headerHeight, fill: '#EDF2EE', bold: true, center: true });
      }
      if (y + titleHeight + headerHeight + heights[0] > bottom) y = addPage(shift);
      y = drawHeader(y);
      section.rows.forEach((row, index) => {
        if (y + heights[index] > bottom) y = drawHeader(addPage(shift));
        y = drawRow(doc, y, row, widths, { height: heights[index], fill: index % 2 ? '#F7FAF7' : '#FFFFFF' });
      });
      y += 9;
    }
  }

  const { count } = doc.bufferedPageRange();
  for (let index = 0; index < count; index += 1) {
    doc.switchToPage(index);
    doc.fillColor('#52645B').font('Helvetica').fontSize(8)
      .text(`Página ${index + 1} de ${count}`, doc.page.width - margin - 75, doc.page.height - margin - 13,
        { width: 75, align: 'right', lineBreak: false });
  }
  doc.end();
  return output;
}
