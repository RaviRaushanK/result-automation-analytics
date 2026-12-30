/** Student rows retain stored parent GPA and status; subject outcomes are mode-aware. */
(function () {
  'use strict';
  window.AnalyticsPage({
    page: 'students', columns: 11, searchField: 'usn',
    render: function (result, ui) {
      var rows = result.data || [];
      var effective = result.filters && result.filters.mode === 'effective';
      var sgpaHeading = typeof document !== 'undefined' ? document.getElementById('students-sgpa-heading') : null;
      var cgpaHeading = typeof document !== 'undefined' ? document.getElementById('students-cgpa-heading') : null;
      if (sgpaHeading) sgpaHeading.textContent = effective ? 'Effective SGPA' : 'Stored SGPA';
      if (cgpaHeading) cgpaHeading.textContent = effective ? 'Effective CGPA' : 'Stored CGPA';
      rows.forEach(function (r) {
        ui.row([r.usn, r.studentName, r.semester, r.attemptNo, r.examType,
          ui.number(r.subjectsAttempted, 0), ui.number(r.passed, 0), ui.number(r.failed, 0),
          GpaFormat.format(r.sgpa), GpaFormat.format(r.cgpa), ui.statusBadge(r.parentStatus)]);
      });
      return rows.length;
    }
  });
})();

