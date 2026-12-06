import { memo, useState } from 'react';
import toast from 'react-hot-toast';
import { errorMessage } from '../../api/client';
import { runsApi, testCasesApi } from '../../api/endpoints';
import { CASE_STATUSES, PRIORITIES } from '../../utils/constants';
import { capitalize } from '../../utils/format';
import ConfirmDialog from '../ui/ConfirmDialog';
import Icon from '../ui/Icon';

function BulkActions({ ids, projectId, suites, members, canWrite, canRun, onDone, onClear, onRunCreated }) {
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const apply = async (payload, message) => {
    setBusy(true);
    try {
      const { data } = await testCasesApi.bulk({ ids, ...payload });
      toast.success(message(data.affected));
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const runSelected = async () => {
    setBusy(true);
    try {
      const { data } = await runsApi.create({
        projectId,
        name: `Ad-hoc run - ${ids.length} cases - ${new Date().toLocaleDateString('en-IN')}`,
        testCaseIds: ids,
      });
      toast.success('Run created');
      onRunCreated(data.id);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  // each <select> acts as a one-shot menu, then resets to its placeholder
  const onSelect = (handler) => (e) => {
    const { value } = e.target;
    e.target.value = '';
    if (value) handler(value);
  };

  return (
    <div className="bulk-bar">
      <strong>{ids.length} selected</strong>
      <button className="btn btn-sm btn-ghost" onClick={onClear}>
        Clear
      </button>
      <span className="spacer" />
      {canWrite && (
        <>
          <select className="select select-sm" style={{ width: 'auto' }} disabled={busy} onChange={onSelect((priority) => apply({ action: 'priority', priority }, (n) => `Priority set to ${priority} for ${n} cases`))} defaultValue="">
            <option value="">Set priority…</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {capitalize(p)}
              </option>
            ))}
          </select>
          <select className="select select-sm" style={{ width: 'auto' }} disabled={busy || !suites.length} onChange={onSelect((suiteId) => apply({ action: 'suite', suiteId: Number(suiteId) }, (n) => `${n} cases added to suite`))} defaultValue="">
            <option value="">Add to suite…</option>
            {suites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            className="select select-sm"
            style={{ width: 'auto' }}
            disabled={busy}
            onChange={onSelect((v) => apply({ action: 'assign', assignedTo: v === 'none' ? null : Number(v) }, (n) => `${n} cases reassigned`))}
            defaultValue=""
          >
            <option value="">Assign to…</option>
            <option value="none">Unassigned</option>
            {members
              .filter((m) => m.role !== 'read-only')
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
          </select>
          <select className="select select-sm" style={{ width: 'auto' }} disabled={busy} onChange={onSelect((status) => apply({ action: 'status', status }, (n) => `${n} cases marked ${status}`))} defaultValue="">
            <option value="">Set status…</option>
            {CASE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {capitalize(s)}
              </option>
            ))}
          </select>
        </>
      )}
      {canRun && (
        <button className="btn btn-sm" onClick={runSelected} disabled={busy}>
          <Icon name="play" size={13} /> Run selected
        </button>
      )}
      {canWrite && (
        <button className="btn btn-sm btn-danger" onClick={() => setConfirmDelete(true)} disabled={busy}>
          <Icon name="trash" size={13} /> Delete
        </button>
      )}
      {confirmDelete && (
        <ConfirmDialog
          danger
          title={`Delete ${ids.length} test cases?`}
          message="Their steps, execution history and suite memberships will be removed too. This cannot be undone."
          confirmLabel="Delete"
          onClose={() => setConfirmDelete(false)}
          onConfirm={() => apply({ action: 'delete' }, (n) => `${n} test cases deleted`)}
        />
      )}
    </div>
  );
}

export default memo(BulkActions);
