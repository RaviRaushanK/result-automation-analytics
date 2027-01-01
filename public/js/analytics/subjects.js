/**
 * SRAAS - Analytics Subjects (Phase 5)
 * Connects the Subjects EJS shell to /analytics/api/subjects.
 */
(function () {
  'use strict';

  const form = document.getElementById('analytics-filter-form');
  const modeBadge = document.getElementById('analytics-mode-badge');
  const modeLabel = document.getElementById('analytics-mode-label');
  const semSel = document.getElementById('filter-semester');
  const batchSel = document.getElementById('filter-batch');
  const sessionSel = document.getElementById('filter-session');
  const subjectSel = document.getElementById('filter-subject');
  const attemptSel = document.getElementById('filter-attempt');
  const modeSel = document.getElementById('filter-mode');
  const examTypeSel = document.getElementById('filter-exam-type');
  var initialQuery = new URLSearchParams(location.search);
  if (['original', 'effective'].includes(initialQuery.get('mode'))) modeSel.value = initialQuery.get('mode');
  if (['latest', 'all'].includes(initialQuery.get('attempt'))) attemptSel.value = initialQuery.get('attempt');
  if (examTypeSel && ['REGULAR', 'BACKLOG'].includes(initialQuery.get('exam_type'))) examTypeSel.value = initialQuery.get('exam_type');
  const emptyState = document.getElementById('analytics-empty-state');
  const tBodyS = document.getElementById('subjects-table-body');
  const chartElS = document.getElementById('subjects-grade-chart');
  let gradeChartS = null;



  /* ---- subject table row ---- */
  function renderSubjectRow(r) {
    var t = document.createElement('tr');
    t.innerHTML = '<td>' + esc(r.subjectCode) + '</td><td>' + esc(r.subjectName) + '</td>' +
      '<td>' + (r.attempted != null ? fmtInt(r.attempted) : '\u2014') + '</td>' +
      '<td>' + (r.passed != null ? fmtInt(r.passed) : '\u2014') + '</td>' +
      '<td>' + (r.failed != null ? fmtInt(r.failed) : '\u2014') + '</td>' +
      '<td>' + (r.passPercentage != null ? fmt(r.passPercentage, 1) + '%' : '\u2014') + '</td>' +
      '<td>' + (r.avgMarks != null ? fmt(r.avgMarks, 2) : '\u2014') + '</td>' +
      '<td>' + (r.maxMarks != null ? fmt(r.maxMarks, 2) : '\u2014') + '</td>';
    return t;
  }

  /* ---- load subjects ---- */
  function loadSubjects() {
    showSkeleton(true); showEmpty(false);
    var params = readFilters();
    fetchJSON('/analytics/api/subjects' + qs(params)).then(function (j) {
      if (j.success === false) throw new Error(j.message || 'API error');
      updateModeBadge(j.mode || 'original');
      var data = j.data || [];
      if (!tBodyS) return;
      tBodyS.innerHTML = '';
      if (!data.length) {
        var tr = document.createElement('tr');
        tr.className = 'analytics-table-empty-row';
        var td = document.createElement('td');
        td.setAttribute('colspan', '8'); td.className = 'analytics-table-empty';
        td.textContent = 'No subject data found for the selected filters.';
        tr.appendChild(td); tBodyS.appendChild(tr);
        showEmpty(true);
        renderSubjectCharts([]);
        refreshTable();
        return;
      }
      data.forEach(function (r) { tBodyS.appendChild(renderSubjectRow(r)); });
      showEmpty(false);
      renderSubjectCharts(data);
      refreshTable();
      loadSubjectsGradeDist(params);
    }).catch(function (e) {
      console.error('Subjects error:', e);
      if (tBodyS) {
        tBodyS.innerHTML = '';
        var tr = document.createElement('tr');
        tr.className = 'analytics-table-empty-row';
        var td = document.createElement('td');
        td.setAttribute('colspan', '8'); td.className = 'analytics-table-empty';
        td.textContent = 'Unable to load analytics data. Please try again.';
        tr.appendChild(td); tBodyS.appendChild(tr);
      }
      showEmpty(true);
      renderSubjectCharts([]);
      refreshTable();
    });
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(value, decimals) {
    return value == null || value === '' || !Number.isFinite(Number(value)) ? '—' : Number(value).toFixed(decimals);
  }
  function fmtInt(value) { return fmt(value, 0); }
  function showEmpty(show) { if (emptyState) emptyState.classList.toggle('d-none', !show); }
  function showSkeleton(show) {
    if (!show) return;
    tBodyS.innerHTML = '<tr><td colspan="8">Loading…</td></tr>';
    if (window.AnalyticsCharts) {
      window.AnalyticsCharts.destroy('subjects-grade-chart');
      window.AnalyticsCharts.destroy('subjects-pass-chart');
      window.AnalyticsCharts.destroy('subjects-marks-chart');
    }
    if (window.AnalyticsTable) window.AnalyticsTable.refresh('subjects-table');
  }
  function updateModeBadge(mode) {
    mode = mode === 'effective' ? 'effective' : 'original';
    modeBadge.classList.remove('is-original', 'is-effective');
    modeBadge.classList.add('is-' + mode);
    modeLabel.textContent = mode === 'effective' ? 'Effective Result' : 'Original Result';
  }
  function readFilters() {
    var params = new URLSearchParams();
    Array.from(form.elements).forEach(function (el) {
      if (el.name && el.value.trim()) {
        if (el === subjectSel && el.value.startsWith('code:')) params.set('subject_code', el.value.slice(5));
        else params.set(el.name, el.value.trim());
      }
    });
    return params;
  }
  function qs(params) { return '?' + params.toString(); }
  async function fetchJSON(url) {
    var response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('Request failed: ' + response.status);
    var json = await response.json();
    if (json.success === false) throw new Error(json.message || 'API error');
    return json;
  }
  async function loadSubjectsGradeDist(params) {
    var api = window.AnalyticsCharts;
    if (!api) return;
    try {
      var json = await fetchJSON('/analytics/api/grade-distribution' + qs(params));
      var rows = json.data || [];
      var gradeLabels = rows.map(function (row) { return api.gradeLabel(row.grade); });
      var gradeColors = ['blue', 'green', 'amber', 'red', 'purple', 'teal', 'orange', 'emerald'];
      api.render('subjects-grade-chart', {
        type: 'bar',
        labels: gradeLabels,
        datasets: [{
          label: 'Subject grades',
          palette: true,
          colors: gradeLabels.map(function (_, index) { return gradeColors[index % gradeColors.length]; }),
          data: rows.map(function (row) { return row.count; })
        }],
        legendItems: gradeLabels.map(function (label, index) {
          return { label: label, color: gradeColors[index % gradeColors.length], index: index };
        }),
        decimals: 0,
        emptyMessage: 'No grade data found for the current filters.',
        scroll: false
      });
    } catch (err) {
      api.render('subjects-grade-chart', {
        type: 'bar',
        labels: [],
        datasets: [],
        emptyMessage: 'Unable to load grade distribution.',
        scroll: false
      });
    }
  }

  /** Pass % and marks charts read only the subject rows already returned. */
  function renderSubjectCharts(rows) {
    var api = window.AnalyticsCharts;
    if (!api) return;
    var list = rows || [];

    var byPass = list.slice().sort(function (a, b) {
      return (Number(b.passPercentage) || 0) - (Number(a.passPercentage) || 0);
    }).slice(0, 10);
    api.render('subjects-pass-chart', {
      type: 'bar',
      horizontal: true,
      labels: byPass.map(function (row) { return row.subjectCode || row.subjectName || ''; }),
      datasets: [{ label: 'Pass %', color: 'green', data: byPass.map(function (row) { return row.passPercentage; }) }],
      interaction: { mode: 'nearest', intersect: true },
      tooltipMode: 'nearest',
      tooltipIntersect: true,
      suffix: '%',
      decimals: 1,
      emptyMessage: 'No subject pass percentages for the current filters.'
    });

    var byAvg = list.slice().sort(function (a, b) {
      return (Number(b.avgMarks) || 0) - (Number(a.avgMarks) || 0);
    }).slice(0, 10);
    api.render('subjects-marks-chart', {
      type: 'bar',
      labels: byAvg.map(function (row) { return row.subjectCode || row.subjectName || ''; }),
      datasets: [
        { label: 'Average marks', color: 'blue', data: byAvg.map(function (row) { return row.avgMarks; }) },
        { label: 'Maximum marks', color: 'purple', data: byAvg.map(function (row) { return row.maxMarks; }) }
      ],
      decimals: 1,
      emptyMessage: 'No subject marks for the current filters.',
      scroll: false
    });
  }

  function refreshTable() {
    if (window.AnalyticsTable) window.AnalyticsTable.refresh('subjects-table');
  }
  var filterRequest = 0;
  async function refreshDepends(changed) {
    var request = ++filterRequest;
    // [scope, element, valueKey, textKey, paramName, autoSelectFirst]
    // Batch never offers "All": the API lists batches newest-first, so the first
    // option (the latest batch) is the default.
    var definitions = [
      ['semesters', semSel, 'semester', 'semester', 'semester', false],
      ['batches', batchSel, 'batchId', 'batchName', 'batch_id', true],
      ['sessions', sessionSel, 'examSessionId', 'examSession', 'exam_session_id', false],
      ['subjects', subjectSel, 'subjectId', 'subjectCode', 'subject_id', false]
    ];
    if (changed && changed !== 'subject_id') subjectSel.value = '';
    if (changed && !['subject_id', 'exam_session_id'].includes(changed)) sessionSel.value = '';
    var params = readFilters();
    ['batch_id', 'semester', 'exam_session_id'].forEach(function (key) { if (initialQuery.has(key)) params.set(key, initialQuery.get(key)); });
    await Promise.all(definitions.map(async function (def) {
      var scoped = new URLSearchParams(params);
      scoped.delete(def[4]);
      if (def[0] !== 'subjects') scoped.delete('subject_id');
      if (!['subjects', 'sessions'].includes(def[0])) scoped.delete('exam_session_id');
      try {
        var json = await fetchJSON('/analytics/api/filter-options/' + def[0] + qs(scoped));
        if (request !== filterRequest) return;
        var previous = initialQuery.get(def[4]) || def[1].value;
        var courseCode = def[0] === 'subjects' ? initialQuery.get('subject_code') : null;
        if (courseCode) { previous = 'code:' + courseCode; initialQuery.delete('subject_code'); }
        initialQuery.delete(def[4]);
        var autoFirst = !!def[5];
        def[1].innerHTML = autoFirst ? '' : '<option value="">All</option>';
        if (def[0] === 'subjects' && previous && previous.startsWith('code:')) {
          var courseOption = document.createElement('option');
          courseOption.value = previous;
          courseOption.textContent = previous.slice(5) + ' (all selected sessions)';
          def[1].appendChild(courseOption);
        }
        (json.data || []).forEach(function (row) {
          var option = document.createElement('option');
          option.value = String(row[def[2]]);
          option.textContent = String(row[def[3]]);
          def[1].appendChild(option);
        });
        var stillListed = Array.prototype.some.call(def[1].options, function (opt) {
          return opt.value === previous;
        });
        if (previous && stillListed) def[1].value = previous;
        else if (autoFirst && def[1].options.length) def[1].value = def[1].options[0].value;
        else def[1].value = '';
      } catch (err) { console.error('Unable to load filter options', err); }
    }));
  }
  form.addEventListener('submit', function (event) { event.preventDefault(); loadSubjects(); });
  form.addEventListener('reset', function () {
    setTimeout(function () { refreshDepends().then(loadSubjects, loadSubjects); }, 0);
  });
  [semSel, batchSel, sessionSel, subjectSel].forEach(function (el) {
    el.addEventListener('change', function () { refreshDepends(el.name); });
  });
  modeSel.addEventListener('change', loadSubjects);

  // Bind the toolbar search + sortable column headers (presentation only).
  if (window.AnalyticsTable) {
    window.AnalyticsTable.enhance('subjects-table', {
      search: 'subjects-search',
      count: 'subjects-count',
      rowLabel: 'subjects'
    });
  }

  refreshDepends().then(loadSubjects, loadSubjects);
})();

