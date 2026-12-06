-- TestLedger initial schema

CREATE EXTENSION IF NOT EXISTS citext;

-- Small helper so every table gets an auto-maintained updated_at
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- Users & auth
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id             SERIAL PRIMARY KEY,
  name           VARCHAR(100) NOT NULL,
  email          CITEXT NOT NULL UNIQUE,
  password_hash  VARCHAR(255) NOT NULL,
  role           VARCHAR(20) NOT NULL DEFAULT 'tester'
                 CHECK (role IN ('admin', 'test-lead', 'tester', 'read-only')),
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at  TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_users_role ON users(role);

CREATE TABLE refresh_tokens (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  CHAR(64) NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);

-- ---------------------------------------------------------------------------
-- Projects
-- ---------------------------------------------------------------------------
CREATE TABLE projects (
  id           SERIAL PRIMARY KEY,
  name         VARCHAR(150) NOT NULL,
  description  TEXT,
  version      VARCHAR(30),
  status       VARCHAR(20) NOT NULL DEFAULT 'active'
               CHECK (status IN ('active', 'on-hold', 'completed', 'archived')),
  created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_projects_status ON projects(status);

CREATE TABLE project_members (
  project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  added_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  added_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (project_id, user_id)
);
CREATE INDEX idx_project_members_user ON project_members(user_id);

-- ---------------------------------------------------------------------------
-- Test cases & steps
-- ---------------------------------------------------------------------------
CREATE TABLE test_cases (
  id              SERIAL PRIMARY KEY,
  project_id      INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title           VARCHAR(255) NOT NULL,
  description     TEXT,
  priority        VARCHAR(10) NOT NULL DEFAULT 'medium'
                  CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  type            VARCHAR(20) NOT NULL DEFAULT 'functional'
                  CHECK (type IN ('functional', 'integration', 'regression', 'smoke', 'ui', 'api')),
  status          VARCHAR(15) NOT NULL DEFAULT 'ready'
                  CHECK (status IN ('draft', 'ready', 'deprecated')),
  preconditions   TEXT,
  postconditions  TEXT,
  tags            TEXT[] NOT NULL DEFAULT '{}',
  assigned_to     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  version         INTEGER NOT NULL DEFAULT 1,
  created_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  search_vector   TSVECTOR GENERATED ALWAYS AS (
                    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
                    setweight(to_tsvector('english', coalesce(description, '')), 'B')
                  ) STORED
);
CREATE INDEX idx_test_cases_project ON test_cases(project_id);
CREATE INDEX idx_test_cases_project_priority ON test_cases(project_id, priority);
CREATE INDEX idx_test_cases_project_type ON test_cases(project_id, type);
CREATE INDEX idx_test_cases_assigned_to ON test_cases(assigned_to);
CREATE INDEX idx_test_cases_tags ON test_cases USING GIN (tags);
CREATE INDEX idx_test_cases_search ON test_cases USING GIN (search_vector);
CREATE INDEX idx_test_cases_updated ON test_cases(project_id, updated_at DESC);

CREATE TABLE test_steps (
  id               SERIAL PRIMARY KEY,
  test_case_id     INTEGER NOT NULL REFERENCES test_cases(id) ON DELETE CASCADE,
  step_number      SMALLINT NOT NULL,
  action           TEXT NOT NULL,
  expected_result  TEXT NOT NULL,
  UNIQUE (test_case_id, step_number)
);

-- Snapshot of a test case taken every time it is edited (bonus: versioning)
CREATE TABLE test_case_versions (
  id            SERIAL PRIMARY KEY,
  test_case_id  INTEGER NOT NULL REFERENCES test_cases(id) ON DELETE CASCADE,
  version       INTEGER NOT NULL,
  snapshot      JSONB NOT NULL,
  changed_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (test_case_id, version)
);

CREATE TABLE test_case_comments (
  id            SERIAL PRIMARY KEY,
  test_case_id  INTEGER NOT NULL REFERENCES test_cases(id) ON DELETE CASCADE,
  user_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  body          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_tc_comments_case ON test_case_comments(test_case_id, created_at);

-- ---------------------------------------------------------------------------
-- Suites
-- ---------------------------------------------------------------------------
CREATE TABLE test_suites (
  id           SERIAL PRIMARY KEY,
  project_id   INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name         VARCHAR(150) NOT NULL,
  description  TEXT,
  created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, name)
);

CREATE TABLE test_suite_cases (
  suite_id      INTEGER NOT NULL REFERENCES test_suites(id) ON DELETE CASCADE,
  test_case_id  INTEGER NOT NULL REFERENCES test_cases(id) ON DELETE CASCADE,
  position      INTEGER NOT NULL DEFAULT 0,
  added_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (suite_id, test_case_id)
);
CREATE INDEX idx_suite_cases_case ON test_suite_cases(test_case_id);

-- ---------------------------------------------------------------------------
-- Execution
-- ---------------------------------------------------------------------------
-- A run groups executions together, e.g. "Run the Smoke suite on build 2.3"
CREATE TABLE test_runs (
  id            SERIAL PRIMARY KEY,
  project_id    INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  suite_id      INTEGER REFERENCES test_suites(id) ON DELETE SET NULL,
  name          VARCHAR(150) NOT NULL,
  status        VARCHAR(15) NOT NULL DEFAULT 'in-progress'
                CHECK (status IN ('in-progress', 'completed', 'aborted')),
  started_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at  TIMESTAMPTZ
);
CREATE INDEX idx_test_runs_project ON test_runs(project_id, started_at DESC);
CREATE INDEX idx_test_runs_suite ON test_runs(suite_id);

CREATE TABLE test_executions (
  id            SERIAL PRIMARY KEY,
  test_case_id  INTEGER NOT NULL REFERENCES test_cases(id) ON DELETE CASCADE,
  project_id    INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  run_id        INTEGER REFERENCES test_runs(id) ON DELETE CASCADE,
  status        VARCHAR(10) NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'passed', 'failed', 'blocked', 'skipped')),
  assigned_to   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  executed_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  comments      TEXT,
  step_results  JSONB NOT NULL DEFAULT '[]',
  duration_sec  INTEGER CHECK (duration_sec IS NULL OR duration_sec >= 0),
  environment   VARCHAR(60),
  executed_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_executions_case ON test_executions(test_case_id, executed_at DESC);
