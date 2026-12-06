import { useState } from 'react';

/**
 * Card wrapper that can flip any chart into a plain table - so the numbers are
 * readable without relying on colour, and screen readers get real data.
 */
export default function ChartCard({ title, subtitle, children, table, actions, className = '' }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={`card chart-card ${className}`}>
      <div className="card-header">
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="row">
          {actions}
          {table && (
            <div className="segmented" role="group" aria-label="View">
              <button aria-pressed={!asTable} onClick={() => setAsTable(false)}>
                Chart
              </button>
              <button aria-pressed={asTable} onClick={() => setAsTable(true)}>
                Table
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="card-body">{asTable && table ? <DataTable {...table} /> : children}</div>
    </section>
  );
}

function DataTable({ columns, rows }) {
  return (
    <div className="table-wrap" style={{ maxHeight: 290, overflowY: 'auto' }}>
      <table className="table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {columns.map((c) => (
                <td key={c.key}>{c.format ? c.format(r[c.key], r) : r[c.key]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
