const { Op, fn, col, literal } = require('sequelize');
const {
    Batch,
    Result,
    ExamSession,
    Student,
    Subject,
    SubjectResult
} = require('../database/models');
const { POINTS, formatExamPeriod } = require('../services/academicPolicy');
const toppersRanking = require('../services/toppersRanking');

const DASHBOARD_PAGE_STYLES = ['/css/dashboard.css?v=20261025-3'];

// Build a where clause for ExamSession from query params
function buildSessionFilter(query) {
    const where = {};
    if (query.batch_id) {
        if (!/^\d+$/.test(query.batch_id) || !Number.isSafeInteger(Number(query.batch_id)) || Number(query.batch_id) < 1) {
            throw Object.assign(new Error('Select a valid batch.'), { status: 400 });
        }
        where.batch_id = Number(query.batch_id);
    }
    if (query.semester) {
        if (!/^[1-9]\d?$/.test(query.semester)) throw Object.assign(new Error('Select a valid semester.'), { status: 400 });
        where.semester = query.semester;
    }
    if (query.exam_session_id) {
        if (!/^\d+$/.test(query.exam_session_id) || !Number.isSafeInteger(Number(query.exam_session_id)) || Number(query.exam_session_id) < 1) {
            throw Object.assign(new Error('Select a valid exam session.'), { status: 400 });
        }
        where.exam_session_id = Number(query.exam_session_id);
    }
    return where;
}

// Resolve matching session IDs from the filter
async function resolveSessionIds(filter) {
    const sessions = await ExamSession.findAll({
        where: filter,
        attributes: ['exam_session_id'],
        raw: true
    });
    return sessions.map(s => s.exam_session_id);
}