CREATE INDEX idx_executions_project_status ON test_executions(project_id, status);
CREATE INDEX idx_executions_project_date ON test_executions(project_id, executed_at);
CREATE INDEX idx_executions_run ON test_executions(run_id);
CREATE INDEX idx_executions_assignee ON test_executions(assigned_to, status);

CREATE TABLE execution_attachments (
  id             SERIAL PRIMARY KEY,
  execution_id   INTEGER NOT NULL REFERENCES test_executions(id) ON DELETE CASCADE,
  original_name  VARCHAR(255) NOT NULL,
  stored_name    VARCHAR(255) NOT NULL UNIQUE,
  mime_type      VARCHAR(100) NOT NULL,
  size_bytes     INTEGER NOT NULL,
  uploaded_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_attachments_execution ON execution_attachments(execution_id);

CREATE TABLE defects (
  id             SERIAL PRIMARY KEY,
  project_id     INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  test_case_id   INTEGER REFERENCES test_cases(id) ON DELETE SET NULL,
  execution_id   INTEGER REFERENCES test_executions(id) ON DELETE SET NULL,
  title          VARCHAR(255) NOT NULL,
  description    TEXT,
  severity       VARCHAR(10) NOT NULL DEFAULT 'major'
                 CHECK (severity IN ('minor', 'major', 'critical', 'blocker')),
  status         VARCHAR(15) NOT NULL DEFAULT 'open'
                 CHECK (status IN ('open', 'in-progress', 'resolved', 'closed')),
  reported_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  assigned_to    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_defects_project_status ON defects(project_id, status);
CREATE INDEX idx_defects_case ON defects(test_case_id);

-- ---------------------------------------------------------------------------
-- Audit trail
-- ---------------------------------------------------------------------------
CREATE TABLE audit_logs (
  id           BIGSERIAL PRIMARY KEY,
  user_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  project_id   INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  entity_type  VARCHAR(30) NOT NULL,
  entity_id    INTEGER,
  action       VARCHAR(30) NOT NULL,
  details      JSONB NOT NULL DEFAULT '{}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_project_date ON audit_logs(project_id, created_at DESC);
CREATE INDEX idx_audit_entity ON audit_logs(entity_type, entity_id);

-- updated_at triggers
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_projects_updated BEFORE UPDATE ON projects
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_test_cases_updated BEFORE UPDATE ON test_cases
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_test_suites_updated BEFORE UPDATE ON test_suites
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_test_executions_updated BEFORE UPDATE ON test_executions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_defects_updated BEFORE UPDATE ON defects
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
