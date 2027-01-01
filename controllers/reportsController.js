'use strict';

const service = require('../services/reportsService');
const reportCenter = require('../config/reportCenter');
const settings = require('../services/settingsService');
const reportWording = require('../public/js/reports/wording');
async function brand(report) {
  report.branding = await settings.getBranding();
  report.brandingMetadata = settings.brandingMetadata(report.branding);
  return report;
}

function overview(req, res) {
  res.render('reports/overview', {
    title: 'Reports - SRAAS', pageStyles: ['/css/reports.css?v=20261025-3'], reportGroups: reportCenter,
    breadcrumbItems: [{ href: '/dashboard', label: 'Dashboard' }, { href: '/reports', label: 'Reports' }]
  });
}

function authorization(req, res, next) {
  if (['admin', 'faculty'].includes(req.session?.role || req.user?.role)) return next();
  if (req.path.startsWith('/api/') || req.path.endsWith('.csv') || req.path.endsWith('.xlsx')) return res.status(403).json({ success: false, message: 'You are not authorized to access reports.' });
  return res.status(403).send('You are not authorized to access reports.');
}

function error(res, err) {
  if (!err.status) console.error('Reports request failed:', err.message);
  return res.status(err.status || 500).json({ success: false, message: err.status ? err.message : 'Unable to load the report. Please try again.' });
}

function page(type) {
  return async (req, res) => res.render(`reports/${type}`, {
    title: `${service.TITLES[type]} - SRAAS`, reportType: type, reportTitle: service.TITLES[type],
    pageStyles: ['/css/reports.css?v=20261025-3'],
    branding: await settings.getBranding(),
    breadcrumbItems: [{ href: '/dashboard', label: 'Dashboard' }, { href: '/reports', label: 'Reports' }, { href: `/reports/${type}`, label: service.TITLES[type] }]
  });
}

function api(type) {
  return async (req, res) => {
    try { res.json({ success: true, report: await brand(await service.getReport(type, req.query)) }); }
    catch (err) { error(res, err); }
  };
}

function options(scope) {
  return async (req, res) => {
    try { res.json({ success: true, options: await service.getOptions(scope, { ...req.query, ...(req.params.batchId ? { batch_id: req.params.batchId } : {}) }) }); }
    catch (err) { error(res, err); }
  };
}

async function write(res, text) {
  if (res.destroyed) throw new Error('Report download disconnected');
  if (res.write(text)) return;
  await new Promise((resolve, reject) => {
    const clean = () => { res.off('drain', drain); res.off('close', close); res.off('error', fail); };
    const drain = () => { clean(); resolve(); };
    const close = () => { clean(); reject(new Error('Report download disconnected')); };
    const fail = err => { clean(); reject(err); };
    res.once('drain', drain); res.once('close', close); res.once('error', fail);
  });
}

