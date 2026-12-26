import { Plus, Trash2 } from "lucide-react";

export type RowValues = Record<string, string>;

export function parseRows(json: string | undefined): RowValues[] {
  try {
    const rows = JSON.parse(json || "[]");
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

/** A short list of rows inside a form, such as subtracks or resource links. */
export function RowsField({
  label,
  columns,
  rows,
  addLabel,
  onChange,
}: {
  label: string;
  columns: { key: string; label: string; wide?: boolean }[];
  rows: RowValues[];
  addLabel: string;
  onChange: (rows: RowValues[]) => void;
}) {
  return (
    <fieldset className="col-span-full space-y-2">
      <legend className="label">{label}</legend>
      {rows.map((row, i) => (
        <div key={i} className="flex flex-wrap gap-2">
          {columns.map((c) => (
            <input
              key={c.key}
              className={`input-field !w-auto min-w-40 ${c.wide ? "flex-[2]" : "flex-1"}`}
              aria-label={`${c.label} ${i + 1}`}
              placeholder={c.label}
              value={row[c.key] ?? ""}
              onChange={(e) => onChange(rows.map((r, n) => (n === i ? { ...r, [c.key]: e.target.value } : r)))}
            />
          ))}
          <button
            type="button"
            className="btn-secondary shrink-0 px-3"
            aria-label={`Remove row ${i + 1}`}
            onClick={() => onChange(rows.filter((_, n) => n !== i))}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ))}
      <button type="button" className="btn-secondary inline-flex text-sm" onClick={() => onChange([...rows, {}])}>
        <Plus className="mr-1 h-4 w-4" /> {addLabel}
      </button>
    </fieldset>
  );
}
