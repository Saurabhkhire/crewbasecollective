import { useEffect, useState } from "react";
import { SortableList } from "@/components/admin/SortableList";
import { api } from "@/lib/api";
import { PARTNER_TYPE_LABELS } from "@/lib/utils";

export interface OrderCompany {
  id: string;
  name: string;
  logoUrl: string | null;
  involvements?: { kind: string; partnerType: string | null; status: string; eventPublished: boolean }[];
}

const ALL = "all";
const GROUPS = ["sponsor", "venue", "community", "ventures", "media", "food", "other", "custom"];

const groupLabel = (group: string) =>
  group === "sponsor" ? "Sponsors" : `${PARTNER_TYPE_LABELS[group]}${group === "custom" ? " partner" : ""}s`;

/** The groups a company is shown in on the public Sponsors & Partners page. */
const groupsOf = (c: OrderCompany) =>
  new Set(
    (c.involvements ?? [])
      .filter((i) => i.status === "confirmed" && i.eventPublished)
      .map((i) => (i.kind === "sponsor" ? "sponsor" : i.partnerType))
  );

/** Puts the companies in order: one order for each group on the public page, and an overall one. */
export function CompanyOrder({ companies, onDone }: { companies: OrderCompany[]; onDone: (saved: boolean) => void }) {
  const [saved, setSaved] = useState<Record<string, string[]> | null>(null);
  /** Only the groups that were changed. */
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const [group, setGroup] = useState("sponsor");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ orders: Record<string, string[]> }>("/api/admin/companies/order")
      .then((data) => setSaved(data.orders))
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load the order"));
  }, []);

  const inGroup = (key: string) => {
    const members = key === ALL ? companies : companies.filter((c) => groupsOf(c).has(key));
    const place = new Map((drafts[key] ?? saved?.[key] ?? []).map((id, i) => [id, i]));
    return [...members].sort((a, b) => (place.get(a.id) ?? place.size) - (place.get(b.id) ?? place.size));
  };
  const tabs = [...GROUPS.filter((g) => companies.some((c) => groupsOf(c).has(g))), ALL];
  const changed = Object.keys(drafts).length > 0;

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const { [ALL]: _overall, ...orders } = drafts;
      await api("/api/admin/companies/order", {
        method: "PUT",
        body: JSON.stringify({ ids: inGroup(ALL).map((c) => c.id), orders }),
      });
      onDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save the order");
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="sticky top-0 z-10 -mx-6 -mt-6 border-b border-zinc-800 bg-zinc-900 px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-zinc-100">Order of sponsors and partners</h1>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-secondary"
              disabled={saving}
              onClick={() => (!changed || confirm("Leave without saving the new order?")) && onDone(false)}
            >
              Cancel
            </button>
            <button type="button" className="btn-primary" disabled={saving || !changed} onClick={() => void save()}>
              {saving ? "Saving..." : "Save order"}
            </button>
          </div>
        </div>
        <div role="group" aria-label="Group to order" className="mt-4 flex flex-wrap gap-2">
          {tabs.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={group === key}
              onClick={() => setGroup(key)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${
                group === key ? "bg-brand-600 text-white" : "bg-zinc-800 text-zinc-300 hover:text-white"
              }`}
            >
              {key === ALL ? "Everyone" : groupLabel(key)} ({inGroup(key).length}){drafts[key] ? " •" : ""}
            </button>
          ))}
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-300">
            {error}
          </p>
        )}
      </div>
      <p className="my-4 text-sm text-zinc-400">
        {group === ALL
          ? "Used for the moving row on the home page and every list where you pick a company."
          : `The order under "${groupLabel(group)}" on the public Sponsors & Partners page. Other groups keep their own order.`}{" "}
        Drag the dots, use the arrows or type a position.
      </p>
      {saved && (
        <SortableList
          key={group}
          items={inGroup(group)}
          onReorder={(ids) => setDrafts((prev) => ({ ...prev, [group]: ids }))}
          renderItem={(c) => (
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-16 shrink-0 items-center justify-center rounded bg-white p-1">
                {c.logoUrl && <img src={c.logoUrl} alt="" draggable={false} className="max-h-full max-w-full object-contain" />}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium text-zinc-100">{c.name}</span>
            </div>
          )}
        />
      )}
    </div>
  );
}
