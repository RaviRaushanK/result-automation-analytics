'use strict';

const repository = require('../repositories/reportsRepository');
const academicOutcomes = require('./academicOutcomeService');
const academicPolicy = require('./academicPolicy');
const gpaFormat = require('../public/js/gpa-format');
const reportWording = require('../public/js/reports/wording');
const { presentSubjectOutcome } = require('./subjectOutcome');
const toppersRanking = require('./toppersRanking');
const TYPES = ['student', 'class', 'subject', 'revaluation', 'toppers', 'consolidated', 'result-analysis', 'student-progress'];
const TITLES = { student: 'Student Result Report', class: 'Class Result Report', subject: 'Subject Result Report', revaluation: 'Revaluation Report', toppers: 'Toppers Report', consolidated: 'Consolidated Result Report', 'result-analysis': 'Result Analysis Report' };
TITLES['student-progress'] = 'All Students Progress Report';

function invalid(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function integer(value, name, required = false) {
  if (value === undefined || value === '') {
    if (required) invalid(`${name} is required.`);
    return undefined;
  }
  if (typeof value !== 'string' && typeof value !== 'number') invalid(`Invalid ${name}.`);
  if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value))) invalid(`Invalid ${name}.`);
  return Number(value);
}

function choice(value, name, allowed, fallback) {
  if (value === undefined || value === '') return fallback;
  if (typeof value !== 'string' || !allowed.includes(value)) invalid(`Invalid ${name}.`);
  return value;
}

function semester(value, required = true) {
  if (value === undefined || value === '') {
    if (required) invalid('Semester is required.');
    return undefined;
  }
  if (typeof value !== 'string' || !value.trim() || value.length > 20) invalid('Invalid semester.');
  return value.trim();
}

function normalize(type, query) {
  query = require('./examSessionParameters').normalize(query);
  if (!TYPES.includes(type)) invalid('Unknown report.', 404);
  const f = {
    batch_id: integer(query.batch_id, 'Batch', true),
    ranking_type: choice(query.ranking_type, 'Ranking type', ['semester', 'overall'], 'semester'),
    exam_session_id: integer(type === 'student' && query.exam_session_id === 'all' ? undefined : query.exam_session_id, 'Exam session', !['student', 'student-progress', 'toppers'].includes(type)),
    semester: semester(type === 'student' && query.semester === 'all' ? undefined : query.semester, !['student', 'student-progress', 'toppers'].includes(type)),
    student_id: integer(query.student_id, 'Student', type === 'student'),
    subject_id: integer(query.subject_id, 'Subject', type === 'subject'),
    attempt_no: integer(query.attempt_no, 'Attempt'),
    mode: choice(query.mode, 'Result view', type === 'toppers' ? ['original'] : ['original', 'effective'], type === 'toppers' ? 'original' : 'effective'),
    exam_type: choice(query.exam_type, 'Exam type', ['REGULAR', 'BACKLOG', 'SUPPLEMENTARY', 'REPEAT']),
    result_status: choice(query.result_status, 'Result status', ['pass', 'fail']),
    revaluation_status: choice(query.revaluation_status, 'Revaluation status', ['pending', 'approved', 'rejected']),
    page: integer(query.page, 'Page') || 1,
    pageSize: integer(query.pageSize, 'Page size') || 25
  };
  if (![25, 50, 100].includes(f.pageSize)) invalid('Page size must be 25, 50 or 100.');
  // Each report accepts only filters with a defined meaning for its dataset.
  if (type !== 'student' && (f.student_id || f.attempt_no)) invalid('Student and attempt filters are only supported by Student Result.');
  if (type === 'student' && (f.subject_id || f.exam_type || f.result_status || f.revaluation_status)) invalid('Unsupported Student Result filter.');
  if (type === 'student' && f.attempt_no && !f.exam_session_id) invalid('An exact attempt requires a specific exam session.');
  if (type === 'class' && (f.subject_id || f.revaluation_status)) invalid('Unsupported Class Result filter.');
  if (type === 'toppers' && (f.subject_id || f.revaluation_status || f.result_status)) invalid('Unsupported Toppers filter.');
  if (type === 'toppers' && f.ranking_type === 'overall') { f.semester = undefined; f.exam_session_id = undefined; }
  if (type === 'toppers' && f.ranking_type === 'semester' && !f.semester) invalid('Semester is required for Semester Toppers.');
  if (type === 'consolidated' && (f.subject_id || f.revaluation_status || f.result_status)) invalid('Unsupported Consolidated Result filter.');
  if (type === 'result-analysis' && (f.subject_id || f.revaluation_status || f.result_status || f.exam_type)) invalid('Unsupported Result Analysis filter.');
  if (type === 'student-progress' && (f.exam_session_id || f.semester || f.subject_id || f.exam_type || f.result_status || f.revaluation_status)) invalid('Student Progress supports Batch and Result View only.');
  if (type === 'subject' && (f.exam_type || f.revaluation_status)) invalid('Unsupported Subject Result filter.');
  if (type === 'revaluation' && (f.exam_type || f.result_status)) invalid('Unsupported Revaluation filter.');
  return f;
}

async function requireBatch(batchId) {
  const batch = await repository.batch(batchId);
  if (!batch) invalid('Batch not found.', 404);
  return batch;
}

async function context(type, f) {
  const batch = await requireBatch(f.batch_id);
  const session = f.exam_session_id ? await repository.session(f.exam_session_id, f.batch_id, f.semester) : undefined;
  if (f.exam_session_id && !session) invalid('Exam session does not belong to the selected batch and semester.', 404);
  const meta = { batch, session };
  if (f.subject_id) {
    meta.subject = await repository.subject(f.subject_id, f.exam_session_id);
    if (!meta.subject) invalid('Subject does not belong to the selected exam session.', 404);
  }
  return meta;
}

