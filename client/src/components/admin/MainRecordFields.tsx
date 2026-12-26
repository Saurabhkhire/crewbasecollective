/** Company and person rows as the CMS API returns them (more fields may be present). */
export interface CompanyRow {
  id: string;
  name: string;
  information: string | null;
  logoUrl: string | null;
  website?: string | null;
  linkedin?: string | null;
  email?: string | null;
}

export interface PersonRow {
  id: string;
  username: string;
  linkedin?: string | null;
  email?: string | null;
  companyId?: string | null;
}

export interface RecordPatch {
  kind: "company" | "person";
  id: string;
  values: Record<string, string>;
}

const FIELDS: Record<RecordPatch["kind"], { key: string; label: string; private?: boolean }[]> = {
  company: [
    { key: "name", label: "Company name" },
    { key: "website", label: "Website" },
    { key: "linkedin", label: "LinkedIn", private: true },
    { key: "email", label: "Email", private: true },
    { key: "information", label: "Description" },
  ],
  person: [
    { key: "username", label: "Name" },
    { key: "companyId", label: "Sponsor or partner organization" },
    { key: "linkedin", label: "LinkedIn" },
    { key: "email", label: "Email", private: true },
  ],
};

/** Edits the main record in Companies / People from inside an event form. Saved with that form. */
export function MainRecordFields({
  kind,
  record,
  companies,
  patch,
  onChange,
}: {
  kind: RecordPatch["kind"];
  record: CompanyRow | PersonRow;
  /** Choices for a person's organization */
  companies: CompanyRow[];
  patch: RecordPatch | null;
  onChange: (patch: RecordPatch) => void;
}) {
  const edited = patch?.kind === kind && patch.id === record.id ? patch.values : {};
  const saved = record as unknown as Record<string, string | null | undefined>;
  const logo = kind === "company" ? (record as CompanyRow).logoUrl : null;
  return (
    <fieldset className="col-span-full rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
      <legend className="px-1 text-sm text-zinc-300">
        {kind === "company" ? "Company details" : "Person details"}
      </legend>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {FIELDS[kind].map((f) => {
          const props = {
            className: "input-field",
            value: edited[f.key] ?? saved[f.key] ?? "",
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
              onChange({ kind, id: record.id, values: { ...edited, [f.key]: e.target.value } }),
          };
          const long = f.key === "information";
          return (
            <label key={f.key} className={long ? "col-span-full" : ""}>
              <span className="label">
                {f.label}
                {f.private ? " (private)" : ""}
              </span>
              {f.key === "companyId" ? (
                <select {...props}>
                  <option value="">None</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              ) : long ? (
                <textarea rows={3} {...props} />
              ) : (
                <input {...props} />
              )}
            </label>
          );
        })}
      </div>
      <div className="mt-2 flex items-center gap-3 text-xs text-zinc-400">
        {logo && <img src={logo} alt="" className="h-10 w-10 rounded bg-zinc-950 object-contain" />}
        <p>
          Changes here also update {kind === "company" ? "Companies" : "People"} and every other event
          that uses this {kind}.
          {kind === "company" && " The logo is changed under Companies."}
        </p>
      </div>
    </fieldset>
  );
}
