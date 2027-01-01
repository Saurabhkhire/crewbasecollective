import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Trash2, Settings2, Search } from "lucide-react";
import { EventLinksField } from "@/components/admin/EventLinksField";
import { SyncDescriptionButton, SyncReview, SyncSources, useEventSync } from "@/components/admin/EventSync";
import { RulesFields } from "@/components/admin/RulesFields";
import { PasteImageField } from "@/components/admin/PasteImageField";
import { MultiFilterSelect, matchesAnyFilter } from "@/components/admin/MultiFilterSelect";
import { api } from "@/lib/api";
import { pasteWithLinks } from "@/lib/paste-links";
import { linksToEvent, type EventLink } from "@/lib/event-links";
import { eventImageFolder, sanitizeImageBasename } from "@/lib/upload";
import { EVENT_TYPE_LABELS } from "@/lib/utils";
import LocationPicker from "@/components/LocationPicker";

interface EventRow {
  id: string;
  slug: string;
  name: string;
  type: string;
  eventDate: string;
  endDate: string | null;
  location: string | null;
  locationLat: string | null;
  locationLng: string | null;
  description: string | null;
  theme: string | null;
  dayLabel: string | null;
  startTime: string | null;
  endTime: string | null;
  coverImageUrl: string | null;
  coverPageUrl: string | null;
  lumaLink: string | null;
  eventbriteLink: string | null;
  groupLink: string | null;
  isPartnerEvent: boolean;
  isPublished?: boolean;
}

const EVENT_TYPES = [
  "hackathon",
  "pitch_competition",
  "workshop",
  "conference",
  "panel",
  "mixer",
  "dinner",
  "happy_hour",
  "party",
  "demo",
  "other",
];

const empty = {
  name: "",
  type: "hackathon",
  description: "",
  theme: "",
  eventDate: "",
  endDate: "",
  startTime: "",
  endTime: "",
  location: "",
  locationLat: "",
  locationLng: "",
  coverImageUrl: "",
  coverPageUrl: "",
  groupLink: "",
  rules: "",
  submission: "",
  judging: "",
  isPartnerEvent: false,
};