async function getOptions(scope, query = {}) {
  query = require('./examSessionParameters').normalize(query);
  const f = {};
  if (scope === 'batches') return repository.options(scope, f);
  if (!['students', 'semesters', 'sessions', 'subjects', 'student-results', 'student-semesters', 'student-sessions'].includes(scope)) invalid('Unknown filter.', 404);
  f.batch_id = integer(query.batch_id, 'Batch', true);
  await requireBatch(f.batch_id);
  if (scope === 'students' && query.search !== undefined) {
    if (typeof query.search !== 'string' || query.search.length > 100 || /[\x00-\x1f\x7f]/.test(query.search)) invalid('Invalid student search.');
    const search = query.search.trim();
    if (search) f.studentSearch = '%' + search.replace(/[\\%_]/g, '\\$&') + '%';
  }
  if (scope === 'sessions') f.semester = semester(query.semester);
  if (scope === 'subjects' || scope === 'student-results') {
    f.exam_session_id = integer(query.exam_session_id, 'Exam session', true);
    if (!await repository.session(f.exam_session_id, f.batch_id)) invalid('Exam session does not belong to the selected batch.', 404);
  }
  if (scope === 'student-sessions') f.semester = semester(query.semester === 'all' ? undefined : query.semester, false);
  if (['student-results', 'student-semesters', 'student-sessions'].includes(scope)) {
    f.student_id = integer(query.student_id, 'Student', true);
    if (!await repository.student(f.student_id, f.batch_id)) invalid('Student does not belong to the selected batch.', 404);
  }
  const rows = await repository.options(scope, f);
  if (scope === 'student-semesters') rows.sort((a, b) => String(a.semester).localeCompare(String(b.semester), 'en', { numeric: true }));
  return rows;
}

function columns(type, mode) {
  const identity = [['usn', 'USN'], ['student_name', 'Student Name']];
  const attempt = [['attempt_no', 'Attempt No.'], ['exam_type', 'Exam Type']];
  const outcome = [['internal_marks', 'IA'], ['external_marks', 'External'], ['marks', 'Total'], ['max_marks', 'Max Marks'], ['grade', 'Grade'], ['result_status', 'Result']];
  let pairs;
  if (type === 'student') pairs = [['subject_code', 'Subject Code'], ['subject_name', 'Subject Name'], ['credits', 'Credits'], ...outcome];
  if (type === 'class') pairs = [...identity, ...attempt, ['subjects', 'Subjects'], ['passed', 'Passed'], ['failed', 'Failed'], ['result_status', 'Result'], ['sgpa', 'SGPA'], ['cgpa', 'CGPA']];
  if (type === 'toppers') pairs = mode === 'overall'
    ? [['rank', 'Rank'], ...identity, ['cgpa', 'CGPA'], ['result_status', 'Result']]
    : [['rank', 'Rank'], ...identity, ...attempt, ['subjects', 'Subjects'], ['passed', 'Passed'], ['total_marks', 'Total'], ['sgpa', 'SGPA'], ['cgpa', 'CGPA'], ['percentage', '% Percentage'], ['result_status', 'Result']];
  if (type === 'subject') pairs = [...identity, ...attempt, ...outcome];
  if (type === 'revaluation') pairs = [...identity, ...attempt, ['subject_code', 'Subject Code'], ['subject_name', 'Subject Name'], ['revaluation_no', 'Revaluation No.'],
    ['original_internal_marks', 'Original IA'], ['original_external_marks', 'Original EX'],
    ['revised_external_marks', 'Revised EX'],
    ['original_marks', 'Original total'], ['original_status', 'Original Result'], ['revised_marks', 'Revised total'], ['revised_grade', 'Revised Grade'], ['revised_status', 'Revised Result'], ['revaluation_status', 'Revaluation Status'], ['is_effective', 'Effective'], ['reviewed_at', 'Reviewed At']];
  if (mode === 'effective' && type !== 'class' && type !== 'revaluation') pairs.push(['revaluated', 'Revaluated']);
  return pairs.map(([key, label]) => ({ key, label, ...(key === 'internal_marks'
    ? { title: mode === 'effective' ? 'Approved revised IA, otherwise original IA; unavailable if components do not reconcile' : 'Original Internal Assessment marks' }
    : key === 'external_marks' ? { title: mode === 'effective' ? 'Approved revised EX, otherwise original EX; unavailable if components do not reconcile' : 'Original External / SEE marks' } : {}) }));
}

function subjectSummary(rows) {
  return { total_rows: rows.length, passed: rows.filter(row => row.result_status === 'pass').length,
    failed: rows.filter(row => row.result_status === 'fail').length,
    unavailable: rows.filter(row => !['pass', 'fail'].includes(row.result_status)).length };
}