function csv(type) {
  return async (req, res) => {
    try {
      const report = await brand(await service.prepare(type, req.query));
      res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${service.filename(report)}"`, 'Cache-Control': 'private, no-store' });
      const line = cells => cells.map(service.csvCell).join(',') + '\r\n';
      if (type === 'student') {
        await write(res, '\uFEFF');
        for (const cells of service.studentCsvLines(report)) await write(res, line(cells));
        return res.end();
      }
      await write(res, '\uFEFF' + line([report.title]));
      for (const cells of report.brandingMetadata) await write(res, line(cells));
      for (const context of service.contextLines(report)) await write(res, line(context));
      const columns = service.exportColumns(report);
      const numbered = type !== 'toppers';
      if (type === 'student-progress') {
        for (const note of report.notes) await write(res, line(['Academic Basis', note]));
        await write(res, '\r\n' + line(['Sl. No.', ...report.fixedColumns.map(c => c.label), ...report.semesters.flatMap(term => [`Semester ${term.semester}`, ...Array(report.semesterColumns.length - 1).fill('')]), ...report.trailingColumns.map(c => c.label), ...report.completionColumns.map(c => c.label)]));
        await write(res, line([...Array(report.fixedColumns.length + 1).fill(''), ...report.semesters.flatMap(() => report.semesterColumns.map(c => c.label)), ...report.trailingColumns.map(() => ''), ...report.completionColumns.map(() => '')]));
      } else if (type === 'consolidated') {
        await write(res, '\r\n' + line(['Sl. No.', ...report.fixedColumns.map(c => c.label), ...report.subjects.flatMap(subject => [subject.subject_code, '', '']), ...report.trailingColumns.map(c => c.label)]));
        await write(res, line([...Array(report.fixedColumns.length + 1).fill(''), ...report.subjects.flatMap(() => ['EX', 'IA', 'T']), ...Array(report.trailingColumns.length).fill('')]));
      } else await write(res, '\r\n' + line([...(numbered ? ['Sl. No.'] : []), ...columns.map(c => c.label)]));
      let index = 0;
      for await (const row of service.fullRows(report)) {
        const cells = [...(numbered ? [service.csvCell(++index)] : []), ...columns.map(c => report.type === 'consolidated' && row.consolidated_display?.[c.key] !== undefined ? service.csvCell(row.consolidated_display[c.key]) : service.csvReportCell(c.key, row[c.key]))];
        await write(res, cells.join(',') + '\r\n');
      }
      if (type === 'result-analysis') {
        const csvPercentage = value => {
          if (value === null || value === undefined || value === '') return '';
          const number = Number(value);
          return Number.isFinite(number) ? `${number.toFixed(2)}%` : '';
        };
        await write(res, '\r\n');
        for (const [label, value] of report.metrics) await write(res, line([label === '%' ? 'PASS %' : label, label === '%' ? csvPercentage(value) : value]));
        if (report.rows.length) {
          await write(res, '\r\n');
          await write(res, line(['Chart Data', 'Subject Code', 'Pass Percentage %']));
          for (const row of report.rows) await write(res, line(['', row.subject_code, csvPercentage(row.total_pass_percentage)]));
        }
      }
      res.end();
    } catch (err) {
      if (res.headersSent) { console.error('Report export failed:', err.message); res.destroy(); }
      else error(res, err);
    }
  };
}

function print(type) {
  return async (req, res) => {
    try {
      const report = await brand(await service.prepare(type, req.query));
      if (type !== 'student' && type !== 'result-analysis') {
        report.rows = [];
        for await (const row of service.fullRows(report)) report.rows.push(row);
      }
      res.render('reports/print', { layout: false, report, context: service.contextLines(report), display: service.display, reportWording });
    } catch (err) { error(res, err); }
  };
}

function excelPercentage(value) {
  if (value === null || value === undefined || value === '') return '';
  const number = Number(value);
  return Number.isFinite(number) ? `${number.toFixed(2)}%` : '';
}

