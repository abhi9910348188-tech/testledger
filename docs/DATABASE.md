# Database schema

PostgreSQL 14+. The schema lives in [`backend/src/db/migrations/001_initial_schema.sql`](../backend/src/db/migrations/001_initial_schema.sql) and is applied by `npm run db:migrate`, which records applied files in `schema_migrations` so it is safe to re-run.

## Entity relationships

```mermaid
erDiagram
    users ||--o{ refresh_tokens : "has sessions"
    users ||--o{ project_members : "belongs to"
    projects ||--o{ project_members : "has"
    projects ||--o{ test_cases : contains
    projects ||--o{ test_suites : contains
    projects ||--o{ test_runs : contains
    projects ||--o{ defects : tracks
    projects ||--o{ audit_logs : "activity"

    test_cases ||--o{ test_steps : "ordered steps"
    test_cases ||--o{ test_case_versions : "snapshots"
    test_cases ||--o{ test_case_comments : discussion
    test_cases ||--o{ test_suite_cases : "in suites"
    test_suites ||--o{ test_suite_cases : groups

    test_suites |o--o{ test_runs : "run of"
    test_runs ||--o{ test_executions : includes
    test_cases ||--o{ test_executions : "executed as"
    test_executions ||--o{ execution_attachments : evidence
    test_executions |o--o{ defects : "raised from"
    test_cases |o--o{ defects : "linked to"

    users {
        int id PK
        citext email UK
        varchar role "admin | test-lead | tester | read-only"
        boolean is_active
    }
    projects {
        int id PK
        varchar name
        varchar status "active | on-hold | completed | archived"
    }
    test_cases {
        int id PK
        int project_id FK
        varchar priority "low | medium | high | critical"
        varchar type "functional | integration | regression | smoke | ui | api"
        varchar status "draft | ready | deprecated"
        text_array tags
        int assigned_to FK
        int version
        tsvector search_vector "generated"
    }
    test_runs {
        int id PK
        int project_id FK
        int suite_id FK "nullable"
        varchar status "in-progress | completed | aborted"
    }
    test_executions {
        int id PK
        int test_case_id FK
        int run_id FK "nullable: ad-hoc"
        varchar status "pending | passed | failed | blocked | skipped"
        jsonb step_results
        int assigned_to FK
        int executed_by FK
    }
    defects {
        int id PK
        int execution_id FK "nullable"
        varchar severity "minor | major | critical | blocker"
        varchar status "open | in-progress | resolved | closed"
    }
```

## Tables

### Users and auth

| Table | Purpose | Notes |
|---|---|---|
| `users` | Accounts and roles | `email` is `CITEXT`, so `Admin@x.dev` and `admin@x.dev` are the same user. `role` has a `CHECK` constraint. Deactivated users (`is_active = false`) can't sign in. |
| `refresh_tokens` | One row per session | Stores the **SHA-256 hash** of the token, never the token. `revoked_at` is set on rotation and logout. A revoked token presented again means it was stolen, and all of that user's sessions are revoked. |

### Projects

| Table | Purpose | Notes |
|---|---|---|
| `projects` | Top-level container | Everything else hangs off a project with `ON DELETE CASCADE`. |
| `project_members` | Who can see a project | Composite PK `(project_id, user_id)`. Admins see all projects, and everyone else only sees projects they are a member of. |

### Test design

| Table | Purpose | Notes |
|---|---|---|
| `test_cases` | The test cases | `tags TEXT[]` with a GIN index. `search_vector` is a **generated column** (title weighted A, description weighted B), so search can't drift out of sync with the data. `version` goes up on every edit. |
| `test_steps` | Ordered steps | `UNIQUE (test_case_id, step_number)`. Steps are replaced as a set on update, inside the same transaction as the case. |
| `test_case_versions` | Edit history | A `JSONB` snapshot of the case and its steps *before* each edit, keyed `(test_case_id, version)`. |
| `test_case_comments` | Discussion on a case | |
| `test_suites` | Named groups of cases | `UNIQUE (project_id, name)`. |
| `test_suite_cases` | Many-to-many case ↔ suite | `position` keeps the order of cases within a suite. A case can be in several suites. |