async function studentReport(filters) {
  const batch = await requireBatch(filters.batch_id);
  const student = await repository.student(filters.student_id, filters.batch_id);
  if (!student) invalid('Student does not belong to the selected batch.', 404);
  let session;
  if (filters.exam_session_id) {
    session = await repository.session(filters.exam_session_id, filters.batch_id, filters.semester);
    if (!session) invalid('Exam session does not belong to the selected batch and semester.', 404);
  }
  const results = await repository.studentResults(filters);
  if (filters.mode === 'effective' && results.length) {
    const data = await academicOutcomes.load(filters.batch_id, [filters.student_id], 'effective');
    for (const result of results) Object.assign(result, academicOutcomes.resultOutcome(data, result.result_id) || {});
  }
  if (session) {
    if (!results.length) invalid('The selected result attempt was not found for this student.', 404);
    if (!filters.attempt_no && results.length > 1) invalid('Select an attempt for this student and session.');
    if (!filters.attempt_no) filters.attempt_no = Number(results[0].attempt_no);
  }
  const subjects = (await repository.studentSubjects(filters)).map(row => presentSubjectOutcome(row, filters.mode));
  const byResult = new Map();
  for (const row of subjects) {
    const key = String(row.result_id);
    if (!byResult.has(key)) byResult.set(key, []);
    byResult.get(key).push({ ...row, exam_period: academicPolicy.formatExamPeriod(row),
      result_view: filters.mode === 'effective' ? 'Effective Result' : 'Original Result' });
  }
  results.sort((a, b) => String(a.semester).localeCompare(String(b.semester), 'en', { numeric: true })
    || (academicPolicy.period(a) ?? Infinity) - (academicPolicy.period(b) ?? Infinity)
    || Number(a.exam_session_id) - Number(b.exam_session_id) || Number(a.attempt_no) - Number(b.attempt_no));
  const semesters = [];
  for (const result of results) {
    let term = semesters.find(term => String(term.semester) === String(result.semester));
    if (!term) { term = { semester: result.semester, sessions: [] }; semesters.push(term); }
    let sitting = term.sessions.find(sitting => String(sitting.session.exam_session_id) === String(result.exam_session_id));
    if (!sitting) {
      sitting = { session: { exam_session_id: result.exam_session_id, semester: result.semester,
        exam_session: result.exam_session, exam_year: result.exam_year,
        exam_start_month: result.exam_start_month, exam_start_year: result.exam_start_year,
        exam_end_month: result.exam_end_month, exam_end_year: result.exam_end_year,
        exam_period: academicPolicy.formatExamPeriod(result) }, attempts: [] };
      term.sessions.push(sitting);
    }
    const rows = byResult.get(String(result.result_id)) || [];
    sitting.attempts.push({ result, subjects: rows, metrics: metrics('student', subjectSummary(rows), { result }, filters.mode) });
  }
  const rows = semesters.flatMap(term => term.sessions.flatMap(sitting => sitting.attempts.flatMap(attempt => attempt.subjects)));
  const meta = { batch, student, ...(session ? { session } : {}), ...(results.length === 1 ? { result: results[0] } : {}) };
  const report = { type: 'student', title: TITLES.student, filters, meta, semesters, rows,
    metrics: results.length === 1 ? metrics('student', subjectSummary(rows), meta, filters.mode)
      : [['Semesters', semesters.length], ['Result Attempts', results.length], ...metrics('student', subjectSummary(rows), {}, 'effective').map(([label, value]) => [label === 'Subjects' ? 'Subject Attempts' : label, value])],
    columns: columns('student', filters.mode),
    pagination: { page: 1, pageSize: Math.max(rows.length, 1), totalRows: rows.length, totalPages: rows.length ? 1 : 0 }, generatedAt: new Date().toISOString() };
  report.context = contextLines(report);
  return report;
}

function metrics(type, summary, meta, mode) {
  const s = Object.fromEntries(Object.entries(summary).map(([key, value]) => [key, value === null ? null : Number(value)]));
  const total = s.total_rows || 0;
  if (type === 'toppers') return [['Eligible Result Attempts', total], ['Students', s.students || 0], ['Highest Stored CGPA', summary.highest_cgpa ?? '-']];
  if (type === 'consolidated') return [['Students', s.students || 0], ['Result Attempts', total], ['Passed', s.passed || 0], ['Failed', s.failed || 0], ['Result Unavailable', s.unavailable || 0], ['Pass %', total ? ((s.passed || 0) / total * 100).toFixed(2) : '-']];
  if (type === 'revaluation') return [['Total Revaluation Events', total], ['Approved', s.approved || 0], ['Pending', s.pending || 0], ['Rejected', s.rejected || 0], ['Effective', s.effective || 0]];
  const base = [[type === 'class' ? 'Total Result Rows' : type === 'subject' ? 'Total Attempts' : 'Subjects', total], ['Passed', s.passed || 0], ['Failed', s.failed || 0]];
  if (s.unavailable) base.push(['Result Unavailable', s.unavailable]);
  if (type === 'class') base.push(['Students', s.students || 0]);
  if (type === 'subject') base.push(['Pass Percentage', total ? `${((s.passed || 0) / total * 100).toFixed(2)}%` : '-'], ['Average Marks', s.average_marks === null ? '-' : s.average_marks.toFixed(2)], ['Highest Marks', s.highest_marks], ['Lowest Marks', s.lowest_marks]);
  if (type === 'student' && mode === 'original') base.push(['SGPA', meta.result.sgpa], ['CGPA', meta.result.cgpa], ['Overall Result', meta.result.result_status], ['Stored Failed Subject Count', meta.result.failed_subject_count]);
  return base.map(([label, value]) => [label, value === null || value === undefined ? '-' : value]);
}

