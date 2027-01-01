# SRAAS Current System Guide

Reviewed on 1 January 2027. This is the current product and maintenance guide
for the Student Result Automation & Analytics System (SRAAS). It describes the
active user-facing terminology and workflows; dated audit reports remain useful
for historical findings and earlier verification snapshots.

## Product identity

The product name is **SRAAS**, expanded as **Student Result Automation & Analytics
System**. The same identity is used in the workspace header, public pages,
authentication pages, account-access page, browser title icon and report-facing
branding.

The reusable logo is `public/images/sraas-logo.svg`. It combines the SRAAS blue
to violet background with academic growth imagery: rising result bars, an upward
arrow, and a graduation cap. The browser favicon and application branding point
to this same asset with a cache-busting version query.

## What the system does

SRAAS manages the academic workflow from configuration through reporting:

1. Configure batches, examination sessions, examination subjects and verified
   **Required Courses**.
2. Maintain students and faculty access.
3. Upload and review original result cards or revaluation cards.
4. Validate evidence before importing or approving academic changes.
5. Analyze outcomes through the Dashboard, Analytics pages and formal Reports.
6. Export or print supported reports without rewriting stored academic history.

The application uses Express, EJS, Sequelize, MySQL, Chart.js and local OCR
libraries. Optional hybrid extraction can use the configured VLM/LLM provider;
local Tesseract processing remains available.

## Roles and access

### Administrator

Administrators manage batches, examination sessions, subjects, Required Courses,
students, faculty assignments, uploads, revaluation approvals, settings and
reports.

### Faculty

Faculty accounts are linked to existing faculty records. Faculty can view the
Dashboard, Analytics, Reports and personal Settings. Faculty access is read-only
for institutional academic data. Administrators can activate or deactivate
faculty accounts without deleting their assignments or historical reports.

### Student self-service

Student self-service is not implemented. Student records are managed through
the administrator-controlled Student Repository.

## Academic setup and Required Courses

The Required Courses page is integrated into Subjects rather than exposed as a
separate top-level sidebar destination.

- Examination Subjects: `/subjects?tab=subjects`
- Required Courses: `/subjects?tab=required-courses`
- Required-course editing: `/subjects/required-courses/edit`
- Legacy `/subjects/courses` links redirect to the integrated Required Courses
  tab while preserving compatible batch and semester filters.

Required Courses are verified per batch and academic semester. Unchecking a
course excludes it from the verified required-course set for that semester; it
does not delete the course, its offering, or saved result history. Existing
historical results remain protected. A later regular import uses the verified
Required Courses set for completeness validation, while partial retakes are
validated against their attempted-subject scope.

The database field `roster_verified` and historical migration terminology remain
unchanged intentionally. They are internal compatibility fields, not current
user-facing terminology.

## Result and revaluation workflow

### Original result cards

1. Select the batch and examination session.
2. Upload a PDF, PNG, JPG or JPEG card within the configured size and decoding
   limits.
3. Review extracted identity, attempt, subjects and marks.
4. Validate the card. Registration, scope, duplicate, chronology, identity and
   academic checks run before preview/import.
5. Review the validated preview and explicitly import the result.

Extraction does not write academic results. Failed or uncertain evidence remains
available for review, correction or replacement.

### Revaluation cards

Revaluation starts from a saved result attempt. Extraction opens an editable
review; Validate must succeed before approval. Approval records a separate
effective event and preserves the original result, stored GPA and historical
record.

Original Result uses the selected saved attempt. Effective Result applies only
approved active revaluation evidence for that attempt. Pending, rejected or
inactive events do not change the effective view.

## Dashboard behavior

Dashboard filters are Batch, Semester and Exam Session. Changing a dropdown is
an intentional in-page data refresh, not a full browser navigation:

- `dashboard.js` intercepts the change event.
- The page requests updated analytics and topper data through Dashboard APIs.
- Cards, charts, tables, context text and report links update in place.
- A short loading state and accessible status message are shown while data is
  loading.
- Existing selections are preserved unless a dependent selection becomes
  invalid, such as changing Batch and clearing an unavailable Session.

This behavior avoids losing the dashboard layout and avoids a needless full page
reload. The small `Subject Chart` sort dropdown only re-renders that chart.

## Analytics and reports

Analytics routes are organized under `/analytics`:

| Page | Route |
| --- | --- |
| Overview | `/analytics/overview` |
| Students | `/analytics/students` |
| Toppers | `/analytics/toppers` |
| Failed Students | `/analytics/failed` |
| Subject Analysis | `/analytics/subjects` |
| Semester Analysis | `/analytics/semesters` |
| Progress / Backlog Trends | `/analytics/progress` |
| Revaluation Analysis | `/analytics/revaluation` |

Charts use the shared `public/js/analytics/charts.js` toolkit. It provides
theme-aware colors, empty states, tooltip formatting, responsive sizing and
consistent interaction behavior. Horizontal subject bars use exact bar
hit-testing so a tooltip identifies the bar actually under the pointer.

The Progress / Backlog Trends page shows completion status, backlog clearance,
undetermined classifications, course-level backlog details and attention links.
Semester Completion Trends uses stacked bars with deliberately reduced bar
thickness so separate semesters remain visually distinct.

Formal reports are available under `/reports` and include Student Result, Class
Result, Subject Result, Consolidated Result, Toppers, All Students Progress,
Result Analysis and Revaluation. CSV and browser Print / Save as PDF are
available according to each report contract. Native XLSX export is available for
the Consolidated report only; CSV does not embed chart images.

## Data integrity rules

- Historical result rows and stored SGPA/CGPA are not rewritten by presentation
  changes or Required Courses edits.
- Stable course identity is based on batch, academic semester and normalized
  course code.
- Completion and backlog status require verified academic history; missing or
  ambiguous evidence remains unavailable or Not determined.
- Database migrations are additive or explicitly protected according to their
  own migration contract. Historical migrations must not be edited.
- Uploaded documents, database credentials and environment files must not be
  committed to the repository.

## Setup and verification

From the repository root in Windows PowerShell:

```powershell
npm.cmd install
Copy-Item config/.env.example config/.env
npm.cmd run setup
npm.cmd start
```

Run the complete default test suite with:

```powershell
node --test
```

The latest completed default-suite verification on 1 January 2027 reported:

| Result | Count |
| --- | ---: |
| Total tests | 1001 |
| Passed | 986 |
| Failed | 0 |
| Skipped optional checks | 15 |

Optional MySQL, demo-database and provider checks require their explicit
environment flags and are not included in the default result above.

## Documentation map

- [Configuration](../config/README.md)
- [Initialization](../init/README.md)
- [Project Structure](project-structure.md)
- [Academic Result Semantics](academic-result-semantics.md)
- [Extraction and Upload Workflows](result-extraction.md)
- [Analytics and Reports UX](analytics-reports-ux.md)
- [Report Mode Semantics](report-mode-semantics.md)
- [Faculty Access](faculty-access.md)
- [Settings](settings-first-release.md)
- [Implementation Status](implementation-status.md)

