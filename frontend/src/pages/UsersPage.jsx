import { useState } from 'react';
import toast from 'react-hot-toast';
import { errorMessage } from '../api/client';
import { usersApi } from '../api/endpoints';
import { ErrorState, Spinner } from '../components/ui/Feedback';
import Pagination from '../components/ui/Pagination';
import { useAuth } from '../context/AuthContext';
import { useApi } from '../hooks/useApi';
import { useDebounce } from '../hooks/useDebounce';
import { formatDate, initials, timeAgo } from '../utils/format';
import { ROLE_LABELS } from '../utils/permissions';

const ROLES = Object.keys(ROLE_LABELS);

export default function UsersPage() {
  const { user: me } = useAuth();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounce(search);
  const { data, loading, error, refetch, setData } = useApi(() => usersApi.list({ search: q || undefined, role: role || undefined, page, limit: 25 }), [q, role, page]);

  const update = async (u, changes) => {
    try {
      const { data: updated } = await usersApi.update(u.id, changes);
      setData((d) => ({ ...d, data: d.data.map((x) => (x.id === u.id ? { ...x, ...updated } : x)) }));
      toast.success(`${u.name} updated${changes.role ? ' - they will get the new role on next sign-in' : ''}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Users</h1>
          <p>Manage roles and access. Only admins can see this page.</p>
        </div>
      </div>
      <section className="card">
        <div className="filters">
          <input className="input" placeholder="Search name or email" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          <select className="select" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} aria-label="Role">
            <option value="">All roles</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
        {error && <ErrorState message={error} onRetry={refetch} />}
        {loading && !data && <Spinner />}
        {data && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Projects</th>
                  <th>Last login</th>
                  <th>Joined</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((u) => (
                  <tr key={u.id} style={{ opacity: u.isActive ? 1 : 0.55 }}>
                    <td>
                      <div className="row">
                        <span className="avatar">{initials(u.name)}</span>
                        <div>
                          <strong>{u.name}</strong>
                          {u.id === me.id && <span className="subtle"> (you)</span>}
                          <div className="subtle">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <select
                        className="select select-sm"
                        style={{ width: 130 }}
                        value={u.role}
                        disabled={u.id === me.id}
                        onChange={(e) => update(u, { role: e.target.value })}
                        aria-label={`Role of ${u.name}`}
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>{u.projectCount}</td>
                    <td className="subtle">{u.lastLoginAt ? timeAgo(u.lastLoginAt) : 'Never'}</td>
                    <td className="subtle">{formatDate(u.createdAt)}</td>
                    <td>
                      <button className="btn btn-sm" disabled={u.id === me.id} onClick={() => update(u, { isActive: !u.isActive })}>
                        {u.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination pagination={data?.pagination} onPageChange={setPage} />
      </section>
    </>
  );
}
