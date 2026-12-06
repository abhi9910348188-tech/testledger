import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';
import { errorMessage } from '../../api/client';
import { executionsApi, saveBlob } from '../../api/endpoints';
import { capitalize, formatBytes, formatDateTime, formatDuration } from '../../utils/format';
import { ResultBadge } from '../ui/Badges';
import { EmptyState, Spinner } from '../ui/Feedback';
import Icon from '../ui/Icon';

const PAGE = 10;

/**
 * Execution history for one test case. This component is loaded with
 * React.lazy (only when its tab is opened) and fetches page by page.
 */
export default function ExecutionHistory({ testCaseId, refreshKey }) {
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(null);
  const [details, setDetails] = useState({});

  const load = useCallback(
    async (p) => {
      setLoading(true);
      try {
        const res = await executionsApi.list({ testCaseId, page: p, limit: PAGE });
        setItems((prev) => (p === 1 ? res.data : [...prev, ...res.data]));
        setTotal(res.pagination.total);
        setPage(p);
      } catch (err) {
        toast.error(errorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [testCaseId],
  );

  useEffect(() => {
    load(1);
  }, [load, refreshKey]);

  const toggle = async (id) => {
    setExpanded((cur) => (cur === id ? null : id));
    if (!details[id]) {
      const { data } = await executionsApi.get(id);
      setDetails((d) => ({ ...d, [id]: data }));
    }
  };

  const download = async (att) => {
    try {
      saveBlob(await executionsApi.download(att.id), att.name);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (!loading && !items.length) return <EmptyState icon="history" title="Not executed yet" />;

  return (
    <div>
      <ul className="timeline">
        {items.map((e) => (
          <li key={e.id} style={{ flexDirection: 'column', gap: 8 }}>
            <div className="row" style={{ cursor: 'pointer' }} onClick={() => toggle(e.id)}>
              <ResultBadge status={e.status} />
              <span>
                <strong>{e.executedByName ?? 'Not executed'}</strong>
                <span className="subtle"> · {formatDateTime(e.executedAt ?? e.createdAt)}</span>
              </span>
              {e.runName && (
                <Link to={`/runs/${e.runId}`} className="badge badge-outline" onClick={(ev) => ev.stopPropagation()}>
                  <Icon name="play" size={11} /> {e.runName}
                </Link>
              )}
              <span className="spacer" />
              {e.attachmentCount > 0 && (
                <span className="subtle row" style={{ gap: 3 }}>
                  <Icon name="paperclip" size={13} />
                  {e.attachmentCount}
                </span>
              )}
              {e.defectCount > 0 && (
                <span className="subtle row" style={{ gap: 3 }}>
                  <Icon name="bug" size={13} />
                  {e.defectCount}
                </span>
              )}
              <span className="subtle">{formatDuration(e.durationSec)}</span>
              <Icon name="chevronDown" size={14} />
            </div>
            {e.comments && <div className="muted">{e.comments}</div>}
            {expanded === e.id && (
              <div className="card" style={{ padding: 12, background: 'var(--surface-2)' }}>
                {!details[e.id] ? (
                  <Spinner />
                ) : (
                  <div className="stack" style={{ gap: 10 }}>
                    <div className="subtle">Environment: {details[e.id].environment ?? '—'}</div>
                    {details[e.id].stepResults?.length > 0 && (
                      <div>
                        {details[e.id].stepResults.map((s) => (
                          <div key={s.stepNumber} className="row" style={{ padding: '3px 0' }}>
                            <span className="mono subtle">Step {s.stepNumber}</span>
                            <ResultBadge status={s.status === 'pending' ? 'untested' : s.status} />
                            {s.actualResult && <span className="muted">{s.actualResult}</span>}
                          </div>
                        ))}
                      </div>
                    )}
                    {details[e.id].attachments.map((a) => (
                      <button key={a.id} className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => download(a)}>
                        <Icon name="paperclip" size={13} /> {a.name} <span className="subtle">{formatBytes(a.size)}</span>
                      </button>
                    ))}
                    {details[e.id].defects.map((d) => (
                      <div key={d.id} className="row">
                        <Icon name="bug" size={13} />
                        <Link to={`/defects?focus=${d.id}`}>#{d.id} {d.title}</Link>
                        <span className="subtle">{capitalize(d.status)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {loading && <Spinner />}
      {!loading && items.length < total && (
        <button className="btn btn-sm" onClick={() => load(page + 1)}>
          Load older ({total - items.length} more)
        </button>
      )}
    </div>
  );
}