async function prepare(type, query) {
  const filters = normalize(type, query);
  if (type === 'student') return studentReport(filters);
  if (type === 'result-analysis') return resultAnalysisReport(filters);
  if (type === 'student-progress') return prepareProgress(filters);
  const meta = await context(type, filters);
  if (type === 'toppers') {
    const candidates = await repository.topperRows(filters);
    const allRows = toppersRanking.rank(candidates, { type: filters.ranking_type });
    const totalRows = allRows.length;
    const pageSize = filters.pageSize;
    const totalPages = Math.ceil(totalRows / pageSize);
    const report = { type, title: TITLES[type], filters, meta,
      metrics: [['Eligible Students', totalRows], ['Highest GPA', allRows[0]?.gpa ?? '-']],
      columns: columns(type, filters.ranking_type),
      pagination: { page: Math.min(filters.page, Math.max(totalPages, 1)), pageSize, totalRows, totalPages },
      allRows, generatedAt: new Date().toISOString() };
    report.context = contextLines(report);
    return report;
  }
  const summary = await repository.summary(type, filters);
  const totalRows = Number(summary.total_rows) || 0;
  const pageSize = type === 'student' ? Math.max(totalRows, 1) : filters.pageSize;
  const totalPages = Math.ceil(totalRows / pageSize);
  const page = Math.min(filters.page, Math.max(totalPages, 1));
  const report = { type, title: TITLES[type], filters, meta, metrics: metrics(type, summary, meta, filters.mode),
    columns: type === 'consolidated' ? [] : columns(type, filters.mode), pagination: { page, pageSize, totalRows, totalPages }, generatedAt: new Date().toISOString() };
  if (type === 'consolidated') {
    report.subjects = await repository.sessionSubjects(filters);
    report.fixedColumns = [['usn', 'USN'], ['student_name', 'Name'], ['attempt_no', 'Attempt'], ['exam_type', 'Exam Type']].map(([key, label]) => ({ key, label }));
    report.trailingColumns = [['total_marks', 'TOTAL'], ['percentage', '%'], ['sgpa', 'SGPA']].map(([key, label]) => ({ key, label }));
    report.columns = [...report.fixedColumns, ...report.subjects.flatMap(subject => ['EX', 'IA', 'T'].map(component => ({ key: subjectKey(subject.subject_id, component), label: `${subject.subject_code} ${component}` }))), ...report.trailingColumns];
    report.metrics.splice(2, 0, ['Subjects', report.subjects.length]);
  }
  report.context = contextLines(report);
  return report;
}

async function getReport(type, query) {
  const report = await prepare(type, query);
  if (type === 'student' || type === 'result-analysis') return report;
  if (type === 'toppers') {
    const { page, pageSize } = report.pagination;
    report.rows = toppersRanking.rank(report.allRows, { type: report.filters.ranking_type, pageSize, offset: (page - 1) * pageSize });
    return report;
  }
  const { page, pageSize } = report.pagination;
  if (type === 'student-progress') {
    report.rows = await progressRows(report, pageSize, (page - 1) * pageSize);
    return report;
  }
  report.rows = await repository.rows(type, report.filters, pageSize, (page - 1) * pageSize);
  if (report.filters.mode === 'effective' && ['class', 'consolidated'].includes(type)) report.rows = await enrichEffectiveResultRows(report);
  if (type === 'subject') report.rows = report.rows.map(row => presentSubjectOutcome(row, report.filters.mode));
  if (type === 'consolidated') report.rows = await pivotConsolidated(report, report.rows);
  return report;
}

async function* fullRows(report) {
  if (report.type === 'toppers') { yield* report.allRows; return; }
  if (report.type === 'student' || report.type === 'result-analysis') { yield* report.rows; return; }
  // Full exports are fetched in chunks without the preview's page-size cap.
  for (let offset = 0; ; offset += 1000) {
    let rows = report.type === 'student-progress' ? await progressRows(report, 1000, offset) : await repository.rows(report.type, report.filters, 1000, offset);
    if (report.filters.mode === 'effective' && ['class', 'consolidated'].includes(report.type)) rows = await enrichEffectiveResultRows({ ...report, rows });
    if (report.type === 'subject') rows = rows.map(row => presentSubjectOutcome(row, report.filters.mode));
    if (report.type === 'consolidated') rows = await pivotConsolidated(report, rows);
    for (const row of rows) yield row;
    if (rows.length < 1000) break;
  }
}

async function enrichEffectiveResultRows(report) {
  const ids = [...new Set(report.rows.map(row => row.result_id).filter(Boolean))];
  if (!ids.length) return report.rows;
  const studentIds = [...new Set(report.rows.map(row => row.student_id).filter(Boolean))];
  const data = await academicOutcomes.load(report.filters.batch_id, studentIds, 'effective');
  const outcomes = new Map(ids.map(id => [String(id), academicOutcomes.resultOutcome(data, id)]));
  return report.rows.map(row => {
    const outcome = outcomes.get(String(row.result_id));
    return outcome ? { ...row, ...outcome } : row;
  });
}

function resultOrder(a, b) {
  return String(a.semester).localeCompare(String(b.semester), 'en', { numeric: true })
    || (academicPolicy.period(a) ?? Infinity) - (academicPolicy.period(b) ?? Infinity) || Number(a.exam_session_id) - Number(b.exam_session_id)
    || Number(a.attempt_no) - Number(b.attempt_no) || Number(a.result_id) - Number(b.result_id);
}
const PROGRESS_FIELDS = [['marks', 'Marks Obt.'], ['sgpa', 'SGPA'], ['cgpa', 'CGPA'], ['first_attempt', 'First Attempt'], ['supplementary_pass', 'Pass in Backlog']];
function progressKey(term, field) { return `semester_${term}_${field}`; }
function progressYearKey(year, field) { return `year_${year}_${field}`; }

