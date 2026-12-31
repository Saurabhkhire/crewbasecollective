import { useCallback, useEffect, useState } from "react";
import { Copy, Pencil, FileText, Plus, Trash2 } from "lucide-react";
import { DownloadDeckButton, PitchDeck } from "@/components/PitchDeck";
import {
  DeckEditor,
  deckParts,
  emptyDeck,
  previewEventDeck,
  splitProblem,
  toFormTiers,
  toTiers,
  type DeckForm,
} from "@/components/admin/DeckEditor";
import { IconButton, type DeckCompany, type DeckEvent } from "@/components/admin/DeckFields";
import { api } from "@/lib/api";
import {
  formatMoney,
  SPONSORSHIP_EMAIL,
  type DeckBackground,
  type DeckLink,
  type DeckContact,
  type DeckSection,
  type DeckWhen,
  type PublicSponsorPackage,
  type SponsorTier,
} from "@/lib/sponsor-packages";
import { formatDateShort } from "@/lib/utils";

/** The deck, plus what only the CMS needs. */
interface Form extends DeckForm {
  id: string | null;
  slug: string | null;
  eventId: string;
  isPublished: boolean;
}

const emptyForm = (eventId = ""): Form => ({
  ...emptyDeck([SPONSORSHIP_EMAIL]),
  id: null,
  slug: null,
  eventId,
  isPublished: false,
});

interface SponsorPackage {
  id: string;
  slug: string;
  title: string;
  tagline: string | null;
  eventId: string | null;
  isPublished: boolean;
  coverImageUrl: string | null;
  links: DeckLink[];
  background: DeckBackground;
  when: DeckWhen | null;
  sections: DeckSection[];
  contact: DeckContact;
  tiers: SponsorTier[];
  customSponsorship: boolean;
}

type EventOption = DeckEvent & { coverImageUrl: string | null };

function toForm(p: SponsorPackage): Form {
  return {
    ...p,
    tagline: p.tagline || "",
    eventId: p.eventId || "",
    coverImageUrl: p.coverImageUrl || "",
    tiers: toFormTiers(p.tiers),
  };
}

/**
 * List and editor for sponsor packages. With `eventId` it is the "Sponsor packages" tab of that
 * event's Manage page: only that event's packages, and new ones belong to it.
 */
