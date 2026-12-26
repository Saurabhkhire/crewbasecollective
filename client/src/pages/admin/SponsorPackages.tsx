import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Copy, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { PitchDeck } from "@/components/PitchDeck";
import { PasteImageField } from "@/components/admin/PasteImageField";
import { api } from "@/lib/api";
import {
  formatMoney,
  type PackageEvent,
  type PublicSponsorPackage,
  type SponsorTier,
} from "@/lib/sponsor-packages";
import { formatDateShort } from "@/lib/utils";

interface SponsorPackage {
  id: string;
  slug: string;
  title: string;
  tagline: string | null;
  eventId: string | null;
  isPublished: boolean;
  coverImageUrl: string | null;
  photos: string[];
  tiers: SponsorTier[];
}

type EventOption = Omit<PackageEvent, "slug"> & {
  id: string;
  slug: string;
  isPublished: boolean;
  coverImageUrl: string | null;
};

interface FormBenefit {
  id: string;
  title: string;
  detail: string;
}

/** The form keeps the split as a percentage, so it survives while the amount is being retyped. */
interface FormTier {
  id: string;
  name: string;
  amount: number;
  prizePercent: number;
  benefits: FormBenefit[];
}

interface Form {
  id: string | null;
  slug: string | null;
  title: string;
  tagline: string;
  eventId: string;
  isPublished: boolean;
  coverImageUrl: string;
  photos: string[];
  tiers: FormTier[];
}

const uid = () => crypto.randomUUID();
const newBenefit = (title = ""): FormBenefit => ({ id: uid(), title, detail: "" });
const newTier = (): FormTier => ({
  id: uid(),
  name: "",
  amount: 0,
  prizePercent: 50,
  benefits: [newBenefit()],
});
const emptyForm = (eventId = ""): Form => ({
  id: null,
  slug: null,
  title: "",
  tagline: "",
  eventId,
  isPublished: false,
  coverImageUrl: "",
  photos: [],
  tiers: [newTier()],
});

const prizesOf = (t: FormTier) => Math.round((t.amount * t.prizePercent) / 100);
const toNumber = (value: string) => Math.max(0, Math.floor(Number(value) || 0));

function toForm(p: SponsorPackage): Form {
  return {
    ...p,
    tagline: p.tagline || "",
    eventId: p.eventId || "",
    coverImageUrl: p.coverImageUrl || "",
    tiers: p.tiers.map((t) => ({
      id: t.id,
      name: t.name,
      amount: t.amount,
      prizePercent: t.amount ? (t.prizeAmount / t.amount) * 100 : 50,
      benefits: t.benefits.map((b) => ({ ...b, detail: b.detail || "" })),
    })),
  };
}

function toTiers(form: Form): SponsorTier[] {
  return form.tiers.map((t) => ({
    id: t.id,
    name: t.name.trim(),
    amount: t.amount,
    prizeAmount: prizesOf(t),
    benefits: t.benefits
      .filter((b) => b.title.trim() || b.detail.trim())
      .map((b) => ({ id: b.id, title: b.title.trim(), detail: b.detail.trim() || null })),
  }));
}

function move<T>(items: T[], index: number, by: number): T[] {
  const next = [...items];
  const [item] = next.splice(index, 1);
  next.splice(index + by, 0, item);
  return next;
}

function IconButton({
  label,
  danger,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; danger?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={`rounded-lg p-2 text-zinc-400 transition hover:bg-zinc-800 disabled:opacity-30 ${
        danger ? "hover:text-red-400" : "hover:text-zinc-100"
      }`}
      {...props}
    />
  );
}

function MoneyInput({
  value,
  onChange,
  max,
  disabled,
}: {
  value: number;
  onChange: (value: number) => void;
  max?: number;
  disabled?: boolean;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-zinc-500">
        $
      </span>
      <input
        type="number"
        min={0}
        step={1}
        inputMode="numeric"
        className="input-field !pl-7 disabled:opacity-50"
        placeholder="0"
        value={value || ""}
        disabled={disabled}
        onChange={(e) => onChange(Math.min(toNumber(e.target.value), max ?? Infinity))}
      />
    </div>
  );
}