async function prepareProgress(filters) {
  const batch = await requireBatch(filters.batch_id);
  const semesters = await repository.progressSemesters(filters);
  semesters.sort((a, b) => String(a.semester).localeCompare(String(b.semester), 'en', { numeric: true }));
  const roster = await academicOutcomes.load(filters.batch_id, [], filters.mode);
  const academicYears = academicPolicy.academicYearGroups([...semesters.map(term => term.semester), ...roster.courses.filter(course => course.status === 'active').map(course => course.semester)]);
  const summary = await repository.progressStudentCount(filters);
  const totalRows = Number(summary.total_rows);
  const totalPages = Math.ceil(totalRows / filters.pageSize);
  const report = { type: 'student-progress', title: TITLES['student-progress'], filters, meta: { batch }, semesters, academicYears,
    fixedColumns: [['usn', 'USN'], ['student_name', 'Name'], ['category', 'Category']].map(([key, label]) => ({ key, label })),
    semesterColumns: PROGRESS_FIELDS.map(([key, label]) => ({ key, label })), trailingColumns: [{ key: 'latest_cgpa', label: 'Cumulative CGPA' }],
    formalTitle: `Results of Students Admitted during the Year ${batch.start_year}`,
    notes: [filters.mode === 'effective'
      ? 'Effective Result reflects approved revaluations and cleared backlog attempts in marks, SGPA, CGPA, and completion flags.'
      : 'Original Result displays the original Attempt 1 marks and stored GPA values.',
      'Backlog clearance uses course-level examination history across sittings. A dash indicates unavailable or incomplete academic evidence.',
      'Year completion requires both semesters (1-2, 3-4, etc.). Missing or unverified semesters remain unavailable; backlog completion requires verified later retake clearance.'],
    metrics: [['Students', totalRows], ['Semesters Available', semesters.length]],
    pagination: { page: Math.min(filters.page, Math.max(totalPages, 1)), pageSize: filters.pageSize, totalRows, totalPages }, generatedAt: new Date().toISOString() };
  report.completionGroups = [['with_backlog', 'With Back Log'], ['without_backlog', 'Without Back Log']].map(([field, label]) => ({
    label, columns: academicYears.map(year => ({ key: progressYearKey(year.year, field), label: year.label,
      exportLabel: `Successfully Completed ${label} - ${year.label}` }))
  })).filter(group => group.columns.length);
  report.completionColumns = report.completionGroups.flatMap(group => group.columns.map(column => ({ ...column, label: column.exportLabel })));
  report.columns = [...report.fixedColumns, ...semesters.flatMap((term, group) => PROGRESS_FIELDS.map(([field, label]) => ({ key: progressKey(term.semester, field), label: `Semester ${term.semester} ${label}`, group }))), ...report.trailingColumns, ...report.completionColumns];
  report.context = contextLines(report);
  return report;
}

async function progressRows(report, limit, offset) {
  const students = await repository.progressStudents(report.filters, limit, offset);
  const ids = students.map(student => student.student_id);
  const data = await academicOutcomes.load(report.filters.batch_id, ids, report.filters.mode);
  // Repository loads explicitly tag their overlay dataset. Keeping this guard
  // also makes legacy test/adaptor fixtures behave as original snapshots.
  const effective = report.filters.mode === 'effective';
  const effectiveData = effective && data.mode === undefined ? { ...data, mode: 'effective' } : data;
  const attempt1Results = data.results.filter(result => result.exam_type === 'REGULAR' && Number(result.attempt_no) === 1);
  const attempt1Ids = new Set(attempt1Results.map(result => String(result.result_id)));
  const attempt1Original = {
    ...data,
    mode: 'original',
    results: attempt1Results,
    subjects: data.subjects
      .filter(subject => attempt1Ids.has(String(subject.result_id)))
      .map(subject => ({ ...subject, outcome_status: subject.result_status, outcome_marks: subject.marks, outcome_grade: subject.grade }))
  };
  const viewData = effective ? effectiveData : attempt1Original;
  function verifiedCgpa(result) {
    if (result.cgpa == null || !Number(result.cgpa_is_cumulative) || !['CALCULATED','SOURCE_DOCUMENT'].includes(result.cgpa_source)) return null;
    if (result.cgpa_source === 'SOURCE_DOCUMENT') return result.cgpa;
    const value = academicOutcomes.cumulative(attempt1Original, result.student_id, result.semester, academicPolicy.period(result));
    return value !== null && value === Number(result.cgpa) ? result.cgpa : null;
  }
  return students.map(student => {
    const history = viewData.results.filter(result => String(result.student_id) === String(student.student_id)).sort(resultOrder);
    const row = { ...student, semesters: {}, academic_years: {}, latest_cgpa: null };
    for (const term of report.semesters) {
      const outcome = academicOutcomes.semesterOutcome(viewData, student.student_id, term.semester);
      const displayed = outcome.firstAttempt !== '-' ? outcome.firstRegularResult : null;
      const values = { marks: null, sgpa: null, cgpa: null, first_attempt: '-', supplementary_pass: '-', displayed_result: displayed || null };
      if (effective) {
        const accepted = outcome.courses.map(course => course.acceptedAttempt);
        if (accepted.length === outcome.courses.length && accepted.every(subject => subject && subject.outcome_marks !== null && subject.outcome_marks !== undefined
          && subject.outcome_grade_point !== null && subject.outcome_grade_point !== undefined && subject.credits_snapshot !== null && subject.credits_snapshot !== undefined)) {
          values.marks = accepted.reduce((sum, subject) => sum + Number(subject.outcome_marks), 0);
          const credits = accepted.reduce((sum, subject) => sum + Number(subject.credits_snapshot), 0);
          values.sgpa = credits > 0 ? Number((accepted.reduce((sum, subject) => sum + Number(subject.outcome_grade_point) * Number(subject.credits_snapshot), 0) / credits).toFixed(2)) : null;
        }
        values.cgpa = academicOutcomes.cumulative(data, student.student_id, term.semester);
      } else if (displayed) {
        const sitting = viewData.subjects.filter(subject => String(subject.result_id) === String(displayed.result_id));
        values.marks = sitting.every(subject => subject.outcome_marks !== null) ? sitting.reduce((sum, subject) => sum + Number(subject.outcome_marks), 0) : null;
        values.sgpa = displayed.sgpa_source === 'UNKNOWN' ? null : displayed.sgpa;
        values.cgpa = verifiedCgpa(displayed);
      }
      values.first_attempt = outcome.firstAttempt; values.supplementary_pass = outcome.supplementaryPass;
      values.cleared = outcome.cleared; values.with_backlog = outcome.withBacklog; values.without_backlog = outcome.withoutBacklog;
      row.semesters[term.semester] = values;
      for (const [field] of PROGRESS_FIELDS) row[progressKey(term.semester, field)] = values[field];
    }
    for (const year of report.academicYears) {
      const outcome = academicOutcomes.academicYearOutcome(viewData, student.student_id, year.semesters);
      row.academic_years[year.year] = outcome;
      row[progressYearKey(year.year, 'with_backlog')] = outcome.withBacklog;
      row[progressYearKey(year.year, 'without_backlog')] = outcome.withoutBacklog;
    }
    const throughSemester = Math.max(0, ...history.map(result => Number(result.semester)).filter(Number.isInteger));
    row.latest_cgpa = academicOutcomes.cumulative(viewData, student.student_id, throughSemester);
    if (row.latest_cgpa !== null) row.latest_cgpa_source = { basis: effective ? 'effective_course_history' : 'original_attempt1_history', through_semester: throughSemester };
    return row;
  });
}

