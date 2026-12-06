import { useCallback, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import AuthLayout from './AuthLayout';

export default function RegisterPage() {
  const { register, isAuthenticated, booting } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const onChange = useCallback((e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value })), []);

  if (!booting && isAuthenticated) return <Navigate to="/" replace />;

  const submit = async (e) => {
    e.preventDefault();
    if (form.password !== form.confirm) return setError('Passwords do not match');
    setError('');
    setSubmitting(true);
    try {
      await register({ name: form.name, email: form.email, password: form.password });
      navigate('/', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Registration failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <form className="auth-card stack" onSubmit={submit} noValidate>
        <div>
          <h1>Create your account</h1>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            New accounts start as <strong>Tester</strong>. An admin can change your role and add you to projects.
          </p>
        </div>
        {error && <div className="alert alert-danger">{error}</div>}
        <div className="field">
          <label htmlFor="name">Full name</label>
          <input id="name" name="name" className="input" value={form.name} onChange={onChange} autoComplete="name" required />
        </div>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" className="input" value={form.email} onChange={onChange} autoComplete="email" required />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" className="input" value={form.password} onChange={onChange} autoComplete="new-password" />
          <span className="subtle">At least 8 characters with a letter and a number.</span>
        </div>
        <div className="field">
          <label htmlFor="confirm">Confirm password</label>
          <input id="confirm" name="confirm" type="password" className="input" value={form.confirm} onChange={onChange} autoComplete="new-password" />
        </div>
        <button className="btn btn-primary" style={{ height: 40 }} disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
        <p className="muted" style={{ margin: 0 }}>
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
