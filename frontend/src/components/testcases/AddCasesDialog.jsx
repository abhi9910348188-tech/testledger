import { useState } from 'react';
import { testCasesApi } from '../../api/endpoints';
import { useApi } from '../../hooks/useApi';
import { useDebounce } from '../../hooks/useDebounce';
import { caseKey } from '../../utils/format';
import { PriorityBadge } from '../ui/Badges';
import { Spinner } from '../ui/Feedback';
import Modal from '../ui/Modal';

export default function AddCasesDialog({ projectId, excludeIds = [], onClose, onAdd, title = 'Add test cases' }) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [saving, setSaving] = useState(false);
  const q = useDebounce(search);
  const { data, loading } = useApi(() => testCasesApi.list({ projectId, search: q, limit: 100, status: ['ready', 'draft'] }), [projectId, q]);

  const rows = (data?.data ?? []).filter((r) => !excludeIds.includes(r.id));
  const toggle = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submit = async () => {
    setSaving(true);
    try {
      await onAdd([...selected]);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      size="lg"
      title={title}
      onClose={onClose}
      footer={
        <>
          <span className="muted" style={{ marginRight: 'auto' }}>
            {selected.size} selected
          </span>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={!selected.size || saving} onClick={submit}>
            {saving ? 'Adding…' : `Add ${selected.size || ''}`}
          </button>
        </>
      }
    >
      <input className="input" placeholder="Search test cases…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div style={{ maxHeight: 380, overflowY: 'auto', marginTop: 12 }}>
        {loading && !data ? (
          <Spinner />
        ) : (
          <table className="table">
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onClick={() => toggle(r.id)} style={{ cursor: 'pointer' }}>
                  <td style={{ width: 30 }}>
                    <input type="checkbox" className="checkbox" checked={selected.has(r.id)} readOnly tabIndex={-1} />
                  </td>
                  <td className="mono subtle" style={{ width: 80 }}>
                    {caseKey(r.id)}
                  </td>
                  <td>{r.title}</td>
                  <td>
                    <PriorityBadge priority={r.priority} />
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td className="muted">Nothing to add.</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </Modal>
  );
}