function passPercentage(passed, appeared) { return appeared ? Math.round(passed / appeared * 10000) / 100 : 0; }

async function resultAnalysisReport(filters) {
  const meta = await context('result-analysis', filters);
  const source = await repository.subjectAnalysis(filters);
  const staff = await repository.subjectStaff(filters);
  const summary = await repository.summary('class', filters);
  const staffBySubject = new Map();
  for (const person of staff) {
    const id = String(person.subject_id);
    if (!staffBySubject.has(id)) staffBySubject.set(id, []);
    staffBySubject.get(id).push(person.faculty_name);
  }
  const rows = source.map(subject => {
    const regular = { appeared: Number(subject.regular_appeared), passed: Number(subject.regular_passed) };
    const repeaters = { appeared: Number(subject.repeaters_appeared), passed: Number(subject.repeaters_passed) };
    const total = { appeared: regular.appeared + repeaters.appeared, passed: regular.passed + repeaters.passed };
    const facultyNames = staffBySubject.get(String(subject.subject_id)) || [];
    const row = { subject_id: subject.subject_id, subject_code: subject.subject_code, subject_name: subject.subject_name, facultyNames, staff: facultyNames.join(' / ') || '-' };
    for (const [group, values] of Object.entries({ regular, repeaters, total })) {
      values.passPercentage = passPercentage(values.passed, values.appeared);
      row[group] = values;
      row[`${group}_appeared`] = values.appeared;
      row[`${group}_passed`] = values.passed;
      row[`${group}_pass_percentage`] = values.passPercentage;
    }
    return row;
  });
  const overall = { appeared: Number(summary.total_rows) || 0, passed: Number(summary.passed) || 0,
    failed: Number(summary.failed) || 0, unavailable: Number(summary.unavailable) || 0 };
  overall.passPercentage = passPercentage(overall.passed, overall.appeared);
  const groups = ['regular', 'repeaters', 'total'].flatMap(group => [['appeared', 'APP'], ['passed', 'PASS'], ['pass_percentage', '% PASS']].map(([key, label]) => ({ key: `${group}_${key}`, label: `${group === 'repeaters' ? 'Backlog' : group === 'regular' ? 'Regular' : 'Total'} ${label}` })));
  const report = { type: 'result-analysis', title: TITLES['result-analysis'], filters, meta, rows, subjects: rows, overall,
    formalHeader: { title: `RESULTS ANALYSIS CHART OF ${meta.session.semester} SEM MCA`, examination: `${academicPolicy.formatExamPeriod(meta.session)} EXAMINATION` },
    columns: [{ key: 'subject_code', label: 'Subject Code' }, { key: 'subject_name', label: 'Name of the Subject' }, ...groups, { key: 'staff', label: 'Name of the Staff' }],
    chart: { labels: rows.map(row => row.subject_code), values: rows.map(row => row.total.passPercentage) },
    metrics: [['TOTAL APP', overall.appeared], ['TOTAL FAIL', overall.failed], ['TOTAL PASS', overall.passed], ['%', overall.passPercentage.toFixed(2)], ...(overall.unavailable ? [['RESULT UNAVAILABLE', overall.unavailable]] : [])],
    pagination: { page: 1, pageSize: Math.max(rows.length, 1), totalRows: rows.length, totalPages: rows.length ? 1 : 0 }, generatedAt: new Date().toISOString() };
  report.context = contextLines(report);
  return report;
}

function subjectKey(id, component) { return `subject_${id}_${component}`; }

async function pivotConsolidated(report, rows) {
  const cells = await repository.consolidatedSubjects(report.filters, rows.map(row => row.result_id));
  const byResult = new Map(rows.map(row => [String(row.result_id), { ...row, subject_marks: {}, subject_outcomes: {}, consolidated_display: {},
    ...Object.fromEntries(report.subjects.flatMap(subject => ['EX', 'IA', 'T'].map(component => [subjectKey(subject.subject_id, component), null]))) }]));
  for (const cell of cells) {
    const row = byResult.get(String(cell.result_id));
    const outcome = presentSubjectOutcome(cell, report.filters.mode);
    row.subject_outcomes[cell.subject_id] = outcome;
    row.subject_marks[cell.subject_id] = { external: outcome.external_marks, internal: outcome.internal_marks,
      total: outcome.marks, effective: outcome.wasRevaluated };
    for (const [component, value] of [['EX', outcome.external_marks], ['IA', outcome.internal_marks], ['T', outcome.marks]]) row[subjectKey(cell.subject_id, component)] = value;
    // Highlight improved effective marks in the consolidated sheet without changing
    // the displayed numeric values or adding textual annotations.
    const improved = report.filters.mode === 'effective' && outcome.wasRevaluated && (
      (outcome.effectiveInternal !== null && outcome.originalInternal !== null && outcome.effectiveInternal > outcome.originalInternal) ||
      (outcome.effectiveExternal !== null && outcome.originalExternal !== null && outcome.effectiveExternal > outcome.originalExternal) ||
      (outcome.effectiveTotal !== null && outcome.originalTotal !== null && outcome.effectiveTotal > outcome.originalTotal));
    if (improved) {
      for (const [component, value] of [['EX', outcome.external_marks], ['IA', outcome.internal_marks], ['T', outcome.marks]]) {
        row.consolidated_display[subjectKey(cell.subject_id, component)] = value;
      }
    }
  }
  return rows.map(row => byResult.get(String(row.result_id)));
}

