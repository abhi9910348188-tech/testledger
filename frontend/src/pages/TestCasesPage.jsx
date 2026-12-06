import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { projectsApi, saveBlob, suitesApi, testCasesApi } from '../api/endpoints';
import BulkActions from '../components/testcases/BulkActions';
import TestCaseList from '../components/testcases/TestCaseList';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/Feedback';
import Icon from '../components/ui/Icon';
import Pagination from '../components/ui/Pagination';
import { useProject } from '../context/ProjectContext';
import { useApi } from '../hooks/useApi';
import { useDebounce } from '../hooks/useDebounce';
import { CASE_STATUSES, PRIORITIES, TYPE_LABELS, TYPES } from '../utils/constants';
import { capitalize } from '../utils/format';

// the import dialog is rarely opened, so it's split out of this page's chunk
const ImportDialog = lazy(() => import('../components/testcases/ImportDialog'));

const EMPTY_FILTERS = { priority: '', type: '', status: '', lastResult: '', assignedTo: '', suiteId: '', tags: '' };

export default function TestCasesPage() {
  const { projectId, currentProject, permissions } = useProject();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [filters, setFilters] = useState({ ...EMPTY_FILTERS, suiteId: searchParams.get('suiteId') ?? '' });
  const [sort, setSort] = useState({ by: 'id', dir: 'desc' });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(100);
  const [selected, setSelected] = useState(() => new Set());
  const [hideDeprecated, setHideDeprecated] = useState(false);
  const [showImport, setShowImport] = useState(false);

  const debouncedSearch = useDebounce(search.trim());

  // reset paging + selection whenever the query changes
  useEffect(() => {
    setPage(1);
    setSelected(new Set());
  }, [projectId, debouncedSearch, filters, sort, limit]);

  useEffect(() => {
    setSearchParams(debouncedSearch ? { q: debouncedSearch } : {}, { replace: true });
  }, [debouncedSearch, setSearchParams]);

  const query = useMemo(
    () => ({ projectId, search: debouncedSearch, ...filters, sortBy: sort.by, sortDir: sort.dir, page, limit }),
    [projectId, debouncedSearch, filters, sort, page, limit],
  );

  const { data, loading, error, refetch } = useApi(() => (projectId ? testCasesApi.list(query) : Promise.resolve(null)), [query]);
  const { data: suitesRes } = useApi(() => (projectId ? suitesApi.list(projectId) : Promise.resolve(null)), [projectId]);
  const { data: membersRes } = useApi(() => (projectId ? projectsApi.members(projectId) : Promise.resolve(null)), [projectId]);
  const { data: tagsRes } = useApi(() => (projectId ? testCasesApi.tags(projectId) : Promise.resolve(null)), [projectId]);

  const suites = useMemo(() => suitesRes?.data ?? [], [suitesRes]);
  const members = useMemo(() => membersRes?.data ?? [], [membersRes]);

  // Memoised view of the loaded page: client-side toggle + per-result counts.
  // Recomputed only when the data or the toggle change, not on every keystroke
  // in the search box or on selection changes.
  const { rows, pageCounts } = useMemo(() => {
    const all = data?.data ?? [];
    const visible = hideDeprecated ? all.filter((tc) => tc.status !== 'deprecated') : all;
    const counts = visible.reduce((acc, tc) => {
      const key = tc.lastResult ?? 'untested';
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {});
    return { rows: visible, pageCounts: counts };
  }, [data, hideDeprecated]);

  // Stable handlers so memoised rows/list don't re-render needlessly
  const toggleOne = useCallback((id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    setSelected((prev) => (rows.every((r) => prev.has(r.id)) ? new Set() : new Set(rows.map((r) => r.id))));
  }, [rows]);

  const openCase = useCallback((id) => navigate(`/test-cases/${id}`), [navigate]);

  const changeSort = useCallback((by) => {
    setSort((s) => ({ by, dir: s.by === by && s.dir === 'desc' ? 'asc' : 'desc' }));
  }, []);

  const setFilter = useCallback((key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value })), []);

  const clearSelection = useCallback(() => setSelected(new Set()), []);
  const afterBulk = useCallback(() => {
    setSelected(new Set());
    refetch();
  }, [refetch]);
  const openRun = useCallback((id) => navigate(`/runs/${id}`), [navigate]);

  const exportCsv = async () => {
    try {
      const res = await testCasesApi.exportCsv({ projectId, search: debouncedSearch, ...filters });
      saveBlob(res, 'test-cases.csv');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const activeFilterCount = Object.values(filters).filter(Boolean).length + (debouncedSearch ? 1 : 0);
  const selectable = permissions.writeCases || permissions.execute;

  if (!projectId) return <EmptyState icon="folder" title="Select a project first" />;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Test cases</h1>
          <p>
            {currentProject?.name} · {data?.pagination?.total?.toLocaleString() ?? '…'} matching
          </p>
        </div>
        <div className="row">
          <button className="btn" onClick={exportCsv}>
            <Icon name="download" /> Export CSV
          </button>
          {permissions.writeCases && (
            <>
              <button className="btn" onClick={() => setShowImport(true)}>
                <Icon name="upload" /> Import
              </button>
              <Link className="btn btn-primary" to="/test-cases/new">
                <Icon name="plus" /> New test case
              </Link>
            </>
          )}
        </div>
      </div>

      {permissions.readOnly && (
        <div className="read-only-banner" style={{ marginBottom: 16 }}>
          <Icon name="eye" /> You have read-only access. You can browse and export test cases but not change them.
        </div>
      )}

      <section className="card">
        <div className="filters">
          <div style={{ position: 'relative' }}>
            <input
              className="input"
              placeholder="Search title, description, tag or TC-123"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search test cases"
              style={{ paddingLeft: 32 }}
            />
            <span style={{ position: 'absolute', left: 10, top: 9, color: 'var(--text-3)' }}>
              <Icon name="search" size={15} />
            </span>
          </div>
          <select className="select" value={filters.priority} onChange={setFilter('priority')} aria-label="Priority">
            <option value="">All priorities</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {capitalize(p)}
              </option>
            ))}
          </select>
          <select className="select" value={filters.type} onChange={setFilter('type')} aria-label="Type">
            <option value="">All types</option>
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
              </option>
            ))}
          </select>
          <select className="select" value={filters.lastResult} onChange={setFilter('lastResult')} aria-label="Last result">
            <option value="">Any result</option>
            {['passed', 'failed', 'blocked', 'skipped', 'untested'].map((r) => (
              <option key={r} value={r}>
                {capitalize(r)}
              </option>
            ))}
          </select>
          <select className="select" value={filters.status} onChange={setFilter('status')} aria-label="Status">
            <option value="">Any status</option>
            {CASE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {capitalize(s)}
              </option>
            ))}
          </select>
          <select className="select" value={filters.suiteId} onChange={setFilter('suiteId')} aria-label="Suite">
            <option value="">Any suite</option>
            {suites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select className="select" value={filters.assignedTo} onChange={setFilter('assignedTo')} aria-label="Assignee">
            <option value="">Anyone</option>
            <option value="me">Assigned to me</option>
            <option value="unassigned">Unassigned</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <select className="select" value={filters.tags} onChange={setFilter('tags')} aria-label="Tag">
            <option value="">Any tag</option>
            {(tagsRes?.data ?? []).map((t) => (
              <option key={t.tag} value={t.tag}>
                {t.tag} ({t.count})
              </option>
            ))}
          </select>
          {activeFilterCount > 0 && (
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setFilters(EMPTY_FILTERS);
                setSearch('');
              }}
            >
              Clear filters
            </button>
          )}
          <span className="spacer" />
          <label className="row subtle" style={{ cursor: 'pointer' }}>
            <input type="checkbox" className="checkbox" checked={hideDeprecated} onChange={(e) => setHideDeprecated(e.target.checked)} />
            Hide deprecated
          </label>
        </div>

        {selected.size > 0 && (
          <BulkActions
            ids={[...selected]}
            projectId={projectId}
            suites={suites}
            members={members}
            canWrite={permissions.writeCases}
            canRun={permissions.execute}
            onDone={afterBulk}
            onClear={clearSelection}
            onRunCreated={openRun}
          />
        )}

        {error && <ErrorState message={error} onRetry={refetch} />}
        {!data && loading && (
          <div className="stack" style={{ padding: 16, gap: 10 }}>
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} height={40} />
            ))}
          </div>
        )}

        {data && !rows.length && (
          <EmptyState icon="search" title="No test cases match">
            Try removing a filter{permissions.writeCases ? ' or create a new test case' : ''}.
          </EmptyState>
        )}

        {rows.length > 0 && (
          <div style={{ opacity: loading ? 0.55 : 1, transition: 'opacity .15s' }}>
            <TestCaseList
              rows={rows}
              selected={selected}
              onToggle={toggleOne}
              onToggleAll={toggleAll}
              onOpen={openCase}
              sort={sort}
              onSort={changeSort}
              selectable={selectable}
              height={620}
            />
            <div className="row subtle" style={{ padding: '8px 16px', gap: 14, borderTop: '1px solid var(--border)' }}>
              <span>On this page:</span>
              {Object.entries(pageCounts).map(([k, v]) => (
                <span key={k}>
                  {capitalize(k)} <strong>{v}</strong>
                </span>
              ))}
              <span className="spacer" />
              <span>Rows are virtualised - only the visible ones are in the DOM.</span>
            </div>
          </div>
        )}

        <Pagination pagination={data?.pagination} onPageChange={setPage} onLimitChange={setLimit} />
      </section>

      {showImport && (
        <Suspense fallback={null}>
          <ImportDialog projectId={projectId} onClose={() => setShowImport(false)} onImported={refetch} />
        </Suspense>
      )}
    </>
  );
}
