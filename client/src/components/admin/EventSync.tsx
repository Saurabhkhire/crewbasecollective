import { useEffect, useRef, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { api } from "@/lib/api";
import { linkKey, sourceOfUrl, type EventLink } from "@/lib/event-links";
import { EVENT_TYPE_LABELS, PARTNER_TYPE_LABELS, PRIZE_PLACEMENT_LABELS, isCompetitionEvent } from "@/lib/utils";

/* Shapes from server/src/import/draft.ts and match.ts */
type Section = "sponsors" | "hosts" | "partners" | "hostedBy" | "judges" | "speakers" | "volunteers";
type Values = Record<string, string>;
interface Preview {
  draft: {
    basics: Values;
    entries: (Values & { section: Section })[];
    schedule: { day: string; startTime: string; endTime: string; topic: string; speakers: string[] }[];
    tracks: Values[];
    prizes: Values[];
    links: Values[];
  };
  matches: { saved: string | null; onEvent: boolean; fills: string[]; differs: string[] }[];
  already: number;
}

type Group = Section | "schedule" | "tracks" | "prizes" | "links";
interface Row {
  id: string;
  group: Group;
  on: boolean;
  values: Values;
  note: string;
  /** Saved details this row contradicts, in words. */
  differs: string;
  replace: boolean;
}
interface Column {
  key: string;
  label: string;
  type?: "date" | "time" | "long";
  options?: Record<string, string>;
}

const SECTIONS: Record<Section, string> = {
  sponsors: "Sponsors",
  hosts: "Hosts (companies)",
  partners: "Partners",
  hostedBy: "Hosted by (people)",
  judges: "Judges",
  speakers: "Speakers",
  volunteers: "Volunteers",
};
const COMPETITION_ONLY: Group[] = ["judges", "tracks", "prizes"];

const pick = (labels: Record<string, string>, keys: string[]) =>
  Object.fromEntries(keys.map((k) => [k, labels[k]]));

const COMPANY: Column[] = [
  { key: "name", label: "Name" },
  { key: "website", label: "Website" },
  { key: "description", label: "Description", type: "long" },
];
const PERSON: Column[] = [
  { key: "name", label: "Name" },
  { key: "company", label: "Organization" },
  { key: "linkedin", label: "LinkedIn" },
];
const COLUMNS: Record<Group, Column[]> = {
  sponsors: COMPANY,
  hosts: COMPANY,
  partners: [
    ...COMPANY,
    {
      key: "partnerType",
      label: "Partner type",
      options: pick(PARTNER_TYPE_LABELS, ["venue", "ventures", "community", "media", "food", "other"]),
    },
  ],
  hostedBy: PERSON,
  judges: PERSON,
  speakers: [...PERSON, { key: "topic", label: "Topic" }],
  volunteers: PERSON,
  schedule: [
    { key: "day", label: "Day", type: "date" },
    { key: "startTime", label: "Start", type: "time" },
    { key: "endTime", label: "End", type: "time" },
    { key: "topic", label: "Topic" },
    { key: "speakers", label: "Speakers" },
  ],
  tracks: [
    { key: "name", label: "Track" },
    { key: "description", label: "Description", type: "long" },
  ],
  prizes: [
    {
      key: "placement",
      label: "Place",
      options: pick(PRIZE_PLACEMENT_LABELS, ["first", "second", "third", "winning"]),
    },
    { key: "prizeName", label: "Prize" },
    { key: "amount", label: "Amount" },
    { key: "company", label: "Sponsor" },
  ],
  links: [
    { key: "label", label: "Label" },
    { key: "url", label: "Link" },
  ],
};
/** Form fields a page can fill, with the words used in messages. */
const BASICS: Values = {
  name: "Name",
  type: "Type",
  eventDate: "Start date",
  endDate: "End date",
  startTime: "Start time",
  endTime: "End time",
  location: "Location",
  theme: "Theme",
  description: "Description",
  groupLink: "Group link",
  rules: "Rules",
  submission: "Submission",
  judging: "Judging",
};
const DETAIL_LABELS: Values = {
  website: "website",
  linkedin: "LinkedIn",
  email: "email",
  information: "description",
  companyId: "organization",
};
const GROUPS: [Group, string][] = [
  ["schedule", "Schedule"],
  ...(Object.entries(SECTIONS) as [Section, string][]),
  ["tracks", "Tracks"],
  ["prizes", "Prizes"],
  ["links", "Links"],
];

const key = (text = "") => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** Two pages that list the same sponsor or session give one row. */
const rowId = (group: Group, v: Values) =>
  [group, ...(group === "schedule" ? [v.day, v.startTime, key(v.topic)] : group === "prizes" ? [v.placement, key(v.prizeName)] : group === "links" ? [linkKey(v.url)] : [key(v.name)])].join("|");

function toRows({ draft, matches }: Preview, eventDate: string): Row[] {
  const row = (group: Group, values: Values, rest: Partial<Row> = {}): Row => ({
    id: rowId(group, values),
    group,
    on: true,
    values,
    note: "",
    differs: "",
    replace: false,
    ...rest,
  });
  return [
    ...draft.entries.map(({ section, ...values }, i) => {
      const { saved, onEvent, fills, differs } = matches[i];
      const list = ["sponsors", "hosts", "partners"].includes(section) ? "Companies" : "People";
      const where = saved ? `${key(saved) === key(values.name) ? "Saved" : `Saved as ${saved}`} in ${list}` : `New in ${list}`;
      return row(section, values, {
        // Already here and only worded differently: nothing happens unless it is ticked.
        on: !onEvent || fills.length > 0,
        note: onEvent ? `Already on this event${fills.length ? ", fills in empty details" : ""}` : where,
        differs: differs.map((d) => DETAIL_LABELS[d] ?? d).join(", "),
      });
    }),
    ...draft.schedule.map((s) => row("schedule", { ...s, day: s.day || eventDate, speakers: s.speakers.join(", ") })),
    ...draft.tracks.map((t) => row("tracks", t)),
    ...draft.prizes.map((p) => row("prizes", p)),
    ...draft.links.map((l) => row("links", l)),
  ];
}

function merge(old: Row[], found: Row[]): Row[] {
  const next = [...old];
  for (const row of found) {
    const at = next.findIndex((r) => r.id === row.id);
    if (at < 0) {
      next.push(row);
      continue;
    }
    const filled = Object.entries(row.values).filter(([k, v]) => v && !next[at].values[k]);
    next[at] = { ...next[at], values: { ...next[at].values, ...Object.fromEntries(filled) } };
  }
  return next;
}

function toDraft(rows: Row[]) {
  const on = rows.filter((r) => r.on);
  const values = (group: Group) => on.filter((r) => r.group === group).map((r) => r.values);
  return {
    entries: on
      .filter((r) => r.group in SECTIONS)
      .map((r) => ({ ...r.values, section: r.group, replace: r.replace })),
    schedule: values("schedule").map((v) => ({
      ...v,
      speakers: v.speakers.split(",").map((s) => s.trim()).filter(Boolean),
    })),
    tracks: values("tracks"),
    prizes: values("prizes"),
    links: values("links"),
  };
}

function Cell({ column, value, onChange }: { column: Column; value: string; onChange: (value: string) => void }) {
  const props = {
    className: "input-field",
    "aria-label": column.label,
    value,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      onChange(e.target.value),
  };
  if (column.options) {
    return (
      <select {...props}>
        {Object.entries(column.options).map(([k, label]) => (
          <option key={k} value={k}>
            {label}
          </option>
        ))}
      </select>
    );
  }
  if (column.type === "long") return <textarea rows={value.length > 200 ? 6 : 2} {...props} />;
  return <input type={column.type ?? "text"} placeholder={column.label} {...props} />;
}

const sameText = (a: string, b: string) => a.trim().replace(/\s+/g, " ") === b.trim().replace(/\s+/g, " ");
const listWords = (words: string[]) => words.join(", ").toLowerCase();

/**
 * Reads links, text and files for an event form. Empty form fields are filled at once, written ones are never
 * replaced without a click, and lists (sponsors, schedule…) wait in `rows` until the form is saved.
 */
export function useEventSync({
  eventId,
  values,
  links,
  onValues,
  onLinks,
}: {
  /** Leave out while the event does not exist yet. */
  eventId?: string;
  /** The form's fields; leave `type` empty while nobody has chosen it. */
  values: Values;
  links: EventLink[];
  onValues: (patch: Values) => void;
  onLinks: (links: EventLink[]) => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [offers, setOffers] = useState<{ key: string; value: string }[]>([]);
  const [status, setStatus] = useState("confirmed");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  // Reading takes seconds and the form stays usable, so results go against what it holds by then.
  const latest = useRef({ values, links });
  latest.current = { values, links };

  const setField = (field: string, value: string) =>
    // The old map pin belongs to the old place.
    onValues({ [field]: value, ...(field === "location" ? { locationLat: "", locationLng: "" } : {}) });

  const take = (preview: Preview) => {
    const { basics } = preview.draft;
    const form = latest.current.values;
    const filled: string[] = [];
    const differing: typeof offers = [];
    let patch: Values = {};
    for (const [field, label] of Object.entries(BASICS)) {
      const value = basics[field];
      if (!value || sameText(value, form[field] ?? "")) continue;
      if (form[field]) differing.push({ key: field, value });
      else {
        patch = { ...patch, [field]: value };
        filled.push(label);
      }
    }
    if (patch.location) patch = { ...patch, locationLat: "", locationLng: "" };
    if (filled.length) onValues(patch);

    const known = latest.current.links.filter((l) => l.url.trim());
    const more = [basics.lumaLink, basics.eventbriteLink]
      .filter((url) => url && !known.some((l) => linkKey(l.url) === linkKey(url)))
      .map((url) => ({ source: sourceOfUrl(url, []), url }));
    if (more.length) onLinks([...known, ...more]);

    const found = toRows(preview, form.eventDate || basics.eventDate || "");
    setRows((prev) => merge(prev, found));
    setOffers((prev) => [
      ...prev.filter((o) => !differing.some((d) => d.key === o.key)),
      ...differing,
    ]);
    const parts = [
      filled.length && `Filled in ${listWords(filled)}.`,
      more.length && `Added ${more.length === 1 ? "a link" : `${more.length} links`} found there.`,
      found.length && `Found ${found.length} more to check below. They are added when you save.`,
      differing.length && `Different from what you have: ${listWords(differing.map((d) => BASICS[d.key]))}.`,
      preview.already && `${preview.already} already on this event.`,
    ].filter(Boolean);
    setNote(
      filled.length || more.length || found.length || differing.length
        ? parts.join(" ")
        : ["Nothing new to add.", ...parts].join(" ")
    );
  };

  const run = async (label: string, read: () => Promise<Preview>) => {
    setBusy(label);
    setError("");
    setNote("");
    try {
      take(await read());
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read that");
      return false;
    } finally {
      setBusy("");
    }
  };

  const post = (body: object) =>
    api<Preview>("/api/admin/import/text", { method: "POST", body: JSON.stringify({ ...body, eventId }) });

  return {
    rows,
    setRows,
    offers,
    status,
    setStatus,
    busy,
    error,
    note,
    /** Ticked rows waiting for the form to be saved */
    count: rows.filter((r) => r.on).length,
    useOffer: (offer: { key: string; value: string }) => {
      setField(offer.key, offer.value);
      setOffers((prev) => prev.filter((o) => o !== offer));
    },
    dropOffer: (offer: { key: string; value: string }) => setOffers((prev) => prev.filter((o) => o !== offer)),
    syncLink: (url: string) => run(url, () => post({ text: url.trim() })),
    syncText: (text: string, kind = "") => run("text", () => post({ text, kind })),
    /** Reads the lists out of a description that is already in the form. */
    syncDescription: () =>
      run("description", async () => {
        const preview = await post({ text: latest.current.values.description });
        const { description: _same, name: _guess, ...basics } = preview.draft.basics;
        return { ...preview, draft: { ...preview.draft, basics } };
      }),
    syncFile: (file: File, kind: string) =>
      run("file", async () => {
        const body = new FormData();
        body.append("kind", kind);
        if (eventId) body.append("eventId", eventId);
        body.append("file", file);
        const res = await fetch("/api/admin/import/file", { method: "POST", body });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Could not read that file");
        return json;
      }),
    /** Adds the ticked rows to the saved event. Throws when a row can't be saved; the rows then stay. */
    save: async (id: string) => {
      if (rows.some((r) => r.on)) {
        const r = await api<Record<"added" | "companies" | "people" | "updated" | "skipped", number>>(
          "/api/admin/import/apply",
          { method: "POST", body: JSON.stringify({ eventId: id, status, draft: toDraft(rows) }) }
        );
        setNote(
          [
            `Saved. Added ${r.added} to the event.`,
            r.companies && `${r.companies} new in Companies.`,
            r.people && `${r.people} new in People.`,
            r.updated && `${r.updated} saved ${r.updated === 1 ? "record" : "records"} updated.`,
            r.skipped && `Skipped ${r.skipped}: judges, tracks and prizes need a hackathon or pitch competition.`,
          ]
            .filter(Boolean)
            .join(" ")
        );
      } else setNote("");
      setRows([]);
      setOffers([]);
    },
    reset: () => {
      setRows([]);
      setOffers([]);
      setError("");
      setNote("");
    },
  };
}
export type EventSyncState = ReturnType<typeof useEventSync>;

/** Reads the written description for judges, schedule, sponsors and so on. */
export function SyncDescriptionButton({ sync, description }: { sync: EventSyncState; description: string }) {
  return (
    <button
      type="button"
      className="btn-secondary mt-2 inline-flex text-sm"
      disabled={!description.trim() || Boolean(sync.busy)}
      onClick={() => void sync.syncDescription()}
    >
      <RefreshCw className={`mr-1 h-4 w-4 ${sync.busy === "description" ? "animate-spin" : ""}`} />
      {sync.busy === "description" ? "Syncing…" : "Sync from description"}
    </button>
  );
}

/** Sits under the links: other ways to bring content in, and what the last sync did. */
export function SyncSources({ sync }: { sync: EventSyncState }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [kind, setKind] = useState("");
  return (
    <div>
      <details>
        <summary className="cursor-pointer text-sm text-brand-400 hover:underline">
          Paste text or use a CSV / Excel file instead
        </summary>
        <div className="mt-3 space-y-3">
          <textarea
            className="input-field"
            rows={5}
            aria-label="Event text or cells copied from a spreadsheet"
            placeholder="Paste the event text, a list of judges or sponsors, or cells copied from a spreadsheet"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="flex flex-wrap items-end gap-3">
            <label>
              <span className="label">Contains</span>
              <select className="input-field" value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="">Work it out</option>
                {GROUPS.filter(([group]) => group !== "links").map(([group, label]) => (
                  <option key={group} value={group}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn-secondary"
              disabled={!text.trim() || Boolean(sync.busy)}
              onClick={async () => {
                if (await sync.syncText(text, kind)) setText("");
              }}
            >
              {sync.busy === "text" ? "Reading…" : "Read text"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={Boolean(sync.busy)}
              onClick={() => fileInput.current?.click()}
            >
              {sync.busy === "file" ? "Reading…" : "Choose file"}
            </button>
            <input
              ref={fileInput}
              type="file"
              hidden
              accept=".csv,.tsv,.xlsx"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void sync.syncFile(file, kind);
              }}
            />
            <a className="py-2 text-sm text-brand-400 hover:underline" href="/api/admin/import/template.csv">
              Download a CSV template
            </a>
          </div>
        </div>
      </details>
      {sync.error && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {sync.error}
        </p>
      )}
      {sync.note && (
        <p role="status" className="mt-3 text-sm text-emerald-300">
          {sync.note}
        </p>
      )}
    </div>
  );
}

/** What a sync found beyond the form's own fields, to check before saving. */
export function SyncReview({ sync, eventType }: { sync: EventSyncState; eventType: string }) {
  const { rows, setRows, offers } = sync;
  const [companies, setCompanies] = useState<string[]>([]);
  const hasRows = rows.length > 0;
  useEffect(() => {
    if (!hasRows) return;
    api<{ name: string }[]>("/api/admin/companies")
      .then((list) => setCompanies(list.map((c) => c.name)))
      .catch(() => {});
  }, [hasRows]);
  if (!rows.length && !offers.length) return null;
  const competition = isCompetitionEvent(eventType);
  // A person's organization is one of the saved ones or a company found next to them.
  const listed = rows.filter((r) => ["sponsors", "hosts", "partners"].includes(r.group)).map((r) => r.values.name);
  const organizations = [...new Map([...companies, ...listed].filter(Boolean).map((n) => [key(n), n])).values()].sort((a, b) =>
    a.localeCompare(b)
  );
  const organization = { "": "No organization", ...Object.fromEntries(organizations.map((n) => [n, n])) };
  const patch = (id: string, change: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...change } : r)));

  return (
    <section className="space-y-6 rounded-lg border border-zinc-700 p-4" aria-label="Found by sync">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-semibold text-zinc-100">Found by sync</h3>
          <p className="mt-1 text-sm text-zinc-400">Ticked rows are added when you save. Nothing here is saved yet.</p>
        </div>
        {rows.length > 0 && (
          <button type="button" className="shrink-0 text-sm text-brand-400 hover:underline" onClick={() => setRows([])}>
            Clear list
          </button>
        )}
      </div>

      {offers.length > 0 && (
        <div>
          <h4 className="font-semibold text-zinc-100">Different from what you wrote</h4>
          <ul className="mt-2 space-y-2">
            {offers.map((offer) => (
              <li key={offer.key} className="flex items-start gap-3 text-sm">
                <span className="w-24 shrink-0 text-zinc-400">{BASICS[offer.key]}</span>
                <span className="line-clamp-3 min-w-0 flex-1 whitespace-pre-wrap break-words text-zinc-200">
                  {offer.key === "type" ? EVENT_TYPE_LABELS[offer.value] : offer.value}
                </span>
                <button type="button" className="shrink-0 text-brand-400 hover:underline" onClick={() => sync.useOffer(offer)}>
                  Use this
                </button>
                <button
                  type="button"
                  className="shrink-0 text-zinc-400 hover:text-zinc-100"
                  aria-label={`Keep my ${BASICS[offer.key].toLowerCase()}`}
                  onClick={() => sync.dropOffer(offer)}
                >
                  <X size={16} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {GROUPS.map(([group, title]) => {
        const inGroup = rows.filter((r) => r.group === group);
        if (!inGroup.length) return null;
        const all = inGroup.every((r) => r.on);
        return (
          <div key={group}>
            <h4 className="font-semibold text-zinc-100">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-brand-500"
                  aria-label={`Add all: ${title}`}
                  checked={all}
                  onChange={() => setRows((prev) => prev.map((r) => (r.group === group ? { ...r, on: !all } : r)))}
                />
                {title} <span className="text-sm font-normal text-zinc-400">{inGroup.length}</span>
              </label>
            </h4>
            {!competition && COMPETITION_ONLY.includes(group) && (
              <p className="mt-1 text-sm text-amber-300">
                Only hackathons and pitch competitions have these. They will be skipped.
              </p>
            )}
            <div className="mt-2 space-y-2">
              {inGroup.map((r) => (
                <div key={r.id} className={`flex gap-3 rounded-lg border border-zinc-800 p-2 ${r.on ? "" : "opacity-60"}`}>
                  <input
                    type="checkbox"
                    className="mt-3 h-4 w-4 shrink-0 accent-brand-500"
                    aria-label={`Add ${r.values.name || r.values.topic || r.values.prizeName || r.values.label}`}
                    checked={r.on}
                    onChange={(e) => patch(r.id, { on: e.target.checked })}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      {COLUMNS[group].map((c) => (
                        <div key={c.key} className={c.type === "long" ? "sm:col-span-2" : ""}>
                          <Cell
                            column={c.key === "company" && group !== "prizes" ? { ...c, options: organization } : c}
                            value={r.values[c.key] ?? ""}
                            onChange={(v) => patch(r.id, { values: { ...r.values, [c.key]: v } })}
                          />
                        </div>
                      ))}
                    </div>
                    {r.group in SECTIONS && (
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-zinc-400">
                        <label className="flex items-center gap-2">
                          Add to
                          <select
                            className="input-field !w-auto !py-1 !text-xs"
                            value={r.group}
                            onChange={(e) => {
                              const next = e.target.value as Section;
                              const type = r.values.partnerType;
                              const partnerType =
                                next !== "partners" ? "" : type in COLUMNS.partners[3].options! ? type : "other";
                              const values = { ...r.values, partnerType };
                              const id = rowId(next, values);
                              // Already listed there: keep that row.
                              if (rows.some((o) => o.id === id)) setRows((prev) => prev.filter((o) => o.id !== r.id));
                              else patch(r.id, { id, group: next, note: "", values });
                            }}
                          >
                            {Object.entries(SECTIONS).map(([k, label]) => (
                              <option key={k} value={k}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </label>
                        {r.note && <span>{r.note}</span>}
                        {r.differs && (
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              className="h-4 w-4 accent-brand-500"
                              checked={r.replace}
                              onChange={(e) => patch(r.id, { replace: e.target.checked, on: r.on || e.target.checked })}
                            />
                            Replace the saved {r.differs}
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {rows.some((r) => r.group in SECTIONS) && (
        <label className="flex items-center gap-2 text-sm text-zinc-200">
          Status of new entries
          <select className="input-field !w-auto" value={sync.status} onChange={(e) => sync.setStatus(e.target.value)}>
            <option value="confirmed">Confirmed (public)</option>
            <option value="maybe">Maybe (not public)</option>
            <option value="no_response">No response (not public)</option>
          </select>
        </label>
      )}
    </section>
  );
}