function BenefitBlocks({
  benefits,
  onChange,
}: {
  benefits: FormBenefit[];
  onChange: (benefits: FormBenefit[]) => void;
}) {
  // The block to put the cursor in once it appears.
  const focusId = useRef<string | null>(null);

  const insertAfter = (index: number, blocks: FormBenefit[]) => {
    focusId.current = blocks[blocks.length - 1].id;
    onChange([...benefits.slice(0, index + 1), ...blocks, ...benefits.slice(index + 1)]);
  };
  const patch = (id: string, change: Partial<FormBenefit>) =>
    onChange(benefits.map((b) => (b.id === id ? { ...b, ...change } : b)));

  /** Pasting a list makes one block per line. */
  const paste = (e: React.ClipboardEvent<HTMLInputElement>, index: number) => {
    const lines = e.clipboardData
      .getData("text")
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*(?:[-*•]\s+)?/, "").trim())
      .filter(Boolean);
    if (lines.length < 2) return;
    e.preventDefault();
    const blocks = lines.map((line) => newBenefit(line));
    if (benefits[index].title.trim()) {
      insertAfter(index, blocks);
    } else {
      focusId.current = blocks[blocks.length - 1].id;
      onChange([...benefits.slice(0, index), ...blocks, ...benefits.slice(index + 1)]);
    }
  };

  return (
    <div>
      <p className="label">Benefits</p>
      <div className="space-y-2">
        {benefits.map((b, i) => (
          <div
            key={b.id}
            className="flex items-start gap-1 rounded-lg border border-zinc-800 bg-zinc-950/50 p-3"
          >
            <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
              <input
                className="input-field"
                aria-label={`Benefit ${i + 1}`}
                placeholder={i === 0 ? "e.g. 100-150 participants" : "e.g. Mandatory usage"}
                value={b.title}
                autoFocus={focusId.current === b.id}
                onChange={(e) => patch(b.id, { title: e.target.value })}
                onPaste={(e) => paste(e, i)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  insertAfter(i, [newBenefit()]);
                }}
              />
              <input
                className="input-field"
                aria-label={`Benefit ${i + 1} details`}
                placeholder="Details (optional)"
                value={b.detail}
                onChange={(e) => patch(b.id, { detail: e.target.value })}
              />
            </div>
            <IconButton
              label="Move benefit up"
              disabled={i === 0}
              onClick={() => onChange(move(benefits, i, -1))}
            >
              <ArrowUp size={16} />
            </IconButton>
            <IconButton
              label="Move benefit down"
              disabled={i === benefits.length - 1}
              onClick={() => onChange(move(benefits, i, 1))}
            >
              <ArrowDown size={16} />
            </IconButton>
            <IconButton
              label="Remove benefit"
              danger
              onClick={() => onChange(benefits.filter((x) => x.id !== b.id))}
            >
              <Trash2 size={16} />
            </IconButton>
          </div>
        ))}
      </div>
      <button
        type="button"
        className="mt-2 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium text-brand-300 hover:bg-zinc-800"
        onClick={() => insertAfter(benefits.length - 1, [newBenefit()])}
      >
        <Plus size={16} /> Add benefit
      </button>
      <p className="mt-1 text-xs text-zinc-500">
        Press Enter for the next block, or paste a list to get one block per line.
      </p>
    </div>
  );
}

