import { useEffect, useMemo, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Thumb } from "@/components/PhotoViewer";
import { VideoUpload } from "@/components/admin/VideoUpload";
import { PasteImageField } from "@/components/admin/PasteImageField";
import { SortableList } from "@/components/admin/SortableList";
import { api } from "@/lib/api";
import { uploadImage } from "@/lib/upload";
import { formatDateShort } from "@/lib/utils";

interface HomePhoto {
  id: string;
  imageUrl: string;
  title: string;
  source: string | null;
}
interface HomeSettings {
  stats: { value: string; label: string }[];
  photoBox: { visible: boolean; photos: HomePhoto[] };
  featuredCompanyIds: string[];
  moments: HomePhoto[];
  videos: { id: string; videoUrl: string; title: string }[];
  featuredEventIds: string[];
}
interface Gallery {
  eventId: string;
  eventName: string;
  urls: string[];
  /** Small copies, in the same order. */
  thumbs: (string | null)[];
}
interface Choice {
  id: string;
  name: string;
  logoUrl?: string | null;
  note?: string;
}

const MAX_FEATURED = 8;
const MAX_MOMENTS = 6;
const MAX_VIDEOS = 3;

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** Photos with a title each: uploaded, or copied from an event, so later changes there don't matter. */
function PhotosField({
  photos,
  galleries,
  max = Infinity,
  onChange,
}: {
  photos: HomePhoto[];
  max?: number;
  galleries: Gallery[];
  onChange: (change: (prev: HomePhoto[]) => HomePhoto[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [galleryId, setGalleryId] = useState("");
  const [copying, setCopying] = useState<string[]>([]);
  const [error, setError] = useState("");
  const full = photos.length + copying.length >= max;
  const gallery = galleries.find((g) => g.eventId === galleryId) ?? galleries[0];

  const toggle = async (source: string, title: string) => {
    if (photos.some((p) => p.source === source)) {
      onChange((prev) => prev.filter((p) => p.source !== source));
      return;
    }
    setCopying((prev) => [...prev, source]);
    setError("");
    try {
      const blob = await (await fetch(source)).blob();
      const file = new File([blob], source.split("/").pop()!, { type: blob.type });
      const imageUrl = await uploadImage(file, "home", { naming: "random", compact: true });
      onChange((prev) => [...prev, { id: crypto.randomUUID(), imageUrl, title, source }].slice(0, max));
    } catch (err) {
      setError(message(err, "This photo could not be added"));
    } finally {
      setCopying((prev) => prev.filter((url) => url !== source));
    }
  };

  return (
    <div className="space-y-4">
      {photos.length > 0 && (
        <SortableList
          layout="grid"
          items={photos}
          onReorder={(ids) => onChange((prev) => ids.flatMap((id) => prev.find((p) => p.id === id) ?? []))}
          renderItem={(photo) => (
            <>
              <img src={photo.imageUrl} alt="" draggable={false} className="aspect-[4/3] w-full object-cover" />
              <div className="flex items-center gap-1 p-2">
                <input
                  className="input-field !py-1.5"
                  aria-label="Title"
                  placeholder="Title"
                  value={photo.title}
                  onChange={(e) => {
                    const title = e.target.value;
                    onChange((prev) => prev.map((p) => (p.id === photo.id ? { ...p, title } : p)));
                  }}
                />
                <button
                  type="button"
                  title="Remove"
                  aria-label={`Remove ${photo.title || "photo"}`}
                  onClick={() => onChange((prev) => prev.filter((p) => p.id !== photo.id))}
                  className="shrink-0 rounded-md p-2 text-red-400 hover:bg-zinc-800"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </>
          )}
        />
      )}
      {full && Number.isFinite(max) && (
        <p className="text-sm text-zinc-400">{max} photos is the most. Remove one to add another.</p>
      )}
      <PasteImageField
        disabled={full}
        onImageUrl={() => {}}
        folder="home"
        naming="random"
        sync={false}
        compact
        multiple
        onMultipleUrls={(urls) => {
          onChange((prev) =>
            [
              ...prev,
              ...urls.map((imageUrl) => ({ id: crypto.randomUUID(), imageUrl, title: "", source: null })),
            ].slice(0, max)
          );
          const extra = photos.length + urls.length - max;
          setError(extra > 0 ? `${extra} not added: ${max} photos is the most.` : "");
        }}
      />
      {gallery && (
        <button type="button" className="btn-secondary" onClick={() => setOpen((v) => !v)}>
          {open ? "Close event photos" : "Pick from event photos"}
        </button>
      )}
      {open && gallery && (
        <div className="rounded-lg border border-zinc-800 p-3">
          <label className="block max-w-md">
            <span className="label">Photos from</span>
            <select className="input-field" value={gallery.eventId} onChange={(e) => setGalleryId(e.target.value)}>
              {galleries.map((g) => (
                <option key={g.eventId} value={g.eventId}>
                  {g.eventName} ({g.urls.length})
                </option>
              ))}
            </select>
          </label>
          <div className="mt-3 grid max-h-[28rem] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-4 xl:grid-cols-6">
            {gallery.urls.map((url, i) => {
              const picked = photos.some((p) => p.source === url);
              return (
                <button
                  key={url}
                  type="button"
                  aria-label={`Photo ${i + 1}`}
                  aria-pressed={picked}
                  disabled={copying.includes(url) || (full && !picked)}
                  onClick={() => void toggle(url, gallery.eventName)}
                  className={`relative overflow-hidden rounded-lg border-2 ${picked ? "border-[var(--cyan)]" : "border-transparent"}`}
                >
                  <Thumb photo={{ imageUrl: url, thumbUrl: gallery.thumbs[i] }} className="aspect-[4/3] w-full object-cover" />
                  {copying.includes(url) && (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/60">
                      <Loader2 className="h-6 w-6 animate-spin text-white" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}

/** Tick any number of things, then put the ticked ones in order. */
function PickField({
  label,
  choices,
  selected,
  max = Infinity,
  onChange,
}: {
  label: string;
  max?: number;
  choices: Choice[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const picked = selected.flatMap((id) => choices.find((c) => c.id === id) ?? []);
  const found = choices.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()));
  const row = (c: Choice) => (
    <span className="flex min-w-0 flex-1 items-center gap-3">
      {c.logoUrl && (
        <span className="flex h-9 w-14 shrink-0 items-center justify-center rounded bg-white p-1">
          <img src={c.logoUrl} alt="" draggable={false} className="max-h-full max-w-full object-contain" />
        </span>
      )}
      <span className="min-w-0 truncate text-sm text-zinc-100">{c.name}</span>
      {c.note && <span className="shrink-0 text-xs text-zinc-500">{c.note}</span>}
    </span>
  );
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <div>
        <p className="label">
          Shown, in this order ({picked.length}
          {Number.isFinite(max) && ` of up to ${max}`})
        </p>
        {picked.length ? (
          <SortableList items={picked} onReorder={onChange} renderItem={row} />
        ) : (
          <p className="text-sm text-zinc-500">None picked yet.</p>
        )}
      </div>
      <div>
        <label className="block">
          <span className="label">{label}</span>
          <input className="input-field" placeholder="Search..." value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="mt-2 max-h-96 overflow-y-auto rounded-lg border border-zinc-800">
          {found.map((c) => (
            <label key={c.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-zinc-800/60">
              <input
                type="checkbox"
                className="h-4 w-4 accent-brand-500"
                checked={selected.includes(c.id)}
                disabled={picked.length >= max && !selected.includes(c.id)}
                onChange={(e) => {
                  // Without the ones that were deleted since
                  const ids = picked.map((p) => p.id);
                  onChange(e.target.checked ? [...ids, c.id] : ids.filter((id) => id !== c.id));
                }}
              />
              {row(c)}
            </label>
          ))}
          {!found.length && <p className="p-3 text-sm text-zinc-500">Nothing found.</p>}
        </div>
      </div>
    </div>
  );
}

function Section({ title, help, children }: { title: string; help: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-zinc-800 py-8 first:border-0">
      <h2 className="text-lg font-semibold text-zinc-100">{title}</h2>
      <p className="mb-4 mt-1 text-sm text-zinc-400">{help}</p>
      {children}
    </section>
  );
}

export default function AdminHome() {
  const [home, setHome] = useState<HomeSettings | null>(null);
  const [saved, setSaved] = useState("");
  const [companies, setCompanies] = useState<Choice[]>([]);
  const [events, setEvents] = useState<Choice[]>([]);
  const [galleries, setGalleries] = useState<Gallery[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      api<HomeSettings>("/api/admin/home"),
      api<Choice[]>("/api/admin/companies"),
      api<{ id: string; name: string; eventDate: string; isPublished: boolean }[]>("/api/admin/events"),
      api<Gallery[]>("/api/admin/event-photos"),
    ])
      .then(([settings, companyRows, eventRows, galleryRows]) => {
        // Four boxes for numbers, so an empty one can be filled in again.
        const stats = [...settings.stats, ...Array(4).fill({ value: "", label: "" })].slice(0, 4);
        setHome({ ...settings, stats });
        setSaved(JSON.stringify({ ...settings, stats }));
        setCompanies(companyRows.map(({ id, name, logoUrl }) => ({ id, name, logoUrl })));
        setEvents(
          eventRows
            .filter((e) => e.isPublished)
            .sort((a, b) => b.eventDate.localeCompare(a.eventDate))
            .map((e) => ({ id: e.id, name: e.name, note: formatDateShort(e.eventDate) }))
        );
        setGalleries(galleryRows);
      })
      .catch((err) => setError(message(err, "Could not load the home page settings")));
  }, []);

  const changed = useMemo(() => Boolean(home) && JSON.stringify(home) !== saved, [home, saved]);
  useEffect(() => {
    if (!changed) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  if (!home) {
    return error ? (
      <p role="alert" className="text-sm text-red-300">
        {error}
      </p>
    ) : (
      <Loader2 aria-label="Loading" className="h-6 w-6 animate-spin text-zinc-400" />
    );
  }

  /** Takes an updater, because uploads finish after other edits. */
  const update = (change: (prev: HomeSettings) => Partial<HomeSettings>) =>
    setHome((prev) => prev && { ...prev, ...change(prev) });

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      await api("/api/admin/home", { method: "PUT", body: JSON.stringify(home) });
      setSaved(JSON.stringify(home));
    } catch (err) {
      setError(message(err, "Could not save"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="sticky top-0 z-10 -mx-6 -mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-900 px-6 py-4">
        <h1 className="text-2xl font-bold text-zinc-100">Home page</h1>
        <div className="flex items-center gap-4">
          <span role={error ? "alert" : "status"} className={`text-sm ${error ? "text-red-300" : "text-zinc-400"}`}>
            {error || (changed ? "Not saved yet" : "Saved")}
          </span>
          <button type="button" className="btn-primary" disabled={saving || !changed} onClick={() => void save()}>
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>

      <Section title="Numbers" help="Shown under the main title. Clear a number to hide it.">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {home.stats.map((stat, i) => {
            const set = (patch: Partial<typeof stat>) =>
              update((prev) => ({ stats: prev.stats.map((s, n) => (n === i ? { ...s, ...patch } : s)) }));
            return (
              <div key={i} className="space-y-2">
                <input
                  className="input-field text-lg font-bold"
                  aria-label={`Number ${i + 1}`}
                  placeholder="50+"
                  value={stat.value}
                  onChange={(e) => set({ value: e.target.value })}
                />
                <input
                  className="input-field"
                  aria-label={`Label ${i + 1}`}
                  placeholder="Events"
                  value={stat.label}
                  onChange={(e) => set({ label: e.target.value })}
                />
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Photo box" help="A small box to the right of the numbers, with back and next buttons.">
        <label className="mb-4 flex cursor-pointer items-center gap-2 text-sm text-zinc-200">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand-500"
            checked={home.photoBox.visible}
            onChange={(e) => {
              const visible = e.target.checked;
              update((prev) => ({ photoBox: { ...prev.photoBox, visible } }));
            }}
          />
          Show the photo box
        </label>
        {home.photoBox.visible && (
          <PhotosField
            photos={home.photoBox.photos}
            galleries={galleries}
            onChange={(change) =>
              update((prev) => ({ photoBox: { ...prev.photoBox, photos: change(prev.photoBox.photos) } }))
            }
          />
        )}
      </Section>

      <Section title="Featured sponsors and partners" help="Large logos above the moving row of everyone, up to 8.">
        <PickField
          label="Pick sponsors and partners"
          max={MAX_FEATURED}
          choices={companies}
          selected={home.featuredCompanyIds}
          onChange={(featuredCompanyIds) => update(() => ({ featuredCompanyIds }))}
        />
      </Section>

      <Section title="Community moments" help="Up to 6 photos with a title each. All event photos are on the Community Moments page.">
        <PhotosField
          photos={home.moments}
          max={MAX_MOMENTS}
          galleries={galleries}
          onChange={(change) => update((prev) => ({ moments: change(prev.moments) }))}
        />
      </Section>

      <Section title="Short videos" help="Optional, up to 3, shown below the community moments.">
        {home.videos.length > 0 && (
          <div className="mb-4">
            <SortableList
              layout="grid"
              items={home.videos}
              onReorder={(ids) =>
                update((prev) => ({ videos: ids.flatMap((id) => prev.videos.find((v) => v.id === id) ?? []) }))
              }
              renderItem={(video) => (
                <>
                  <video src={`${video.videoUrl}#t=0.1`} preload="metadata" muted className="aspect-[4/3] w-full bg-black object-contain" />
                  <div className="flex items-center gap-1 p-2">
                    <input
                      className="input-field !py-1.5"
                      aria-label="Video title"
                      placeholder="Title"
                      value={video.title}
                      onChange={(e) => {
                        const title = e.target.value;
                        update((prev) => ({ videos: prev.videos.map((v) => (v.id === video.id ? { ...v, title } : v)) }));
                      }}
                    />
                    <button
                      type="button"
                      title="Remove"
                      aria-label={`Remove ${video.title || "video"}`}
                      onClick={() => update((prev) => ({ videos: prev.videos.filter((v) => v.id !== video.id) }))}
                      className="shrink-0 rounded-md p-2 text-red-400 hover:bg-zinc-800"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </>
              )}
            />
          </div>
        )}
        <VideoUpload
          folder="home"
          room={MAX_VIDEOS - home.videos.length}
          onUploaded={(videoUrl) =>
            update((prev) => ({ videos: [...prev.videos, { id: crypto.randomUUID(), videoUrl, title: "" }] }))
          }
        />
      </Section>

      <Section title="Featured events" help="Shown at the end of the home page.">
        <PickField
          label="Pick events"
          choices={events}
          selected={home.featuredEventIds}
          onChange={(featuredEventIds) => update(() => ({ featuredEventIds }))}
        />
      </Section>
    </div>
  );
}
