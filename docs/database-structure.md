# Database Structure

This is the schema reference. The current product and data-integrity contract is
summarized in the [Current System Guide](current-system-guide.md); migrations
and Sequelize models remain authoritative for deployed structure.

## Faculty account extension (29 October 2026)

Migration `20261029100000-faculty-account-access.js` extends the login role enum
with `faculty`, adds a nullable unique `admin_users.faculty_id` foreign key, and
adds an invitation faculty reference. Existing administrator roles are preserved;
unaccepted legacy invitations without a faculty reference are revoked.

An active faculty login links to one existing active faculty record. Account
creation/consumption is transactional and the unique faculty key prevents duplicate
activation. Phone inputs and SMS verification are retired. Historical mobile
columns and the legacy OTP enum value remain for compatibility, not active use.
See [Faculty access](faculty-access.md) for the current lifecycle and permissions.

## Revaluation component extension (24 October 2026)

Migration `20261024170000-revaluation-components.js` adds nullable INTEGER
`revised_internal_marks` and `revised_external_marks` to `revaluation_results`.
`revised_marks` remains the approved total; no duplicate total column is added.
Existing IDs, event states, source metadata, timestamps, indexes and foreign keys
are preserved; the migration leaves historical component fields NULL without backfill.
Rollback is refused once revised component evidence has been stored.

This migration only adds component storage. The current review UI is documented
in [Extraction](result-extraction.md). Backend approval saves
explicit revised component evidence through `revaluationComponentEvidence`.
Recognized VTU nine-column cards provide revised external marks in Final Marks;
ordinary Internal Marks remains carried original IA and is not stored as revised
IA. Other formats need explicit normalized revised-component evidence; missing
components remain NULL. Range checks, stale review protection, exact attempt
matching and existing passing rules still run before saving. No GPA recalculation
is introduced.

The explicitly authorized maintenance correction for event 8/import 77 changed
only revised_external_marks from NULL to 20, with activity log entry 1 under
administrator 1. The source document hash, stored approved review, original
academic snapshot, event fingerprint and component/total consistency were checked
under locks. All other event fields and original academic records were unchanged.
The maintenance script defaults to dry run and refuses already-populated fields.

Consolidated reports can read already-stored revised components from approved
effective events without changing the existing table layout. When explicit
revised components plus original fallbacks reconcile with the authoritative
total, the existing EX/IA/T cells show those effective values numerically.
Report mark cells contain values only. For total-only or unreconciled events,
component cells are unavailable rather than misleading; missing revised
components are never inferred. This report read path does not populate columns
or change the upload/approval workflow.

`effective_student_results` retains its historical columns and adds
`effective_internal_marks`, `effective_external_marks`, `effective_total_marks`
and `effective_result`. Only approved effective events participate, with latest
event number resolving duplicates. Missing components fall back to the original
SubjectResult. Parent GPA columns stay stored original values, not effective GPA.

Reviewed on 1 January 2027 against Sequelize models and migration sources.
This reference does not assert that a particular deployed database has applied
every migration. Run migration status checks before deployment.

## Authoritative Sources

- `migrations/`: installed schema evolution and constraints.
- `database/models/`: application field/association definitions.
- `database/schema.sql`: older reference snapshot, not a safe upgrade/reset script;
  later migration-defined account and academic fields may be absent.
- Sequelize's migration metadata and the installed MySQL schema: actual state.

Use `npm run migrate` for pending changes after a backup. No migration, seed or
database write is required merely to update this documentation.

## Domain Tables

| Table | Purpose |
| --- | --- |
| `departments`, `batches` | Department affiliation and course/cohort years |
| `admin_users` | Administrator/Faculty login accounts; optional unique link to a faculty identity |
| `admin_otps` | Email-change and password-reset challenges; legacy mobile rows retained |
| `account_invitations` | Hashed, expiring, single-use invitations bound to faculty and email |
| `faculty`, `subject_faculty` | Teaching faculty and many-to-many offering assignments |
| `exam_sessions` | Batch + academic semester + structured examination start/end month and year |
| `academic_courses` | Stable batch/semester/course identity, definition and Required Courses review |
| `subjects` | Session-specific course offerings |
| `students` | Student identity, batch, category, status and soft-delete timestamp |
| `results` | Per-student/session/attempt headers and stored GPA provenance |
| `subject_results` | Original subject attempt outcomes and component/grade snapshots |
| `revaluation_results` | Historical proposed/approved/rejected revaluation ledger events |
| `import_logs`, `ocr_extractions` | Upload/extraction/review staging, not authoritative academic outcomes |
| `system_settings`, `setting_audits` | Allowlisted branding settings and configuration change history |