function TierCard({
  tier,
  index,
  count,
  onChange,
  onMove,
  onCopy,
  onRemove,
}: {
  tier: FormTier;
  index: number;
  count: number;
  onChange: (change: Partial<FormTier>) => void;
  onMove: (by: number) => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  const prizes = prizesOf(tier);
  const operations = tier.amount - prizes;
  const percent = Math.round(tier.prizePercent);
  const setPrizes = (value: number) => onChange({ prizePercent: (value / tier.amount) * 100 });

  return (
    <section className="card space-y-5" aria-label={tier.name || `Tier ${index + 1}`}>
      <div className="flex items-end gap-1">
        <div className="grid flex-1 gap-4 sm:grid-cols-2">
          <label>
            <span className="label">Tier name</span>
            <input
              className="input-field"
              placeholder="e.g. Gold"
              value={tier.name}
              onChange={(e) => onChange({ name: e.target.value })}
            />
          </label>
          <label>
            <span className="label">Amount</span>
            <MoneyInput value={tier.amount} onChange={(amount) => onChange({ amount })} />
          </label>
        </div>
        <IconButton label="Move tier up" disabled={index === 0} onClick={() => onMove(-1)}>
          <ArrowUp size={18} />
        </IconButton>
        <IconButton label="Move tier down" disabled={index === count - 1} onClick={() => onMove(1)}>
          <ArrowDown size={18} />
        </IconButton>
        <IconButton label="Copy tier" onClick={onCopy}>
          <Copy size={18} />
        </IconButton>
        <IconButton label="Remove tier" danger onClick={onRemove}>
          <Trash2 size={18} />
        </IconButton>
      </div>

      <div>
        <div className="flex justify-between text-sm text-zinc-300">
          <span>Prizes {percent}%</span>
          <span>Operation costs {100 - percent}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          className="mt-2 w-full accent-brand-500"
          aria-label="Share that goes to prizes"
          aria-valuetext={`${percent}% prizes, ${100 - percent}% operation costs`}
          value={percent}
          onChange={(e) => onChange({ prizePercent: Number(e.target.value) })}
        />
        <div className="mt-2 grid grid-cols-2 gap-4">
          <label>
            <span className="label">Prizes</span>
            <MoneyInput
              value={prizes}
              max={tier.amount}
              disabled={!tier.amount}
              onChange={setPrizes}
            />
          </label>
          <label>
            <span className="label">Operation costs</span>
            <MoneyInput
              value={operations}
              max={tier.amount}
              disabled={!tier.amount}
              onChange={(value) => setPrizes(tier.amount - value)}
            />
          </label>
        </div>
      </div>

      <BenefitBlocks benefits={tier.benefits} onChange={(benefits) => onChange({ benefits })} />
    </section>
  );
}

type Pictures = Pick<Form, "coverImageUrl" | "photos">;

/** Cover of the deck and pictures from past events: uploaded, or picked from an event's gallery. */
function DeckPictures({
  coverImageUrl,
  photos,
  hasEventCover,
  onChange,
}: Pictures & {
  hasEventCover: boolean;
  /** Takes an updater, because uploads finish after other edits. */
  onChange: (change: (prev: Pictures) => Partial<Pictures>) => void;
}) {
  const [galleries, setGalleries] = useState<
    { eventId: string; eventName: string; urls: string[] }[] | null
  >(null);
  const [galleryId, setGalleryId] = useState("");
  const [error, setError] = useState("");
  const gallery = galleries?.find((g) => g.eventId === galleryId);

  const openGalleries = async () => {
    setError("");
    try {
      const rows = await api<NonNullable<typeof galleries>>("/api/admin/event-photos");
      setGalleries(rows);
      setGalleryId(rows[0]?.eventId ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load past events");
    }
  };
  const toggle = (url: string) =>
    onChange((prev) => ({
      photos: prev.photos.includes(url) ? prev.photos.filter((x) => x !== url) : [...prev.photos, url],
    }));

  return (
    <section className="card mt-4 space-y-6">
      <div>
        <PasteImageField
          label="Cover picture"
          imageUrl={coverImageUrl || null}
          onImageUrl={(url) => onChange(() => ({ coverImageUrl: url }))}
          folder="packages"
          naming="random"
          sync={false}
        />
        <p className="mt-1 text-xs text-zinc-400">
          Fills the first slide.{hasEventCover && !coverImageUrl ? " Without one, the event cover is used." : ""}
        </p>
      </div>

      <div>
        <PasteImageField
          label="Past event pictures"
          onImageUrl={() => {}}
          folder="packages"
          naming="random"
          sync={false}
          multiple
          onMultipleUrls={(urls) => onChange((prev) => ({ photos: [...prev.photos, ...urls] }))}
        />
        <p className="mt-1 text-xs text-zinc-400">
          Shows sponsors the crowd and the place. Six pictures fill one slide.
        </p>
        {photos.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-3">
            {photos.map((url, i) => (
              <li key={url} className="w-36">
                <img src={url} alt="" className="h-24 w-36 rounded-lg object-cover" />
                <div className="flex justify-between">
                  <IconButton
                    label={`Move picture ${i + 1} earlier`}
                    disabled={i === 0}
                    onClick={() => onChange((prev) => ({ photos: move(prev.photos, i, -1) }))}
                  >
                    <ArrowLeft size={16} />
                  </IconButton>
                  <IconButton label={`Remove picture ${i + 1}`} danger onClick={() => toggle(url)}>
                    <Trash2 size={16} />
                  </IconButton>
                  <IconButton
                    label={`Move picture ${i + 1} later`}
                    disabled={i === photos.length - 1}
                    onClick={() => onChange((prev) => ({ photos: move(prev.photos, i, 1) }))}
                  >
                    <ArrowRight size={16} />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        )}

        {!galleries ? (
          <button type="button" className="btn-secondary mt-3" onClick={openGalleries}>
            Pick from past events
          </button>
        ) : !galleries.length ? (
          <p className="mt-3 text-sm text-zinc-400">No event has gallery photos yet.</p>
        ) : (
          <div className="mt-3 rounded-lg border border-zinc-800 p-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <label>
                <span className="label">Pictures from</span>
                <select className="input-field" value={galleryId} onChange={(e) => setGalleryId(e.target.value)}>
                  {galleries.map((g) => (
                    <option key={g.eventId} value={g.eventId}>
                      {g.eventName} ({g.urls.length})
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="btn-secondary" onClick={() => setGalleries(null)}>
                Done
              </button>
            </div>
            <div className="mt-3 grid max-h-80 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5">
              {gallery?.urls.map((url, i) => (
                <button
                  key={url}
                  type="button"
                  aria-label={`Picture ${i + 1}`}
                  aria-pressed={photos.includes(url)}
                  className={`overflow-hidden rounded-lg border-2 ${
                    photos.includes(url) ? "border-brand-500" : "border-transparent"
                  }`}
                  onClick={() => toggle(url)}
                >
                  <img src={url} alt="" loading="lazy" className="h-24 w-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        )}
        {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
      </div>
    </section>
  );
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
      const [rows, eventRows] = await Promise.all([
        api<SponsorPackage[]>("/api/admin/sponsor-packages"),
        api<EventOption[]>("/api/admin/events"),
      ]);
      setPackages(rows);
      setEvents(eventRows);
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

  const showPreview = (
    p: Pick<SponsorPackage, "title" | "tagline" | "eventId" | "coverImageUrl" | "photos" | "tiers">
  ) => {
    const event = eventOf(p.eventId);
    setPreview({
      slug: "preview",
      title: p.title || "Untitled package",
      tagline: p.tagline,
      event: event && { ...event, slug: event.isPublished ? event.slug : null },
      coverImageUrl: p.coverImageUrl || event?.coverImageUrl || null,
      photos: p.photos,
      tiers: p.tiers.map((t) => ({ ...t, name: t.name || "Unnamed tier" })),
    });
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
            photos: form.photos,
            tiers: toTiers(form),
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
    const setTiers = (tiers: FormTier[]) => set({ tiers });
    const event = eventOf(form.eventId);
    return (
      <div className="mx-auto max-w-4xl pb-24">
        <button type="button" className="text-sm text-zinc-400 hover:text-zinc-100" onClick={close}>
          &larr; All packages
        </button>
        <h1 className="mt-2 text-2xl font-bold text-zinc-100">
          {form.id ? "Edit package" : "New package"}
        </h1>

        <section className="card mt-6 grid gap-4 sm:grid-cols-2">
          <label>
            <span className="label">Title</span>
            <input
              className="input-field"
              placeholder="e.g. Sponsor our next hackathon"
              value={form.title}
              onChange={(e) => set({ title: e.target.value })}
            />
          </label>
          <label hidden={Boolean(eventId)}>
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
          <label className="sm:col-span-2">
            <span className="label">Intro line (optional)</span>
            <input
              className="input-field"
              placeholder="Shown under the title on the first slide"
              value={form.tagline}
              onChange={(e) => set({ tagline: e.target.value })}
            />
          </label>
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
        </section>

        <DeckPictures
          coverImageUrl={form.coverImageUrl}
          photos={form.photos}
          hasEventCover={Boolean(event?.coverImageUrl)}
          onChange={(change) => setForm((prev) => prev && { ...prev, ...change(prev) })}
        />

        <h2 className="mt-8 text-lg font-semibold text-zinc-100">Tiers</h2>
        <div className="mt-3 space-y-4">
          {form.tiers.map((tier, i) => (
            <TierCard
              key={tier.id}
              tier={tier}
              index={i}
              count={form.tiers.length}
              onChange={(change) =>
                setTiers(form.tiers.map((t) => (t.id === tier.id ? { ...t, ...change } : t)))
              }
              onMove={(by) => setTiers(move(form.tiers, i, by))}
              onCopy={() =>
                setTiers([
                  ...form.tiers.slice(0, i + 1),
                  {
                    ...tier,
                    id: uid(),
                    name: tier.name && `${tier.name} copy`,
                    benefits: tier.benefits.map((b) => ({ ...b, id: uid() })),
                  },
                  ...form.tiers.slice(i + 1),
                ])
              }
              onRemove={() => {
                const hasContent =
                  tier.name || tier.amount || tier.benefits.some((b) => b.title || b.detail);
                if (hasContent && !confirm(`Remove ${tier.name || "this tier"}?`)) return;
                setTiers(form.tiers.filter((t) => t.id !== tier.id));
              }}
            />
          ))}
        </div>
        <button
          type="button"
          className="btn-secondary mt-4"
          onClick={() => setTiers([...form.tiers, newTier()])}
        >
          <Plus className="mr-1 h-4 w-4" /> Add tier
        </button>

        <div className="sticky bottom-0 mt-8 border-t border-zinc-800 bg-zinc-900 py-4">
          {errorBox && <div className="mb-3 [&>p]:mt-0">{errorBox}</div>}
          <div className="flex items-center gap-3">
            <button type="button" className="btn-primary" onClick={save} disabled={saving || !dirty}>
              {saving ? "Saving…" : "Save package"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() =>
                showPreview({
                  title: form.title.trim(),
                  tagline: form.tagline.trim() || null,
                  eventId: form.eventId || null,
                  coverImageUrl: form.coverImageUrl || null,
                  photos: form.photos,
                  tiers: toTiers(form),
                })
              }
            >
              <Play className="mr-1 h-4 w-4" /> Preview deck
            </button>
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
              : "Tiers, amounts and benefits, for one event or for any event. Public packages play as a pitch deck on the website."}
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
                <IconButton label="Play deck" onClick={() => showPreview(p)}>
                  <Play size={18} />
                </IconButton>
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