function display(key, value) {
  if (gpaFormat.isKey(key)) return gpaFormat.format(value, '-');
  if (value === null || value === undefined || value === '') return '-';
  if (key.endsWith('_pass_percentage')) return `${Math.round(Number(value))}%`;
  if (key === '%') return `${value}%`;
  if (key === 'percentage') return Number(value).toFixed(2);
  if (key === 'is_effective' || key === 'revaluated') return Number(value) ? 'Yes' : 'No';
  if (key.endsWith('status')) return String(value).toUpperCase();
  if (key === 'reviewed_at') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '-' : date.toISOString();
  }
  return String(value);
}

function resultAnalysisChartImage(report) {
  if (report?.type !== 'result-analysis' || !report.chart?.labels?.length) return null;
  const { createCanvas } = require('@napi-rs/canvas');
  const labels = report.chart.labels.map(label => String(label ?? ''));
  const values = report.chart.values.map(value => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.min(100, number)) : 0;
  });
  const width = Math.max(1400, Math.min(2400, labels.length * 70 + 180));
  const height = 620;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const left = 90, right = 35, top = 70, bottom = 155;
  const plotWidth = width - left - right, plotHeight = height - top - bottom;
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#20242a'; ctx.font = 'bold 26px Arial'; ctx.fillText('Total Pass Percentage by Subject', left, 38);
  ctx.strokeStyle = '#d9dee7'; ctx.lineWidth = 1; ctx.fillStyle = '#596273'; ctx.font = '16px Arial';
  for (let tick = 0; tick <= 100; tick += 20) {
    const y = top + plotHeight - (tick / 100) * plotHeight;
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(width - right, y); ctx.stroke();
    ctx.textAlign = 'right'; ctx.fillText(`${tick}%`, left - 12, y + 5);
  }
  ctx.strokeStyle = '#7b8794';
  ctx.beginPath(); ctx.moveTo(left, top); ctx.lineTo(left, top + plotHeight); ctx.lineTo(width - right, top + plotHeight); ctx.stroke();
  const slot = plotWidth / values.length, barWidth = Math.max(8, Math.min(70, slot * .62));
  values.forEach((value, index) => {
    const x = left + slot * index + (slot - barWidth) / 2;
    const barHeight = (value / 100) * plotHeight, y = top + plotHeight - barHeight;
    ctx.fillStyle = '#249c83'; ctx.fillRect(x, y, barWidth, barHeight);
    ctx.fillStyle = '#20242a'; ctx.font = 'bold 14px Arial'; ctx.textAlign = 'center';
    ctx.fillText(`${value.toFixed(2)}%`, x + barWidth / 2, Math.max(top + 16, y - 8));
    ctx.save(); ctx.translate(x + barWidth / 2, top + plotHeight + 20); ctx.rotate(-Math.PI / 4);
    ctx.font = '14px Arial'; ctx.fillText(labels[index], 0, 0); ctx.restore();
  });
  ctx.fillStyle = '#596273'; ctx.font = '14px Arial'; ctx.textAlign = 'left'; ctx.fillText('Pass Percentage', 12, top - 18);
  return canvas.toBuffer('image/png');
}

