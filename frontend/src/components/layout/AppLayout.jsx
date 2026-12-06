import { Suspense, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useProject } from '../../context/ProjectContext';
import { useTheme } from '../../context/ThemeContext';
import { initials } from '../../utils/format';
import { ROLE_LABELS } from '../../utils/permissions';
import { ProjectStatusBadge } from '../ui/Badges';
import { PageLoader } from '../ui/Feedback';
import Icon from '../ui/Icon';

const NAV = [
  { section: 'Workspace' },
  { to: '/', label: 'Dashboard', icon: 'dashboard', end: true },
  { to: '/my-work', label: 'My work', icon: 'inbox', permission: 'executions:run' },
  { to: '/projects', label: 'Projects', icon: 'folder' },
  { section: 'Testing' },
  { to: '/test-cases', label: 'Test cases', icon: 'list' },
  { to: '/suites', label: 'Test suites', icon: 'layers' },
  { to: '/runs', label: 'Test runs', icon: 'play' },
  { to: '/defects', label: 'Defects', icon: 'bug' },
  { section: 'Insights' },
  { to: '/activity', label: 'Activity log', icon: 'activity', permission: 'audit:view' },
  { to: '/performance', label: 'Performance', icon: 'gauge' },
  { to: '/users', label: 'Users', icon: 'users', permission: 'users:manage' },
];

function ProjectSwitcher() {
  const { projects, currentProject, setCurrentProjectId } = useProject();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  if (!projects.length) return <span className="muted">No projects yet</span>;

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="btn" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}>
        <Icon name="folder" />
        <span className="truncate" style={{ maxWidth: 260 }}>
          {currentProject?.name ?? 'Select project'}
        </span>
        {currentProject?.version && <span className="subtle">v{currentProject.version}</span>}
        <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <div className="menu" role="listbox" style={{ top: 40, left: 0, width: 340 }}>
          {projects.map((p) => (
            <button
              key={p.id}
              className="menu-item"
              role="option"
              aria-selected={p.id === currentProject?.id}
              aria-current={p.id === currentProject?.id}
              onClick={() => {
                setCurrentProjectId(p.id);
                setOpen(false);
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="truncate" style={{ fontWeight: 500 }}>
                  {p.name}
                </div>
                <div className="subtle">{p.stats?.testCases ?? 0} test cases</div>
              </div>
              <ProjectStatusBadge status={p.status} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AppLayout() {
  const { user, can, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { permissions } = useProject();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">
            <Icon name="check" size={16} strokeWidth={3} />
          </span>
          TestLedger
        </div>

        <nav aria-label="Main">
          {NAV.map((item) =>
            item.section ? (
              <div key={item.section} className="nav-section">
                {item.section}
              </div>
            ) : (
              (!item.permission || can(item.permission)) && (
                <NavLink key={item.to} to={item.to} end={item.end} className="nav-link">
                  <Icon name={item.icon} />
                  {item.label}
                </NavLink>
              )
            ),
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="row" style={{ padding: '4px 4px 10px' }}>
            <span className="avatar">{initials(user?.name)}</span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="truncate" style={{ fontWeight: 600 }}>
                {user?.name}
              </div>
              <div className="subtle">{ROLE_LABELS[user?.role]}</div>
            </div>
          </div>
          <div className="row">
            <button className="btn btn-sm" style={{ flex: 1 }} onClick={toggleTheme} aria-label="Toggle dark mode">
              <Icon name={isDark ? 'sun' : 'moon'} size={14} />
              {isDark ? 'Light' : 'Dark'}
            </button>
            <button className="btn btn-sm" style={{ flex: 1 }} onClick={handleLogout}>
              <Icon name="logout" size={14} />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <ProjectSwitcher />
          <div className="spacer" />
          {permissions.readOnly && (
            <span className="badge" title="You can view everything but cannot change anything">
              <Icon name="eye" size={13} /> View-only access
            </span>
          )}
        </header>
        <main className="content">
          {/* nested Suspense keeps the sidebar on screen while a lazy page loads */}
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
