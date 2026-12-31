import { createContext, useContext, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { PasteImageField } from "@/components/admin/PasteImageField";
import { RowsField, type RowValues } from "@/components/admin/RowsField";
import { api } from "@/lib/api";
import type {
  DeckBox,
  DeckContact,
  DeckLink,
  DeckLogo,
  DeckSection,
  DeckSectionType,
  DeckTurnout,
  DeckWhen,
} from "@/lib/sponsor-packages";

/**
 * True on /pitch-deck-create, where anyone can make a deck: pictures stay in the browser, and
 * nothing is read from or sent to the CMS.
 */
export const LocalDeckContext = createContext(false);

export const uid = () => crypto.randomUUID();

export function move<T>(items: T[], index: number, by: number): T[] {
  const next = [...items];
  const [item] = next.splice(index, 1);
  next.splice(index + by, 0, item);
  return next;
}

export function IconButton({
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

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-200">
      <input
        type="checkbox"
        className="h-4 w-4 accent-brand-500"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}

/** One-click suggestions; the field next to them still takes any text. `value` marks the one in use. */
function Suggestions({
  options,
  value,
  onPick,
}: {
  options: string[];
  value?: string;
  onPick: (value: string) => void;
}) {
  if (!options.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === undefined ? undefined : value === option}
          className={`rounded-lg border px-2.5 py-1 text-xs hover:border-brand-400 hover:text-zinc-100 ${
            value === option ? "border-brand-400 text-zinc-100" : "border-zinc-700 text-zinc-300"
          }`}
          onClick={() => onPick(option)}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

// ─── Date, time and venue ────────────────────────────────────────────────────

export interface DeckEvent {
  id: string;
  name: string;
  slug: string;
  isPublished: boolean;
  eventDate: string;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
}

const EMPTY_WHEN: DeckWhen = {
  dateMode: "date",
  date: "",
  endDate: "",
  month: "",
  weekday: "",
  dateTargeted: false,
  startTime: "",
  endTime: "",
  timeTargeted: false,
  venue: "",
  venueTargeted: false,
};

export function whenFromEvent(event: DeckEvent): DeckWhen {
  return {
    ...EMPTY_WHEN,
    date: event.eventDate.slice(0, 10),
    endDate: (event.endDate ?? "").slice(0, 10),
    startTime: event.startTime ?? "",
    endTime: event.endTime ?? "",
    venue: event.location ?? "",
  };
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function WhenFields({
  when,
  event,
  onChange,
}: {
  when: DeckWhen | null;
  event: DeckEvent | null;
  onChange: (when: DeckWhen | null) => void;
}) {
  const w = when ?? EMPTY_WHEN;
  const set = (change: Partial<DeckWhen>) => onChange({ ...w, ...change });
  const input = (label: string, key: "date" | "endDate" | "month" | "startTime" | "endTime", type: string) => (
    <label>
      <span className="label">{label}</span>
      <input
        type={type}
        className="input-field"
        value={w[key]}
        onChange={(e) => set({ [key]: e.target.value })}
      />
    </label>
  );

  return (
    <section className="card mt-4 space-y-5" aria-label="Date, time and venue">
      <div>
        <h2 className="font-semibold text-zinc-100">Date, time and venue</h2>
        <p className="mt-1 text-sm text-zinc-400">Leave anything blank to keep it off the deck.</p>
      </div>
      {event && (
        <Check
          label={`Use the date, time and venue of ${event.name}`}
          checked={!when}
          onChange={(use) => onChange(use ? null : whenFromEvent(event))}
        />
      )}
      {(!event || when) && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <label>
              <span className="label">What do you know about the date?</span>
              <select
                className="input-field"
                value={w.dateMode}
                onChange={(e) => set({ dateMode: e.target.value as DeckWhen["dateMode"] })}
              >
                <option value="date">Exact date</option>
                <option value="month">Only the month and year</option>
                <option value="between">Between two dates</option>
                <option value="none">Don't show a date</option>
              </select>
            </label>
            {w.dateMode === "date" && (
              <>
                {input("Date", "date", "date")}
                {input("End date (if more than one day)", "endDate", "date")}
              </>
            )}
            {w.dateMode === "month" && input("Month and year", "month", "month")}
            {w.dateMode === "between" && (
              <>
                {input("From", "date", "date")}
                {input("To", "endDate", "date")}
              </>
            )}
            {(w.dateMode === "month" || w.dateMode === "between") && (
              <label>
                <span className="label">Day of the week (optional)</span>
                <select className="input-field" value={w.weekday} onChange={(e) => set({ weekday: e.target.value })}>
                  <option value="">Not decided</option>
                  {WEEKDAYS.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {(w.dateMode === "date" || w.dateMode === "month") && (
            <Check
              label="Mark the date as a target (not confirmed)"
              checked={w.dateTargeted}
              onChange={(dateTargeted) => set({ dateTargeted })}
            />
          )}
          {w.dateMode === "between" && (
            <p className="text-sm text-zinc-400">A range like this always shows as "Target date".</p>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            {input("Start time", "startTime", "time")}
            {input("End time", "endTime", "time")}
          </div>
          <Check
            label="Mark the time as a target"
            checked={w.timeTargeted}
            onChange={(timeTargeted) => set({ timeTargeted })}
          />
          <label className="block">
            <span className="label">Venue</span>
            <input
              className="input-field"
              placeholder="e.g. Downtown San Francisco"
              value={w.venue}
              onChange={(e) => set({ venue: e.target.value })}
            />
          </label>
          <Check
            label="Mark the venue as a target"
            checked={w.venueTargeted}
            onChange={(venueTargeted) => set({ venueTargeted })}
          />
        </>
      )}
    </section>
  );
}

// ─── Sections ────────────────────────────────────────────────────────────────

const SECTION_INFO: Record<
  DeckSectionType,
  { label: string; defaultTitle: string; titles?: string[]; boxes?: string[] }
> = {
  text: {
    label: "Text",
    defaultTitle: "",
    titles: [
      "Overview",
      "Why sponsor",
      "Who attends",
      "What sponsors get",
      "Event format",
      "Tracks and challenges",
      "Judges and mentors",
      "How we promote the event",
      "About us",
    ],
  },
  audience: {
    label: "Expected audience and turnout",
    defaultTitle: "Expected audience and turnout",
    boxes: [
      "Expected participants in the room",
      "Expected reach",
      "Expected signups",
      "Expected projects",
      "Expected sponsors",
      "Expected community partners",
    ],
  },
  turnout: {
    label: "Past turnout",
    defaultTitle: "Past turnout",
  },
  recap: {
    label: "Community recap",
    defaultTitle: "Community recap",
    boxes: [
      "Total attendees at past events",
      "Total event signups",
      "Total projects built",
      "Visibility",
      "Events hosted",
      "Sponsors involved",
      "Community partners involved",
    ],
  },
  sponsors: { label: "Past sponsors", defaultTitle: "Past sponsors" },
  partners: { label: "Community partners", defaultTitle: "Community partners" },
  photos: { label: "Photos", defaultTitle: "Photos from past events" },
  links: { label: "Past links", defaultTitle: "Past events" },
  tiers: { label: "Sponsorship options", defaultTitle: "Sponsorship options" },
};

const TURNOUT_BOXES = ["Event signups", "People in the room", "Projects built", "Total sponsors", "Community partners"];

const blankBoxes = (labels: string[] = []): DeckBox[] => labels.map((label) => ({ id: uid(), label, value: "" }));
const newTurnout = (): DeckTurnout => ({ id: uid(), title: "", url: "", boxes: blankBoxes(TURNOUT_BOXES) });

const ADDABLE = (Object.keys(SECTION_INFO) as DeckSectionType[]).filter((t) => t !== "tiers");

export function newSection(type: DeckSectionType, title = SECTION_INFO[type].defaultTitle): DeckSection {
  return {
    id: uid(),
    type,
    hidden: false,
    place: "flow",
    title,
    text: "",
    boxes: blankBoxes(SECTION_INFO[type].boxes),
    events: type === "turnout" ? [newTurnout()] : [],
    logos: [],
    links: [],
    photos: [],
    photoPosition: "below",
    photoLayout: "grid",
  };
}

/** What a new deck starts with. Sections left empty stay off the deck. */
export const standardSections = (): DeckSection[] => [
  newSection("text", "Overview"),
  newSection("text", "Why sponsor"),
  newSection("audience"),
  newSection("tiers"),
  newSection("turnout"),
  newSection("recap"),
  newSection("sponsors"),
  newSection("partners"),
  newSection("photos"),
  newSection("links"),
];

function BoxesField({
  boxes,
  presets,
  onChange,
}: {
  boxes: DeckBox[];
  presets: string[];
  onChange: (boxes: DeckBox[]) => void;
}) {
  const add = (label = "") => onChange([...boxes, { id: uid(), label, value: "" }]);
  const patch = (id: string, change: Partial<DeckBox>) =>
    onChange(boxes.map((b) => (b.id === id ? { ...b, ...change } : b)));
  return (
    <fieldset>
      <legend className="label">Boxes</legend>
      <div className="space-y-2">
        {boxes.map((b, i) => (
          <div key={b.id} className="flex items-center gap-1">
            <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
              <input
                className="input-field"
                aria-label={`Box ${i + 1} title`}
                placeholder="Title"
                value={b.label}
                onChange={(e) => patch(b.id, { label: e.target.value })}
              />
              <input
                className="input-field"
                aria-label={`Box ${i + 1} answer`}
                placeholder="Answer, e.g. 150+"
                value={b.value}
                onChange={(e) => patch(b.id, { value: e.target.value })}
              />
            </div>
            <IconButton label="Move box up" disabled={i === 0} onClick={() => onChange(move(boxes, i, -1))}>
              <ArrowUp size={16} />
            </IconButton>
            <IconButton
              label="Move box down"
              disabled={i === boxes.length - 1}
              onClick={() => onChange(move(boxes, i, 1))}
            >
              <ArrowDown size={16} />
            </IconButton>
            <IconButton label="Remove box" danger onClick={() => onChange(boxes.filter((x) => x.id !== b.id))}>
              <Trash2 size={16} />
            </IconButton>
          </div>
        ))}
      </div>
      <Suggestions options={presets.filter((p) => !boxes.some((b) => b.label === p))} onPick={add} />
      <button type="button" className="btn-secondary mt-3" onClick={() => add()}>
        <Plus className="mr-1 h-4 w-4" /> Add your own box
      </button>
      <p className="mt-2 text-xs text-zinc-400">Boxes without an answer are not shown.</p>
    </fieldset>
  );
}

/** Past events, each with its own title, link and boxes. */
function TurnoutsField({
  turnouts,
  events,
  onChange,
}: {
  turnouts: DeckTurnout[];
  events: DeckEvent[];
  onChange: (turnouts: DeckTurnout[]) => void;
}) {
  const patch = (id: string, change: Partial<DeckTurnout>) =>
    onChange(turnouts.map((t) => (t.id === id ? { ...t, ...change } : t)));
  const linkOf = (event: DeckEvent) => (event.isPublished ? `/events/${event.slug}` : "");

  return (
    <div className="space-y-4">
      {turnouts.map((t, i) => {
        const picked = events.find((e) => (t.url && t.url === linkOf(e)) || t.title === e.name);
        const name = t.title || `Event ${i + 1}`;
        return (
          <section key={t.id} className="space-y-4 rounded-lg border border-zinc-800 p-4" aria-label={name}>
            <div className="flex items-center gap-1">
              <h3 className="min-w-0 flex-1 break-words font-medium text-zinc-100">{name}</h3>
              <IconButton label={`Move ${name} up`} disabled={i === 0} onClick={() => onChange(move(turnouts, i, -1))}>
                <ArrowUp size={16} />
              </IconButton>
              <IconButton
                label={`Move ${name} down`}
                disabled={i === turnouts.length - 1}
                onClick={() => onChange(move(turnouts, i, 1))}
              >
                <ArrowDown size={16} />
              </IconButton>
              <IconButton
                label={`Remove ${name}`}
                danger
                onClick={() => {
                  if ((t.title || t.boxes.some((b) => b.value)) && !confirm(`Remove "${name}" and its boxes?`)) return;
                  onChange(turnouts.filter((x) => x.id !== t.id));
                }}
              >
                <Trash2 size={16} />
              </IconButton>
            </div>
            {events.length > 0 && (
              <label className="block">
                <span className="label">Event</span>
                <select
                  className="input-field"
                  value={picked?.id ?? ""}
                  onChange={(e) => {
                    const event = events.find((x) => x.id === e.target.value);
                    patch(
                      t.id,
                      event
                        ? { title: event.name, url: linkOf(event) }
                        : { title: t.title === picked?.name ? "" : t.title, url: "" }
                    );
                  }}
                >
                  <option value="">None, I'll write the title myself</option>
                  {events.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <label>
                <span className="label">Event title</span>
                <input
                  className="input-field"
                  value={t.title}
                  onChange={(e) => patch(t.id, { title: e.target.value })}
                />
              </label>
              <label>
                <span className="label">Event link (optional)</span>
                <input
                  className="input-field"
                  placeholder="https://"
                  value={t.url}
                  onChange={(e) => patch(t.id, { url: e.target.value })}
                />
              </label>
            </div>
            <BoxesField boxes={t.boxes} presets={TURNOUT_BOXES} onChange={(boxes) => patch(t.id, { boxes })} />
          </section>
        );
      })}
      <button type="button" className="btn-secondary" onClick={() => onChange([...turnouts, newTurnout()])}>
        <Plus className="mr-1 h-4 w-4" /> Add another event
      </button>
    </div>
  );
}

export interface DeckCompany {
  id: string;
  name: string;
  logoUrl: string | null;
  website: string | null;
}

/** One picture, or with `onUrls` any number. */
export function DeckImageField({
  onUrls,
  onImageUrl = () => {},
  ...props
}: {
  label?: string;
  imageUrl?: string | null;
  onImageUrl?: (url: string) => void;
  onUrls?: (urls: string[]) => void;
}) {
  const local = useContext(LocalDeckContext);
  return (
    <PasteImageField
      {...props}
      onImageUrl={onImageUrl}
      multiple={Boolean(onUrls)}
      onMultipleUrls={onUrls}
      folder="packages"
      naming="random"
      sync={false}
      local={local}
    />
  );
}

/** Takes an updater, because uploads finish after other edits. */
export type Update<T> = (change: (prev: T) => T) => void;

function LogosField({
  logos,
  companies,
  onChange,
}: {
  logos: DeckLogo[];
  companies: DeckCompany[];
  onChange: Update<DeckLogo[]>;
}) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const matches = companies.filter((c) => c.name.toLowerCase().includes(query));
  const patch = (id: string, change: Partial<DeckLogo>) =>
    onChange((prev) => prev.map((l) => (l.id === id ? { ...l, ...change } : l)));
  const toggle = (companyId: string) =>
    onChange((prev) =>
      prev.some((l) => l.companyId === companyId)
        ? prev.filter((l) => l.companyId !== companyId)
        : [...prev, { id: uid(), companyId, name: "", website: "", imageUrl: "" }]
    );

  return (
    <div className="space-y-4">
      <div hidden={!companies.length}>
        <label>
          <span className="label">Pick from your companies</span>
          <input
            type="search"
            className="input-field"
            placeholder="Search by name"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <div className="mt-2 grid max-h-52 gap-x-4 gap-y-2 overflow-y-auto rounded-lg border border-zinc-800 p-3 sm:grid-cols-2">
          {matches.map((c) => (
            <Check
              key={c.id}
              label={c.name}
              checked={logos.some((l) => l.companyId === c.id)}
              onChange={() => toggle(c.id)}
            />
          ))}
          {!matches.length && <p className="text-sm text-zinc-400">No company matches. Add it by hand below.</p>}
        </div>
      </div>

      {logos.length > 0 && (
        <ul className="space-y-2">
          {logos.map((l, i) => {
            const company = companies.find((c) => c.id === l.companyId);
            return (
              <li key={l.id} className="flex items-start gap-1 rounded-lg border border-zinc-800 p-3">
                <div className="min-w-0 flex-1">
                  {l.companyId ? (
                    <p className="flex min-h-9 items-center gap-3 text-sm text-zinc-200">
                      {company?.logoUrl && (
                        <img src={company.logoUrl} alt="" className="h-9 w-14 rounded bg-white object-contain p-1" />
                      )}
                      {company?.name ?? "Deleted company, not shown"}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <input
                          className="input-field"
                          aria-label="Name"
                          placeholder="Name"
                          value={l.name}
                          onChange={(e) => patch(l.id, { name: e.target.value })}
                        />
                        <input
                          className="input-field"
                          aria-label="Website"
                          placeholder="Website"
                          value={l.website}
                          onChange={(e) => patch(l.id, { website: e.target.value })}
                        />
                      </div>
                      <DeckImageField
                        imageUrl={l.imageUrl || null}
                        onImageUrl={(imageUrl) => patch(l.id, { imageUrl })}
                      />
                    </div>
                  )}
                </div>
                <IconButton label="Move up" disabled={i === 0} onClick={() => onChange((prev) => move(prev, i, -1))}>
                  <ArrowUp size={16} />
                </IconButton>
                <IconButton
                  label="Move down"
                  disabled={i === logos.length - 1}
                  onClick={() => onChange((prev) => move(prev, i, 1))}
                >
                  <ArrowDown size={16} />
                </IconButton>
                <IconButton label="Remove" danger onClick={() => onChange((prev) => prev.filter((x) => x.id !== l.id))}>
                  <Trash2 size={16} />
                </IconButton>
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        className="btn-secondary"
        onClick={() =>
          onChange((prev) => [...prev, { id: uid(), companyId: null, name: "", website: "", imageUrl: "" }])
        }
      >
        <Plus className="mr-1 h-4 w-4" /> {companies.length ? "Add one by hand" : "Add one"}
      </button>
    </div>
  );
}

/** Photos of one section: uploaded, or picked from an event's gallery. */
function PhotosField({ photos, onChange }: { photos: string[]; onChange: Update<string[]> }) {
  const local = useContext(LocalDeckContext);
  const [galleries, setGalleries] = useState<{ eventId: string; eventName: string; urls: string[] }[] | null>(null);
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
    onChange((prev) => (prev.includes(url) ? prev.filter((x) => x !== url) : [...prev, url]));

  return (
    <div>
      <DeckImageField label="Photos" onUrls={(urls) => onChange((prev) => [...prev, ...urls])} />
      {photos.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-3">
          {photos.map((url, i) => (
            <li key={url} className="w-36">
              <img src={url} alt="" className="h-24 w-36 rounded-lg object-cover" />
              <div className="flex justify-between">
                <IconButton
                  label={`Move picture ${i + 1} earlier`}
                  disabled={i === 0}
                  onClick={() => onChange((prev) => move(prev, i, -1))}
                >
                  <ArrowLeft size={16} />
                </IconButton>
                <IconButton label={`Remove picture ${i + 1}`} danger onClick={() => toggle(url)}>
                  <Trash2 size={16} />
                </IconButton>
                <IconButton
                  label={`Move picture ${i + 1} later`}
                  disabled={i === photos.length - 1}
                  onClick={() => onChange((prev) => move(prev, i, 1))}
                >
                  <ArrowRight size={16} />
                </IconButton>
              </div>
            </li>
          ))}
        </ul>
      )}

      {local ? null : !galleries ? (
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
  );
}

const toLinks = (rows: RowValues[]) => rows.map((r) => ({ title: r.title ?? "", url: r.url ?? "" }));

export function LinksField({
  label = "Links",
  links,
  onChange,
}: {
  label?: string;
  links: DeckLink[];
  onChange: (links: DeckLink[]) => void;
}) {
  return (
    <RowsField
      label={label}
      columns={[
        { key: "title", label: "Title" },
        { key: "url", label: "Link", wide: true },
      ]}
      rows={links.map((l) => ({ ...l }))}
      addLabel="Add link"
      onChange={(rows) => onChange(toLinks(rows))}
    />
  );
}

function SectionBody({
  section: s,
  events,
  companies,
  placement,
  onUpdate,
}: {
  /** Photos only: where in the deck they go. */
  placement?: React.ReactNode;
  section: DeckSection;
  events: DeckEvent[];
  companies: DeckCompany[];
  onUpdate: Update<DeckSection>;
}) {
  const [photosOpen, setPhotosOpen] = useState(s.type === "photos" || s.photos.length > 0);
  const set = (change: Partial<DeckSection>) => onUpdate((prev) => ({ ...prev, ...change }));
  const info = SECTION_INFO[s.type];
  const beside = s.photoPosition === "left" || s.photoPosition === "right";
  // A photos section without text has nothing to place the photos next to.
  const canPlace = s.type !== "photos" || Boolean(s.text);

  return (
    <div className="mt-4 space-y-5 border-t border-zinc-800 pt-4">
      {placement}
      <div>
        <label>
          <span className="label">{s.type === "turnout" ? "Section title" : "Title"}</span>
          <input
            className="input-field"
            placeholder={info.titles ? "Pick one below or write your own" : ""}
            value={s.title}
            onChange={(e) => set({ title: e.target.value })}
          />
        </label>
        {info.titles && <Suggestions options={info.titles} value={s.title} onPick={(title) => set({ title })} />}
      </div>
      <label className="block">
        <span className="label">{s.type === "text" ? "Description" : "Text (optional)"}</span>
        <textarea
          className="input-field"
          rows={s.type === "text" ? 5 : 2}
          value={s.text}
          onChange={(e) => set({ text: e.target.value })}
        />
      </label>

      {info.boxes && <BoxesField boxes={s.boxes} presets={info.boxes} onChange={(boxes) => set({ boxes })} />}
      {s.type === "turnout" && (
        <TurnoutsField turnouts={s.events} events={events} onChange={(rows) => set({ events: rows })} />
      )}
      {(s.type === "sponsors" || s.type === "partners") && (
        <LogosField
          logos={s.logos}
          companies={companies}
          onChange={(change) => onUpdate((prev) => ({ ...prev, logos: change(prev.logos) }))}
        />
      )}
      {s.type === "tiers" && (
        <p className="text-sm text-zinc-400">
          Tiers and add-ons are edited under "Tiers and add-ons" below. They show at this place in the deck.
        </p>
      )}

      <LinksField links={s.links} onChange={(links) => set({ links })} />

      {photosOpen ? (
        <div className="space-y-4">
          <PhotosField
            photos={s.photos}
            onChange={(change) => onUpdate((prev) => ({ ...prev, photos: change(prev.photos) }))}
          />
          {s.photos.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              {canPlace && (
                <label>
                  <span className="label">Where the photos go in this section</span>
                  <select
                    className="input-field"
                    value={s.photoPosition}
                    onChange={(e) => set({ photoPosition: e.target.value as DeckSection["photoPosition"] })}
                  >
                    <option value="top">Top, above the section title</option>
                    <option value="above">Under the section title</option>
                    {s.type !== "text" && s.type !== "photos" && (
                      <option value="between">Between the text and the rest</option>
                    )}
                    <option value="below">Bottom</option>
                    <option value="left">Left side</option>
                    <option value="right">Right side</option>
                  </select>
                </label>
              )}
              {!(canPlace && beside) && (
                <label>
                  <span className="label">Photo layout</span>
                  <select
                    className="input-field"
                    value={s.photoLayout}
                    onChange={(e) => set({ photoLayout: e.target.value as DeckSection["photoLayout"] })}
                  >
                    <option value="grid">Grid</option>
                    <option value="strip">Sideways strip</option>
                    <option value="large">Large, one per row</option>
                  </select>
                </label>
              )}
            </div>
          )}
        </div>
      ) : (
        <button type="button" className="btn-secondary" onClick={() => setPhotosOpen(true)}>
          <Plus className="mr-1 h-4 w-4" /> Add photos to this section
        </button>
      )}
    </div>
  );
}

const isBlank = (s: DeckSection) =>
  s.type !== "tiers" &&
  !s.text &&
  !s.photos.length &&
  !s.logos.length &&
  !s.links.some((l) => l.url) &&
  ![...s.boxes, ...s.events.flatMap((e) => e.boxes)].some((b) => b.value);

export function SectionsEditor({
  sections,
  events,
  companies,
  onChange,
}: {
  sections: DeckSection[];
  events: DeckEvent[];
  companies: DeckCompany[];
  onChange: Update<DeckSection[]>;
}) {
  const [openIds, setOpenIds] = useState<string[]>([]);
  const toggleOpen = (id: string) =>
    setOpenIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const update = (id: string, change: (prev: DeckSection) => DeckSection) =>
    onChange((prev) => prev.map((s) => (s.id === id ? change(s) : s)));
  /** Photos can also go above the deck title or after the contact, where no other section can. */
  const placementOf = (s: DeckSection, index: number) => {
    const others = sections.filter((x) => x.place === "flow" && x.id !== s.id);
    const before = sections.slice(0, index).filter((x) => x.place === "flow").at(-1);
    const place = (value: string) =>
      onChange((prev) => {
        const current = prev.find((x) => x.id === s.id);
        if (!current) return prev;
        if (value === "top" || value === "end") return prev.map((x) => (x.id === s.id ? { ...x, place: value } : x));
        const rest = prev.filter((x) => x.id !== s.id);
        // "start" is not an id, so it gives index -1 + 1 = 0.
        rest.splice(rest.findIndex((x) => x.id === value) + 1, 0, { ...current, place: "flow" });
        return rest;
      });
    return (
      <label className="block">
        <span className="label">Where in the deck</span>
        <select
          className="input-field"
          value={s.place === "flow" ? (before?.id ?? "start") : s.place}
          onChange={(e) => place(e.target.value)}
        >
          <option value="top">Very top, above the deck title</option>
          <option value="start">Under the deck title and cover</option>
          {others.map((x) => (
            <option key={x.id} value={x.id}>
              After {x.title || SECTION_INFO[x.type].label}
            </option>
          ))}
          <option value="end">Very bottom, after the contact</option>
        </select>
      </label>
    );
  };
  const missing = standardSections().filter((s) => !sections.some((x) => x.type === s.type));

  return (
    <div>
      <h2 className="mt-8 text-lg font-semibold text-zinc-100">Sections</h2>
      <p className="mt-1 text-sm text-zinc-400">
        Shown in this order. Untick a section to hide it. Empty sections stay off the deck. Any section can have
        photos, and a photos section can go anywhere.
      </p>
      <div className="mt-3 space-y-3">
        {sections.map((s, i) => {
          const open = openIds.includes(s.id);
          const { label } = SECTION_INFO[s.type];
          const name = s.title || label;
          return (
            <section key={s.id} className="card !p-4" aria-label={name}>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  aria-expanded={open}
                  className="flex min-w-0 flex-1 basis-52 items-center gap-2 text-left"
                  onClick={() => toggleOpen(s.id)}
                >
                  {open ? <ChevronDown size={18} className="shrink-0" /> : <ChevronRight size={18} className="shrink-0" />}
                  <span className="min-w-0">
                    <span className={`block break-words font-medium ${s.hidden ? "text-zinc-500" : "text-zinc-100"}`}>
                      {name}
                    </span>
                    <span className="block text-xs text-zinc-400">
                      {[
                        name !== label && label,
                        s.place === "top" && "Very top of the deck",
                        s.place === "end" && "Very bottom of the deck",
                        isBlank(s) && "Empty",
                      ].filter(Boolean).join(", ")}
                    </span>
                  </span>
                </button>
                <Check
                  label="Show"
                  checked={!s.hidden}
                  onChange={(show) => update(s.id, (prev) => ({ ...prev, hidden: !show }))}
                />
                <IconButton
                  label={`Move ${name} up`}
                  disabled={i === 0}
                  onClick={() => onChange((prev) => move(prev, i, -1))}
                >
                  <ArrowUp size={18} />
                </IconButton>
                <IconButton
                  label={`Move ${name} down`}
                  disabled={i === sections.length - 1}
                  onClick={() => onChange((prev) => move(prev, i, 1))}
                >
                  <ArrowDown size={18} />
                </IconButton>
                <IconButton
                  label={s.type === "tiers" ? "This section can be hidden, not removed" : `Remove ${name}`}
                  danger
                  disabled={s.type === "tiers"}
                  onClick={() => {
                    if (!isBlank(s) && !confirm(`Remove "${name}" and what is in it?`)) return;
                    onChange((prev) => prev.filter((x) => x.id !== s.id));
                  }}
                >
                  <Trash2 size={18} />
                </IconButton>
              </div>
              {open && (
                <SectionBody
                  section={s}
                  events={events}
                  companies={companies}
                  placement={s.type === "photos" && placementOf(s, i)}
                  onUpdate={(change) => update(s.id, change)}
                />
              )}
            </section>
          );
        })}
      </div>

      <p className="label mt-4">Add a section</p>
      <div className="flex flex-wrap gap-2">
        {ADDABLE.map((type) => (
          <button
            key={type}
            type="button"
            className="btn-secondary !px-3 !py-2"
            onClick={() => {
              const added = newSection(type);
              onChange((prev) => [...prev, added]);
              setOpenIds((prev) => [...prev, added.id]);
            }}
          >
            <Plus className="mr-1 h-4 w-4" /> {SECTION_INFO[type].label}
          </button>
        ))}
      </div>
      {missing.length > 2 && (
        <button
          type="button"
          className="mt-3 text-sm font-medium text-brand-300 hover:underline"
          onClick={() => onChange((prev) => [...prev, ...missing])}
        >
          Add all standard sections this deck doesn't have
        </button>
      )}
    </div>
  );
}

// ─── Contact ─────────────────────────────────────────────────────────────────

export function ContactFields({
  contact,
  onChange,
}: {
  contact: DeckContact;
  onChange: (contact: DeckContact) => void;
}) {
  const local = useContext(LocalDeckContext);
  return (
    <section className="card mt-8 space-y-5" aria-label="Contact">
      <div>
        <h2 className="font-semibold text-zinc-100">Contact</h2>
        <p className="mt-1 text-sm text-zinc-400">The last part of the deck, for sponsorship inquiries.</p>
      </div>
      <label className="block">
        <span className="label">Closing text</span>
        <textarea
          className="input-field"
          rows={3}
          placeholder="e.g. Want to sponsor, or have an idea of your own? Write to us and we'll reply within two days."
          value={contact.text}
          onChange={(e) => onChange({ ...contact, text: e.target.value })}
        />
      </label>
      <div>
        <RowsField
          label="Emails"
          columns={[{ key: "email", label: "Email" }]}
          rows={contact.emails.map((email) => ({ email }))}
          addLabel="Add email"
          onChange={(rows) => onChange({ ...contact, emails: rows.map((r) => r.email ?? "") })}
        />
        {!local && (
          <p className="mt-2 text-xs text-zinc-400">
            The email button writes to all of them. Without any, events@crewbasecollective.com is used.
          </p>
        )}
      </div>
      <RowsField
        label="LinkedIn (optional)"
        columns={[
          { key: "title", label: "Person or page name" },
          { key: "url", label: "LinkedIn link", wide: true },
        ]}
        rows={contact.linkedin.map((l) => ({ ...l }))}
        addLabel="Add LinkedIn"
        onChange={(rows) => onChange({ ...contact, linkedin: toLinks(rows) })}
      />
    </section>
  );
}
