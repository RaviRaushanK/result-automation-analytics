'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const repository = require('../repositories/reportsRepository');
const outcomes = require('../services/academicOutcomeService');
const reports = require('../services/reportsService');
const policy = require('../services/academicPolicy');
const wording = require('../public/js/reports/wording');

function effectiveFixture() {
  const courses = [1, 2, 3, 4].map((id, index) => ({
    course_id: id, batch_id: 1, semester: index < 2 ? '1' : '2', subject_code: `MMC${id}`,
    credits: 4, status: 'active', is_required: true, roster_verified: true
  }));
  const regular1 = { result_id: 1, student_id: 1, exam_session_id: 1, semester: '1', exam_session: 'Dec', exam_year: 2025, attempt_no: 1, exam_type: 'REGULAR' };
  const backlog1 = { result_id: 2, student_id: 1, exam_session_id: 2, semester: '1', exam_session: 'Jun', exam_year: 2026, attempt_no: 2, exam_type: 'BACKLOG' };
  const regular2 = { result_id: 3, student_id: 1, exam_session_id: 3, semester: '2', exam_session: 'Dec', exam_year: 2026, attempt_no: 1, exam_type: 'REGULAR' };
  const subject = (header, course_id, status, grade, point, marks, effectiveGrade = grade) => ({
    ...header, subject_id: course_id, course_id_snapshot: course_id, credits_snapshot: 4,
    grading_scheme_version: policy.SCHEME, result_status: status, grade, grade_point: point, marks,
    outcome_status: status, outcome_grade: effectiveGrade, outcome_grade_point: policy.POINTS[effectiveGrade], outcome_marks: marks
  });
  return {
    mode: 'effective', courses,
    results: [regular1, backlog1, regular2],
    subjects: [
      subject(regular1, 1, 'fail', 'F', 0, 40, 'F'), subject(regular1, 2, 'pass', 'B', 6, 70),
      subject(backlog1, 1, 'pass', 'A', 8, 90),
      subject(regular2, 3, 'pass', 'A+', 9, 85), subject(regular2, 4, 'pass', 'A', 8, 80)
    ]
  };
}

test('effective result outcomes derive status, SGPA and cumulative CGPA from effective history', () => {
  const data = effectiveFixture();
  const semesterOne = outcomes.resultOutcome(data, 1);
  assert.equal(semesterOne.sgpa, 3);
  assert.equal(semesterOne.cgpa, 7);
  assert.equal(semesterOne.result_status, 'fail');
  const semesterTwo = outcomes.resultOutcome(data, 3);
  assert.equal(semesterTwo.sgpa, 8.5);
  assert.equal(semesterTwo.cgpa, 7.75);
  assert.equal(semesterTwo.result_status, 'pass');
});

test('effective progress uses accepted marks, policy grade points and dynamic cumulative CGPA', async () => {
  const saved = [repository.batch, repository.progressSemesters, repository.progressStudentCount, repository.progressStudents, outcomes.load];
  const data = effectiveFixture();
  repository.batch = async () => ({ batch_id: 1, batch_name: 'Test', start_year: 2025 });
  repository.progressSemesters = async () => [{ semester: '1' }, { semester: '2' }];
  repository.progressStudentCount = async () => ({ total_rows: 1 });
  repository.progressStudents = async () => [{ student_id: 1, usn: 'TEST', student_name: 'Student' }];
  outcomes.load = async () => data;
  try {
    const report = await reports.getReport('student-progress', { batch_id: '1', mode: 'effective' });
    const row = report.rows[0];
    assert.equal(row.semesters['1'].marks, 160);
    assert.equal(row.semesters['1'].sgpa, 7);
    assert.equal(row.semesters['1'].cgpa, 7);
    assert.equal(row.semesters['2'].cgpa, 7.75);
    assert.equal(row.latest_cgpa, 7.75);
    assert.equal(row.semesters['1'].first_attempt, 'F');
    assert.equal(row.semesters['1'].with_backlog, 'Y');
  } finally {
    [repository.batch, repository.progressSemesters, repository.progressStudentCount, repository.progressStudents, outcomes.load] = saved;
  }
});

