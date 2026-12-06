import { PRIORITY_COLORS, RESULT_COLORS, TYPE_LABELS } from '../../utils/constants';
import { capitalize } from '../../utils/format';
import { ROLE_LABELS } from '../../utils/permissions';

// Colour is never the only signal: every badge has a text label too.
export function ResultBadge({ status }) {
  const value = status ?? 'untested';
  return (
    <span className="badge badge-dot" style={{ '--dot': RESULT_COLORS[value] }}>
      {capitalize(value)}
    </span>
  );
}

const LEVEL = { low: 1, medium: 2, high: 3, critical: 4 };

export function PriorityBadge({ priority }) {
  return (
    <span className="prio" style={{ '--prio-color': PRIORITY_COLORS[priority] }} title={`${capitalize(priority)} priority`}>
      <span className="prio-bars" aria-hidden>
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={n <= LEVEL[priority] ? 'on' : ''} />
        ))}
      </span>
      {priority}
    </span>
  );
}

export const TypeBadge = ({ type }) => <span className="badge badge-outline">{TYPE_LABELS[type] ?? type}</span>;

const CASE_STATUS = { draft: 'var(--st-blocked)', ready: 'var(--st-passed)', deprecated: 'var(--st-skipped)' };
export const CaseStatusBadge = ({ status }) => (
  <span className="badge badge-dot" style={{ '--dot': CASE_STATUS[status] }}>
    {capitalize(status)}
  </span>
);

const SEVERITY = { blocker: 'var(--st-failed)', critical: '#f18a59', major: 'var(--st-blocked)', minor: 'var(--st-skipped)' };
export const SeverityBadge = ({ severity }) => (
  <span className="badge badge-dot" style={{ '--dot': SEVERITY[severity] }}>
    {capitalize(severity)}
  </span>
);

const DEFECT_STATUS = { open: 'var(--st-failed)', 'in-progress': 'var(--st-pending)', resolved: 'var(--st-passed)', closed: 'var(--st-skipped)' };
export const DefectStatusBadge = ({ status }) => (
  <span className="badge badge-dot" style={{ '--dot': DEFECT_STATUS[status] }}>
    {capitalize(status.replace('-', ' '))}
  </span>
);

const RUN_STATUS = { 'in-progress': 'var(--st-pending)', completed: 'var(--st-passed)', aborted: 'var(--st-skipped)' };
export const RunStatusBadge = ({ status }) => (
  <span className="badge badge-dot" style={{ '--dot': RUN_STATUS[status] }}>
    {capitalize(status.replace('-', ' '))}
  </span>
);

const PROJECT_STATUS = { active: 'var(--st-passed)', 'on-hold': 'var(--st-blocked)', completed: 'var(--st-pending)', archived: 'var(--st-skipped)' };
export const ProjectStatusBadge = ({ status }) => (
  <span className="badge badge-dot" style={{ '--dot': PROJECT_STATUS[status] }}>
    {capitalize(status.replace('-', ' '))}
  </span>
);

export const RoleBadge = ({ role }) => <span className="badge">{ROLE_LABELS[role] ?? role}</span>;