const dashboardController = {
    // Render the dashboard page
    index: async (req, res) => {
        const base = {
            layout: 'layouts/main',
            title: 'Dashboard - SRAAS',
            pageStyles: DASHBOARD_PAGE_STYLES,
            breadcrumbItems: [{ href: '/dashboard', label: 'Dashboard' }]
        };
        try {
            const batches = await Batch.findAll({
                attributes: ['batch_id', 'batch_name', 'start_year', 'end_year'],
                order: [['start_year', 'DESC'], ['batch_name', 'ASC']],
                raw: true
            });
            const semesters = await ExamSession.findAll({
                attributes: ['exam_session_id', 'batch_id', 'semester', 'exam_session', 'exam_year', 'exam_start_month', 'exam_start_year', 'exam_end_month', 'exam_end_year'],
                order: [['exam_end_year', 'DESC'], ['exam_end_month', 'DESC'], ['exam_session_id', 'DESC']],
                raw: true
            });
            res.render('dashboard/index', {
                ...base,
                batches: batches.map(b => ({
                    batch_id: b.batch_id,
                    batch_name: b.batch_name
                })),
                semesters: [...new Set(semesters.map(s => s.semester))],
                batchSemesters: semesters,
                examSessions: semesters.map(s => ({ ...s, label: formatExamPeriod(s) }))
            });
        } catch (err) {
            console.error('Dashboard render error:', err);
            res.render('dashboard/index', {
                ...base,
                batches: [],
                semesters: [],
                batchSemesters: [],
                examSessions: []
            });
        }
    },

    // GET /dashboard/analytics - statistics + subject-wise averages
    analytics: async (req, res) => {
        try {
            const examSessionIds = await resolveSessionIds(buildSessionFilter(req.query));
            const resultWhere = { exam_session_id: { [Op.in]: examSessionIds } };
            const subjectWhere = { exam_session_id: { [Op.in]: examSessionIds } };

            // Statistics
            const totalStudents = await Result.count({
                where: resultWhere,
                distinct: true,
                col: 'student_id'
            });
            const totalPass = await Result.count({ where: { ...resultWhere, result_status: 'pass' } });
            const totalFail = await Result.count({ where: { ...resultWhere, result_status: 'fail' } });
            const totalResults = totalPass + totalFail;
            const passPercentage = totalResults ? parseFloat(((totalPass / totalResults) * 100).toFixed(2)) : 0;
            const failPercentage = totalResults ? parseFloat(((totalFail / totalResults) * 100).toFixed(2)) : 0;
            const totalSubjects = await Subject.count({ where: subjectWhere, distinct: true, col: 'subject_code' });

            // Highest score
            const highestScore = await SubjectResult.max('marks', {
                include: [{ model: Result, where: resultWhere, attributes: [] }]
            });

            // Average CGPA
            const cgpaAgg = await Result.findOne({
                where: resultWhere,
                attributes: [[fn('AVG', col('cgpa')), 'avgCgpa']],
                raw: true
            });
            const averageCGPA = cgpaAgg?.avgCgpa == null ? null : Number(Number(cgpaAgg.avgCgpa).toFixed(2));

            // Subject records belong to sessions. Combine the same course code
            // across sessions using AVG over attempts, not an average of averages.
            const subjectAverages = await SubjectResult.findAll({
                attributes: [
                    [col('Subject.subject_code'), 'subject_code'],
                    [fn('MIN', col('Subject.subject_name')), 'subject_name'],
                    [fn('MIN', col('Subject.max_marks')), 'min_max_marks'],
                    [fn('MAX', col('Subject.max_marks')), 'max_marks'],
                    [fn('AVG', col('SubjectResult.marks')), 'average_marks'],
                    [fn('COUNT', col('SubjectResult.subject_result_id')), 'attempted'],
                    [literal("SUM(CASE WHEN SubjectResult.result_status = 'pass' THEN 1 ELSE 0 END)"), 'passed'],
                    [literal("SUM(CASE WHEN SubjectResult.result_status = 'fail' THEN 1 ELSE 0 END)"), 'failed']
                ],
                include: [{ model: Subject, attributes: [], where: subjectWhere }, { model: Result, attributes: [], where: resultWhere }],
                group: ['Subject.subject_code'],
                order: [[fn('AVG', col('SubjectResult.marks')), 'DESC']],
                raw: true
            });

            const gradeRows = await SubjectResult.findAll({
                attributes: ['grade', [fn('COUNT', col('SubjectResult.subject_result_id')), 'count']],
                include: [{ model: Subject, attributes: [], where: subjectWhere }, { model: Result, attributes: [], where: resultWhere }],
                group: ['SubjectResult.grade'], order: [['grade', 'ASC']], raw: true
            });
            const gradeCounts = new Map(Object.keys(POINTS).map(grade => [grade, 0]));
            let missingGrades = 0;
            for (const row of gradeRows) {
                const grade = String(row.grade ?? '').trim().toUpperCase();
                const count = Number(row.count);
                if (!grade) missingGrades += count;
                else gradeCounts.set(grade, (gradeCounts.get(grade) || 0) + count);
            }
            const gradedAttempts = [...gradeCounts.values()].reduce((sum, count) => sum + count, 0);
            const gradeTotal = gradedAttempts + missingGrades;
            const gradeDistribution = gradeTotal ? [...gradeCounts].map(([grade, count]) => ({ grade, count })) : [];
            if (missingGrades) gradeDistribution.push({ grade: 'Not recorded', count: missingGrades });

            res.json({
                success: true,
                data: {
                    statistics: {
                        totalStudents,
                        totalPass,
                        totalFail,
                        passPercentage,
                        failPercentage,
                        totalSubjects,
                        highestScore: highestScore == null ? null : Number(highestScore),
                        averageCGPA
                    },
                    subjectAverages: subjectAverages.map(s => ({
                        subject_code: s.subject_code,
                        subject_name: s.subject_name,
                        max_marks: Number(s.max_marks),
                        min_max_marks: Number(s.min_max_marks ?? s.max_marks),
                        average_marks: Number(Number(s.average_marks).toFixed(2)),
                        attempted: Number(s.attempted), passed: Number(s.passed), failed: Number(s.failed),
                        pass_percentage: Number(s.attempted) ? Number((Number(s.passed) / Number(s.attempted) * 100).toFixed(2)) : 0
                    })),
                    gradeDistribution: gradeDistribution.map(row => ({ ...row, percentage: Number((row.count / gradeTotal * 100).toFixed(2)) })),
                    gradeSummary: { graded: gradedAttempts, missing: missingGrades, total: gradeTotal },
                    basis: 'original', attempt: 'all'
                }
            });
        } catch (err) {
            console.error('Analytics error:', err);
            res.status(err.status || 500).json({ success: false, message: err.status === 400 ? err.message : 'Unable to load dashboard analytics. Please try again.' });
        }
    },

    // GET /dashboard/pass-fail - pass/fail counts for charts
    passFail: async (req, res) => {
        try {
            const examSessionIds = await resolveSessionIds(buildSessionFilter(req.query));
            const resultWhere = { exam_session_id: { [Op.in]: examSessionIds } };
            const pass = await Result.count({ where: { ...resultWhere, result_status: 'pass' } });
            const fail = await Result.count({ where: { ...resultWhere, result_status: 'fail' } });
            res.json({ success: true, data: { pass, fail } });
        } catch (err) {
            console.error('Pass-fail error:', err);
            res.status(err.status || 500).json({ success: false, message: err.status === 400 ? err.message : 'Unable to load result counts. Please try again.' });
        }
    },

    // GET /dashboard/top-scorers - all students in dense ranks 1 through 10
    // Only PASSED results are eligible, mirroring the Toppers policy: a failed
    // result never belongs in a "top scorers" list even if its CGPA is high.
    // Ties at the rank-10 boundary are included by the shared ranking policy.
    topScorers: async (req, res) => {
        try {
            const examSessionIds = await resolveSessionIds(buildSessionFilter(req.query));
            const resultWhere = { exam_session_id: { [Op.in]: examSessionIds } };
            const candidates = await Result.findAll({
                where: { ...resultWhere, result_status: 'pass', cgpa: { [Op.ne]: null } },
                attributes: ['result_id', 'exam_session_id', 'attempt_no', 'sgpa', 'cgpa', 'result_status'],
                include: [{ model: Student, attributes: ['student_id', 'batch_id', 'usn', 'student_name'], required: true }],
                order: [['cgpa', 'DESC'], ['sgpa', 'DESC'], ['result_id', 'ASC']],
                raw: true,
                nest: true
            });
            const rankedScorers = toppersRanking.rank(candidates.map(r => ({
                ...r,
                student_id: r.Student?.student_id,
                batch_id: r.Student?.batch_id,
                usn: r.Student?.usn,
                student_name: r.Student?.student_name
            })), { type: 'overall' });
            const topScorers = rankedScorers.filter(row => row.rank <= 10);
            res.json({
                success: true,
                data: topScorers.map(r => ({
                    rank: r.rank,
                    student_name: r.student_name || 'N/A',
                    usn: r.usn || 'N/A',
                    student_id: r.student_id,
                    batch_id: r.batch_id,
                    exam_session_id: r.exam_session_id,
                    attempt_no: r.attempt_no,
                    sgpa: r.sgpa,
                    cgpa: r.cgpa,
                    result_status: r.result_status
                }))
            });
        } catch (err) {
            console.error('Top scorers error:', err);
            res.status(err.status || 500).json({ success: false, message: err.status === 400 ? err.message : 'Unable to load top scorers. Please try again.' });
        }
    }
};

module.exports = dashboardController;
