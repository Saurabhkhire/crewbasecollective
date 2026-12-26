import { useEffect, useState } from "react";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { sourceOfUrl, type EventLink } from "@/lib/event-links";

const OTHER = "\u0000other";

/** Links to the event's pages (Luma, Eventbrite, sources from Settings, or any name), each with a Sync button. */
export function EventLinksField({
  links,
  onChange,
  onSync,
  busy,
}: {
  links: EventLink[];
  onChange: (links: EventLink[]) => void;
  onSync: (url: string) => void;
  /** The address being read, or "" */
  busy: string;
}) {
  const [saved, setSaved] = useState<string[]>([]);
  /** Rows where "Other" was chosen by hand, so the address must not change it back. */
  const [byHand, setByHand] = useState<Set<number>>(new Set());
  useEffect(() => {
    api<{ linkSources?: string[] }>("/api/admin/settings")
      .then((s) => setSaved(s.linkSources ?? []))
      .catch(() => {});
  }, []);

  const sources = ["Luma", "Eventbrite", ...saved];
  const rows = links.length ? links : [{ source: "Luma", url: "" }];
  const patch = (index: number, change: Partial<EventLink>) =>
    onChange(rows.map((r, i) => (i === index ? { ...r, ...change } : r)));
  const hold = (index: number, on: boolean) =>
    setByHand((prev) => {
      const next = new Set(prev);
      if (on) next.add(index);
      else next.delete(index);
      return next;
    });

  // An address pasted before the saved sources had loaded gets its source now.
  useEffect(() => {
    if (!links.some((r) => !r.source && r.url)) return;
    onChange(links.map((r, i) => (r.source || byHand.has(i) ? r : { ...r, source: sourceOfUrl(r.url, saved) || "" })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);

  const setUrl = (index: number, url: string) => {
    if (byHand.has(index)) return patch(index, { url });
    const source = sourceOfUrl(url, saved);
    const known = sources.includes(rows[index].source);
    // An address that fits none of the sources is not a Luma page just because Luma was preselected.
    patch(index, { url, ...(source ? { source } : known && /\.\w{2,}/.test(url) ? { source: "" } : {}) });
  };

  return (
    <fieldset className="space-y-2">
      <legend className="label">Event page links</legend>
      <p className="text-sm text-zinc-400">
        Paste a link and press Sync to fill in this event from that page. Pictures are never copied.
      </p>
      {rows.map((row, index) => {
        const syncing = Boolean(busy) && busy === row.url;
        const other = byHand.has(index) || !sources.includes(row.source);
        return (
          <div key={index} className="flex flex-wrap gap-2">
            <select
              className="input-field !w-36 shrink-0"
              aria-label="Link source"
              value={other ? OTHER : row.source}
              onChange={(e) => {
                const isOther = e.target.value === OTHER;
                hold(index, isOther);
                patch(index, { source: isOther ? "" : e.target.value });
              }}
            >
              {sources.map((s) => (
                <option key={s}>{s}</option>
              ))}
              <option value={OTHER}>Other…</option>
            </select>
            {other && (
              <input
                className="input-field !w-40 shrink-0"
                aria-label="Source name"
                placeholder="Source name"
                value={row.source}
                onChange={(e) => {
                  hold(index, true);
                  patch(index, { source: e.target.value });
                }}
              />
            )}
            <input
              className="input-field min-w-48 !w-auto flex-1"
              type="url"
              aria-label="Event page link"
              placeholder="https://"
              value={row.url}
              onChange={(e) => setUrl(index, e.target.value)}
            />
            <button
              type="button"
              className="btn-secondary shrink-0"
              disabled={!row.url.trim() || Boolean(busy)}
              onClick={() => onSync(row.url)}
            >
              <RefreshCw className={`mr-1 h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing…" : "Sync"}
            </button>
            <button
              type="button"
              className="btn-secondary shrink-0 px-3"
              aria-label="Remove link"
              disabled={rows.length === 1 && !row.url.trim()}
              onClick={() => {
                setByHand(new Set());
                onChange(rows.filter((_, i) => i !== index));
              }}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className="btn-secondary inline-flex text-sm"
        onClick={() => onChange([...rows, { source: "Luma", url: "" }])}
      >
        <Plus className="mr-1 h-4 w-4" />
        Add link
      </button>
    </fieldset>
  );
}