test('original progress is a pure Attempt 1 REGULAR snapshot', async () => {
  const saved = [repository.batch, repository.progressSemesters, repository.progressStudentCount, repository.progressStudents, outcomes.load];
  const data = effectiveFixture();
  data.mode = 'original';
  Object.assign(data.results.find(result => result.result_id === 1), { sgpa: 3, cgpa: 3, sgpa_source: 'CALCULATED', cgpa_source: 'CALCULATED', cgpa_is_cumulative: 1 });
  Object.assign(data.results.find(result => result.result_id === 3), { sgpa: 8.5, cgpa: 5.75, sgpa_source: 'CALCULATED', cgpa_source: 'CALCULATED', cgpa_is_cumulative: 1 });
  repository.batch = async () => ({ batch_id: 1, batch_name: 'Test', start_year: 2025 });
  repository.progressSemesters = async () => [{ semester: '1' }, { semester: '2' }];
  repository.progressStudentCount = async () => ({ total_rows: 1 });
  repository.progressStudents = async () => [{ student_id: 1, usn: 'TEST', student_name: 'Student' }];
  outcomes.load = async () => data;
  try {
    const report = await reports.getReport('student-progress', { batch_id: '1', mode: 'original' });
    const row = report.rows[0];
    assert.equal(row.semesters['1'].marks, 110);
    assert.equal(row.semesters['1'].first_attempt, 'F');
    assert.equal(row.semesters['1'].supplementary_pass, '-');
    assert.equal(row.semesters['1'].with_backlog, 'N');
    assert.equal(row.semesters['1'].without_backlog, 'N');
    assert.equal(row.semesters['2'].cgpa, 5.75);
    assert.equal(row.latest_cgpa, 5.75);
    assert.equal(row.latest_cgpa_source.basis, 'original_attempt1_history');
  } finally {
    [repository.batch, repository.progressSemesters, repository.progressStudentCount, repository.progressStudents, outcomes.load] = saved;
  }
});

test('effective class and consolidated exports include dynamic GPA while original remains stored', async () => {
  const saved = {
    batch: repository.batch,
    session: repository.session,
    summary: repository.summary,
    rows: repository.rows,
    sessionSubjects: repository.sessionSubjects,
    consolidatedSubjects: repository.consolidatedSubjects,
    resultOutcome: outcomes.resultOutcome
  };
  const baseRow = {
    result_id: 39, student_id: 99, usn: '1MV24MC011', student_name: 'CHAITHRA E',
    attempt_no: 1, exam_type: 'REGULAR', subjects: '6', passed: '5', failed: '1',
    sgpa: '5.78', cgpa: '5.78', result_status: 'fail', total_marks: '405', percentage: '67.50'
  };
  repository.batch = async () => ({ batch_id: 1, batch_name: 'MCA 2024', start_year: 2024 });
  repository.session = async () => ({ exam_session_id: 1, batch_id: 1, semester: '1', exam_session: 'Dec', exam_year: 2024 });
  repository.summary = async () => ({ total_rows: 1, students: 1, passed: 0, failed: 1 });
  repository.rows = async (_type, filters) => [filters.mode === 'effective'
    ? { ...baseRow }
    : { ...baseRow }];
  repository.sessionSubjects = async () => [];
  repository.consolidatedSubjects = async () => [];
  outcomes.resultOutcome = () => ({ sgpa: 7.11, cgpa: 7.11, result_status: 'pass', passed: '6', failed: '0', total_marks: '410' });
  try {
    const original = await reports.getReport('class', { batch_id: '1', semester: '1', exam_session_id: '1', mode: 'original' });
    const effective = await reports.getReport('class', { batch_id: '1', semester: '1', exam_session_id: '1', mode: 'effective' });
    const originalRow = original.rows[0];
    const effectiveRow = effective.rows[0];
    assert.deepEqual(reports.exportColumns(original).filter(column => ['sgpa', 'cgpa'].includes(column.key)).map(column => column.key), ['sgpa', 'cgpa']);
    assert.deepEqual(reports.exportColumns(effective).filter(column => ['sgpa', 'cgpa'].includes(column.key)).map(column => column.key), ['sgpa', 'cgpa']);
    assert.equal(originalRow.sgpa, '5.78');
    assert.equal(originalRow.cgpa, '5.78');
    assert.equal(originalRow.result_status, 'fail');
    assert.equal(effectiveRow.sgpa, 7.11);
    assert.equal(effectiveRow.cgpa, 7.11);
    assert.equal(effectiveRow.result_status, 'pass');

    const consolidated = await reports.getReport('consolidated', { batch_id: '1', semester: '1', exam_session_id: '1', mode: 'effective' });
    assert.equal(consolidated.trailingColumns.find(column => column.key === 'sgpa').label, 'SGPA');
    assert.equal(consolidated.rows[0].sgpa, 7.11);
    assert.equal(consolidated.rows[0].total_marks, '410');
    assert.equal(wording.details({ type: 'class', filters: { mode: 'original' }, context: [] }, true)[0], 'Results: original values for each selected attempt.');
  } finally {
    Object.assign(repository, { batch: saved.batch, session: saved.session, summary: saved.summary, rows: saved.rows,
      sessionSubjects: saved.sessionSubjects, consolidatedSubjects: saved.consolidatedSubjects });
    outcomes.resultOutcome = saved.resultOutcome;
  }
});
