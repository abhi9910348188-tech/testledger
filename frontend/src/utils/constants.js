export const PRIORITIES = ['critical', 'high', 'medium', 'low'];
export const TYPES = ['functional', 'integration', 'regression', 'smoke', 'ui', 'api'];
export const CASE_STATUSES = ['draft', 'ready', 'deprecated'];
export const RESULTS = ['passed', 'failed', 'blocked', 'skipped'];
export const SEVERITIES = ['blocker', 'critical', 'major', 'minor'];
export const DEFECT_STATUSES = ['open', 'in-progress', 'resolved', 'closed'];
export const PROJECT_STATUSES = ['active', 'on-hold', 'completed', 'archived'];

export const TYPE_LABELS = {
  functional: 'Functional',
  integration: 'Integration',
  regression: 'Regression',
  smoke: 'Smoke',
  ui: 'UI',
  api: 'API',
};

// CSS variables so the colours follow the theme
export const RESULT_COLORS = {
  passed: 'var(--st-passed)',
  failed: 'var(--st-failed)',
  blocked: 'var(--st-blocked)',
  skipped: 'var(--st-skipped)',
  pending: 'var(--st-pending)',
  untested: 'var(--st-skipped)',
};

export const PRIORITY_COLORS = {
  critical: 'var(--st-failed)',
  high: '#f18a59',
  medium: 'var(--st-pending)',
  low: 'var(--text-3)',
};
