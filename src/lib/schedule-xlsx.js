import 'server-only';
import ExcelJS from 'exceljs';

const ink = 'FF172820';
const edge = { style: 'thin', color: { argb: 'FFADB9B0' } };
const border = { top: edge, left: edge, right: edge, bottom: edge };

function fill(color) {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${color}` } };
}

function titleRow(sheet, text, count, { color, size, height, center = false }) {
  const row = sheet.addRow([text]);
  sheet.mergeCells(row.number, 1, row.number, count);
  row.getCell(1).font = { name: 'Calibri', size, bold: true, color: { argb: ink } };
  row.getCell(1).alignment = { vertical: 'middle', horizontal: center ? 'center' : 'left', wrapText: true };
  if (color) row.getCell(1).fill = fill(color);
  const width = Array.from({ length: count }, (_, index) => sheet.getColumn(index + 1).width)
    .reduce((total, columnWidth) => total + columnWidth, 0);
  const usable = Math.floor(width * .8 * 10 / size);
  const lines = text.length > usable ? Math.ceil(text.length / usable) + 1 : 1;
  row.height = Math.max(height, lines * (size + 3) + 5);
}

function tableRow(sheet, values, { header = false, stripe = false } = {}) {
  const row = sheet.addRow(values.map((value) => value || null));
  let lines = 1;
  values.forEach((value, index) => {
    const cell = row.getCell(index + 1);
    cell.font = { name: 'Calibri', size: 10, bold: header, color: { argb: ink } };
    cell.alignment = { horizontal: header ? 'center' : 'left', vertical: 'middle', wrapText: true };
    cell.border = border;
    if (header || stripe) cell.fill = fill(header ? 'EDF2EE' : 'F7FAF7');
    const usable = Math.floor(sheet.getColumn(index + 1).width * 1.05);
    lines = Math.max(lines, Math.ceil(value.length / usable));
  });
  row.height = lines * 13 + 5;
}

export async function scheduleXlsx(shifts) {
  const workbook = new ExcelJS.Workbook();
  workbook.title = 'Escala de limpeza';
  for (const shift of shifts) {
    const count = Math.max(3, ...shift.sections.map(({ headers }) => headers.length));
    const sheet = workbook.addWorksheet(shift.sheetName, {
      views: [{ showGridLines: false }],
      pageSetup: {
        paperSize: 9, orientation: 'portrait',
        fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      },
      headerFooter: { oddFooter: '&RPágina &P de &N' },
    });
    for (let column = 1; column <= count; column++) {
      sheet.getColumn(column).width = column === count ? 22 : column % 2 ? 23 : 15;
    }
    titleRow(sheet, shift.name, count, { color: 'E4EEE6', size: 17, height: shift.name.length > 58 ? 47 : 30 });
    titleRow(sheet, shift.label, count, { size: 12, height: 25 });
    if (!shift.sections.length) sheet.addRow(['Sem setores ou voluntários neste turno.']);
    for (const section of shift.sections) {
      sheet.addRow([]).height = 7;
      titleRow(sheet, section.title.toLocaleUpperCase('pt-BR'), section.headers.length,
        { color: section.color, size: 12, height: section.title.length > 65 ? 40 : 23, center: true });
      tableRow(sheet, section.headers, { header: true });
      section.rows.forEach((row, index) => tableRow(sheet, row, { stripe: index % 2 === 1 }));
    }
    sheet.pageSetup.printArea = `A1:${sheet.getColumn(count).letter}${sheet.rowCount}`;
    sheet.pageSetup.printTitlesRow = '1:2';
  }
  return workbook.xlsx.writeBuffer();
}