export function SponsorPackagesManager({
  eventId,
  active = true,
  onCount,
}: {
  eventId?: string;
  /** Turning active reloads the list, since the event may have been edited in another tab. */
  active?: boolean;
  onCount?: (count: number) => void;
}) {
  const [packages, setPackages] = useState<SponsorPackage[]>([]);
  const [events, setEvents] = useState<EventOption[]>([]);
  const [companies, setCompanies] = useState<DeckCompany[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [savedForm, setSavedForm] = useState("");
  const [preview, setPreview] = useState<PublicSponsorPackage | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const dirty = form !== null && JSON.stringify(form) !== savedForm;

  const load = useCallback(async () => {
    try {
      const [rows, eventRows, companyRows] = await Promise.all([
        api<SponsorPackage[]>("/api/admin/sponsor-packages"),
        api<EventOption[]>("/api/admin/events"),
        api<DeckCompany[]>("/api/admin/companies"),
      ]);
      setPackages(rows);
      setEvents(eventRows);
      setCompanies(companyRows.sort((a, b) => a.name.localeCompare(b.name)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load packages");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, active]);

  const inScope = eventId ? packages.filter((p) => p.eventId === eventId) : packages;
  const count = inScope.length;
  useEffect(() => onCount?.(count), [onCount, count]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const closePreview = useCallback(() => setPreview(null), []);

  const open = (next: Form, saved = true) => {
    setForm(next);
    setSavedForm(saved ? JSON.stringify(next) : "");
    setError("");
    window.scrollTo(0, 0);
  };

  const close = () => {
    if (dirty && !confirm("Leave without saving your changes?")) return;
    setForm(null);
    setError("");
  };

  const eventOf = (id: string | null) => events.find((e) => e.id === id) || null;

  /** The deck as sponsors see it, for the preview and the PDF. */
  const deckOf = (p: Parameters<typeof previewEventDeck>[0] & { eventId: string | null }): PublicSponsorPackage => {
    const { eventId: id, ...deck } = p;
    return previewEventDeck(deck, eventOf(id), companies);
  };

  const save = async () => {
    if (!form) return;
    setSaving(true);
    setError("");
    try {
      const row = await api<SponsorPackage>(
        `/api/admin/sponsor-packages${form.id ? `/${form.id}` : ""}`,
        {
          method: form.id ? "PUT" : "POST",
          body: JSON.stringify({
            title: form.title,
            tagline: form.tagline,
            eventId: form.eventId || null,
            isPublished: form.isPublished,
            coverImageUrl: form.coverImageUrl || null,
            links: form.links,
            background: form.background,
            when: form.when,
            sections: form.sections,
            contact: { ...form.contact, emails: form.contact.emails.filter((e) => e.trim()) },
            tiers: toTiers(form),
            customSponsorship: form.customSponsorship,
          }),
        }
      );
      open(toForm(row));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save package");
    } finally {
      setSaving(false);
    }
  };

  const setPublic = async (p: SponsorPackage, isPublished: boolean) => {
    const event = eventOf(p.eventId);
    if (
      isPublished &&
      event &&
      !event.isPublished &&
      !confirm(
        `${event.name} is hidden on the website, but this deck will show its name, date and location. Show the deck anyway?`
      )
    ) {
      return;
    }
    // Saving also rebuilds the public files, which can take seconds: tick now, undo if it fails.
    const show = (value: boolean) =>
      setPackages((prev) => prev.map((x) => (x.id === p.id ? { ...x, isPublished: value } : x)));
    setError("");
    show(isPublished);
    try {
      await api(`/api/admin/sponsor-packages/${p.id}`, {
        method: "PUT",
        body: JSON.stringify({ ...p, isPublished }),
      });
    } catch (err) {
      show(p.isPublished);
      setError(err instanceof Error ? err.message : "Failed to change visibility");
    }
  };

  const remove = async (p: SponsorPackage) => {
    if (!confirm(`Delete "${p.title}"? Its public link will stop working.`)) return;
    setError("");
    try {
      await api(`/api/admin/sponsor-packages/${p.id}`, { method: "DELETE" });
      setPackages((prev) => prev.filter((x) => x.id !== p.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete package");
    }
  };

  const errorBox = error && (
    <p
      role="alert"
      className="mt-4 rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-300"
    >
      {error}
    </p>
  );

  if (form) {
    const set = (change: Partial<Form>) => setForm({ ...form, ...change });
    const deck = () => deckOf({ ...deckParts(form), eventId: form.eventId || null });
    const event = eventOf(form.eventId);
    return (
      <div className="mx-auto max-w-4xl pb-24">
        <button type="button" className="text-sm text-zinc-400 hover:text-zinc-100" onClick={close}>
          &larr; All packages
        </button>
        <h1 className="mt-2 text-2xl font-bold text-zinc-100">
          {form.id ? "Edit package" : "New package"}
        </h1>

        <DeckEditor
          form={form}
          event={event}
          events={events}
          companies={companies}
          onChange={(change) => setForm((prev) => prev && change(prev))}
          besideTitle={
            !eventId && (
              <label>
                <span className="label">For</span>
                <select
                  className="input-field"
                  value={form.eventId}
                  onChange={(e) => set({ eventId: e.target.value })}
                >
                  <option value="">Any event (generic package)</option>
                  {form.eventId && !event && <option value={form.eventId}>Deleted event</option>}
                  {events.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({formatDateShort(e.eventDate)})
                    </option>
                  ))}
                </select>
              </label>
            )
          }
          belowTitle={
            <div className="sm:col-span-2">
              <label className="flex items-center gap-2 text-sm text-zinc-200">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-brand-500"
                  checked={form.isPublished}
                  onChange={(e) => set({ isPublished: e.target.checked })}
                />
                Show in public (pitch deck on the website)
              </label>
              {form.isPublished && event && !event.isPublished && (
                <p className="mt-2 text-sm text-amber-300">
                  {event.name} is hidden on the website, but this deck will show its name, date and
                  location.
                </p>
              )}
              {form.isPublished && form.slug && (
                <p className="mt-2 text-sm text-zinc-400">
                  Public page: <code className="text-zinc-200">/packages/{form.slug}</code> (live after
                  you publish content)
                </p>
              )}
            </div>
          }
        />

        <div className="sticky bottom-0 mt-8 border-t border-zinc-800 bg-zinc-900 py-4">
          {errorBox && <div className="mb-3 [&>p]:mt-0">{errorBox}</div>}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn-primary" onClick={save} disabled={saving || !dirty}>
              {saving ? "Saving…" : "Save package"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setPreview(deck())}
            >
              <FileText className="mr-1 h-4 w-4" /> Preview deck
            </button>
            <DownloadDeckButton
              className="btn-secondary"
              onError={setError}
              pkg={() => {
                const problem = splitProblem(toTiers(form));
                if (problem) setError(problem);
                return problem ? null : deck();
              }}
            />
            <span className="text-sm text-zinc-400" role="status">
              {dirty ? "Unsaved changes" : form.id ? "Saved" : ""}
            </span>
          </div>
        </div>
        {preview && <PitchDeck pkg={preview} onExit={closePreview} />}
      </div>
    );
  }

  const shown = inScope.filter(
    (p) => !filter || (filter === "generic" ? !p.eventId : p.eventId === filter)
  );
  const usedEvents = events.filter((e) => packages.some((p) => p.eventId === e.id));

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <div>
          {!eventId && <h1 className="text-2xl font-bold text-zinc-100">Sponsor packages</h1>}
          <p className="mt-1 text-sm text-zinc-400">
            {eventId
              ? "Packages for any event are under Sponsor Packages in the menu."
              : "Tiers, amounts and benefits, for one event or for any event. Public packages show as a one-page deck on the website."}
          </p>
        </div>
        <button type="button" className="btn-primary shrink-0" onClick={() => open(emptyForm(eventId))}>
          <Plus className="mr-1 h-4 w-4" /> New package
        </button>
      </div>
      {errorBox}

      {!eventId && packages.length > 0 && (
        <label className="mt-6 block max-w-xs">
          <span className="label">Show</span>
          <select
            className="input-field"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">All packages</option>
            <option value="generic">Generic only</option>
            {usedEvents.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {loaded && !error && !shown.length && (
        <p className="mt-10 text-zinc-400">
          {inScope.length ? "No packages match this filter." : "No packages yet. Create the first one."}
        </p>
      )}

      <div className="mt-4 space-y-3">
        {shown.map((p) => {
          const event = eventOf(p.eventId);
          return (
            <div key={p.id} className="card flex flex-wrap items-center gap-4 !p-4">
              <div className="min-w-0 flex-1 basis-60">
                <p className="font-semibold text-zinc-100">{p.title}</p>
                <p className="mt-1 text-sm text-zinc-400">
                  {!p.eventId ? "Any event" : event ? event.name : "Deleted event, not shown publicly"}
                </p>
                <p className="mt-1 text-sm text-zinc-400">
                  {p.tiers
                    .map((t) => (t.amount ? `${t.name} ${formatMoney(t.amount)}` : t.name))
                    .join(", ") || "No tiers yet"}
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-200">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-brand-500"
                  checked={p.isPublished}
                  onChange={(e) => void setPublic(p, e.target.checked)}
                />
                Show in public
              </label>
              <div className="flex">
                <IconButton label="Preview deck" onClick={() => setPreview(deckOf(p))}>
                  <FileText size={18} />
                </IconButton>
                <DownloadDeckButton
                  iconOnly
                  className="rounded-lg p-2 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
                  onError={setError}
                  pkg={() => deckOf(p)}
                />
                <IconButton label="Edit package" onClick={() => open(toForm(p))}>
                  <Pencil size={18} />
                </IconButton>
                <IconButton
                  label="Copy package"
                  onClick={() =>
                    open(
                      {
                        ...toForm(p),
                        id: null,
                        slug: null,
                        title: `${p.title} copy`,
                        isPublished: false,
                      },
                      false
                    )
                  }
                >
                  <Copy size={18} />
                </IconButton>
                <IconButton label="Delete package" danger onClick={() => remove(p)}>
                  <Trash2 size={18} />
                </IconButton>
              </div>
            </div>
          );
        })}
      </div>
      {preview && <PitchDeck pkg={preview} onExit={closePreview} />}
    </div>
  );
}

export default function AdminSponsorPackages() {
  return <SponsorPackagesManager />;
}
