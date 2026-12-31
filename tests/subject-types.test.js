'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const subjectController = require('../controllers/subjectController');
const rules = require('../public/js/mca-pass-rules');

const TYPES = ['theory', 'lab', 'project', 'internship', 'seminar', 'dissertation', 'viva'];
const LABELS = ['Theory', 'Laboratory', 'Project', 'Internship', 'Seminar', 'Dissertation', 'Viva'];

test('the shared canonical subject type list contains exactly the MCA seven', () => {
  assert.deepEqual(Array.from(rules.SUBJECT_TYPES), TYPES);
});

test('Subject creation validation accepts all seven canonical values', () => {
  for (const subject_type of TYPES) {
    const result = subjectController.validateSubject({
      subject_code: `MCA-${subject_type.toUpperCase()}`,
      subject_name: `${subject_type} subject`,
      subject_type,
      credits: 4,
      max_internal: 50,
      max_external: 50,
      max_marks: 100
    });
    assert.deepEqual(result.errors, [], subject_type);
  }
  assert.match(subjectController.validateSubject({
    subject_code: 'MCA999', subject_name: 'Invalid', subject_type: 'LABORATORY',
    credits: 4, max_internal: 50, max_external: 50, max_marks: 100
  }).errors.join(' '), /valid subject type/);
});

test('Subject page renders all seven type values and clean labels in both dropdowns', () => {
  const html = fs.readFileSync(path.join(__dirname, '../views/subjects/index.ejs'), 'utf8');
  for (const [type, label] of TYPES.map((type, index) => [type, LABELS[index]])) {
    assert.match(html, new RegExp(`option value="${type}"`));
    assert.match(html, new RegExp(`option value="${type}">${label}<`));
  }
  assert.equal((html.match(/id="subjectType"/g) || []).length, 1);
  assert.equal((html.match(/id="subjectTypeFilter"/g) || []).length, 1);
});

test('new migration preserves legacy values and only widens the two subject type ENUMs', () => {
  const migration = fs.readFileSync(path.join(__dirname, '../migrations/20270101000000-expand-mca-subject-types.js'), 'utf8');
  assert.match(migration, /changeColumn\('subjects', 'subject_type'/);
  assert.match(migration, /changeColumn\('academic_courses', 'subject_type'/);
  assert.match(migration, /theory.*lab.*project.*internship.*seminar.*dissertation.*viva/s);
  assert.doesNotMatch(migration, /UPDATE\s+(subjects|academic_courses)/i);
});

test('fallback subject-type inference recognizes named MCA subject types', () => {
  const samples = [
    ['MMCL106', 'DBMS LABORATORY', 'lab'],
    ['MCA401', 'Software Project', 'project'],
    ['MCA402', 'Industry Internship', 'internship'],
    ['MCA403', 'Technical Seminar', 'seminar'],
    ['MCA404', 'MCA Dissertation', 'dissertation'],
    ['MCA405', 'Project Viva', 'viva']
  ];
  for (const [code, name, expected] of samples) assert.equal(rules.subjectTypeFromIdentity(code, name), expected);
  assert.equal(rules.subjectTypeFromIdentity('MCA101', 'Database Management'), 'theory');
});