function xlsx(type) {
  return async (req, res) => {
    try {
      const report = await brand(await service.prepare(type, req.query));
      if (type !== 'student' && type !== 'result-analysis') {
        report.rows = [];
        for await (const row of service.fullRows(report)) report.rows.push(row);
      }
      const ExcelJS = require('exceljs');
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet(String(report.title || type).slice(0, 31));
      const yellow = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } } === null ? null : { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } };
      const writeCells = (cells) => sheet.addRow(cells.map(value => (value === null || value === undefined ? '' : value)));
      writeCells([report.title]);
      for (const cells of report.brandingMetadata || []) writeCells(cells);
      for (const context of service.contextLines(report)) writeCells(context);
      const columns = service.exportColumns(report);
      const numbered = type !== 'toppers';
      if (type === 'student') {
        for (const cells of service.studentCsvLines(report)) writeCells(cells);
      } else if (type === 'student-progress') {
        for (const note of report.notes || []) writeCells(['Academic Basis', note]);
        writeCells(['Sl. No.', ...report.fixedColumns.map(c => c.label), ...report.semesters.flatMap(term => [`Semester ${term.semester}`, ...Array(report.semesterColumns.length - 1).fill('')]), ...report.trailingColumns.map(c => c.label), ...report.completionColumns.map(c => c.label)]);
        writeCells([...Array(report.fixedColumns.length + 1).fill(''), ...report.semesters.flatMap(() => report.semesterColumns.map(c => c.label)), ...report.trailingColumns.map(() => ''), ...report.completionColumns.map(() => '')]);
        let index = 0;
        for (const row of report.rows) {
          const cells = [...(numbered ? [++index] : []), ...report.fixedColumns.map(c => row[c.key]), ...report.semesters.flatMap((term, groupIndex) => report.semesterColumns.map(column => row[`semester_${term.semester}_${column.key}`])), ...report.trailingColumns.map(c => row[c.key]), ...report.completionColumns.map(c => row[c.key])];
          writeCells(cells);
        }
      } else if (type === 'consolidated') {
        writeCells(['Sl. No.', ...report.fixedColumns.map(c => c.label), ...report.subjects.flatMap(subject => [subject.subject_code, '', '']), ...report.trailingColumns.map(c => c.label)]);
        writeCells([...Array(report.fixedColumns.length + 1).fill(''), ...report.subjects.flatMap(() => ['EX', 'IA', 'T']), ...Array(report.trailingColumns.length).fill('')]);
        let index = 0;
        for (const row of report.rows) {
          const cells = [++index, ...report.fixedColumns.map(c => row[c.key]), ...report.columns.filter(c => c.key.startsWith('subject_')).map(c => (row.consolidated_display?.[c.key] !== undefined ? row.consolidated_display[c.key] : row[c.key])), ...report.trailingColumns.map(c => row[c.key])];
          const excelRow = sheet.addRow(cells.map(value => (value === null || value === undefined ? '' : value)));
          report.columns.filter(c => c.key.startsWith('subject_')).forEach((column, offset) => {
            if (row.consolidated_display?.[column.key] !== undefined) {
              const cell = excelRow.getCell(report.fixedColumns.length + 1 + 1 + offset);
              cell.fill = yellow;
              cell.font = { bold: true };
            }
          });
        }
      } else if (type === 'result-analysis') {
        writeCells([...(numbered ? ['Sl. No.'] : []), ...columns.map(c => c.label)]);
        let index = 0;
        for (const row of report.rows) {
          writeCells([...(numbered ? [++index] : []), ...columns.map(c => c.key.endsWith('_pass_percentage')
            ? excelPercentage(row[c.key])
            : row[c.key])]);
        }
        writeCells([]);
        for (const [label, value] of report.metrics) {
          writeCells([label === '%' ? 'PASS %' : label, label === '%' ? excelPercentage(value) : value]);
        }
        if (report.rows.length) {
          writeCells([]);
          writeCells(['Chart Data', 'Subject Code', 'Pass Percentage %']);
          for (const row of report.rows) writeCells(['', row.subject_code, excelPercentage(row.total_pass_percentage)]);
          const chartBuffer = service.resultAnalysisChartImage(report);
          if (chartBuffer) {
            writeCells([]);
            writeCells(['Result Analysis Chart']);
            const imageId = workbook.addImage({ buffer: chartBuffer, extension: 'png' });
            sheet.addImage(imageId, { tl: { col: 0, row: sheet.rowCount + 1 }, ext: { width: 1100, height: 485 } });
          }
        }
      } else {
        writeCells([...(numbered ? ['Sl. No.'] : []), ...columns.map(c => c.label)]);
        let index = 0;
        for (const row of report.rows) {
          writeCells([...(numbered ? [++index] : []), ...columns.map(c => row[c.key])]);
        }
      }
      const buffer = await workbook.xlsx.writeBuffer();
      const filename = service.filename(report).replace(/\.csv$/i, '.xlsx');
      res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'private, no-store' });
      res.send(buffer);
    } catch (err) {
      if (res.headersSent) { console.error('Report export failed:', err.message); res.destroy(); }
      else error(res, err);
    }
  };
}
module.exports = { authorization, overview, page, api, options, csv, print, xlsx };
