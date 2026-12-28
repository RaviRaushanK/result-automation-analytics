'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { rank } = require('../services/toppersRanking');

function rows(values) {
  return values.map((gpa, index) => ({
    studentId: index + 1, usn: `MCA${String(index + 1).padStart(3, '0')}`,
    studentName: `Student ${index + 1}`, sgpa: gpa, cgpa: gpa,
    semester: 1, resultId: index + 1, examSessionId: 1, attemptNo: 1
  }));
}

test('dense ranking gives a tie at rank 1 and a consecutive middle tie', () => {
  const result = rank(rows([9.33, 9.33, 9.28, 9.11, 9.11, 9.06]), { type: 'semester' });
  assert.deepEqual(result.map(row => row.rank), [1, 1, 2, 3, 3, 4]);
});

test('consecutive ties and no ties never skip dense ranks', () => {
  assert.deepEqual(rank(rows([9.5, 9.4, 9.3]), { type: 'semester' }).map(row => row.rank), [1, 2, 3]);
  assert.deepEqual(rank(rows([9.5, 9.5, 9.4, 9.4, 9.3]), { type: 'semester' }).map(row => row.rank), [1, 1, 2, 2, 3]);
});

test('semester mode uses SGPA and shows each student once', () => {
  const input = [
    { studentId: 1, usn: 'B', sgpa: 8.21, cgpa: 7.1, semester: 1, resultId: 1, examSessionId: 1, attemptNo: 1 },
    { studentId: 1, usn: 'B', sgpa: 9.21, cgpa: 7.2, semester: 1, resultId: 2, examSessionId: 2, attemptNo: 2 },
    { studentId: 2, usn: 'A', sgpa: 8.99, cgpa: 9.9, semester: 1, resultId: 3, examSessionId: 1, attemptNo: 1 }
  ];
  const result = rank(input, { type: 'semester' });
  assert.deepEqual(result.map(row => [row.usn, row.gpa, row.rank]), [['B', 9.21, 1], ['A', 8.99, 2]]);
});

test('overall mode uses the latest saved CGPA per student', () => {
  const input = [
    { studentId: 1, usn: 'A', sgpa: 8, cgpa: 8.1, semester: 1, resultId: 1, examSessionId: 1, attemptNo: 1 },
    { studentId: 1, usn: 'A', sgpa: 8, cgpa: 8.8, semester: 2, resultId: 2, examSessionId: 2, attemptNo: 1 },
    { studentId: 2, usn: 'B', sgpa: 9, cgpa: 8.8, semester: 2, resultId: 3, examSessionId: 2, attemptNo: 1 }
  ];
  const result = rank(input, { type: 'overall' });
  assert.deepEqual(result.map(row => [row.usn, row.gpa, row.rank]), [['A', 8.8, 1], ['B', 8.8, 1]]);
});

test('page-size boundaries include all students in the boundary tie', () => {
  const result = rank(rows([9.9, 9.8, 9.8, 9.8, 9.7]), { type: 'semester', pageSize: 2, offset: 0 });
  assert.equal(result.length, 4);
  assert.deepEqual(result.map(row => row.rank), [1, 2, 2, 2]);
});

test('empty topper input returns empty output', () => {
  assert.deepEqual(rank([], { type: 'overall' }), []);
});
