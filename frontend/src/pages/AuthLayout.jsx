import Icon from '../components/ui/Icon';

export default function AuthLayout({ children }) {
  return (
    <div className="auth-page">
      <section className="auth-hero">
        <div className="row" style={{ fontWeight: 700, fontSize: 18 }}>
          <span className="brand-mark" style={{ background: '#fff', color: '#4f46e5' }}>
            <Icon name="check" size={16} strokeWidth={3} />
          </span>
          TestLedger
        </div>
        <div>
          <h1>Plan, run and track every test in one place.</h1>
          <ul>
            <li>Test cases with steps, tags, versions and suites</li>
            <li>Suite runs with live progress and defect logging</li>
            <li>Dashboards for pass rate, coverage and defect density</li>
            <li>Role-based access for admins, leads, testers and viewers</li>
          </ul>
        </div>
        <div style={{ opacity: 0.7, fontSize: 13 }}>React · Express · PostgreSQL · Redis</div>
      </section>
      <section className="auth-form-wrap">{children}</section>
    </div>
  );
}
