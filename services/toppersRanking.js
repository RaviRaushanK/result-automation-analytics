'use strict';

// The single ranking policy used by Analytics, Reports, preview, print and
// exports. It deliberately operates on already-eligible, stored result rows.

function numeric(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function gpa2(value) {
  const n = numeric(value);
  return n === null ? null : Math.round((n + Number.EPSILON) * 100) / 100;
}

function semesterNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : -Infinity;
}

function chronology(row) {
  return [semesterNumber(row.semester), Number(row.examYear) || Number(row.exam_year) || -Infinity,
    Number(row.examStartYear) || Number(row.exam_start_year) || -Infinity,
    Number(row.examStartMonth) || Number(row.exam_start_month) || -Infinity,
    Number(row.examSessionId) || Number(row.exam_session_id) || -Infinity,
    Number(row.attemptNo) || Number(row.attempt_no) || -Infinity,
    Number(row.resultId) || Number(row.result_id) || -Infinity];
}

function compareChronology(a, b) {
  const aa = chronology(a), bb = chronology(b);
  for (let i = 0; i < aa.length; i++) if (aa[i] !== bb[i]) return bb[i] - aa[i];
  return String(b.usn || '').localeCompare(String(a.usn || ''));
}

function compareDisplay(a, b) {
  return String(a.usn || '').localeCompare(String(b.usn || ''), 'en', { numeric: true })
    || String(a.studentName || a.student_name || '').localeCompare(String(b.studentName || b.student_name || ''), 'en')
    || compareChronology(a, b);
}

function selectOnePerStudent(rows, type) {
  const byStudent = new Map();
  for (const row of rows || []) {
    const gpa = gpa2(type === 'overall' ? row.cgpa : row.sgpa);
    if (gpa === null) continue;
    const key = String(row.studentId ?? row.student_id);
    const current = byStudent.get(key);
    if (!current || compareChronology(row, current) < 0) byStudent.set(key, { ...row, rankGpa: gpa });
  }
  return [...byStudent.values()];
}

function rank(rows, { type = 'semester', topN, pageSize, offset = 0 } = {}) {
  const selected = selectOnePerStudent(rows, type)
    .sort((a, b) => gpa2(b.rankGpa) - gpa2(a.rankGpa) || compareDisplay(a, b));
  let last = null;
  let currentRank = 0;
  for (const row of selected) {
    if (last === null || row.rankGpa !== last) { currentRank++; last = row.rankGpa; }
    row.rank = currentRank;
    row.gpa = row.rankGpa;
  }
  const maxRank = Number.isInteger(Number(topN)) && Number(topN) > 0 ? Number(topN) : null;
  const ranked = maxRank ? selected.filter(row => row.rank <= maxRank) : selected;
  const start = Math.max(0, Number(offset) || 0);
  const pageLimit = Number.isInteger(Number(pageSize)) && Number(pageSize) > 0 ? Number(pageSize) : null;
  if (!pageLimit) return ranked;
  const startIndex = Math.min(start, ranked.length);
  if (startIndex >= ranked.length) return [];
  const end = Math.min(startIndex + pageLimit, ranked.length);
  const boundaryRank = ranked[end - 1].rank;
  let endWithTies = end;
  while (endWithTies < ranked.length && ranked[endWithTies].rank === boundaryRank) endWithTies++;
  // Never start in the middle of a tie group; advance to the next group so
  // the previous page's tie is not duplicated.
  let actualStart = startIndex;
  while (actualStart < ranked.length && actualStart > 0 && ranked[actualStart - 1].rank === ranked[actualStart].rank) actualStart++;
  return ranked.slice(actualStart, endWithTies);
}

module.exports = { gpa2, rank, selectOnePerStudent };
