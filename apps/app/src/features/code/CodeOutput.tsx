import type { Line } from "./run";
import "./code.css";

/** What code printed: text, tables and a download bar. */
export function CodeOutput({ lines }: { lines: Line[] }) {
  return (
    <div className="code-output" aria-label="Output" aria-live="polite">
      {lines.map((line, i) =>
        line.kind === "progress" ? (
          <div key={i} className="code-progress">
            <span className="code-info">
              {line.label}: {Math.round(line.done / 1048576)} of {Math.round(line.total / 1048576)} MB, kept for next time
            </span>
            <progress value={line.done} max={line.total || 1} />
          </div>
        ) : line.kind === "table" ? (
          <div key={i} className="code-table-wrap">
            <table className="code-table">
              <thead>
                <tr>
                  {line.columns.map((column, c) => (
                    <th key={c}>{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {line.rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((cell, c) => (
                      <td key={c} data-null={cell === null || undefined}>
                        {cell === null ? "NULL" : String(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <span className="code-info">
              {line.rows.length} {line.rows.length === 1 ? "row" : "rows"}
            </span>
          </div>
        ) : (
          <pre key={i} className={`code-line code-${line.kind}`}>
            {line.text}
          </pre>
        ),
      )}
    </div>
  );
}
