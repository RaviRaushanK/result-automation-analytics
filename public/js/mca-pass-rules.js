(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.McaPassRules = factory();
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  var version = 'VTU_MCA_2022_22OMC9_10_V1';
  var SUBJECT_TYPES = Object.freeze(['theory', 'lab', 'project', 'internship', 'seminar', 'dissertation', 'viva']);
  var SPECIAL_SUBJECT_TYPES = Object.freeze(['project', 'internship', 'seminar', 'dissertation', 'viva']);
  function subjectTypeFromIdentity(code, name) {
    var text = String(code || '') + ' ' + String(name || '');
    if (/\bLABORATORY\b|\bLAB\b/i.test(text) || /^MMCL\d/i.test(String(code || ''))) return 'lab';
    if (/\bDISSERTATION\b|\bDISS\b/i.test(text)) return 'dissertation';
    if (/\bINTERNSHIP\b|\bINTERN\b/i.test(text)) return 'internship';
    if (/\bSEMINAR\b/i.test(text)) return 'seminar';
    if (/\bVIVA\b/i.test(text)) return 'viva';
    if (/\bPROJECT\b|\bPROJ\b/i.test(text)) return 'project';
    return 'theory';
  }
  function thresholds(subject) {
    subject = subject || {};
    var internal = Number(subject.max_internal ?? subject.max_internal_marks ?? 50);
    var external = Number(subject.max_external ?? subject.max_external_marks ?? 50);
    var total = Number(subject.max_marks ?? internal + external);
    var type = String(subject.subject_type || '').toLowerCase();
    var special = SPECIAL_SUBJECT_TYPES.indexOf(type) >= 0;
    return { internal: Math.ceil(internal * .5), external: Math.ceil(external * (special ? .5 : .4)),
      total: Math.ceil(total * .5), maxInternal: internal, maxExternal: external, maxTotal: total };
  }
  function evaluate(internal, external, subject) {
    var limits = thresholds(subject);
    var valid = typeof internal === 'number' && Number.isSafeInteger(internal) && internal >= 0 && internal <= limits.maxInternal
      && typeof external === 'number' && Number.isSafeInteger(external) && external >= 0 && external <= limits.maxExternal
      && internal + external <= limits.maxTotal;
    var passed = valid && internal >= limits.internal && external >= limits.external && internal + external >= limits.total;
    return { valid: valid, status: passed ? 'pass' : 'fail', limits: limits };
  }
  function evaluateExternal(external, subject) {
    var limits = thresholds(subject);
    var type = String(subject && subject.subject_type || '').toLowerCase();
    var configuredMaximum = Number(subject && (subject.max_external ?? subject.max_external_marks));
    var knownRule = SUBJECT_TYPES.indexOf(type) >= 0
      && Number.isSafeInteger(configuredMaximum) && configuredMaximum > 0;
    var valid = knownRule && typeof external === 'number' && Number.isSafeInteger(external)
      && external >= 0 && external <= limits.maxExternal;
    return { valid: valid, status: valid ? (external >= limits.external ? 'pass' : 'fail') : null, limits: limits };
  }
  return { version: version, SUBJECT_TYPES: SUBJECT_TYPES, SPECIAL_SUBJECT_TYPES: SPECIAL_SUBJECT_TYPES,
    subjectTypeFromIdentity: subjectTypeFromIdentity, thresholds: thresholds, evaluate: evaluate, evaluateExternal: evaluateExternal };
});
