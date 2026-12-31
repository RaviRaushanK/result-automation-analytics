CREATE DATABASE academic_result_analytics_db 
  CHARACTER SET utf8mb4 
  COLLATE utf8mb4_unicode_ci;

USE academic_result_analytics_db;

-- -------------------------------------------------
-- 1. departments
-- -------------------------------------------------
CREATE TABLE departments (
  department_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  department_uuid CHAR(36) NOT NULL UNIQUE,
  department_code VARCHAR(20) NOT NULL UNIQUE,
  department_name VARCHAR(100) NOT NULL,
  description TEXT,
  status ENUM('active', 'inactive') DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL
) ENGINE=InnoDB;

-- -------------------------------------------------
-- 2. admin_users-- -------------------------------------------------
CREATE TABLE admin_users (
  admin_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  admin_uuid CHAR(36) NOT NULL UNIQUE,
  username VARCHAR(50) NOT NULL UNIQUE,
  email VARCHAR(100) NOT NULL UNIQUE,
  mobile VARCHAR(20) NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin') DEFAULT 'admin',
  status ENUM('active', 'inactive') DEFAULT 'active',
  last_login TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL
) ENGINE=InnoDB;

-- -------------------------------------------------
-- 16. admin_otps (one-time passwords for auth flows)
-- -------------------------------------------------
CREATE TABLE admin_otps (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  admin_id BIGINT NOT NULL,
  otp_hash VARCHAR(255) NOT NULL,
  type ENUM('password_reset','email_change','mobile_change') NOT NULL,
  target_value VARCHAR(255) NULL,
  expires_at DATETIME NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 5,
  is_used TINYINT(1) NOT NULL DEFAULT 0,
  resend_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (admin_id) REFERENCES admin_users(admin_id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE INDEX idx_admin_otps_admin_type ON admin_otps(admin_id, type);
CREATE INDEX idx_admin_otps_expires ON admin_otps(expires_at);

-- -------------------------------------------------
-- 3. activity_logs
-- -------------------------------------------------
CREATE TABLE activity_logs (
  log_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  admin_id BIGINT NOT NULL,
  activity VARCHAR(255) NOT NULL,
  ip_address VARCHAR(45) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (admin_id) REFERENCES admin_users(admin_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------
-- 4. batches
-- -------------------------------------------------
CREATE TABLE batches (
  batch_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  batch_uuid CHAR(36) NOT NULL UNIQUE,
  department_id BIGINT NOT NULL,
  batch_name VARCHAR(100) NOT NULL,
  start_year INT NOT NULL,
  end_year INT NOT NULL,
  status ENUM('active', 'inactive') DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL,
  FOREIGN KEY (department_id) REFERENCES departments(department_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------
-- 5. faculty
-- -------------------------------------------------
CREATE TABLE faculty (
  faculty_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  faculty_uuid CHAR(36) NOT NULL UNIQUE,
  department_id BIGINT NOT NULL,
  faculty_code VARCHAR(20) NOT NULL UNIQUE,
  faculty_name VARCHAR(100) NOT NULL,
  email VARCHAR(100) UNIQUE,
  designation VARCHAR(100),
  status ENUM('active', 'inactive') DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL,
  FOREIGN KEY (department_id) REFERENCES departments(department_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------
-- 6. exam_sessions
-- -------------------------------------------------
CREATE TABLE exam_sessions (
  exam_session_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  session_uuid CHAR(36) NOT NULL UNIQUE,
  batch_id BIGINT NOT NULL,
  semester VARCHAR(20) NOT NULL,
  exam_start_month TINYINT UNSIGNED NOT NULL,
  exam_start_year SMALLINT UNSIGNED NOT NULL,
  exam_end_month TINYINT UNSIGNED NOT NULL,
  exam_end_year SMALLINT UNSIGNED NOT NULL,
  -- Compatibility projection for older integrations; structured fields above are authoritative.
  exam_session VARCHAR(20) NOT NULL,
  exam_year INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (batch_id) REFERENCES batches(batch_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  UNIQUE(batch_id, semester, exam_start_month, exam_start_year, exam_end_month, exam_end_year),
  CHECK (exam_start_month BETWEEN 1 AND 12),
  CHECK (exam_end_month BETWEEN 1 AND 12),
  CHECK ((exam_end_year * 12 + exam_end_month) >= (exam_start_year * 12 + exam_start_month))
) ENGINE=InnoDB;

-- -------------------------------------------------
-- 7. subjects
-- -------------------------------------------------
CREATE TABLE academic_courses (
  course_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  batch_id BIGINT NOT NULL,
  semester VARCHAR(20) NOT NULL,
  subject_code VARCHAR(20) NOT NULL,
  subject_name VARCHAR(100) NOT NULL,
  subject_type ENUM('theory','lab','project','internship','seminar','dissertation','viva') NOT NULL,
  credits INT NOT NULL,
  max_internal INT NOT NULL,
  max_external INT NOT NULL,
  max_marks INT NOT NULL,
  grading_scheme_version VARCHAR(40) NULL,
  is_required BOOLEAN NOT NULL DEFAULT TRUE,
  roster_verified BOOLEAN NOT NULL DEFAULT FALSE,
  reviewed_by BIGINT NULL,
  reviewed_at DATETIME NULL,
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_academic_course (batch_id,semester,subject_code),
  FOREIGN KEY (batch_id) REFERENCES batches(batch_id) ON DELETE RESTRICT,
  FOREIGN KEY (reviewed_by) REFERENCES admin_users(admin_id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE subjects (
  subject_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  subject_uuid CHAR(36) NOT NULL UNIQUE,
  exam_session_id BIGINT NOT NULL,
  course_id BIGINT NULL,
  subject_code VARCHAR(20) NOT NULL,
  subject_name VARCHAR(100) NOT NULL,
  subject_type ENUM('theory', 'lab', 'project', 'internship', 'seminar', 'dissertation', 'viva') NOT NULL,
  credits INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (exam_session_id) REFERENCES exam_sessions(exam_session_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (course_id) REFERENCES academic_courses(course_id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- -------------------------------------------------
-- 8. subject_faculty (junction table)
-- -------------------------------------------------
CREATE TABLE subject_faculty (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  subject_id BIGINT NOT NULL,
  faculty_id BIGINT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_subject_faculty (subject_id, faculty_id),
  FOREIGN KEY (subject_id) REFERENCES subjects(subject_id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (faculty_id) REFERENCES faculty(faculty_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------
-- 9. students
-- -------------------------------------------------
CREATE TABLE students (
  student_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  student_uuid CHAR(36) NOT NULL UNIQUE,
  batch_id BIGINT NOT NULL,
  usn VARCHAR(50) NOT NULL UNIQUE,
  student_name VARCHAR(100) NOT NULL,
  category VARCHAR(30) NULL DEFAULT NULL COMMENT 'Manually recorded admission category; NULL when unknown',
  email VARCHAR(100) UNIQUE,
  status ENUM('active', 'inactive') DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL,
  FOREIGN KEY (batch_id) REFERENCES batches(batch_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------
-- 10. results
-- -------------------------------------------------
CREATE TABLE results (
  result_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  result_uuid CHAR(36) NOT NULL UNIQUE,
  student_id BIGINT NOT NULL,
  exam_session_id BIGINT NOT NULL,
  sgpa DECIMAL(3,2) NULL,
  cgpa DECIMAL(3,2) NULL,
  sgpa_source VARCHAR(30) NOT NULL DEFAULT 'LEGACY',
  cgpa_source VARCHAR(30) NOT NULL DEFAULT 'LEGACY',
  cgpa_is_cumulative BOOLEAN NOT NULL DEFAULT FALSE,
  grading_scheme_version VARCHAR(40) NULL,
  result_status ENUM('pass', 'fail') NOT NULL,
  failed_subject_count INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (exam_session_id) REFERENCES exam_sessions(exam_session_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------
-- 11. subject_results
-- -------------------------------------------------
CREATE TABLE subject_results (
  subject_result_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  result_id BIGINT NOT NULL,
  subject_id BIGINT NOT NULL,
  internal_marks INT NULL DEFAULT NULL,
  external_marks INT NULL DEFAULT NULL,
  marks INT NOT NULL,
  grading_scheme_version VARCHAR(40) NULL,
  grade_point DECIMAL(4,2) NULL,
  credits_snapshot INT NULL,
  course_id_snapshot BIGINT NULL,
  grade VARCHAR(5),
  result_status ENUM('pass', 'fail') NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY unique_result_subject (result_id, subject_id),
  FOREIGN KEY (course_id_snapshot) REFERENCES academic_courses(course_id) ON DELETE RESTRICT,
  FOREIGN KEY (result_id) REFERENCES results(result_id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (subject_id) REFERENCES subjects(subject_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------
-- 12. revaluation_results
-- -------------------------------------------------
CREATE TABLE revaluation_results (
  revaluation_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  subject_result_id BIGINT NOT NULL,
  original_marks INT NOT NULL,
  revised_marks INT NOT NULL,
  revised_internal_marks INT NULL DEFAULT NULL,
  revised_external_marks INT NULL DEFAULT NULL,
  revaluation_no INT NOT NULL DEFAULT 1,
  is_effective TINYINT(1) NOT NULL DEFAULT 0,
  reviewed_by BIGINT NULL,
  reviewed_at DATETIME NULL,
  original_status ENUM('pass', 'fail') NOT NULL,
  revised_status ENUM('pass', 'fail') NOT NULL,
  revised_grade VARCHAR(5),
  revaluation_status ENUM('pending', 'approved', 'rejected') DEFAULT 'pending',
  file_name VARCHAR(255),
  file_path VARCHAR(255),
  remarks TEXT,
  uploaded_by BIGINT,
  upload_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_revaluation_no (subject_result_id, revaluation_no),
  FOREIGN KEY (subject_result_id) REFERENCES subject_results(subject_result_id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (uploaded_by) REFERENCES admin_users(admin_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------
-- 13. import_logs-- -------------------------------------------------
CREATE TABLE import_logs (
  import_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  exam_session_id BIGINT NOT NULL,
  uploaded_by BIGINT NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_path VARCHAR(255) NOT NULL,
  file_type ENUM('pdf', 'jpg', 'jpeg', 'png') NOT NULL,
  total_records INT DEFAULT 0,
  imported_records INT DEFAULT 0,
  skipped_records INT DEFAULT 0,
  status ENUM('success', 'failed') DEFAULT 'success',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (exam_session_id) REFERENCES exam_sessions(exam_session_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (uploaded_by) REFERENCES admin_users(admin_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------
-- 14. ocr_extractions
-- -------------------------------------------------
CREATE TABLE ocr_extractions (
  extraction_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  import_id BIGINT NOT NULL,
  raw_text TEXT,
  extracted_json JSON,
  confidence_score DECIMAL(5,2) DEFAULT 0.00,
  validation_status ENUM('pending', 'validated', 'rejected') DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (import_id) REFERENCES import_logs(import_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------
-- 15. system_settings
-- -------------------------------------------------
CREATE TABLE system_settings (
  setting_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  setting_key VARCHAR(100) NOT NULL UNIQUE,
  setting_value VARCHAR(255) NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- -------------------------------------------------
-- Indexes
-- -------------------------------------------------
CREATE INDEX idx_department_code ON departments(department_code);
CREATE INDEX idx_batch_department ON batches(department_id);
CREATE INDEX idx_faculty_department ON faculty(department_id);
CREATE INDEX idx_session_batch ON exam_sessions(batch_id);
CREATE INDEX idx_subject_session ON subjects(exam_session_id);
CREATE INDEX idx_student_batch ON students(batch_id);
CREATE INDEX idx_result_student ON results(student_id);
CREATE INDEX idx_exam_session ON results(exam_session_id);
CREATE INDEX idx_subject_result_result ON subject_results(result_id);
CREATE INDEX idx_revaluation_subject_result ON revaluation_results(subject_result_id);
CREATE INDEX idx_import_session ON import_logs(exam_session_id);
CREATE INDEX idx_import_uploader ON import_logs(uploaded_by);
CREATE INDEX idx_ocr_import ON ocr_extractions(import_id);
CREATE INDEX idx_student_usn ON students(usn);

-- -------------------------------------------------
-- View: effective_student_results-- -------------------------------------------------
CREATE VIEW effective_student_results AS
SELECT 
  rr.result_id,
  rr.student_id,
  rr.exam_session_id,
  srs.subject_id,
  COALESCE(rr_rev.revised_marks, srs.marks) AS effective_marks,
  COALESCE(rr_rev.revised_grade, srs.grade) AS effective_grade,
  COALESCE(rr_rev.revised_internal_marks, srs.internal_marks) AS effective_internal_marks,
  COALESCE(rr_rev.revised_external_marks, srs.external_marks) AS effective_external_marks,
  COALESCE(rr_rev.revised_marks, srs.marks) AS effective_total_marks,
  COALESCE(rr_rev.revised_status, srs.result_status) AS effective_result,
  rr.result_status,
  rr.cgpa,
  rr.sgpa,
  rr.failed_subject_count,
  rr.created_at
FROM results rr
JOIN subject_results srs ON rr.result_id = srs.result_id
LEFT JOIN revaluation_results rr_rev ON srs.subject_result_id = rr_rev.subject_result_id
  AND rr_rev.revaluation_status = 'approved' AND rr_rev.is_effective = 1
  AND rr_rev.revaluation_no = (SELECT MAX(pick.revaluation_no) FROM revaluation_results pick
    WHERE pick.subject_result_id = srs.subject_result_id AND pick.revaluation_status = 'approved' AND pick.is_effective = 1);

-- --------------------------------------------------- Trigger: Auto-update updated_at for soft delete safety
-- -------------------------------------------------
DELIMITER //
CREATE TRIGGER before_update_student  BEFORE UPDATE ON students
  FOR EACH ROW
  BEGIN
    SET NEW.updated_at = CURRENT_TIMESTAMP;
  END//
DELIMITER ;

DELIMITER //
CREATE TRIGGER before_update_faculty
  BEFORE UPDATE ON faculty
  FOR EACH ROW
  BEGIN
    SET NEW.updated_at = CURRENT_TIMESTAMP;
  END//
DELIMITER ;

DELIMITER //
CREATE TRIGGER before_update_admin  BEFORE UPDATE ON admin_users
  FOR EACH ROW
  BEGIN
    SET NEW.updated_at = CURRENT_TIMESTAMP;
  END//
DELIMITER ;</arg_value>
<arg_key>task_progress</arg_key>
<arg_value>
- [x] Read Subject model
- [x] Read ExamSession model
- [x] Read Result model
- [x] Update Subject model uniqueness
- [x] Update ExamSession model uniqueness
- [x] Make SGPA/CGPA nullable
- [x] Extend RevaluationResult with metadata
- [x] Fix effective_student_results view
- [ ] Verify subject-faculty relationship
- [ ] Add missing indexes
- [ ] Update Sequelize models
- [ ] Create migration files
</arg_value>
</tool_call>
