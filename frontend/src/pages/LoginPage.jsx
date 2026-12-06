import { useCallback, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import AuthLayout from './AuthLayout';

const DEMO = [
  { role: 'Admin', email: 'admin@testledger.dev', password: 'Admin@123' },
  { role: 'Test Lead', email: 'lead@testledger.dev', password: 'Lead@1234' },
  { role: 'Tester', email: 'tester@testledger.dev', password: 'Tester@123' },
  { role: 'Read only', email: 'viewer@testledger.dev', password: 'Viewer@123' },
];

export default function LoginPage() {
  const { login, isAuthenticated, booting } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const onChange = useCallback((e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value })), []);

  if (!booting && isAuthenticated) return <Navigate to="/" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(form.email, form.password);
      navigate(location.state?.from?.pathname || '/', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Login failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <div className="auth-card stack">
        <div>
          <h1>Welcome back</h1>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            Sign in to your workspace
          </p>
        </div>

        <form className="stack" onSubmit={submit} noValidate>
          {error && <div className="alert alert-danger">{error}</div>}
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" className="input" autoComplete="email" value={form.email} onChange={onChange} required />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              className="input"
              autoComplete="current-password"
              value={form.password}
              onChange={onChange}
              required
            />
          </div>
          <button className="btn btn-primary" style={{ height: 40 }} disabled={submitting || !form.email || !form.password}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <div>
          <div className="label" style={{ marginBottom: 8 }}>
            Demo accounts - click to fill
          </div>
          <div className="demo-accounts">
            {DEMO.map((d) => (
              <button key={d.email} type="button" onClick={() => setForm({ email: d.email, password: d.password })}>
                <strong>{d.role}</strong>
                <div className="subtle">{d.email}</div>
              </button>
            ))}
          </div>
        </div>

        <p className="muted" style={{ margin: 0 }}>
          New here? <Link to="/register">Create an account</Link>
        </p>
      </div>
    </AuthLayout>
  );
}