### Execution

| Table | Purpose | Notes |
|---|---|---|
| `test_runs` | One execution session, e.g. "Release 2.4.0 smoke" | Optional `suite_id`. When the last pending execution in a run is recorded, the run is marked `completed`. |
| `test_executions` | One result of one case | Starting a run inserts a `pending` row per case. `step_results` is a JSONB array of `{ stepNumber, status, actualResult }`. `run_id` is nullable so a case can also be executed ad-hoc from its own page. `project_id` is copied in on purpose so analytics never need a join through `test_cases`. |
| `execution_attachments` | Screenshots and logs | Only metadata is stored here. Files sit on disk under a random `stored_name`. |
| `defects` | Bugs found while testing | Linked to the case and, when raised from a failure, to the exact execution. |

### Audit

| Table | Purpose | Notes |
|---|---|---|
| `audit_logs` | Who did what, when | `entity_type`, `entity_id`, `action`, and a `details` JSONB (for example, which fields changed). Written by services at the same point as the change. Powers the Activity page and each case's history. |

## Indexes and why they exist

| Index | Serves |
|---|---|
| `idx_test_cases_project`, `(project_id, priority)`, `(project_id, type)` | The test case list and its most common filters |
| `idx_test_cases_updated (project_id, updated_at DESC)` | Default sort of the list |
| `idx_test_cases_tags` **GIN** | `tags && ARRAY[...]` tag filters |
| `idx_test_cases_search` **GIN** | Full-text search with `search_vector @@ plainto_tsquery(...)` (plus a title `ILIKE` fallback for partial words) |
| `idx_test_cases_assigned_to` | *My work* and assignee filters |
| `idx_executions_case (test_case_id, executed_at DESC)` | "Latest result per case": a `LATERAL ... ORDER BY executed_at DESC LIMIT 1` that reads one index entry per case |
| `idx_executions_project_status`, `(project_id, executed_at)` | Dashboard counts and the 30-day trend |
| `idx_executions_run`, `idx_executions_assignee (assigned_to, status)` | Run workspace and a tester's pending queue |
| `idx_defects_project_status`, `idx_defects_case` | Defect list and defect density per case |
| `idx_audit_project_date`, `idx_audit_entity` | Activity feed and per-entity history |
| `idx_suite_cases_case` | "Which suites is this case in?" (the PK already covers suite → cases) |
| `idx_refresh_tokens_user`, `idx_project_members_user` | Revoking all sessions; listing a user's projects |

## Integrity rules

- **Foreign keys everywhere.** Ownership links (`project_id`, `test_case_id`, `run_id`, …) use `ON DELETE CASCADE`. "Who did it" links (`created_by`, `executed_by`, `assigned_to`, …) use `ON DELETE SET NULL`, so removing a user never deletes test history.
- **Enums as `CHECK` constraints** rather than Postgres `ENUM` types: they are easier to change in a migration, and the API validates the same lists with zod first.
- **`updated_at` triggers** on every mutable table, so the application code can't forget to set it.
- **Multi-row writes run in transactions** (`withTransaction` in `config/db.js`): creating a case with its steps and suites, editing a case plus its version snapshot, starting a run plus its pending executions, CSV import.

## Example: the "latest result per case" query

This drives the status donut, coverage, suite reports and the *Last result* column:

```sql
SELECT tc.id, le.status
FROM test_cases tc
LEFT JOIN LATERAL (
  SELECT e.status
  FROM test_executions e
  WHERE e.test_case_id = tc.id AND e.status <> 'pending'
  ORDER BY e.executed_at DESC NULLS LAST, e.id DESC
  LIMIT 1
) le ON TRUE
WHERE tc.project_id = $1 AND tc.status <> 'deprecated';
```

With `idx_executions_case` this is one index lookup per case, no matter how much history exists.