export default function AdminEvents() {
  const navigate = useNavigate();
  const [events, setEvents] = useState<EventRow[]>([]);
  const [form, setForm] = useState(empty);
  const [showForm, setShowForm] = useState(false);
  const [links, setLinks] = useState<EventLink[]>([]);
  /** The type starts as a guess; a sync may correct it until someone chooses. */
  const [typeChosen, setTypeChosen] = useState(false);
  /** Set once the event exists, so a second try after an error does not create it again. */
  const createdId = useRef("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<string[]>([]);
  const [visibilityFilter, setVisibilityFilter] = useState<string[]>([]);
  const [partnerFilter, setPartnerFilter] = useState<string[]>([]);

  const { isPartnerEvent: _flag, ...formText } = form;
  const sync = useEventSync({
    values: { ...formText, type: typeChosen ? form.type : "" },
    links,
    onValues: (patch) => {
      setForm((prev) => ({ ...prev, ...patch }));
      if (patch.type) setTypeChosen(true);
    },
    onLinks: setLinks,
  });

  const load = async () => {
    try {
      const rows = await api<EventRow[]>("/api/admin/events");
      setEvents(Array.isArray(rows) ? rows : []);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load events");
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter((ev) => {
      if (!matchesAnyFilter(typeFilter, [ev.type])) return false;
      if (visibilityFilter.length > 0) {
        const vis = ev.isPublished ? "published" : "unpublished";
        if (!visibilityFilter.includes(vis)) return false;
      }
      if (partnerFilter.length > 0) {
        const kind = ev.isPartnerEvent ? "partner" : "crewbase";
        if (!partnerFilter.includes(kind)) return false;
      }
      if (!q) return true;
      return (
        ev.name.toLowerCase().includes(q) ||
        (ev.location || "").toLowerCase().includes(q) ||
        (EVENT_TYPE_LABELS[ev.type] || ev.type).toLowerCase().includes(q)
      );
    });
  }, [events, query, typeFilter, visibilityFilter, partnerFilter]);

  const hasFilters = Boolean(
    query.trim() || typeFilter.length || visibilityFilter.length || partnerFilter.length
  );

  const save = async () => {
    if (!form.name.trim() || !form.eventDate) {
      setError("Name and date are required");
      return;
    }
    setSaving(true);
    setError("");
    try {
      // Always live on save — no draft/publish step
      const payload = {
        ...form,
        ...linksToEvent(links),
        startTime: form.startTime || null,
        endTime: form.endTime || null,
        endDate: form.endDate || null,
        locationLat: form.locationLat || null,
        locationLng: form.locationLng || null,
        isPublished: true,
      };
      const created = await api<EventRow>("/api/admin/events", {
        method: createdId.current ? "PUT" : "POST",
        body: JSON.stringify({ ...payload, id: createdId.current || undefined }),
      });
      createdId.current = created.id;
      setEvents((prev) => [created, ...prev.filter((e) => e.id !== created.id)]);
      await sync.save(created.id);
      navigate(`/admin/events/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const setPartnerEvent = async (id: string, isPartnerEvent: boolean) => {
    setError("");
    const show = (value: boolean) =>
      setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, isPartnerEvent: value } : e)));
    show(isPartnerEvent);
    try {
      await api("/api/admin/events", { method: "PUT", body: JSON.stringify({ id, isPartnerEvent }) });
    } catch (err) {
      show(!isPartnerEvent);
      setError(err instanceof Error ? err.message : "Could not save the partner tag");
    }
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this event and all related data?")) return;
    setError("");
    try {
      await api("/api/admin/events", { method: "DELETE", body: JSON.stringify({ id }) });
      setEvents((prev) => prev.filter((e) => e.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete event");
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-zinc-100">Events</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Save an event to publish it live. Open Manage to edit basics and all event details.
          </p>
        </div>
        <button
          className="btn-primary shrink-0"
          onClick={() => {
            setForm(empty);
            setLinks([]);
            setTypeChosen(false);
            createdId.current = "";
            sync.reset();
            setShowForm(true);
          }}
        >
          <Plus className="mr-1 h-4 w-4" /> Add Event
        </button>
      </div>

      {error && !showForm && (
        <p className="mt-4 rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      )}

      {showForm && (
        <div className="card mt-6 space-y-4">
          <h2 className="font-semibold text-zinc-100">New Event</h2>
          <EventLinksField links={links} onChange={setLinks} onSync={sync.syncLink} busy={sync.busy} />
          <SyncSources sync={sync} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Name *</label>
              <input
                className="input-field"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <label className="label">Type *</label>
              <select
                className="input-field"
                value={form.type}
                onChange={(e) => {
                  setForm({ ...form, type: e.target.value });
                  setTypeChosen(true);
                }}
              >
                {EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {EVENT_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Start Date *</label>
              <input
                type="date"
                className="input-field"
                value={form.eventDate}
                onChange={(e) => setForm({ ...form, eventDate: e.target.value })}
              />
            </div>
            <div>
              <label className="label">End Date (multi-day events)</label>
              <input
                type="date"
                className="input-field"
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
              />
            </div>
            <div>
              <label className="label">Theme</label>
              <input
                className="input-field"
                value={form.theme}
                onChange={(e) => setForm({ ...form, theme: e.target.value })}
              />
            </div>
            <div>
              <label className="label">Start Time</label>
              <input
                type="time"
                className="input-field"
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
              />
            </div>
            <div>
              <label className="label">End Time</label>
              <input
                type="time"
                className="input-field"
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Location</label>
              <LocationPicker
                value={{
                  location: form.location,
                  locationLat: form.locationLat,
                  locationLng: form.locationLng,
                }}
                onChange={(next) => setForm({ ...form, ...next })}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Description</label>
              <textarea
                className="input-field"
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                onPaste={(e) => {
                  const description = pasteWithLinks(e);
                  if (description !== null) setForm((prev) => ({ ...prev, description }));
                }}
              />
              <p className="mt-1 text-xs text-zinc-500">Web addresses become links. You can paste text that has links in it, or select words and paste an address on them.</p>
              <SyncDescriptionButton sync={sync} description={form.description} />
            </div>
            <div className="sm:col-span-2">
              <PasteImageField
                label="Cover Image"
                imageUrl={form.coverImageUrl}
                onImageUrl={(url) => setForm((prev) => ({ ...prev, coverImageUrl: url }))}
                folder="covers"
                naming="named"
                fileName={form.name}
                syncFolders={[eventImageFolder(form.name)]}
                syncNames={["cover", sanitizeImageBasename(form.name)]}
                syncLabel="cover"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Join group link (Discord / WhatsApp)</label>
              <input
                className="input-field"
                placeholder="https://discord.gg/... or https://chat.whatsapp.com/..."
                value={form.groupLink}
                onChange={(e) => setForm({ ...form, groupLink: e.target.value })}
              />
            </div>
            <div>
              <label className="flex items-center gap-2 text-sm text-zinc-300">
                <input
                  type="checkbox"
                  checked={form.isPartnerEvent}
                  onChange={(e) => setForm({ ...form, isPartnerEvent: e.target.checked })}
                />
                Partner Event
              </label>
            </div>
          </div>
          <details open={Boolean(form.rules || form.submission || form.judging) || undefined}>
            <summary className="cursor-pointer text-sm text-brand-400 hover:underline">Rules, submission and judging</summary>
            <div className="mt-3">
              <RulesFields values={form as unknown as Record<string, string>} onChange={(key, value) => setForm((prev) => ({ ...prev, [key]: value }))} />
            </div>
          </details>
          <SyncReview sync={sync} eventType={form.type} />
          {error && (
            <p role="alert" className="text-sm text-red-300">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" onClick={save} disabled={saving || Boolean(sync.busy)}>
              {saving ? "Saving..." : sync.count ? `Save event with ${sync.count} found rows` : "Save & configure details"}
            </button>
            <button className="btn-secondary" onClick={() => setShowForm(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-end gap-4">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            className="input-field pl-9"
            placeholder="Search events..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <MultiFilterSelect
          label="Type"
          emptyLabel="All types"
          options={EVENT_TYPES.map((t) => ({
            value: t,
            label: EVENT_TYPE_LABELS[t] || t,
          }))}
          selected={typeFilter}
          onChange={setTypeFilter}
        />
        <MultiFilterSelect
          label="Visibility"
          emptyLabel="All"
          minWidthClassName="min-w-[140px]"
          options={[
            { value: "published", label: "On Events page" },
            { value: "unpublished", label: "Hidden" },
          ]}
          selected={visibilityFilter}
          onChange={setVisibilityFilter}
        />
        <MultiFilterSelect
          label="Partner"
          emptyLabel="All"
          minWidthClassName="min-w-[140px]"
          options={[
            { value: "crewbase", label: "Crewbase" },
            { value: "partner", label: "Partner event" },
          ]}
          selected={partnerFilter}
          onChange={setPartnerFilter}
        />
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-800 text-xs uppercase text-zinc-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Partner event</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((ev) => (
              <tr key={ev.id} className="border-b border-zinc-800/80 hover:bg-zinc-900/60">
                <td className="px-4 py-3 font-medium text-zinc-100">{ev.name}</td>
                <td className="px-4 py-3 text-zinc-300">{EVENT_TYPE_LABELS[ev.type]}</td>
                <td className="px-4 py-3 text-zinc-400">{ev.eventDate}</td>
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-brand-500"
                    aria-label={`${ev.name} is a partner event`}
                    checked={ev.isPartnerEvent}
                    onChange={(e) => void setPartnerEvent(ev.id, e.target.checked)}
                  />
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/admin/events/${ev.id}`}
                      className="btn-secondary !px-3 !py-1.5 text-xs"
                    >
                      <Settings2 className="mr-1 h-3.5 w-3.5" />
                      Manage
                    </Link>
                    <button onClick={() => remove(ev.id)} className="text-red-400" title="Delete">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-zinc-500">
                  {hasFilters ? "No events match your filters." : "No events yet"}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {events.length > 0 && (
        <p className="mt-3 text-xs text-zinc-500">
          {filtered.length} shown
          {hasFilters ? ` (of ${events.length})` : ""}
        </p>
      )}
    </div>
  );
}