function csvCell(value) {
  let text = String(value ?? '');
  // Spreadsheet formula protection applies to untrusted text, including names.
  if (text !== '-' && /^[\s\uFEFF]*[=+@-]/.test(text) && !/^-\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function filename(report) {
  const component = report.meta.student?.usn || report.meta.subject?.subject_code || report.meta.batch.batch_name;
  const prefix = report.type === 'revaluation' ? 'revaluation-report' : report.type === 'result-analysis' ? 'result-analysis-report' : `${report.type}-result`;
  const suffix = report.type === 'revaluation' ? '' : `_${report.filters.mode}`;
  const session = report.meta.session;
  const scope = session ? `${session.semester}_${academicPolicy.periodKey(session)}` : `${report.filters.semester || 'all-semesters'}_all-sessions`;
  const safe = `${prefix}_${component}_${scope}${suffix}`
    .replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 180);
  return `${safe}.csv`;
}

function contextLines(report) {
  const { batch, session, student, subject, result } = report.meta;
  if (report.type === 'student-progress') return [['Programme', 'MCA'], ['Batch', batch.batch_name], ['Admission Year', batch.start_year], ['Result View', `${report.filters.mode === 'effective' ? 'Effective' : 'Original'} Result`], ['Generated At', report.generatedAt]];
  const covered = report.type === 'toppers' && report.filters.ranking_type === 'overall'
    ? [...new Set((report.allRows || []).map(row => row.semester).filter(value => value !== null && value !== undefined))].sort((a, b) => String(a).localeCompare(String(b), 'en', { numeric: true })).join(', ')
    : undefined;
  const lines = [['Programme', 'MCA'], ['Batch', batch.batch_name], ...(report.type === 'toppers' ? [['Ranking Type', report.filters.ranking_type === 'overall' ? 'Overall Toppers' : 'Semester Toppers']] : []), ['Semester', covered || session?.semester || report.filters.semester || 'All Recorded Semesters'], ['Exam Session', session ? academicPolicy.formatExamPeriod(session) : 'All Exam Sessions']];
  if (student) lines.push(['USN', student.usn], ['Student Name', student.student_name]);
  if (student && result) lines.push(['Attempt', `${result.attempt_no} - ${result.exam_type}`]);
  if (subject) lines.push(['Subject', `${subject.subject_code} - ${subject.subject_name}`], ['Credits', subject.credits], ['Max Marks', subject.max_marks]);
  if (report.type !== 'revaluation') lines.push(['Result View', `${report.filters.mode === 'effective' ? 'Effective' : 'Original'} Result`]);
  if (report.type === 'toppers') lines.push(['Ranking Basis', report.filters.ranking_type === 'overall' ? 'Latest saved CGPA across all recorded semesters' : 'Stored semester SGPA, descending'], ['Eligibility', 'Stored passing result, non-NULL GPA, no failed original subject rows'], ['Tie Rule', 'Students with equal GPA share the same rank'], ['Tie Display Order', 'USN']);
  if (['student','class','toppers','consolidated'].includes(report.type)) lines.push(['GPA Basis', reportWording.gpa]);
  if (report.type === 'consolidated' && report.filters.mode === 'effective') lines.push(['Marks Basis', reportWording.marks]);
  if (report.type === 'result-analysis') lines.push(['Participation Basis', 'Exact Result attempts; REGULAR vs BACKLOG (including historical SUPPLEMENTARY / REPEAT)']);
  if (report.filters.exam_type) lines.push(['Exam Type', report.filters.exam_type]);
  if (report.filters.result_status) lines.push(['Result Status', report.filters.result_status.toUpperCase()]);
  if (report.filters.revaluation_status) lines.push(['Revaluation Status', report.filters.revaluation_status.toUpperCase()]);
  lines.push(['Generated At', report.generatedAt]);
  for (const detail of reportWording.details({ ...report, context: lines })) lines.push(['Calculation details', detail]);
  return lines;
}

function exportColumns(report) {
  if (report.type !== 'student') return report.columns;
  return [['semester', 'Semester'], ['exam_period', 'Examination Period'], ['attempt_no', 'Attempt No.'], ['exam_type', 'Exam Type']]
    .map(([key, label]) => ({ key, label })).concat(report.columns.filter(column => column.key !== 'revaluated'), [{ key: 'result_view', label: 'Result View' }]);
}

function csvValue(key, value) {
  if (key.startsWith('semester_') && (value === null || value === undefined)) return '';
  if (key.endsWith('_pass_percentage')) return value === null || value === undefined ? '' : Number(value).toFixed(2);
  if (/^subject_\d+_(EX|IA|T)$/.test(key) && (value === null || value === undefined)) return '';
  if (['internal_marks', 'external_marks'].includes(key) && (value === null || value === undefined)) return '';
  return display(key, value);
}

function csvReportCell(key, value) {
  if (gpaFormat.isKey(key)) {
    const formatted = gpaFormat.format(value, '-');
    return formatted === '-' ? '-' : `"=""${formatted}"""`;
  }
  if (key.endsWith('_pass_percentage')) {
    if (value === null || value === undefined || value === '') return '';
    const number = Number(value);
    return Number.isFinite(number) ? csvCell(`${number.toFixed(2)}%`) : '';
  }
  if ((key === 'percentage' || key.endsWith('_pass_percentage')) && /^\d+(\.\d+)?$/.test(String(value))) {
    const number = Number(value);
    if (Number.isFinite(number) && number < 1e21) {
      // Excel discards CSV number formatting; a numeric-only constant keeps two decimals.
      return `"=""${number.toFixed(2)}"""`;
    }
  }
  if (key === 'percentage' && value !== null && value !== undefined && value !== '') return csvCell(value);
  return csvCell(csvValue(key, value));
}

function* studentCsvLines(report) {
  const columns = exportColumns(report);
  const view = report.filters.mode === 'effective' ? 'Effective Result' : 'Original Result';
  yield [report.title.toUpperCase()];
  for (const cells of report.brandingMetadata || []) yield cells;
  yield ['Program', 'MCA'];
  yield ['Batch', report.meta.batch.batch_name];
  yield ['USN', report.meta.student.usn];
  yield ['Student Name', report.meta.student.student_name];
  yield ['Result View', view];
  for (const detail of reportWording.details(report)) yield ['Calculation details', detail];
  if (report.filters.mode === 'effective' && report.rows.some(row => Number(row.revaluated))) {
    yield ['Marks Basis', 'Same-attempt approved revaluation; revised components use original fallbacks when consistent with the authoritative total. Backlog attempts remain separate.'];
  }
  for (const term of report.semesters) {
    yield [];
    yield [`SEMESTER ${term.semester}`];
    for (const sitting of term.sessions) {
      for (const attempt of sitting.attempts) {
        yield [];
        yield ['Examination Period', academicPolicy.formatExamPeriod(sitting.session)];
        yield ['Attempt', attempt.result.attempt_no];
        yield ['Exam Type', attempt.result.exam_type];
        yield [];
        yield ['Sl. No.', ...columns.map(column => column.label)];
        for (let index = 0; index < attempt.subjects.length; index++) {
          const row = attempt.subjects[index];
          yield [index + 1, ...columns.map(column => csvValue(column.key, row[column.key]))];
        }
        if (!attempt.subjects.length) yield ['No subject results are stored for this attempt.'];
      }
    }
  }
  if (!report.semesters.length) { yield []; yield ['No persisted results match the selected student and filters.']; }
}

module.exports = { TITLES, TYPES, normalize, getOptions, getReport, prepare, fullRows, display, csvCell, filename, contextLines, exportColumns, csvValue, csvReportCell, studentCsvLines, resultAnalysisChartImage };