There are 18 exported models, including OTP and invitation storage. The initial schema also defines
`activity_logs`; it has no exported domain model in the current loader.
The session-store table and Sequelize migration metadata are infrastructure,
not additional student/result workflow models.

## Important Keys and Invariants

- `ExamSession` maps to `exam_sessions`, primary key `exam_session_id`.
  `results`, `subjects`, and `import_logs` use that same foreign-key name.
  `subject_faculty` has no direct examination-session column; its subject supplies
  the context. OCR extraction has an import FK, not a direct exam-session FK.
  Login storage still uses its unrelated `sessions.session_id`.
- The rename migration uses MySQL 8 metadata renames, preserving numeric IDs,
  AUTO_INCREMENT, FK actions, index definitions and period checks. The
  `effective_student_results` view is redefined with the renamed ID column while
  retaining its existing outcome expressions. Existing audit payloads are not
  rewritten. Historical constraint/index names are retained intentionally.

- `admin_users`: unique username/email/UUID and optional faculty ID. Faculty roles
  require an active linked faculty record at the application boundary.
- `account_invitations`: unique token hash; faculty/email binding, inviter, expiry,
  acceptance/revocation and temporary registration state.
- `subjects`: unique offering code within a session, not globally unique.
- `exam_sessions`: unique batch/semester/start-month/start-year/end-month/end-year
  combination. `exam_session` and `exam_year` are retained compatibility values
  derived from the start period; the structured fields are authoritative.
- `academic_courses`: unique batch/semester/exact normalized subject code.
- `subject_faculty`: unique subject/faculty pair; more than two faculty supported.
- `students`: unique USN/email/UUID; soft deletion does not release those keys.
- `results`: unique student/session/attempt number. New entries use REGULAR or
  BACKLOG; legacy SUPPLEMENTARY/REPEAT remain readable. New attempt numbering
  continues per student/academic semester across sessions: REGULAR 1, BACKLOG 2,
  3 and onward. Legacy session-scoped numbers are preserved. Semester numbering
  is enforced by locked application validation; the existing database index remains.
- `subject_results`: unique result/subject pair.
- `revaluation_results`: unique subject-result/event number, with reviewer and
  effective-state provenance. Multiple historical events may exist.
- `system_settings`: unique setting key. Setting audit stores actor/key/old/new
  values and chronological metadata; it does not store credentials.

Student model setters trim/uppercase USNs and names and lowercase emails.
Normalization migrations address existing stored identities; they are not
equivalent to a database-wide automatic normalization trigger for raw SQL.

## Marks, GPA and History

Subject offerings carry credits and internal/external/total maxima, including
valid zero component maxima. Original SubjectResults store component marks,
canonical total/status/grade and optional grade-point, credit, course and grading
scheme snapshots.

Result SGPA/CGPA are nullable `DECIMAL(4,2)` values. `sgpa_source`, `cgpa_source`,
`cgpa_is_cumulative` and scheme metadata distinguish certified calculation from
legacy/unknown provenance. Missing evidence is not stored as a fabricated zero.
Snapshots are not rewritten merely because a later retake or revaluation exists.
GPA presentation uses `public/js/gpa-format.js`: valid values display exactly two
decimal places, while missing/invalid values retain an unavailable marker. This
formatter is not used for database writes, numeric API values or calculations.
MySQL/Sequelize may return DECIMAL values as decimal strings to avoid precision
loss; that driver representation does not change the numeric SQL column type.

REGULAR imports require reviewed Required Courses and previous original cards as
defined by the workflow. These application-level checks supplement database
foreign keys/unique constraints; a schema diagram alone does not enforce them.

## Revaluation and Effective Data

SubjectResult has many historical revaluation events, not a one-to-one revision.
Approval serializes changes and demotes the prior effective event as needed.
Reports/Analytics use the highest-numbered approved effective event per original
SubjectResult and fall back to originals. Original rows and stored header GPA
remain unchanged.

The migration-defined `effective_student_results` view joins on effective state.
Do not assume that view alone implements every repository approval/deduplication
guard; current report/academic repositories explicitly enforce their overlay.
OCR `extracted_json` contains proposals, validation state and stage diagnostics,
not persisted academic truth.

## Migration Groups

- Initial schema and 2023 constraints/metadata.
- August/September 2026: component maxima, attempts, revaluation ledger and
  session-scoped subject-code uniqueness.
- October 2026: student category changes, subject components, stable academic
  courses/Required Courses and GPA provenance, Settings audit.
- 15 October 2026: student USN, email and name normalization.

See exact ordered files in `migrations/`. Some history-preserving migrations
refuse destructive rollback. Foreign-key delete actions vary by relationship;
do not assume all entities cascade or all deletes are physically removed.
See [Entity Relationships](er-diagram.md) and
[Academic Result Semantics](academic-result-semantics.md).
