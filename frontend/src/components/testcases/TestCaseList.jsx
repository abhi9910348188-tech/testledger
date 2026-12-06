import { memo } from 'react';
import { FixedSizeList, areEqual } from 'react-window';
import { caseKey, timeAgo } from '../../utils/format';
import { PriorityBadge, ResultBadge, TypeBadge } from '../ui/Badges';
import Icon from '../ui/Icon';

const ROW_HEIGHT = 56;
const COLS = '28px 76px minmax(260px, 1fr) 104px 108px 104px 130px 104px';

const COLUMNS = [
  { key: 'id', label: 'ID', sortable: true },
  { key: 'title', label: 'Title', sortable: true },
  { key: 'priority', label: 'Priority', sortable: true },
  { key: 'type', label: 'Type', sortable: true },
  { key: 'last_status', label: 'Last result', sortable: true },
  { key: 'assignee', label: 'Assignee' },
  { key: 'updated_at', label: 'Updated', sortable: true },
];

// Row is memoised with react-window's areEqual so scrolling only renders
// rows entering the viewport and untouched rows never re-render.
const Row = memo(({ index, style, data }) => {
  const { rows, selected, onToggle, onOpen, selectable } = data;
  const tc = rows[index];
  const isSelected = selected.has(tc.id);

  return (
    <div
      style={style}
      className={`vt-row ${isSelected ? 'selected' : ''}`}
      onClick={() => onOpen(tc.id)}
      role="row"
      aria-selected={isSelected}
    >
      <div onClick={(e) => e.stopPropagation()}>
        {selectable && (
          <input type="checkbox" className="checkbox" checked={isSelected} onChange={() => onToggle(tc.id)} aria-label={`Select ${caseKey(tc.id)}`} />
        )}
      </div>
      <span className="mono subtle">{caseKey(tc.id)}</span>
      <div className="vt-title">
        <strong title={tc.title}>
          {tc.title}
          {tc.status !== 'ready' && <span className="badge" style={{ marginLeft: 8, height: 18 }}>{tc.status}</span>}
        </strong>
        <div className="row" style={{ gap: 4, marginTop: 2, overflow: 'hidden' }}>
          {tc.tags.slice(0, 4).map((t) => (
            <span key={t} className="tag">
              {t}
            </span>
          ))}
          <span className="subtle">{tc.stepCount} {tc.stepCount === 1 ? 'step' : 'steps'}</span>
        </div>
      </div>
      <PriorityBadge priority={tc.priority} />
      <TypeBadge type={tc.type} />
      <ResultBadge status={tc.lastResult} />
      <span className="truncate muted">{tc.assignedToName ?? <span className="subtle">Unassigned</span>}</span>
      <span className="subtle nowrap">{timeAgo(tc.updatedAt)}</span>
    </div>
  );
}, areEqual);
Row.displayName = 'TestCaseRow';

function TestCaseList({ rows, selected, onToggle, onToggleAll, onOpen, sort, onSort, selectable, height }) {
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));

  return (
    <div role="table" aria-rowcount={rows.length} style={{ '--cols': COLS, overflowX: 'auto' }}>
      <div style={{ minWidth: 1000 }}>
        <div className="vt-header" role="row">
          <div>
            {selectable && <input type="checkbox" className="checkbox" checked={allSelected} onChange={onToggleAll} aria-label="Select all on this page" />}
          </div>
          {COLUMNS.map((col) =>
            col.sortable ? (
              <button key={col.key} onClick={() => onSort(col.key)} aria-label={`Sort by ${col.label}`}>
                {col.label}
                {sort.by === col.key ? <span aria-hidden>{sort.dir === 'asc' ? '↑' : '↓'}</span> : <Icon name="sort" size={11} />}
              </button>
            ) : (
              <span key={col.key}>{col.label}</span>
            ),
          )}
        </div>
        <FixedSizeList
          height={Math.min(height, rows.length * ROW_HEIGHT) || ROW_HEIGHT}
          itemCount={rows.length}
          itemSize={ROW_HEIGHT}
          width="100%"
          overscanCount={8}
          itemData={{ rows, selected, onToggle, onOpen, selectable }}
          itemKey={(index, data) => data.rows[index].id}
        >
          {Row}
        </FixedSizeList>
      </div>
    </div>
  );
}

export default memo(TestCaseList);
