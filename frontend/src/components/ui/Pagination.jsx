import Icon from './Icon';

export default function Pagination({ pagination, onPageChange, onLimitChange, limits = [25, 50, 100, 250, 500] }) {
  if (!pagination) return null;
  const { page, totalPages, total, limit } = pagination;
  const from = total ? (page - 1) * limit + 1 : 0;
  const to = Math.min(page * limit, total);

  return (
    <div className="pagination">
      <span>
        {from.toLocaleString()}–{to.toLocaleString()} of <strong>{total.toLocaleString()}</strong>
      </span>
      <div className="row">
        {onLimitChange && (
          <label className="row subtle">
            Rows
            <select className="select select-sm" style={{ width: 80 }} value={limit} onChange={(e) => onLimitChange(Number(e.target.value))}>
              {limits.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="btn btn-sm btn-icon" disabled={page <= 1} onClick={() => onPageChange(page - 1)} aria-label="Previous page">
          <Icon name="chevronLeft" />
        </button>
        <span className="nowrap">
          Page {page} / {totalPages}
        </span>
        <button className="btn btn-sm btn-icon" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)} aria-label="Next page">
          <Icon name="chevronRight" />
        </button>
      </div>
    </div>
  );
}
