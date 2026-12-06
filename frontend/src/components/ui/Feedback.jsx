import Icon from './Icon';

export const Spinner = () => <div className="spinner" role="status" aria-label="Loading" />;

export const PageLoader = () => (
  <div className="page-loader">
    <Spinner />
  </div>
);

export function EmptyState({ icon = 'inbox', title, children, action }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon name={icon} size={20} />
      </div>
      <strong style={{ color: 'var(--text)' }}>{title}</strong>
      {children && <div style={{ maxWidth: 380 }}>{children}</div>}
      {action}
    </div>
  );
}

export const ErrorState = ({ message, onRetry }) => (
  <EmptyState icon="alert" title="Couldn't load this">
    <p style={{ margin: '0 0 8px' }}>{message}</p>
    {onRetry && (
      <button className="btn btn-sm" onClick={onRetry}>
        Try again
      </button>
    )}
  </EmptyState>
);

export function Skeleton({ height = 16, width = '100%', style }) {
  return <div className="skeleton" style={{ height, width, ...style }} />;
}
