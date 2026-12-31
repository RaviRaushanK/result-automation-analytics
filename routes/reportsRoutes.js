'use strict';

const router = require('express').Router();
const authMiddleware = require('../middlewares/authMiddleware');
const controller = require('../controllers/reportsController');

router.use(authMiddleware, controller.authorization);
router.get('/', controller.overview);
router.get('/api/batches', controller.options('batches'));
router.get('/api/batches/:batchId/students', controller.options('students'));
router.get('/api/batches/:batchId/semesters', controller.options('semesters'));
router.get('/api/exam-sessions', controller.options('sessions'));
router.get('/api/sessions', controller.options('sessions')); // Deprecated saved API links.
router.get('/api/subjects', controller.options('subjects'));
router.get('/api/student-results', controller.options('student-results'));
router.get('/api/student-semesters', controller.options('student-semesters'));
router.get('/api/student-sessions', controller.options('student-sessions'));

const xlsxTypes = ['consolidated', 'result-analysis'];
for (const type of ['student', 'class', 'subject', 'revaluation', 'toppers', 'consolidated', 'result-analysis', 'student-progress']) {
  router.get(`/${type}`, controller.page(type));
  router.get(`/api/${type}`, controller.api(type));
  router.get(`/${type}/export.csv`, controller.csv(type));
  if (xlsxTypes.includes(type)) router.get(`/${type}/export.xlsx`, controller.xlsx(type));
  router.get(`/${type}/print`, controller.print(type));
}

module.exports = router;
