/**
 * SRAAS - Analytics Overview (Phase 5)
 * Connects the Overview EJS shell to the Analytics API.
 * Chart.js 4.4.1 loaded via EJS view.
 */
(function () {
  'use strict';
  const gradeLabel = value => value == null || value === 'Unknown' ? 'Grade unavailable' : value;

  // ---------- DOM refs ----------
  const form = document.getElementById('analytics-filter-form');
  const modeBadge = document.getElementById('analytics-mode-badge');
  const modeLabel = document.getElementById('analytics-mode-label');

  const semSel = document.getElementById('filter-semester');
  const batchSel = document.getElementById('filter-batch');
  const sessionSel = document.getElementById('filter-session');
  const attemptSel = document.getElementById('filter-attempt');
  const modeSel = document.getElementById('filter-mode');
  const examTypeSel = document.getElementById('filter-exam-type');
  var initialQuery = new URLSearchParams(location.search);
  if (['original', 'effective'].includes(initialQuery.get('mode'))) modeSel.value = initialQuery.get('mode');
  if (['latest', 'all'].includes(initialQuery.get('attempt'))) attemptSel.value = initialQuery.get('attempt');
  if (examTypeSel && ['REGULAR', 'BACKLOG'].includes(initialQuery.get('exam_type'))) examTypeSel.value = initialQuery.get('exam_type');

  const emptyState = document.getElementById('analytics-empty-state');

  // Summary cards: subject-level
  const cardStudents = document.querySelector('[data-metric="students"] .stat-value');
  const cardResults = document.querySelector('[data-metric="results"] .stat-value');
  const cardSubjAtt = document.querySelector('[data-metric="subjects-attempted"] .stat-value');
  const cardPassed = document.querySelector('[data-metric="passed"] .stat-value');
  const cardFailed = document.querySelector('[data-metric="failed"] .stat-value');
  const cardAvgMarks = document.querySelector('[data-metric="avg-marks"] .stat-value');
  const studentsSubtext = document.getElementById('analytics-students-subtext');
  const subjectsSubtext = document.getElementById('analytics-subjects-subtext');
  const overallSubtext = document.getElementById('analytics-overall-subtext');
  const performanceSubtitle = document.getElementById('performance-summary-subtitle');

  // Summary cards: stored parent-result metrics
  const cardResultPass = document.querySelector('[data-metric="result-pass-count"] .stat-value');
  const cardResultFail = document.querySelector('[data-metric="result-fail-count"] .stat-value');
  const cardAvgSgpa = document.querySelector('[data-metric="avg-sgpa"] .stat-value');
  const cardAvgCgpa = document.querySelector('[data-metric="avg-cgpa"] .stat-value');

  const gradeDistChartEl = document.getElementById('grade-distribution-chart');
  const perfSummaryChartEl = document.getElementById('performance-summary-chart');

  // ---------- Helpers ----------
  function esc(s) {
    if (s == null) return '';
    return String(s).replace(/[&<>\"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function fmt(n, d) {
    if (n == null || n === '' || isNaN(n)) return '—';
    return Number(n).toFixed(d);
  }

  function fmtInt(n) { return fmt(n, 0); }

  function percent(count, total) {
    count = Number(count); total = Number(total);
    return Number.isFinite(count) && Number.isFinite(total) && total > 0 ? (count / total) * 100 : null;
  }

  function fmtPercent(value) {
    return value == null || !Number.isFinite(Number(value)) ? '—' : Number(value).toFixed(2) + '%';
  }

  function getTheme() {
    return document.documentElement.getAttribute('data-theme') || 'light';
  }

  function textColor() {
    return getTheme() === 'dark' ? '#CBD5E1' : '#4B5563';
  }

  function chartColors(n) {
    var dark = getTheme() === 'dark';
    var bg = dark
      ? ['rgba(96,165,250,0.7)', 'rgba(74,222,128,0.7)', 'rgba(251,191,36,0.7)', 'rgba(248,113,113,0.7)',
         'rgba(167,139,250,0.7)', 'rgba(34,211,238,0.7)', 'rgba(251,146,60,0.7)', 'rgba(52,211,153,0.7)']
      : ['rgba(37,99,235,0.7)', 'rgba(22,163,74,0.7)', 'rgba(217,119,6,0.7)', 'rgba(220,38,38,0.7)',
         'rgba(124,58,237,0.7)', 'rgba(8,145,178,0.7)', 'rgba(234,88,12,0.7)', 'rgba(5,150,105,0.7)'];
    var out = [];
    for (var i = 0; i < n; i++) {
      out.push({ bg: bg[i % bg.length], border: bg[i % bg.length].replace('0.7', '1') });
    }
    return out;
  }

  function destroyChart(c) {
    if (c) { try { c.destroy(); } catch (e) {} }
    return null;
  }

  function showSkeleton(show) {
    var cards = [cardStudents, cardResults, cardSubjAtt, cardPassed, cardFailed, cardAvgMarks,
                 cardResultPass, cardResultFail, cardAvgSgpa, cardAvgCgpa];
    cards.forEach(function (c) { if (c) c.textContent = '—'; });
    if (emptyState) emptyState.classList.add('d-none');
    if (studentsSubtext) studentsSubtext.textContent = '— result attempts';
    if (subjectsSubtext) subjectsSubtext.textContent = '— passed · — failed';
    if (overallSubtext) overallSubtext.textContent = '— passed · — failed (of —)';
    if (performanceSubtitle) performanceSubtitle.textContent = 'Subject pass rate: — · Overall pass rate: —';
    if (gradeDistChartEl) gradeDistChartEl.classList.remove('d-none');
    if (perfSummaryChartEl) perfSummaryChartEl.classList.remove('d-none');
  }

  function showEmpty(show) {
    if (!emptyState) return;
    emptyState.classList.toggle('d-none', !show);
    if (gradeDistChartEl) gradeDistChartEl.classList.remove('d-none');
    if (perfSummaryChartEl) perfSummaryChartEl.classList.remove('d-none');
  }

  function showPlaceholder(el, msg) {
    if (!el) return;
    el.innerHTML = '';
    var p = document.createElement('p');
    p.className = 'analytics-chart-placeholder';
    p.textContent = msg || 'Chart will appear here';
    el.appendChild(p);
  }

  function updateModeBadge(mode) {
    if (!modeBadge || !modeLabel) return;
    modeBadge.classList.remove('is-original', 'is-effective');
    modeBadge.classList.add('is-' + mode);
    modeLabel.textContent = mode === 'effective' ? 'Effective Result' : 'Original Result';
    var gpaNote = typeof document !== 'undefined' ? document.getElementById('analytics-gpa-note') : null;
    var sgpaLabel = typeof document !== 'undefined' ? document.getElementById('analytics-avg-sgpa-label') : null;
    var cgpaLabel = typeof document !== 'undefined' ? document.getElementById('analytics-avg-cgpa-label') : null;
    if (sgpaLabel) sgpaLabel.textContent = 'Average Stored SGPA';
    if (cgpaLabel) cgpaLabel.textContent = 'Average Stored CGPA';
    if (gpaNote) gpaNote.textContent = 'Overall results and GPA are saved values, unchanged by revaluation.';
  }

  // ---------- Charts (Chart.js 4.4.1, loaded by the Overview view) ----------
  // Data comes only from the existing Analytics APIs: /analytics/api/overview
  // and /analytics/api/grade-distribution for the same filter set.
  var gradeDistChart = null;
  var perfSummaryChart = null;
  var lastChartData = null;

  function destroyCharts() {
    // Never reuse a canvas: destroy any existing instance first.
    gradeDistChart = destroyChart(gradeDistChart);
    perfSummaryChart = destroyChart(perfSummaryChart);
  }

  // Reuse the existing analytics chart height token (no new theme values).
  function chartHostHeight(el) {
    var page = el && el.closest ? el.closest('.analytics-page') : null;
    var raw = page ? getComputedStyle(page).getPropertyValue('--analytics-chart-min-height') : '';
    var px = parseFloat(raw);
    return px > 0 ? Math.round(px) : 320;
  }

  function sizeChartHost(el) {
    el.style.position = 'relative';
    el.style.width = '100%';
    el.style.height = chartHostHeight(el) + 'px';
  }

  function chartTextTokens() {
    var dark = getTheme() === 'dark';
    return {
      text: textColor(),
      grid: dark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(107, 114, 128, 0.18)'
    };
  }

  function baseChartOptions(title) {
    var tokens = chartTextTokens();
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false, axis: 'x' },
      transitions: { active: { animation: { duration: 0 } } },
      plugins: {
        tooltip: { enabled: true, animation: { duration: 0 } },
        legend: { labels: { color: tokens.text } },
        title: { display: !!title, text: title || '', color: tokens.text }
      },
      scales: {
        x: { ticks: { color: tokens.text }, grid: { color: tokens.grid } },
        y: { beginAtZero: true, ticks: { color: tokens.text, precision: 0 }, grid: { color: tokens.grid } }
      }
    };
  }

  /**
   * Grade Distribution: counts exactly as returned by /analytics/api/grade-distribution
   * (including the service-labelled "Unknown" bucket for NULL grades). No bucket is
   * added, merged or removed.
   */
  function renderGradeDistribution(rows) {
    var host = gradeDistChartEl;
    if (!host) return;
    gradeDistChart = destroyChart(gradeDistChart);
    host.textContent = '';
    var order = ['O', 'A+', 'A', 'B+', 'B', 'C', 'P', 'F'];
    var buckets = (rows || []).filter(function (g) { return g && g.count != null; }).slice().sort(function (a, b) {
      var ai = order.indexOf(gradeLabel(a.grade)), bi = order.indexOf(gradeLabel(b.grade));
      ai = ai < 0 ? order.length : ai; bi = bi < 0 ? order.length : bi;
      return ai - bi || gradeLabel(a.grade).localeCompare(gradeLabel(b.grade));
    });
    var summary = (rows || []).map(function (g) {
      return gradeLabel(g.grade) + ': ' + fmtInt(g.count) + ' (' + fmt(g.percentage, 2) + '%)';
    }).join(' • ');
    if (typeof Chart === 'undefined' || !buckets.length) {
      showPlaceholder(host, summary || 'No grade data in this scope.');
      return;
    }
    var passing = ['#2563eb', '#0f766e', '#15803d', '#22c55e', '#14b8a6', '#0891b2', '#64748b'];
    var colors = buckets.map(function (bucket, index) {
      var grade = gradeLabel(bucket.grade), color = grade === 'F' ? '#dc2626' : grade === 'Unknown' ? '#94a3b8' : passing[index % passing.length];
      return { bg: color, border: color };
    });
    sizeChartHost(host);
    var canvas = document.createElement('canvas');
    host.appendChild(canvas);
    var countLabels = { id: 'analyticsGradeCounts', afterDatasetsDraw: function (instance) {
      var ctx = instance.ctx; ctx.save(); ctx.fillStyle = textColor(); ctx.font = '600 12px Arial'; ctx.textAlign = 'center';
      instance.getDatasetMeta(0).data.forEach(function (bar, index) { ctx.fillText(fmtInt(buckets[index].count), bar.x, Math.max(instance.chartArea.top + 14, bar.y - 6)); });
      ctx.restore();
    } };
    gradeDistChart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: buckets.map(function (g) { return gradeLabel(g.grade); }),
        datasets: [{
          label: 'Subject grades',
          data: buckets.map(function (g) { return Number(g.count) || 0; }),
          backgroundColor: colors.map(function (c) { return c.bg; }),
          borderColor: colors.map(function (c) { return c.border; }),
          borderWidth: 1
        }]
      },
      options: (function () {
        var options = baseChartOptions('');
        options.plugins.tooltip.callbacks = {
          afterLabel: function (context) {
            var bucket = buckets[context.dataIndex] || {};
            return bucket.percentage == null ? '' : fmt(bucket.percentage, 2) + '%';
          }
        };
        options.scales.y.suggestedMax = Math.max.apply(null, buckets.map(function (g) { return Number(g.count) || 0; })) * 1.18 || 1;
        return options;
      })(),
      plugins: [countLabels]
    });
  }

  /**
   * Performance Summary: pass/fail counts as returned by /analytics/api/overview —
   * mode-aware subject outcomes next to the stored result-header counts. No ranking,
   * scoring or performance policy is applied.
   */
  function renderPerformanceSummary(subject, parent) {
    var host = perfSummaryChartEl;
    if (!host) return;
    perfSummaryChart = destroyChart(perfSummaryChart);
    host.textContent = '';
    var labels = ['Subject results', 'Saved overall results'];
    var rawPassed = [Number(subject.passed) || 0, Number(parent.resultPassCount) || 0];
    var rawFailed = [Number(subject.failed) || 0, Number(parent.resultFailCount) || 0];
    var totals = [Number(subject.subjectsAttempted) || rawPassed[0] + rawFailed[0], Number(parent.resultTotal) || rawPassed[1] + rawFailed[1]];
    var passed = rawPassed.map(function (value, index) { return percent(value, totals[index]) || 0; });
    var failed = rawFailed.map(function (value, index) { return percent(value, totals[index]) || 0; });
    var subjectRate = percent(rawPassed[0], totals[0]), overallRate = percent(rawPassed[1], totals[1]);
    var title = 'Subject pass rate: ' + fmtPercent(subjectRate) + ' · Overall pass rate: ' + fmtPercent(overallRate);
    if (performanceSubtitle) performanceSubtitle.textContent = title;
    var hasData = passed.some(function (v) { return v > 0; }) || failed.some(function (v) { return v > 0; });
    if (typeof Chart === 'undefined' || !hasData) {
      showPlaceholder(host, title || 'No performance data in this scope.');
      return;
    }
    sizeChartHost(host);
    var canvas = document.createElement('canvas');
    host.appendChild(canvas);
    perfSummaryChart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [
          { label: 'Passed', data: passed, rawCounts: rawPassed, backgroundColor: '#15803d', borderColor: '#166534', borderWidth: 1, categoryPercentage: 0.5, barPercentage: 1 },
          { label: 'Failed', data: failed, rawCounts: rawFailed, backgroundColor: '#dc2626', borderColor: '#b91c1c', borderWidth: 1, categoryPercentage: 0.5, barPercentage: 1 }
        ]
      },
      options: (function () {
        var options = baseChartOptions('');
        options.scales.x.stacked = true; options.scales.y.stacked = true; options.scales.y.max = 100;
        options.scales.y.ticks.callback = function (value) { return value + '%'; };
        options.plugins.tooltip.callbacks = { label: function (context) {
          var dataset = context.dataset, raw = dataset.rawCounts[context.dataIndex], total = totals[context.dataIndex];
          return dataset.label + ': ' + fmtPercent(context.raw) + ' (' + raw + ' / ' + total + ')';
        } };
        return options;
      })()
    });
  }

  // ---------- Read form filters ----------
  function readFilters() {
    var p = new URLSearchParams();
    var v = function (sel) { var s = sel.value.trim(); return s ? s : null; };
    var s = v(semSel), b = v(batchSel), ss = v(sessionSel);
    var att = attemptSel.value.trim(), m = modeSel.value.trim();
    if (s) p.set('semester', s);
    if (b) p.set('batch_id', b);
    if (ss) p.set('exam_session_id', ss);
    if (att && att !== 'latest') p.set('attempt', att);
    if (m) p.set('mode', m);
    if (examTypeSel && examTypeSel.value) p.set('exam_type', examTypeSel.value);
    return p;
  }

  function qs(p) { var s = p.toString(); return s ? '?' + s : ''; }

  // ---------- Filter options cache ----------
  var optionCache = {};
  var optionInflight = {};

  function loadFilterOptions(scope, params) {
    var key = scope + '|' + params.toString();
    if (optionCache[key]) return Promise.resolve(optionCache[key]);
    if (optionInflight[key]) return optionInflight[key];
    var url = '/analytics/api/filter-options/' + encodeURIComponent(scope) + qs(params);
    var promise = fetchJSON(url).then(function (json) {
      var data = json.data || [];
      optionCache[key] = data;
      return data;
    }).catch(function (err) {
      console.error('Failed to load filter options for ' + scope, err);
      return [];
    });
    optionInflight[key] = promise;
    return promise.finally(function () { delete optionInflight[key]; });
  }

  // ---------- Populate select ----------
  /**
   * placeholder doubles as the leading option label for selects that keep an
   * "All" choice. Pass autoFirst for selects that must never be empty (Batch):
   * no placeholder is rendered and, since the API lists options newest-first,
   * the first option (the latest batch) becomes the default.
   */
  function populateSelect(sel, items, valueKey, textKey, placeholder, autoFirst) {
    if (!sel) return;
    var prev = initialQuery.get(sel.name) || sel.value;
    initialQuery.delete(sel.name);
    sel.innerHTML = autoFirst ? '' : '<option value="">' + (placeholder || 'All') + '</option>';
    (items || []).forEach(function (item) {
      var opt = document.createElement('option');
      opt.value = String(item[valueKey] || '');
      opt.textContent = String(item[textKey] || item[valueKey] || '');
      sel.appendChild(opt);
    });
    if (prev && items.some(function (i) { return String(i[valueKey]) === prev; })) {
      sel.value = prev;
    } else if (autoFirst && sel.options && sel.options.length) {
      sel.value = sel.options[0].value;
    } else {
      sel.value = '';
    }
  }

  async function fetchJSON(url) {
    var response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('Analytics request failed (' + response.status + ')');
    return response.json();
  }

  var overviewRequest = 0;
  async function loadOverview() {
    var request = ++overviewRequest;
    showSkeleton(true);
    try {
      var params = readFilters();
      document.querySelectorAll('[data-analytics-target]').forEach(function (link) {
        var target = link.dataset.analyticsTarget;
        var compatible = {
          progress: ['batch_id', 'semester', 'mode'],
          semesters: ['batch_id', 'semester', 'attempt', 'mode'],
          revaluation: ['batch_id', 'semester', 'exam_session_id']
        }[target] || ['batch_id', 'semester', 'exam_session_id', 'attempt', 'mode'];
        var query = new URLSearchParams();
        compatible.forEach(function (key) { if (params.has(key)) query.set(key, params.get(key)); });
        link.href = '/analytics/' + target + qs(query);
      });
      var responses = await Promise.all([
        fetchJSON('/analytics/api/overview' + qs(params)),
        // Grade Distribution chart consumes its own Analytics endpoint with the
        // same filter set; a failure there must not blank the whole page.
        fetchJSON('/analytics/api/grade-distribution' + qs(params)).catch(function (err) {
          console.error('Failed to load grade distribution', err);
          return null;
        })
      ]);
      if (request !== overviewRequest) return;
      var json = responses[0];
      var grades = responses[1] ? (responses[1].data || []) : [];
      var subject = json.subject || {};
      var parent = json.parent || {};
      var subjectAttempted = Number(subject.subjectsAttempted) || 0;
      // Presentation fallback: the summary payload returns `subjectsAttempted`
      // (the service derives passPercentage from `attempted`), so compute the
      // displayed rate locally when the service did not supply one.
      var subjectPassRate = subjectAttempted > 0 ? percent(subject.passed, subjectAttempted) : null;
      var overallTotal = Number(parent.resultTotal) || 0;
      var overallPassRate = overallTotal > 0 ? percent(parent.resultPassCount, overallTotal) : null;
      [
        [cardStudents, subject.students, 0], [cardResults, subject.results, 0],
        [cardSubjAtt, subject.subjectsAttempted, 0], [cardPassed, subjectPassRate, 2],
        [cardFailed, subject.failed, 0], [cardAvgMarks, subject.avgMarks, 2],
        [cardResultPass, parent.resultPassCount, 0], [cardResultFail, parent.resultFailCount, 0],
        [cardAvgSgpa, parent.avgSgpa, 2], [cardAvgCgpa, parent.avgCgpa, 2]
      ].forEach(function (entry) {
        if (!entry[0]) return;
        entry[0].textContent = entry[0] === cardAvgSgpa || entry[0] === cardAvgCgpa
          ? GpaFormat.format(entry[1]) : fmt(entry[1], entry[2]);
        entry[0].removeAttribute('aria-hidden');
        entry[0].classList.remove('analytics-value-placeholder');
      });
      if (cardPassed) cardPassed.textContent = fmtPercent(subjectPassRate);
      if (cardResultPass) cardResultPass.textContent = fmtPercent(overallPassRate);
      if (studentsSubtext) studentsSubtext.textContent = fmtInt(subject.results) + ' result attempts';
      if (subjectsSubtext) subjectsSubtext.textContent = fmtInt(subject.passed) + ' passed · ' + fmtInt(subject.failed) + ' failed';
      if (overallSubtext) overallSubtext.textContent = fmtInt(parent.resultPassCount) + ' passed · ' + fmtInt(parent.resultFailCount) + ' failed (of ' + fmtInt(parent.resultTotal) + ')';
      if (performanceSubtitle) performanceSubtitle.textContent = 'Subject pass rate: ' + fmtPercent(subjectPassRate) + ' · Overall pass rate: ' + fmtPercent(overallPassRate);
      updateModeBadge(json.mode === 'effective' ? 'effective' : 'original');
      showEmpty(!subjectAttempted && !Number(parent.resultTotal));
      renderGradeDistribution(grades);
      renderPerformanceSummary(subject, parent);
      lastChartData = { grades: grades, subject: subject, parent: parent };
    } catch (err) {
      if (request !== overviewRequest) return;
      showEmpty(false);
      lastChartData = null;
      destroyCharts();
      showPlaceholder(gradeDistChartEl, 'Unable to load analytics. Please try again.');
      showPlaceholder(perfSummaryChartEl, '');
      console.error('Failed to load overview', err);
    }
  }

  var filterRequest = 0;
  async function refreshDepends(changed) {
    var request = ++filterRequest;
    // [scope, element, valueKey, textKey, paramName, autoSelectFirst]
    // autoSelectFirst selects the newest option (the API lists newest-first) and
    // renders no "All" placeholder: Batch is never left empty.
    var definitions = [
      ['semesters', semSel, 'semester', 'semester', 'semester', false],
      ['batches', batchSel, 'batchId', 'batchName', 'batch_id', true],
      ['sessions', sessionSel, 'examSessionId', 'examSession', 'exam_session_id', false]
    ];
    if (changed !== 'all' && changed !== 'session') sessionSel.value = '';
    var params = readFilters();
    ['batch_id', 'semester', 'exam_session_id'].forEach(function (key) { if (initialQuery.has(key)) params.set(key, initialQuery.get(key)); });
    await Promise.all(definitions.map(async function (definition) {
      var scoped = new URLSearchParams(params);
      scoped.delete(definition[4]);
      if (definition[0] !== 'sessions') scoped.delete('exam_session_id');
      var rows = await loadFilterOptions(definition[0], scoped);
      if (request === filterRequest) {
        populateSelect(definition[1], rows, definition[2], definition[3], 'All', definition[5]);
      }
    }));
  }


  // ---------- Events ----------
  if (form) {
    form.addEventListener('submit', function (e) { e.preventDefault(); loadOverview(); });
    form.addEventListener('reset', function () {
      // The browser restores its own defaults first; re-list the options after
      // that so Batch falls back to the latest batch and results reload.
      setTimeout(function () { refreshDepends('all').then(loadOverview); }, 0);
    });
  }
  if (semSel) semSel.addEventListener('change', function () { refreshDepends('semester'); });
  if (batchSel) batchSel.addEventListener('change', function () { refreshDepends('batch'); });
  if (sessionSel) sessionSel.addEventListener('change', function () { refreshDepends('session'); });
  if (modeSel) modeSel.addEventListener('change', function () { updateModeBadge(modeSel.value); loadOverview(); });

  // ---------- Init ----------
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(function () {
      if (!lastChartData) return;
      renderGradeDistribution(lastChartData.grades);
      renderPerformanceSummary(lastChartData.subject, lastChartData.parent);
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }
  refreshDepends('all').then(loadOverview);
  updateModeBadge(modeSel.value);
})();
