import { useEffect, useState, useCallback } from "react";
import { Link, useParams } from "react-router-dom";
import { Plus, Trash2, ArrowLeft, Pencil, Mail } from "lucide-react";
import { VideoUpload } from "@/components/admin/VideoUpload";
import { Thumb } from "@/components/PhotoViewer";
import { pasteWithLinks } from "@/lib/paste-links";
import { SortableList } from "@/components/admin/SortableList";
import { EventLinksField } from "@/components/admin/EventLinksField";
import { SyncDescriptionButton, SyncReview, SyncSources, useEventSync } from "@/components/admin/EventSync";
import {
  MainRecordFields,
  type CompanyRow,
  type PersonRow,
  type RecordPatch,
} from "@/components/admin/MainRecordFields";
import { PasteImageField } from "@/components/admin/PasteImageField";
import { RowsField, parseRows } from "@/components/admin/RowsField";
import { RulesFields } from "@/components/admin/RulesFields";
import { MultiFilterSelect, matchesAnyFilter } from "@/components/admin/MultiFilterSelect";
import { SendEmailModal } from "@/components/admin/SendEmailModal";
import { eventImageFolder, sanitizeImageBasename } from "@/lib/upload";
import { fullUrl, linksFromEvent, linksToEvent, type EventLink } from "@/lib/event-links";
import { api } from "@/lib/api";
import { EVENT_TYPE_LABELS, isCompetitionEvent } from "@/lib/utils";
import { type PersonSubRole, EVENT_ADD_MAIN_ROLES, MAIN_ROLES_WITH_SUB_ROLES, parseMultiJson, stringifyMulti, splitSubRoles, joinSubRoles } from "@/lib/roles";
import { SubRoleMultiSelect } from "@/components/admin/SubRoleMultiSelect";
import { buildEventPeopleGroups, EVENT_MAIN_ROLES } from "@/lib/event-people";
import LocationPicker from "@/components/LocationPicker";
import { SponsorPackagesManager } from "@/pages/admin/SponsorPackages";

type Tab =
  | "basics"
  | "packages"
  | "rules"
  | "tracks"
  | "sponsors"
  | "partners"
  | "companyHosts"
  | "prizes"
  | "schedule"
  | "speakers"
  | "judges"
  | "hosts"
  | "volunteers"
  | "associated"
  | "people"
  | "links"
  | "photos"
  | "videos";

type RoleStatus = "confirmed" | "maybe" | "no_response";

const STATUS_OPTIONS: { value: RoleStatus; label: string }[] = [
  { value: "confirmed", label: "Confirmed" },
  { value: "maybe", label: "Maybe" },
  { value: "no_response", label: "No response" },
];

const STATUS_BADGE: Record<RoleStatus, string> = {
  confirmed: "bg-emerald-900/40 text-emerald-300",
  maybe: "bg-amber-900/40 text-amber-300",
  no_response: "bg-zinc-800 text-zinc-400",
};

function StatusBadge({ status }: { status?: string }) {
  const s = (status === "maybe" || status === "no_response" ? status : "confirmed") as RoleStatus;
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_BADGE[s]}`}>
      {STATUS_OPTIONS.find((o) => o.value === s)?.label}
    </span>
  );
}

function StatusSelect({
  value,
  onChange,
  className = "",
}: {
  value: string | undefined;
  onChange: (value: RoleStatus) => void;
  className?: string;
}) {
  return (
    <select
      className={`input-field !w-auto min-w-[130px] ${className}`}
      value={(value as RoleStatus) || "confirmed"}
      onChange={(e) => onChange(e.target.value as RoleStatus)}
    >
      {STATUS_OPTIONS.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

interface Rep {
  userId: string;
  status: RoleStatus;
}

function parseReps(json: string | undefined): Rep[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r) => r && typeof r.userId === "string")
      .map((r) => ({ userId: r.userId, status: (r.status as RoleStatus) || "confirmed" }));
  } catch {
    return [];
  }
}

function stringifyReps(reps: Rep[]): string {
  return JSON.stringify(reps);
}

/** Link a person's name to LinkedIn, or a company's name to its website, when available. */
function EntityLink({
  name,
  href,
  className = "",
}: {
  name: string;
  href?: string | null;
  className?: string;
}) {
  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => e.stopPropagation()}
        className={`text-brand-400 hover:underline ${className}`}
      >
        {name}
      </a>
    );
  }
  return <span className={className}>{name}</span>;
}

interface EventData {
  id: string;
  slug: string;
  name: string;
  type: string;
  eventDate: string;
  endDate: string | null;
  dayLabel: string | null;
  description: string | null;
  theme: string | null;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  locationLat: string | null;
  locationLng: string | null;
  coverImageUrl: string | null;
  coverPageUrl: string | null;
  lumaLinks?: string[];
  eventbriteLinks?: string[];
  pageLinks?: EventLink[];
  tracksText?: string | null;
  rules?: string | null;
  submission?: string | null;
  judging?: string | null;
  lumaLink: string | null;
  eventbriteLink: string | null;
  groupLink: string | null;
  isPartnerEvent: boolean;
  isPublished?: boolean;
}

type Item = { id: string; [key: string]: unknown };

interface SubData {
  imageFolder?: string;
  tracks: Item[];
  sponsors: Item[];
  partners: Item[];
  prizes: Item[];
  schedule: Item[];
  speakers: Item[];
  judges: Item[];
  hosts: Item[];
  volunteers: Item[];
  associated: Item[];
  staffRoles: Item[];
  links: Item[];
  photos: Item[];
  videos: Item[];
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

const entityMap: Record<Exclude<Tab, "basics" | "packages" | "rules">, string> = {
  tracks: "track",
  sponsors: "sponsor",
  partners: "partner",
  companyHosts: "partner",
  prizes: "prize",
  schedule: "schedule",
  speakers: "speaker",
  judges: "judge",
  hosts: "host",
  volunteers: "host",
  associated: "associated",
  people: "staff_role",
  links: "link",
  photos: "photo",
  videos: "video",
};

const TAB_HELP: Record<Tab, string> = {
  packages:
    "Sponsor tiers, amounts and benefits for this event. Tick \"Show in public\" on a package to put its pitch deck on the website.",
  basics: "Edit name, type, date, times, location, cover, registration and group links.",
  rules: "Shown as sections on the event page. Leave a box empty to hide it.",
  tracks: "Add tracks one by one, with subtracks, or write them all as text. Both can be used together.",
  sponsors: "Select a company, representatives, and status. Drag to reorder. Reps stay in sync with Judges. Only confirmed sponsors/reps show publicly.",
  partners:
    "Company partners or a single individual (no company). Only confirmed partners/reps show publicly. Individuals appear on the event page by name.",
  companyHosts:
    "Companies hosting this event. People go under Hosted by. Only confirmed hosts show publicly.",
  prizes: "Select the sponsor first, edit the default prize name, placement and amount.",
  schedule: "Set default minutes. For multi-day events, start and end can be on different days. New slots chain from the previous end.",
  speakers: "Who spoke, with their company and, if you like, the topic. Drag to reorder. Only confirmed speakers show publicly.",
  judges: "Select judges (hackathon / pitch only) and status. Drag to reorder. Only confirmed judges show publicly.",
  hosts: "People hosting this event. Select a person, host type, sub-role, and status. Drag to reorder. Only confirmed hosts show publicly.",
  volunteers: "Select a volunteer and status. Drag to reorder. Only confirmed volunteers show publicly.",
  associated:
    "Admin-only associated people for this event. Assign optional sub-roles. Associated never appear on the public website.",
  people:
    "Add a person with one or more main roles. Sub-roles apply to host, volunteer, and associated. Associated is admin-only.",
  links: "Extra links shown on the event page.",
  videos: "Short videos, shown on the event page and under Community Moments. Drag to reorder. Delete removes the file too.",
  photos: "Drag photos to reorder. Delete removes the file from the event folder too.",
};

/** All dates of the event (inclusive), for day selection on multi-day events. */
function eventDayOptions(event: EventData): string[] {
  const days: string[] = [];
  const start = new Date(`${event.eventDate}T12:00:00`);
  const end = event.endDate ? new Date(`${event.endDate}T12:00:00`) : start;
  for (let d = new Date(start); d <= end && days.length < 14; d.setDate(d.getDate() + 1)) {
    days.push(d.toISOString().slice(0, 10));
  }
  return days.length > 0 ? days : [event.eventDate];
}

function dayOptionLabel(day: string): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

function formStr(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

function basicsFromEvent(event: EventData) {
  return {
    name: event.name || "",
    type: event.type || "hackathon",
    description: event.description || "",
    theme: event.theme || "",
    eventDate: event.eventDate || "",
    endDate: event.endDate || "",
    startTime: event.startTime || "",
    endTime: event.endTime || "",
    location: event.location || "",
    locationLat: event.locationLat || "",
    locationLng: event.locationLng || "",
    coverImageUrl: event.coverImageUrl || "",
    coverPageUrl: event.coverPageUrl || "",
    groupLink: event.groupLink || "",
    tracksText: event.tracksText || "",
    rules: event.rules || "",
    submission: event.submission || "",
    judging: event.judging || "",
    isPartnerEvent: event.isPartnerEvent ? "true" : "false",
    isPublished: event.isPublished !== false ? "true" : "false",
  };
}

function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {children}
    </div>
  );
}

function parseHm(hm: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function minutesBetweenIso(startIso: string, endIso: string): number {
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  if (!Number.isFinite(ms) || ms <= 0) return 15;
  return Math.max(1, Math.round(ms / 60000));
}

function addMinutesToIso(iso: string, minutes: number): string {
  return new Date(new Date(iso).getTime() + minutes * 60000).toISOString();
}

function timeInputFromIso(iso: unknown): string {
  if (!iso || typeof iso !== "string") return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toTimeString().slice(0, 5);
}

function localDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dateInputFromValue(value: unknown): string {
  if (!value || typeof value !== "string") return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return value.trim().slice(0, 10);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return localDateString(d);
}

function dayTimeToIso(day: string, hm: string): string {
  return new Date(`${day}T${hm}`).toISOString();
}

function addMinutesToDayHm(
  day: string,
  hm: string,
  minutes: number
): { day: string; hm: string } {
  const end = new Date(new Date(`${day}T${hm}`).getTime() + minutes * 60000);
  return { day: localDateString(end), hm: end.toTimeString().slice(0, 5) };
}

function dayOptionsWith(extra: string | undefined, eventDays: string[]): string[] {
  if (!extra || eventDays.includes(extra)) return eventDays;
  return [...eventDays, extra].sort();
}

function sortedSchedule(items: Item[]): Item[] {
  return [...items].sort(
    (a, b) =>
      new Date((a.startTime as string) || 0).getTime() -
        new Date((b.startTime as string) || 0).getTime() ||
      Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0)
  );
}

export default function AdminEventDetail() {
  const { id: eventId } = useParams<{ id: string }>();

  const [event, setEvent] = useState<EventData | null>(null);
  const [data, setData] = useState<SubData | null>(null);
  const [tab, setTab] = useState<Tab>("basics");
  const [packageCount, setPackageCount] = useState(0);
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [people, setPeople] = useState<PersonRow[]>([]);
  const [subRoles, setSubRoles] = useState<PersonSubRole[]>([]);
  const [eventMainRoleFilter, setEventMainRoleFilter] = useState<string[]>([]);
  const [eventSubRoleFilter, setEventSubRoleFilter] = useState<string[]>([]);
  const [eventStatusFilter, setEventStatusFilter] = useState<string[]>([]);
  const [emailPerson, setEmailPerson] = useState<{
    id: string;
    username: string;
    email: string | null;
  } | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [editId, setEditId] = useState<string | null>(null);
  const [basicsForm, setBasicsForm] = useState<Record<string, string>>({});
  const [links, setLinks] = useState<EventLink[]>([]);
  /** Unsaved edits to the company or person shown in the open form. */
  const [recordPatch, setRecordPatch] = useState<RecordPatch | null>(null);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [savingBasics, setSavingBasics] = useState(false);
  const [error, setError] = useState("");
  /** Default slot length in minutes for schedule chaining (may be empty). */
  const [defaultMinutes, setDefaultMinutes] = useState("");

  const isCompetition = event ? isCompetitionEvent(event.type) : false;
  const eventDisplayName = formStr(basicsForm.name).trim() || event?.name || "";
  const eventPhotoFolder = data?.imageFolder || eventImageFolder(eventDisplayName);

  const syncGalleryFromFolder = async () => {
    if (!eventId) return;
    setUploadingPhotos(true);
    setError("");
    try {
      const result = await api<{ count: number; urls: string[] }>(
        `/api/admin/events/${eventId}/detail`,
        {
          method: "POST",
          body: JSON.stringify({ entity: "sync_gallery", data: {} }),
        }
      );
      setForm({});
      await load();
      if (!result.count) {
        setError(`No gallery images found in data/images/${eventPhotoFolder}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gallery sync failed");
    } finally {
      setUploadingPhotos(false);
    }
  };

  const addPhotoUrls = async (urls: string[]) => {
    if (!eventId || urls.length === 0) return;
    setUploadingPhotos(true);
    setError("");
    try {
      const existing = new Set((data?.photos || []).map((p) => p.imageUrl as string));
      const caption = form.caption || "";
      let added = 0;
      for (const imageUrl of urls) {
        if (existing.has(imageUrl)) continue;
        await api(`/api/admin/events/${eventId}/detail`, {
          method: "POST",
          body: JSON.stringify({ entity: "photo", data: { imageUrl, caption } }),
        });
        added++;
      }
      setForm({});
      await load();
      if (added === 0) {
        setError("No new images to add — they may already be in the gallery.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploadingPhotos(false);
    }
  };

  const sync = useEventSync({
    eventId,
    values: basicsForm,
    links,
    onValues: (patch) => setBasicsForm((prev) => ({ ...prev, ...patch })),
    onLinks: setLinks,
  });

  const load = useCallback(async () => {
    if (!eventId) return;
    const [allEvents, subData, companyRows, peopleRows, settings] = await Promise.all([
      api<EventData[]>("/api/admin/events"),
      api<SubData>(`/api/admin/events/${eventId}/detail`),
      api<CompanyRow[]>("/api/admin/companies"),
      api<PersonRow[]>("/api/admin/people"),
      api<{ subRoles: PersonSubRole[] }>("/api/admin/settings").catch(() => ({ subRoles: [] })),
    ]);
    const found = allEvents.find((e) => e.id === eventId) || null;
    setEvent(found);
    if (found) {
      setBasicsForm(basicsFromEvent(found));
      setLinks(linksFromEvent(found));
    }
    setData({
      ...subData,
      volunteers: Array.isArray(subData.volunteers) ? subData.volunteers : [],
      associated: Array.isArray(subData.associated) ? subData.associated : [],
      staffRoles: Array.isArray(subData.staffRoles) ? subData.staffRoles : [],
    });
    setCompanies(companyRows);
    setPeople(peopleRows);
    setSubRoles(Array.isArray(settings.subRoles) ? settings.subRoles : []);
  }, [eventId]);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  // Keep company / people dropdowns fresh on related tabs
  useEffect(() => {
    if (
      tab === "sponsors" ||
      tab === "partners" ||
      tab === "companyHosts" ||
      tab === "prizes"
    ) {
      api<CompanyRow[]>("/api/admin/companies")
        .then((rows) => setCompanies(Array.isArray(rows) ? rows : []))
        .catch(() => {});
    }
    if (
      tab === "speakers" ||
      tab === "judges" ||
      tab === "hosts" ||
      tab === "volunteers" ||
      tab === "associated" ||
      tab === "people" ||
      tab === "sponsors" ||
      tab === "partners" ||
      tab === "companyHosts"
    ) {
      api<PersonRow[]>("/api/admin/people")
        .then((rows) =>
          setPeople(
            Array.isArray(rows)
              ? rows
              : []
          )
        )
        .catch(() => {});
    }
  }, [tab]);

  const createCompanyQuick = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const created = await api<CompanyRow>("/api/admin/companies", {
      method: "POST",
      body: JSON.stringify({ name: trimmed }),
    });
    setCompanies((prev) => {
      if (prev.some((c) => c.id === created.id)) return prev;
      return [...prev, created].sort((a, b) => a.name.localeCompare(b.name));
    });
    return created;
  };

  useEffect(() => {
    if (!event) return;
    const competition = isCompetitionEvent(event.type);
    const validTabs: Tab[] = competition
      ? [
          "basics",
          "rules",
          "tracks",
          "sponsors",
          "partners",
          "companyHosts",
          "packages",
          "prizes",
          "schedule",
          "speakers",
          "judges",
          "hosts",
          "volunteers",
          "associated",
          "people",
          "links",
          "photos",
          "videos",
        ]
      : [
          "basics",
          "rules",
          "sponsors",
          "partners",
          "companyHosts",
          "packages",
          "schedule",
          "speakers",
          "hosts",
          "volunteers",
          "associated",
          "people",
          "links",
          "photos",
          "videos",
        ];
    if (!validTabs.includes(tab)) {
      setTab(validTabs[0]);
    }
  }, [event, tab]);

  const saveBasics = async () => {
    if (!eventId) return;
    if (!formStr(basicsForm.name).trim() || !formStr(basicsForm.eventDate)) {
      setError("Name and date are required");
      return;
    }
    setSavingBasics(true);
    setError("");
    try {
      await api("/api/admin/events", {
        method: "PUT",
        body: JSON.stringify({
          id: eventId,
          name: basicsForm.name,
          type: basicsForm.type,
          description: basicsForm.description || "",
          theme: basicsForm.theme || "",
          eventDate: basicsForm.eventDate,
          endDate: basicsForm.endDate || null,
          startTime: basicsForm.startTime || null,
          endTime: basicsForm.endTime || null,
          location: basicsForm.location || "",
          locationLat: basicsForm.locationLat || null,
          locationLng: basicsForm.locationLng || null,
          coverImageUrl: basicsForm.coverImageUrl || "",
          coverPageUrl: basicsForm.coverPageUrl || "",
          ...linksToEvent(links),
          groupLink: basicsForm.groupLink || "",
          tracksText: basicsForm.tracksText || "",
          rules: basicsForm.rules || "",
          submission: basicsForm.submission || "",
          judging: basicsForm.judging || "",
          isPartnerEvent: basicsForm.isPartnerEvent === "true",
          isPublished: basicsForm.isPublished === "true",
        }),
      });
      await sync.save(eventId!);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save basics");
    } finally {
      setSavingBasics(false);
    }
  };

  const addEntity = async (entity: string, entityData: Record<string, unknown>) => {
    setError("");
    try {
      await api(`/api/admin/events/${eventId}/detail`, {
        method: "POST",
        body: JSON.stringify({ entity, data: entityData }),
      });
      setEditId(null);

      if (
        entity === "schedule" &&
        typeof entityData.startTime === "string" &&
        typeof entityData.endTime === "string"
      ) {
        const mins = minutesBetweenIso(entityData.startTime, entityData.endTime);
        const slotMins = defaultMinutes.trim() ? Number(defaultMinutes) : mins;
        if (!defaultMinutes.trim()) setDefaultMinutes(String(mins));
        const nextStartDay = dateInputFromValue(entityData.endTime);
        const nextStartHm = timeInputFromIso(entityData.endTime);
        const nextEnd =
          nextStartDay && nextStartHm && Number.isFinite(slotMins) && slotMins > 0
            ? addMinutesToDayHm(nextStartDay, nextStartHm, slotMins)
            : null;
        setForm({
          eventDay: nextStartDay,
          endDay: nextEnd?.day || nextStartDay,
          startTime: nextStartHm,
          endTime: nextEnd?.hm || "",
        });
        await load();
        return;
      }

      setForm({});
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add");
    }
  };

  const updateEntity = async (entity: string, entityId: string, entityData: Record<string, unknown>) => {
    setError("");
    try {
      await api(`/api/admin/events/${eventId}/detail`, {
        method: "PUT",
        body: JSON.stringify({ entity, entityId, data: entityData }),
      });
      setForm({});
      setEditId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update");
    }
  };

  /** Saves edited company / person details to Companies / People. Runs before the form itself. */
  const saveMainRecord = async () => {
    // Only the record that the open form is showing.
    if (!recordPatch || (recordPatch.id !== form.companyId && recordPatch.id !== form.userId)) return;
    const { kind, id, values } = recordPatch;
    if (kind === "company") {
      const row = companies.find((c) => c.id === id);
      await api("/api/admin/companies", {
        method: "PUT",
        body: JSON.stringify({ ...row, ...values }),
      });
    } else {
      const row = people.find((p) => p.id === id);
      await api("/api/admin/people", {
        method: "PUT",
        body: JSON.stringify({
          ...row,
          email: row?.email ?? "",
          ...values,
        }),
      });
    }
    setRecordPatch(null);
  };

  const recordFields = (kind: RecordPatch["kind"], id: string | undefined) => {
    const record = (kind === "company" ? companies : people).find((r) => r.id === id);
    return record ? (
      <MainRecordFields kind={kind} record={record} companies={companies} patch={recordPatch} onChange={setRecordPatch} />
    ) : null;
  };

  const saveEntity = async (entity: string, entityData: Record<string, unknown>) => {
    setError("");
    try {
      await saveMainRecord();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save details");
      return;
    }
    if (editId) {
      const id = editId;
      if (
        entity === "schedule" &&
        data &&
        typeof entityData.startTime === "string" &&
        typeof entityData.endTime === "string"
      ) {
        setError("");
        try {
          await api(`/api/admin/events/${eventId}/detail`, {
            method: "PUT",
            body: JSON.stringify({ entity, entityId: id, data: entityData }),
          });
          const items = sortedSchedule(data.schedule).map((item) =>
            item.id === id
              ? { ...item, startTime: entityData.startTime, endTime: entityData.endTime }
              : item
          );
          const idx = items.findIndex((item) => item.id === id);
          if (idx >= 0) await cascadeFollowing(items, idx);
          setForm({});
          setEditId(null);
          await load();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Failed to update");
        }
        return;
      }
      await updateEntity(entity, id, entityData);
    } else {
      await addEntity(entity, entityData);
    }
  };

  const cascadeFollowing = async (items: Item[], fromIndex: number) => {
    for (let i = fromIndex + 1; i < items.length; i++) {
      const prev = items[i - 1];
      const cur = items[i];
      const prevEnd = prev.endTime as string;
      const dur = minutesBetweenIso(cur.startTime as string, cur.endTime as string);
      const newStart = prevEnd;
      const newEnd = addMinutesToIso(newStart, dur);
      if (newStart === cur.startTime && newEnd === cur.endTime) continue;

      await api(`/api/admin/events/${eventId}/detail`, {
        method: "PUT",
        body: JSON.stringify({
          entity: "schedule",
          entityId: cur.id,
          data: { topic: cur.topic, startTime: newStart, endTime: newEnd },
        }),
      });
      items[i] = { ...cur, startTime: newStart, endTime: newEnd };
    }
  };

  const patchTimedRow = async (
    itemId: string,
    patch: { startTime?: string; endTime?: string; minutes?: number }
  ) => {
    if (!data) return;
    const items = [...data.schedule].sort(
      (a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0)
    );
    const index = items.findIndex((row) => row.id === itemId);
    const item = items[index];
    if (!item) return;

    const startIso = (patch.startTime || item.startTime) as string;
    let endIso = (patch.endTime || item.endTime) as string;
    if (patch.minutes != null && patch.minutes > 0) {
      endIso = addMinutesToIso(startIso, patch.minutes);
    }

    setError("");
    try {
      await api(`/api/admin/events/${eventId}/detail`, {
        method: "PUT",
        body: JSON.stringify({
          entity: "schedule",
          entityId: item.id,
          data: { topic: item.topic, startTime: startIso, endTime: endIso },
        }),
      });
      items[index] = { ...item, startTime: startIso, endTime: endIso };
      await cascadeFollowing(items, index);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update times");
    }
  };

  const suggestNextSlotTimes = () => {
    if (!data || editId) return;
    const last = sortedSchedule(data.schedule).at(-1);
    if (!last?.endTime) return;
    const mins = defaultMinutes.trim()
      ? Number(defaultMinutes)
      : minutesBetweenIso(last.startTime as string, last.endTime as string);
    if (!Number.isFinite(mins) || mins <= 0) return;
    if (!defaultMinutes.trim()) {
      setDefaultMinutes(
        String(minutesBetweenIso(last.startTime as string, last.endTime as string))
      );
    }
    const startDay = dateInputFromValue(last.endTime);
    const startHm = timeInputFromIso(last.endTime);
    if (!startDay || !startHm) return;
    const end = addMinutesToDayHm(startDay, startHm, mins);
    setForm((prev) => {
      if (prev.startTime || prev.endTime) return prev;
      return {
        ...prev,
        eventDay: startDay,
        endDay: end.day,
        startTime: startHm,
        endTime: end.hm,
      };
    });
  };

  const startEditItem = (item: Item) => {
    setRecordPatch(null);
    setEditId(item.id as string);
    setError("");
    if (tab === "tracks") {
      setForm({
        name: (item.name as string) || "",
        description: (item.description as string) || "",
        subtracksJson: JSON.stringify(item.subtracks ?? []),
      });
      return;
    }
    if (tab === "sponsors") {
      const reps = Array.isArray(item.representatives)
        ? (item.representatives as Item[]).map((r) => ({
            userId: r.userId as string,
            status: ((r.status as RoleStatus) || "confirmed") as RoleStatus,
          }))
        : [];
      setForm({
        companyId: (item.companyId as string) || "",
        status: ((item.status as string) || "confirmed") as RoleStatus,
        repsJson: stringifyReps(reps),
        resourcesJson: JSON.stringify(item.resources ?? []),
      });
      return;
    }
    if (tab === "partners" || tab === "companyHosts") {
      const reps = Array.isArray(item.representatives)
        ? (item.representatives as Item[]).map((r) => ({
            userId: r.userId as string,
            status: ((r.status as RoleStatus) || "confirmed") as RoleStatus,
          }))
        : [];
      const isIndividual = !(item.companyId as string);
      setForm({
        partnerMode: isIndividual ? "individual" : "company",
        companyId: (item.companyId as string) || "",
        customName: (item.customName as string) || "",
        partnerType: (item.partnerType as string) || "",
        customType: (item.customType as string) || "",
        status: ((item.status as string) || "confirmed") as RoleStatus,
        repsJson: stringifyReps(reps),
        userId: isIndividual ? reps[0]?.userId || "" : "",
      });
      return;
    }
    if (tab === "prizes") {
      setForm({
        companyId: (item.companyId as string) || "",
        sponsorId: (item.sponsorId as string) || "",
        prizeName: (item.prizeName as string) || "",
        placement: (item.placement as string) || "",
        customLabel: (item.customLabel as string) || "",
        amount: (item.amount as string) || "",
      });
      return;
    }
    if (tab === "schedule") {
      setForm({
        eventDay: dateInputFromValue(item.startTime) || event?.eventDate || "",
        endDay: dateInputFromValue(item.endTime) || dateInputFromValue(item.startTime) || "",
        startTime: timeInputFromIso(item.startTime),
        endTime: timeInputFromIso(item.endTime),
        topic: (item.topic as string) || "",
      });
      return;
    }
    if (tab === "speakers") {
      setForm({
        userId: (item.userId as string) || "",
        topic: (item.topic as string) || "",
        status: ((item.status as string) || "confirmed") as RoleStatus,
      });
      return;
    }
    if (tab === "judges") {
      setForm({
        userId: (item.userId as string) || "",
        status: ((item.status as string) || "confirmed") as RoleStatus,
      });
      return;
    }
    if (tab === "hosts") {
      setForm({
        userId: (item.userId as string) || "",
        hostType: item.customType ? "custom" : ((item.hostType as string) || "host"),
        customType: (item.customType as string) || "",
        subRolesJson: stringifyMulti(splitSubRoles((item.role as string) || "")),
        status: ((item.status as string) || "confirmed") as RoleStatus,
      });
      return;
    }
    if (tab === "volunteers") {
      setForm({
        userId: (item.userId as string) || "",
        subRolesJson: stringifyMulti(splitSubRoles((item.role as string) || "")),
        status: ((item.status as string) || "confirmed") as RoleStatus,
      });
      return;
    }
    if (tab === "associated") {
      setForm({
        userId: (item.userId as string) || "",
        subRolesJson: stringifyMulti(splitSubRoles((item.role as string) || "")),
        status: ((item.status as string) || "confirmed") as RoleStatus,
      });
      return;
    }
    if (tab === "people") {
      setForm({
        userId: (item.userId as string) || "",
        mainRolesJson: stringifyMulti((item.mainRoles as string[]) || []),
        subRolesJson: stringifyMulti((item.subRoles as string[]) || []),
        status: ((item.status as string) || "confirmed") as RoleStatus,
        companyId: (item.companyId as string) || "",
        partnerCompanyId: (item.partnerCompanyId as string) || "",
      });
      return;
    }
    if (tab === "links") {
      setForm({
        label: (item.label as string) || "",
        url: (item.url as string) || "",
      });
      return;
    }
    if (tab === "photos" || tab === "videos") {
      setForm({
        caption: (item.caption as string) || "",
      });
    }
  };

  const cancelEdit = () => {
    setRecordPatch(null);
    setEditId(null);
    setForm({});
    setError("");
  };

  const deleteEntity = async (entity: string, entityId: string) => {
    const message =
      entity === "photo"
        ? "Delete this photo? It will be removed from the gallery and deleted from the event folder."
        : "Delete this item?";
    if (!confirm(message)) return;
    await api(`/api/admin/events/${eventId}/detail`, {
      method: "DELETE",
      body: JSON.stringify({ entity, entityId }),
    });
    load();
  };

  const reorderItems = async (orderedIds: string[]) => {
    if (!eventId || tab === "basics" || tab === "packages" || tab === "rules") return;
    setError("");
    try {
      const collection =
        tab === "volunteers" ? "hosts" : tab === "companyHosts" ? "partners" : tab;
      await api(`/api/admin/events/${eventId}/detail`, {
        method: "POST",
        body: JSON.stringify({
          entity: "reorder",
          data: { collection, orderedIds },
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reorder");
    }
  };

  useEffect(() => {
    if (!event || !data || editId) return;
    if (tab !== "schedule") return;
    if (form.startTime || form.endTime) return;
    suggestNextSlotTimes();
    // Only when switching tabs / data loads — not on every form keystroke
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, data, event, editId]);

  if (!event || !data) {
    return <p className="py-12 text-center text-zinc-500">Loading...</p>;
  }

  const tabs: { key: Tab; label: string; show: boolean }[] = [
    { key: "basics", label: "Basics", show: true },
    { key: "rules", label: "Rules & judging", show: true },
    { key: "tracks", label: "Tracks", show: isCompetition },
    { key: "sponsors", label: "Sponsors", show: true },
    { key: "companyHosts", label: "Hosts", show: true },
    { key: "partners", label: "Partners", show: true },
    { key: "packages", label: "Sponsor packages", show: true },
    { key: "prizes", label: "Prizes", show: isCompetition },
    { key: "schedule", label: "Schedule", show: true },
    { key: "speakers", label: "Speakers", show: true },
    { key: "judges", label: "Judges", show: isCompetition },
    { key: "hosts", label: "Hosted by", show: true },
    { key: "volunteers", label: "Volunteers", show: true },
    { key: "associated", label: "Associated", show: true },
    { key: "people", label: "People", show: true },
    { key: "links", label: "Links", show: true },
    { key: "photos", label: "Photos", show: true },
    { key: "videos", label: "Videos", show: true },
  ];

  /** Host companies are stored as partners of type "host". */
  const tabItems = (key: Tab): Item[] => {
    if (key === "companyHosts") return data.partners.filter((p) => p.partnerType === "host");
    if (key === "partners") return data.partners.filter((p) => p.partnerType !== "host");
    return (data[key as keyof SubData] as Item[]) || [];
  };

  const visibleTabs = tabs.filter((t) => t.show);
  const eventSponsors = data.sponsors;
  const eventDays = eventDayOptions(event);
  const isMultiDay = eventDays.length > 1;

  const renderBasicsForm = () => (
    <div className="space-y-4">
      <EventLinksField links={links} onChange={setLinks} onSync={sync.syncLink} busy={sync.busy} />
      <SyncSources sync={sync} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name *">
          <input
            className="input-field"
            value={basicsForm.name || ""}
            onChange={(e) => setBasicsForm({ ...basicsForm, name: e.target.value })}
          />
        </Field>
        <Field label="Type *">
          <select
            className="input-field"
            value={basicsForm.type || "hackathon"}
            onChange={(e) => setBasicsForm({ ...basicsForm, type: e.target.value })}
          >
            {EVENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {EVENT_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Start Date *">
          <input
            type="date"
            className="input-field"
            value={basicsForm.eventDate || ""}
            onChange={(e) => setBasicsForm({ ...basicsForm, eventDate: e.target.value })}
          />
        </Field>
        <Field label="End Date (multi-day events)">
          <input
            type="date"
            className="input-field"
            value={basicsForm.endDate || ""}
            onChange={(e) => setBasicsForm({ ...basicsForm, endDate: e.target.value })}
          />
        </Field>
        <Field label="Theme">
          <input
            className="input-field"
            value={basicsForm.theme || ""}
            onChange={(e) => setBasicsForm({ ...basicsForm, theme: e.target.value })}
          />
        </Field>
        <Field label="Start Time">
          <input
            type="time"
            className="input-field"
            value={basicsForm.startTime || ""}
            onChange={(e) => setBasicsForm({ ...basicsForm, startTime: e.target.value })}
          />
        </Field>
        <Field label="End Time">
          <input
            type="time"
            className="input-field"
            value={basicsForm.endTime || ""}
            onChange={(e) => setBasicsForm({ ...basicsForm, endTime: e.target.value })}
          />
        </Field>
        <Field label="Location" className="sm:col-span-2">
          <LocationPicker
            value={{
              location: formStr(basicsForm.location),
              locationLat: formStr(basicsForm.locationLat),
              locationLng: formStr(basicsForm.locationLng),
            }}
            onChange={(next) => setBasicsForm({ ...basicsForm, ...next })}
          />
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <textarea
            className="input-field"
            rows={3}
            value={basicsForm.description || ""}
            onChange={(e) => setBasicsForm({ ...basicsForm, description: e.target.value })}
            onPaste={(e) => {
              const description = pasteWithLinks(e);
              if (description !== null) setBasicsForm((prev) => ({ ...prev, description }));
            }}
          />
          <p className="mt-1 text-xs text-zinc-500">Web addresses become links. You can paste text that has links in it, or select words and paste an address on them.</p>
          <SyncDescriptionButton sync={sync} description={basicsForm.description || ""} />
        </Field>
        <Field label="Cover Image" className="sm:col-span-2">
          <PasteImageField
            label=""
            imageUrl={formStr(basicsForm.coverImageUrl) || null}
            onImageUrl={(url) => setBasicsForm((prev) => ({ ...prev, coverImageUrl: url }))}
            folder="covers"
            naming="named"
            fileName={eventDisplayName}
            syncFolders={[eventPhotoFolder]}
            syncNames={["cover", sanitizeImageBasename(eventDisplayName)]}
            syncLabel="cover"
            disabled={savingBasics}
          />
        </Field>
        <Field label="Join group link (Discord / WhatsApp)" className="sm:col-span-2">
          <input
            className="input-field"
            placeholder="https://discord.gg/... or https://chat.whatsapp.com/..."
            value={basicsForm.groupLink || ""}
            onChange={(e) => setBasicsForm({ ...basicsForm, groupLink: e.target.value })}
          />
        </Field>
        <div className="sm:col-span-2 flex flex-wrap gap-6">
          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={basicsForm.isPartnerEvent === "true"}
              onChange={(e) =>
                setBasicsForm({
                  ...basicsForm,
                  isPartnerEvent: e.target.checked ? "true" : "false",
                })
              }
            />
            Partner Event
          </label>
          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={basicsForm.isPublished === "true"}
              onChange={(e) =>
                setBasicsForm({
                  ...basicsForm,
                  isPublished: e.target.checked ? "true" : "false",
                })
              }
            />
            Show on Events page
          </label>
        </div>
      </div>
      <SyncReview sync={sync} eventType={basicsForm.type || ""} />
      {sync.count > 0 && error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
      <button className="btn-primary" onClick={saveBasics} disabled={savingBasics || Boolean(sync.busy)}>
        {savingBasics ? "Saving..." : sync.count ? `Save basics and add ${sync.count} found rows` : "Save basics"}
      </button>
    </div>
  );

  const editBanner = (label: string) =>
    editId ? (
      <p className="sm:col-span-full text-sm text-brand-400">
        Editing {label} —{" "}
        <button type="button" className="underline" onClick={cancelEdit}>
          Cancel
        </button>
      </p>
    ) : null;

  const actionLabel = (addLabel: string, saveLabel: string) =>
    editId ? saveLabel : addLabel;

  const postEntity = async (entity: string, entityData: Record<string, unknown>) => {
    await api(`/api/admin/events/${eventId}/detail`, {
      method: "POST",
      body: JSON.stringify({ entity, data: entityData }),
    });
  };

  const putEntity = async (entity: string, entityId: string, entityData: Record<string, unknown>) => {
    await api(`/api/admin/events/${eventId}/detail`, {
      method: "PUT",
      body: JSON.stringify({ entity, entityId, data: entityData }),
    });
  };

  const deleteEntitySilent = async (entity: string, entityId: string) => {
    await api(`/api/admin/events/${eventId}/detail`, {
      method: "DELETE",
      body: JSON.stringify({ entity, entityId }),
    });
  };

  const saveEventPerson = async () => {
    const userId = form.userId as string;
    if (!userId || !data || !eventId) return;

    const mainRoles = parseMultiJson(form.mainRolesJson);
    const subRoleList = parseMultiJson(form.subRolesJson);
    const subRoleJoined = joinSubRoles(subRoleList);
    const status = (form.status as RoleStatus) || "confirmed";

    if (mainRoles.length === 0) {
      setError("Select at least one main role.");
      return;
    }
    if (
      (mainRoles.includes("sponsor representative") || mainRoles.includes("partner representative")) &&
      !form.companyId &&
      !form.partnerCompanyId
    ) {
      // check per role below
    }
    if (mainRoles.includes("sponsor representative") && !form.companyId) {
      setError("Select a company for sponsor representative.");
      return;
    }
    if (
      mainRoles.includes("partner representative") &&
      form.partnerNoCompany !== "true" &&
      !(form.partnerCompanyId || form.companyId)
    ) {
      setError("Select a partner company, or choose Individual (no company).");
      return;
    }

    setError("");
    try {
      await saveMainRecord();
      const groups = buildEventPeopleGroups(data, people);
      const existing = groups.find((g) => g.userId === userId);
      const currentMains = new Set(
        (existing?.mainRoles || []).filter((r) => r !== "other")
      );
      const desired = new Set(mainRoles);

      if (existing) {
        for (const a of existing.assignments) {
          if (a.mainRole === "other" || desired.has(a.mainRole)) continue;
          if (a.entity === "sponsor" || a.entity === "partner") {
            const collection = a.entity === "sponsor" ? data.sponsors : data.partners;
            const row = collection.find((x) => x.id === a.entityId);
            if (row && Array.isArray(row.representatives)) {
              const reps = (row.representatives as { userId: string; status?: string }[])
                .filter((r) => r.userId !== userId)
                .map((r) => ({
                  userId: r.userId,
                  status: (r.status as RoleStatus) || "confirmed",
                }));
              if (a.entity === "partner" && !row.companyId && reps.length === 0) {
                await deleteEntitySilent(a.entity, a.entityId);
              } else {
                await putEntity(a.entity, a.entityId, {
                  companyId: row.companyId,
                  customName: row.customName || null,
                  partnerType: row.partnerType,
                  customType: row.customType || null,
                  status: row.status || "confirmed",
                  representatives: reps,
                });
              }
            }
          } else {
            await deleteEntitySilent(a.entity, a.entityId);
          }
        }
      }

      for (const role of mainRoles) {
        const alreadyHad = currentMains.has(role);
        if (role === "judge") {
          const existingJudge = data.judges.find((j) => j.userId === userId);
          if (alreadyHad && existingJudge) {
            await putEntity("judge", existingJudge.id as string, { userId, status });
          } else if (!alreadyHad) {
            await postEntity("judge", { userId, status });
          }
        } else if (role === "speaker") {
          const existingSpeaker = data.speakers.find((s) => s.userId === userId);
          if (alreadyHad && existingSpeaker) {
            await putEntity("speaker", existingSpeaker.id as string, {
              userId,
              topic: existingSpeaker.topic,
              status,
            });
          } else if (!alreadyHad) {
            await postEntity("speaker", { userId, status });
          }
        } else if (role === "host") {
          const existingHost = data.hosts.find(
            (h) => h.userId === userId && h.hostType !== "volunteer"
          );
          if (alreadyHad && existingHost) {
            await putEntity("host", existingHost.id as string, {
              userId,
              hostType: "host",
              customType: null,
              role: subRoleJoined,
              status,
            });
          } else if (!alreadyHad) {
            await postEntity("host", {
              userId,
              hostType: "host",
              customType: null,
              role: subRoleJoined,
              status,
            });
          } else if (existingHost) {
            await putEntity("host", existingHost.id as string, {
              userId,
              hostType: "host",
              customType: null,
              role: subRoleJoined,
              status,
            });
          }
        } else if (role === "volunteer") {
          const existingVol =
            data.volunteers.find((v) => v.userId === userId) ||
            data.hosts.find((h) => h.userId === userId && h.hostType === "volunteer");
          if (alreadyHad && existingVol) {
            await putEntity("host", existingVol.id as string, {
              userId,
              hostType: "volunteer",
              customType: null,
              role: subRoleJoined,
              status,
            });
          } else if (!alreadyHad) {
            await postEntity("host", {
              userId,
              hostType: "volunteer",
              customType: null,
              role: subRoleJoined,
              status,
            });
          } else if (existingVol) {
            await putEntity("host", existingVol.id as string, {
              userId,
              hostType: "volunteer",
              customType: null,
              role: subRoleJoined,
              status,
            });
          }
        } else if (role === "sponsor representative") {
          const companyId = form.companyId as string;
          const existingSponsor = data.sponsors.find((s) => s.companyId === companyId);
          if (existingSponsor) {
            const reps = Array.isArray(existingSponsor.representatives)
              ? (existingSponsor.representatives as { userId: string; status?: string }[])
              : [];
            const nextReps = reps.some((r) => r.userId === userId)
              ? reps.map((r) =>
                  r.userId === userId
                    ? { userId, status }
                    : { userId: r.userId, status: (r.status as RoleStatus) || "confirmed" }
                )
              : [
                  ...reps.map((r) => ({
                    userId: r.userId,
                    status: (r.status as RoleStatus) || "confirmed",
                  })),
                  { userId, status },
                ];
            await putEntity("sponsor", existingSponsor.id as string, {
              companyId,
              status: existingSponsor.status || "confirmed",
              representatives: nextReps,
            });
          } else {
            await postEntity("sponsor", {
              companyId,
              status: "confirmed",
              representatives: [{ userId, status }],
            });
          }
        } else if (role === "partner representative") {
          const individual = form.partnerNoCompany === "true";
          const companyId = individual
            ? null
            : ((form.partnerCompanyId || form.companyId) as string);
          if (individual) {
            const person = people.find((p) => p.id === userId);
            const existingPartner = data.partners.find(
              (p) =>
                !p.companyId &&
                Array.isArray(p.representatives) &&
                (p.representatives as { userId: string }[]).some((r) => r.userId === userId)
            );
            if (existingPartner) {
              const reps = Array.isArray(existingPartner.representatives)
                ? (existingPartner.representatives as { userId: string; status?: string }[])
                : [];
              const nextReps = reps.some((r) => r.userId === userId)
                ? reps.map((r) =>
                    r.userId === userId
                      ? { userId, status }
                      : { userId: r.userId, status: (r.status as RoleStatus) || "confirmed" }
                  )
                : [
                    ...reps.map((r) => ({
                      userId: r.userId,
                      status: (r.status as RoleStatus) || "confirmed",
                    })),
                    { userId, status },
                  ];
              await putEntity("partner", existingPartner.id as string, {
                companyId: null,
                customName: (existingPartner.customName as string) || person?.username || null,
                partnerType: existingPartner.partnerType || "other",
                customType: existingPartner.customType || null,
                status: existingPartner.status || "confirmed",
                representatives: nextReps,
              });
            } else {
              await postEntity("partner", {
                companyId: null,
                customName: person?.username || null,
                partnerType: "other",
                customType: null,
                status: "confirmed",
                representatives: [{ userId, status }],
              });
            }
          } else {
            const existingPartner = data.partners.find((p) => p.companyId === companyId);
            if (existingPartner) {
              const reps = Array.isArray(existingPartner.representatives)
                ? (existingPartner.representatives as { userId: string; status?: string }[])
                : [];
              const nextReps = reps.some((r) => r.userId === userId)
                ? reps.map((r) =>
                    r.userId === userId
                      ? { userId, status }
                      : { userId: r.userId, status: (r.status as RoleStatus) || "confirmed" }
                  )
                : [
                    ...reps.map((r) => ({
                      userId: r.userId,
                      status: (r.status as RoleStatus) || "confirmed",
                    })),
                    { userId, status },
                  ];
              await putEntity("partner", existingPartner.id as string, {
                companyId,
                customName: existingPartner.customName || null,
                partnerType: existingPartner.partnerType || "other",
                customType: existingPartner.customType || null,
                status: existingPartner.status || "confirmed",
                representatives: nextReps,
              });
            } else {
              await postEntity("partner", {
                companyId,
                partnerType: "other",
                customType: null,
                status: "confirmed",
                representatives: [{ userId, status }],
              });
            }
          }
        } else if (role === "associated") {
          const existingAssociated = data.associated.find((a) => a.userId === userId);
          if (alreadyHad && existingAssociated) {
            await putEntity("associated", existingAssociated.id as string, {
              userId,
              role: subRoleJoined,
              status,
            });
          } else if (!alreadyHad) {
            await postEntity("associated", { userId, role: subRoleJoined, status });
          }
        }
      }

      setForm({});
      setEditId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save person roles");
    }
  };

  const renderAddForm = () => {
    if (tab === "basics") return renderBasicsForm();
    if (tab === "rules") {
      return (
        <div className="space-y-4">
          <RulesFields values={basicsForm} disabled={savingBasics} onChange={(key, value) => setBasicsForm((prev) => ({ ...prev, [key]: value }))} />
          <button className="btn-primary" onClick={saveBasics} disabled={savingBasics || Boolean(sync.busy)}>
            {savingBasics ? "Saving..." : "Save rules & judging"}
          </button>
        </div>
      );
    }
    switch (tab) {
      case "tracks":
        return (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {editBanner("track")}
            <Field label="Track name *">
              <input className="input-field" value={form.name || ""} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Description" className="col-span-full">
              <textarea className="input-field" rows={3} value={form.description || ""} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <RowsField
              label="Subtracks"
              addLabel="Add subtrack"
              columns={[
                { key: "name", label: "Subtrack name" },
                { key: "description", label: "Subtrack description", wide: true },
              ]}
              rows={parseRows(form.subtracksJson)}
              onChange={(rows) => setForm({ ...form, subtracksJson: JSON.stringify(rows) })}
            />
            <div className="flex items-end">
              <button
                className="btn-primary w-full"
                onClick={() =>
                  saveEntity("track", {
                    name: form.name,
                    description: form.description,
                    subtracks: parseRows(form.subtracksJson),
                  })
                }
                disabled={!form.name}
              >
                <Plus className="mr-1 h-4 w-4" /> {actionLabel("Add track", "Save track")}
              </button>
            </div>
            <div className="col-span-full border-t border-zinc-800 pt-4">
              <label className="block">
                <span className="label">Or write all tracks as text</span>
                <textarea
                  className="input-field"
                  rows={8}
                  disabled={savingBasics}
                  placeholder="Shown as written on the event page, above any tracks added one by one"
                  value={basicsForm.tracksText || ""}
                  onChange={(e) => setBasicsForm({ ...basicsForm, tracksText: e.target.value })}
                />
              </label>
              <button className="btn-secondary mt-2" onClick={saveBasics} disabled={savingBasics || Boolean(sync.busy)}>
                {savingBasics ? "Saving..." : "Save tracks text"}
              </button>
            </div>
          </div>
        );
      case "sponsors":
        return (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {editBanner("sponsor")}
            <Field label="Sponsor company *">
              <select
                className="input-field"
                value={form.companyId || ""}
                onChange={(e) => {
                  setForm({
                    ...form,
                    companyId: e.target.value,
                  });
                }}
              >
                <option value="">Select company...</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <div className="mt-2 flex gap-2">
                <input
                  className="input-field flex-1"
                  placeholder="Or type a new company name"
                  value={form.newCompanyName || ""}
                  onChange={(e) => setForm({ ...form, newCompanyName: e.target.value })}
                />
                <button
                  type="button"
                  className="btn-secondary shrink-0"
                  disabled={!form.newCompanyName?.trim()}
                  onClick={async () => {
                    try {
                      setError("");
                      const created = await createCompanyQuick(form.newCompanyName || "");
                      if (!created) return;
                      setForm({
                        ...form,
                        companyId: created.id,
                        newCompanyName: "",
                      });
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Failed to create company");
                    }
                  }}
                >
                  Create
                </button>
              </div>
            </Field>
            <Field label="Sponsor representatives">
              <select
                className="input-field"
                value=""
                onChange={(e) => {
                  const id = e.target.value;
                  if (!id) return;
                  const reps = parseReps(form.repsJson);
                  if (!reps.some((r) => r.userId === id)) {
                    setForm({
                      ...form,
                      repsJson: stringifyReps([...reps, { userId: id, status: "confirmed" }]),
                    });
                  }
                }}
              >
                <option value="">+ Add representative...</option>
                {people
                  .filter((p) => !parseReps(form.repsJson).some((r) => r.userId === p.id))
                  .map((p) => (
                    <option key={p.id} value={p.id}>{p.username}</option>
                  ))}
              </select>
              {parseReps(form.repsJson).length > 0 && (
                <div className="mt-2 space-y-2">
                  {parseReps(form.repsJson).map((rep) => {
                    const person = people.find((p) => p.id === rep.userId);
                    return (
                      <div
                        key={rep.userId}
                        className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-2.5 py-1.5"
                      >
                        <EntityLink
                          name={person?.username || "Unknown"}
                          href={person?.linkedin}
                          className="text-sm"
                        />
                        <StatusSelect
                          value={rep.status}
                          onChange={(status) => {
                            setForm({
                              ...form,
                              repsJson: stringifyReps(
                                parseReps(form.repsJson).map((r) =>
                                  r.userId === rep.userId ? { ...r, status } : r
                                )
                              ),
                            });
                          }}
                        />
                        <button
                          type="button"
                          className="ml-auto text-zinc-500 hover:text-red-400"
                          onClick={() =>
                            setForm({
                              ...form,
                              repsJson: stringifyReps(
                                parseReps(form.repsJson).filter((r) => r.userId !== rep.userId)
                              ),
                            })
                          }
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </Field>
            <Field label="Status">
              <StatusSelect
                value={form.status || "confirmed"}
                onChange={(status) => setForm({ ...form, status })}
              />
            </Field>
            <RowsField
              label="Resources for participants (docs, credits, API keys…)"
              addLabel="Add resource link"
              columns={[
                { key: "label", label: "Resource name" },
                { key: "url", label: "Resource link", wide: true },
              ]}
              rows={parseRows(form.resourcesJson)}
              onChange={(rows) => setForm({ ...form, resourcesJson: JSON.stringify(rows) })}
            />
            {recordFields("company", form.companyId)}
            <div className="flex items-end">
              <button
                className="btn-primary w-full"
                onClick={() =>
                  saveEntity("sponsor", {
                    companyId: form.companyId,
                    status: form.status || "confirmed",
                    representatives: parseReps(form.repsJson),
                    resources: parseRows(form.resourcesJson).map((r) => ({ ...r, url: fullUrl(r.url ?? "") })),
                  })
                }
                disabled={!form.companyId}
              >
                <Plus className="mr-1 h-4 w-4" /> {actionLabel("Add sponsor", "Save sponsor")}
              </button>
            </div>
          </div>
        );
      case "companyHosts":
      case "partners": {
        const isHost = tab === "companyHosts";
        const partnerType = isHost ? "host" : form.partnerType;
        const partnerMode = !isHost && form.partnerMode === "individual" ? "individual" : "company";
        const individualOk = Boolean(form.userId && partnerType);
        const companyOk = Boolean(form.companyId && partnerType);
        return (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {editBanner(isHost ? "host" : "partner")}
            {!isHost && <Field label="Partner as *" className="sm:col-span-2 lg:col-span-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={`rounded-full px-3 py-1.5 text-xs ${
                    partnerMode === "company"
                      ? "bg-brand-700 text-white"
                      : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
                  }`}
                  onClick={() =>
                    setForm({
                      ...form,
                      partnerMode: "company",
                      userId: "",
                      customName: "",
                    })
                  }
                >
                  Company
                </button>
                <button
                  type="button"
                  className={`rounded-full px-3 py-1.5 text-xs ${
                    partnerMode === "individual"
                      ? "bg-brand-700 text-white"
                      : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
                  }`}
                  onClick={() =>
                    setForm({
                      ...form,
                      partnerMode: "individual",
                      companyId: "",
                      newCompanyName: "",
                      repsJson: "[]",
                    })
                  }
                >
                  Individual (no company)
                </button>
              </div>
            </Field>}
            {partnerMode === "company" ? (
              <Field label={isHost ? "Host company *" : "Partner company *"}>
                <select
                  className="input-field"
                  value={form.companyId || ""}
                  onChange={(e) => {
                    setForm({
                      ...form,
                      companyId: e.target.value,
                    });
                  }}
                >
                  <option value="">Select company...</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <div className="mt-2 flex gap-2">
                  <input
                    className="input-field flex-1"
                    placeholder="Or type a new company name"
                    value={form.newCompanyName || ""}
                    onChange={(e) => setForm({ ...form, newCompanyName: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn-secondary shrink-0"
                    disabled={!form.newCompanyName?.trim()}
                    onClick={async () => {
                      try {
                        setError("");
                        const created = await createCompanyQuick(form.newCompanyName || "");
                        if (!created) return;
                        setForm({
                          ...form,
                          companyId: created.id,
                          newCompanyName: "",
                        });
                      } catch (err) {
                        setError(err instanceof Error ? err.message : "Failed to create company");
                      }
                    }}
                  >
                    Create
                  </button>
                </div>
              </Field>
            ) : (
              <Field label="Person *">
                <select
                  className="input-field"
                  value={form.userId || ""}
                  onChange={(e) => {
                    const person = people.find((p) => p.id === e.target.value);
                    setForm({
                      ...form,
                      userId: e.target.value,
                      customName: person?.username || "",
                      repsJson: e.target.value
                        ? stringifyReps([
                            {
                              userId: e.target.value,
                              status: (form.status as RoleStatus) || "confirmed",
                            },
                          ])
                        : "[]",
                    });
                  }}
                >
                  <option value="">Select from People...</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>{p.username}</option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-zinc-500">
                  Listed as an individual partner — not representing a company.
                </p>
              </Field>
            )}
            {!isHost && <Field label="Partner type *">
              <select className="input-field" value={form.partnerType || ""} onChange={(e) => setForm({ ...form, partnerType: e.target.value })}>
                <option value="">Select...</option>
                <option value="venue">Venue</option>
                <option value="ventures">Ventures</option>
                <option value="community">Community</option>
                <option value="media">Media</option>
                <option value="food">Food</option>
                <option value="other">Other</option>
                <option value="custom">Custom</option>
              </select>
            </Field>}
            {partnerType === "custom" && (
              <Field label="Custom type">
                <input className="input-field" value={form.customType || ""} onChange={(e) => setForm({ ...form, customType: e.target.value })} />
              </Field>
            )}
            {partnerMode === "company" && (
              <Field label={isHost ? "Host representatives" : "Partner representatives"}>
                <select
                  className="input-field"
                  value=""
                  onChange={(e) => {
                    const id = e.target.value;
                    if (!id) return;
                    const reps = parseReps(form.repsJson);
                    if (!reps.some((r) => r.userId === id)) {
                      setForm({
                        ...form,
                        repsJson: stringifyReps([...reps, { userId: id, status: "confirmed" }]),
                      });
                    }
                  }}
                >
                  <option value="">+ Add representative...</option>
                  {people
                    .filter((p) => !parseReps(form.repsJson).some((r) => r.userId === p.id))
                    .map((p) => (
                      <option key={p.id} value={p.id}>{p.username}</option>
                    ))}
                </select>
                {parseReps(form.repsJson).length > 0 && (
                  <div className="mt-2 space-y-2">
                    {parseReps(form.repsJson).map((rep) => {
                      const person = people.find((p) => p.id === rep.userId);
                      return (
                        <div
                          key={rep.userId}
                          className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-2.5 py-1.5"
                        >
                          <EntityLink
                            name={person?.username || "Unknown"}
                            href={person?.linkedin}
                            className="text-sm"
                          />
                          <StatusSelect
                            value={rep.status}
                            onChange={(status) => {
                              setForm({
                                ...form,
                                repsJson: stringifyReps(
                                  parseReps(form.repsJson).map((r) =>
                                    r.userId === rep.userId ? { ...r, status } : r
                                  )
                                ),
                              });
                            }}
                          />
                          <button
                            type="button"
                            className="ml-auto text-zinc-500 hover:text-red-400"
                            onClick={() =>
                              setForm({
                                ...form,
                                repsJson: stringifyReps(
                                  parseReps(form.repsJson).filter((r) => r.userId !== rep.userId)
                                ),
                              })
                            }
                          >
                            ×
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Field>
            )}
            <Field label="Status">
              <StatusSelect
                value={form.status || "confirmed"}
                onChange={(status) => {
                  if (partnerMode === "individual" && form.userId) {
                    setForm({
                      ...form,
                      status,
                      repsJson: stringifyReps([{ userId: form.userId, status }]),
                    });
                  } else {
                    setForm({ ...form, status });
                  }
                }}
              />
            </Field>
            {partnerMode === "company"
              ? recordFields("company", form.companyId)
              : recordFields("person", form.userId)}
            <div className="flex items-end">
              <button
                className="btn-primary w-full"
                onClick={() => {
                  if (partnerMode === "individual") {
                    const person = people.find((p) => p.id === form.userId);
                    void saveEntity("partner", {
                      partnerType,
                      customType: form.customType || null,
                      companyId: null,
                      customName: form.customName || person?.username || null,
                      status: form.status || "confirmed",
                      representatives: form.userId
                        ? [
                            {
                              userId: form.userId,
                              status: (form.status as RoleStatus) || "confirmed",
                            },
                          ]
                        : [],
                    });
                  } else {
                    void saveEntity("partner", {
                      partnerType,
                      customType: form.customType || null,
                      companyId: form.companyId,
                      customName: null,
                      status: form.status || "confirmed",
                      representatives: parseReps(form.repsJson),
                    });
                  }
                }}
                disabled={partnerMode === "individual" ? !individualOk : !companyOk}
              >
                <Plus className="mr-1 h-4 w-4" /> {isHost ? actionLabel("Add host", "Save host") : actionLabel("Add partner", "Save partner")}
              </button>
            </div>
          </div>
        );
      }
      case "prizes":
        return (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {editBanner("prize")}
            <Field label="Sponsor company *">
              <select
                className="input-field"
                value={form.companyId || ""}
                onChange={(e) => {
                  const sponsor = eventSponsors.find(
                    (item) => item.companyId === e.target.value
                  );
                  setForm({
                    ...form,
                    companyId: e.target.value,
                    sponsorId: (sponsor?.id as string) || "",
                    prizeName:
                      editId && form.prizeName
                        ? form.prizeName
                        : sponsor
                          ? `Best use of ${sponsor.companyName as string}`
                          : "",
                  });
                }}
              >
                <option value="">Select an event sponsor...</option>
                {eventSponsors.map((sponsor) => (
                  <option key={sponsor.id as string} value={sponsor.companyId as string}>
                    {sponsor.companyName as string}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Prize name *">
              <input className="input-field" placeholder="e.g. Best Overall" value={form.prizeName || ""} onChange={(e) => setForm({ ...form, prizeName: e.target.value })} />
            </Field>
            <Field label="Placement *">
              <select className="input-field" value={form.placement || ""} onChange={(e) => setForm({ ...form, placement: e.target.value })}>
                <option value="">Select...</option>
                <option value="first">1st Place</option>
                <option value="second">2nd Place</option>
                <option value="third">3rd Place</option>
                <option value="winning">Winning</option>
                <option value="custom">Custom</option>
              </select>
            </Field>
            {form.placement === "custom" && (
              <Field label="Custom label">
                <input className="input-field" value={form.customLabel || ""} onChange={(e) => setForm({ ...form, customLabel: e.target.value })} />
              </Field>
            )}
            <Field label="Amount / prize details">
              <input
                className="input-field"
                placeholder="e.g. $500 cash + $400 credits + swag"
                value={form.amount || ""}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </Field>
            <div className="flex items-end">
              <button
                className="btn-primary w-full"
                onClick={() =>
                  saveEntity("prize", {
                    prizeName: form.prizeName,
                    placement: form.placement,
                    customLabel: form.customLabel || null,
                    companyId: form.companyId,
                    sponsorId: form.sponsorId || null,
                    amount: form.amount || null,
                  })
                }
                disabled={!form.companyId || !form.prizeName || !form.placement}
              >
                <Plus className="mr-1 h-4 w-4" /> {actionLabel("Add prize", "Save prize")}
              </button>
            </div>
          </div>
        );
      case "schedule": {
        const startDay = form.eventDay || eventDays[0];
        const endDay = form.endDay || startDay;
        const endDayOptions = dayOptionsWith(endDay, eventDays);
        const applyStart = (startTime: string) => {
          const mins = defaultMinutes.trim() ? Number(defaultMinutes) : NaN;
          if (Number.isFinite(mins) && mins > 0 && startTime) {
            const end = addMinutesToDayHm(startDay, startTime, mins);
            setForm({ ...form, startTime, endDay: end.day, endTime: end.hm });
          } else {
            setForm({ ...form, startTime });
          }
        };
        return (
          <div className="space-y-4">
            {editBanner("schedule slot")}
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Default minutes">
                <input
                  type="number"
                  min={1}
                  className="input-field w-28"
                  placeholder="e.g. 15"
                  value={defaultMinutes}
                  onChange={(e) => setDefaultMinutes(e.target.value)}
                />
              </Field>
              <p className="pb-2 text-xs text-zinc-500">
                Used to chain the next slot. End can be on a later day for multi-day events.
              </p>
            </div>
            {!isMultiDay && (
              <p className="text-sm text-zinc-400">
                Day:{" "}
                <span className="font-medium text-zinc-200">{dayOptionLabel(eventDays[0])}</span>
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              {isMultiDay && (
                <Field label="Start day *">
                  <select
                    className="input-field"
                    value={startDay}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setForm({
                        ...form,
                        eventDay: nextStart,
                        endDay: form.endDay || nextStart,
                        startTime: "",
                        endTime: "",
                      });
                      setTimeout(suggestNextSlotTimes, 0);
                    }}
                  >
                    {eventDays.map((day) => (
                      <option key={day} value={day}>{dayOptionLabel(day)}</option>
                    ))}
                  </select>
                </Field>
              )}
              <Field label="Start time *">
                <input
                  type="time"
                  className="input-field"
                  value={form.startTime || ""}
                  onChange={(e) => applyStart(e.target.value)}
                />
              </Field>
              {isMultiDay && (
                <Field label="End day *">
                  <select
                    className="input-field"
                    value={endDay}
                    onChange={(e) => setForm({ ...form, endDay: e.target.value })}
                  >
                    {endDayOptions.map((day) => (
                      <option key={day} value={day}>{dayOptionLabel(day)}</option>
                    ))}
                  </select>
                </Field>
              )}
              <Field label="End time *">
                <input
                  type="time"
                  className="input-field"
                  value={form.endTime || ""}
                  onChange={(e) => {
                    const endTime = e.target.value;
                    const startIso = dayTimeToIso(startDay, form.startTime || "00:00");
                    const endIso = dayTimeToIso(endDay, endTime);
                    if (!defaultMinutes.trim() && form.startTime) {
                      const mins = minutesBetweenIso(startIso, endIso);
                      if (mins > 0) setDefaultMinutes(String(mins));
                    }
                    setForm({ ...form, endTime });
                  }}
                />
              </Field>
              <Field label="Topic *" className="sm:col-span-2">
                <input className="input-field" value={form.topic || ""} onChange={(e) => setForm({ ...form, topic: e.target.value })} />
              </Field>
              <div className="flex items-end">
                <button
                  className="btn-primary w-full"
                  onClick={() =>
                    saveEntity("schedule", {
                      startTime: dayTimeToIso(startDay, form.startTime || ""),
                      endTime: dayTimeToIso(endDay, form.endTime || ""),
                      topic: form.topic,
                    })
                  }
                  disabled={!startDay || !endDay || !form.startTime || !form.endTime || !form.topic}
                >
                  <Plus className="mr-1 h-4 w-4" /> {actionLabel("Add slot", "Save slot")}
                </button>
              </div>
            </div>
          </div>
        );
      }
      case "speakers":
        return (
          <div className="grid gap-3 sm:grid-cols-3">
            {editBanner("speaker")}
            <Field label="Speaker *">
              <select className="input-field" value={form.userId || ""} onChange={(e) => setForm({ ...form, userId: e.target.value })}>
                <option value="">Select from People...</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.username}
                    {p.companyId ? ` (${companies.find((c) => c.id === p.companyId)?.name ?? ""})` : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Topic (optional)">
              <input
                className="input-field"
                placeholder="What they spoke about"
                value={form.topic || ""}
                onChange={(e) => setForm({ ...form, topic: e.target.value })}
              />
            </Field>
            <Field label="Status">
              <StatusSelect
                value={form.status || "confirmed"}
                onChange={(status) => setForm({ ...form, status })}
              />
            </Field>
            {recordFields("person", form.userId)}
            <div className="flex items-end">
              <button
                className="btn-primary w-full"
                onClick={() =>
                  saveEntity("speaker", {
                    userId: form.userId,
                    topic: form.topic?.trim() || null,
                    status: form.status || "confirmed",
                  })
                }
                disabled={!form.userId}
              >
                <Plus className="mr-1 h-4 w-4" /> {actionLabel("Add speaker", "Save speaker")}
              </button>
            </div>
          </div>
        );
      case "judges":
        return (
          <div className="grid gap-3 sm:grid-cols-3">
            {editBanner("judge")}
            <Field label="Person *">
              <select className="input-field" value={form.userId || ""} onChange={(e) => setForm({ ...form, userId: e.target.value })}>
                <option value="">Select from People...</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>{p.username}</option>
                ))}
              </select>
            </Field>
            <Field label="Status">
              <StatusSelect
                value={form.status || "confirmed"}
                onChange={(status) => setForm({ ...form, status })}
              />
            </Field>
            {recordFields("person", form.userId)}
            <div className="flex items-end">
              <button
                className="btn-primary w-full"
                onClick={() =>
                  saveEntity("judge", {
                    userId: form.userId,
                    status: form.status || "confirmed",
                  })
                }
                disabled={!form.userId}
              >
                <Plus className="mr-1 h-4 w-4" /> {actionLabel("Add judge", "Save judge")}
              </button>
            </div>
          </div>
        );
      case "hosts": {
        const selectedSubs = parseMultiJson(form.subRolesJson);
        return (
          <div className="grid gap-3 sm:grid-cols-3">
            {editBanner("host")}
            <Field label="Person *">
              <select className="input-field" value={form.userId || ""} onChange={(e) => setForm({ ...form, userId: e.target.value })}>
                <option value="">Select from People...</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>{p.username}</option>
                ))}
              </select>
            </Field>
            <Field label="Type *">
              <select className="input-field" value={form.hostType || "host"} onChange={(e) => setForm({ ...form, hostType: e.target.value })}>
                <option value="host">Host</option>
                <option value="sponsor">Sponsor</option>
                <option value="venue_partner">Venue Partner</option>
                <option value="other">Other</option>
                <option value="custom">Custom</option>
              </select>
            </Field>
            {form.hostType === "custom" && (
              <Field label="Custom type *">
                <input className="input-field" value={form.customType || ""} onChange={(e) => setForm({ ...form, customType: e.target.value })} />
              </Field>
            )}
            <Field label="Sub-roles" className="sm:col-span-3">
              <SubRoleMultiSelect
                options={subRoles}
                selected={selectedSubs}
                onChange={(next) => setForm({ ...form, subRolesJson: stringifyMulti(next) })}
              />
            </Field>
            <Field label="Status">
              <StatusSelect
                value={form.status || "confirmed"}
                onChange={(status) => setForm({ ...form, status })}
              />
            </Field>
            {recordFields("person", form.userId)}
            <div className="flex items-end">
              <button
                className="btn-primary w-full"
                onClick={() =>
                  saveEntity("host", {
                    userId: form.userId,
                    hostType: form.hostType || "host",
                    customType: form.customType || null,
                    role: joinSubRoles(selectedSubs),
                    status: form.status || "confirmed",
                  })
                }
                disabled={!form.userId || (form.hostType === "custom" && !form.customType)}
              >
                <Plus className="mr-1 h-4 w-4" /> {actionLabel("Add host", "Save host")}
              </button>
            </div>
          </div>
        );
      }
      case "volunteers": {
        const selectedSubs = parseMultiJson(form.subRolesJson);
        return (
          <div className="grid gap-3 sm:grid-cols-3">
            {editBanner("volunteer")}
            <Field label="Person *">
              <select className="input-field" value={form.userId || ""} onChange={(e) => setForm({ ...form, userId: e.target.value })}>
                <option value="">Select from People...</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>{p.username}</option>
                ))}
              </select>
            </Field>
            <Field label="Sub-roles" className="sm:col-span-3">
              <SubRoleMultiSelect
                options={subRoles}
                selected={selectedSubs}
                onChange={(next) => setForm({ ...form, subRolesJson: stringifyMulti(next) })}
              />
            </Field>
            <Field label="Status">
              <StatusSelect
                value={form.status || "confirmed"}
                onChange={(status) => setForm({ ...form, status })}
              />
            </Field>
            {recordFields("person", form.userId)}
            <div className="flex items-end">
              <button
                className="btn-primary w-full"
                onClick={() =>
                  saveEntity("host", {
                    userId: form.userId,
                    hostType: "volunteer",
                    customType: null,
                    role: joinSubRoles(selectedSubs),
                    status: form.status || "confirmed",
                  })
                }
                disabled={!form.userId}
              >
                <Plus className="mr-1 h-4 w-4" /> {actionLabel("Add volunteer", "Save volunteer")}
              </button>
            </div>
          </div>
        );
      }
      case "associated": {
        const selectedSubs = parseMultiJson(form.subRolesJson);
        return (
          <div className="grid gap-3 sm:grid-cols-3">
            {editBanner("associated")}
            <Field label="Person *">
              <select
                className="input-field"
                value={form.userId || ""}
                onChange={(e) => setForm({ ...form, userId: e.target.value })}
              >
                <option value="">Select from People...</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>{p.username}</option>
                ))}
              </select>
            </Field>
            <Field label="Sub-roles" className="sm:col-span-3">
              <SubRoleMultiSelect
                options={subRoles}
                selected={selectedSubs}
                onChange={(next) => setForm({ ...form, subRolesJson: stringifyMulti(next) })}
              />
            </Field>
            <Field label="Status">
              <StatusSelect
                value={form.status || "confirmed"}
                onChange={(status) => setForm({ ...form, status })}
              />
            </Field>
            {recordFields("person", form.userId)}
            <div className="flex items-end">
              <button
                className="btn-primary w-full"
                onClick={() =>
                  saveEntity("associated", {
                    userId: form.userId,
                    role: joinSubRoles(selectedSubs),
                    status: form.status || "confirmed",
                  })
                }
                disabled={!form.userId}
              >
                <Plus className="mr-1 h-4 w-4" /> {actionLabel("Add associated", "Save associated")}
              </button>
            </div>
            <p className="sm:col-span-3 text-xs text-zinc-500">
              Associated people are admin-only and never published to the website.
            </p>
          </div>
        );
      }
      case "people": {
        const selectedMains = parseMultiJson(form.mainRolesJson);
        const selectedSubs = parseMultiJson(form.subRolesJson);
        const needsSubRoles = selectedMains.some((r) => MAIN_ROLES_WITH_SUB_ROLES.has(r));
        const needsSponsorCompany = selectedMains.includes("sponsor representative");
        const needsPartnerCompany = selectedMains.includes("partner representative");
        const partnerIndividual = form.partnerNoCompany === "true";
        const toggleMain = (role: string) => {
          const next = selectedMains.includes(role)
            ? selectedMains.filter((r) => r !== role)
            : [...selectedMains, role];
          setForm({
            ...form,
            mainRolesJson: stringifyMulti(next),
            ...(!next.some((r) => MAIN_ROLES_WITH_SUB_ROLES.has(r))
              ? { subRolesJson: "[]" }
              : {}),
            ...(!next.includes("partner representative")
              ? { partnerNoCompany: "", partnerCompanyId: "" }
              : {}),
          });
        };
        return (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {editBanner("person")}
            <Field label="Person *">
              <select
                className="input-field"
                value={form.userId || ""}
                onChange={(e) => setForm({ ...form, userId: e.target.value })}
                disabled={Boolean(editId)}
              >
                <option value="">Select from People...</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>{p.username}</option>
                ))}
              </select>
            </Field>
            <Field label="Status">
              <StatusSelect
                value={form.status || "confirmed"}
                onChange={(status) => setForm({ ...form, status })}
              />
            </Field>
            {recordFields("person", form.userId)}
            <Field label="Main roles *" className="sm:col-span-2 lg:col-span-3">
              <div className="flex flex-wrap gap-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
                {EVENT_ADD_MAIN_ROLES.map((role) => (
                  <label
                    key={role}
                    className={`cursor-pointer rounded-full px-3 py-1.5 text-xs ${
                      selectedMains.includes(role)
                        ? "bg-brand-700 text-white"
                        : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={selectedMains.includes(role)}
                      onChange={() => toggleMain(role)}
                    />
                    {role}
                  </label>
                ))}
              </div>
            </Field>
            {needsSubRoles && (
              <Field label="Sub-roles (host / volunteer / associated)" className="sm:col-span-2 lg:col-span-3">
                <SubRoleMultiSelect
                  options={subRoles}
                  selected={selectedSubs}
                  onChange={(next) => setForm({ ...form, subRolesJson: stringifyMulti(next) })}
                />
              </Field>
            )}
            {needsSponsorCompany && (
              <Field label="Sponsor company *">
                <select
                  className="input-field"
                  value={form.companyId || ""}
                  onChange={(e) => setForm({ ...form, companyId: e.target.value })}
                >
                  <option value="">Select company...</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>
            )}
            {needsPartnerCompany && (
              <Field label="Partner company" className="sm:col-span-2 lg:col-span-3">
                <label className="mb-2 flex items-center gap-2 text-sm text-zinc-300">
                  <input
                    type="checkbox"
                    checked={partnerIndividual}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        partnerNoCompany: e.target.checked ? "true" : "",
                        partnerCompanyId: e.target.checked ? "" : form.partnerCompanyId,
                      })
                    }
                  />
                  Individual — not representing any company
                </label>
                {!partnerIndividual && (
                  <select
                    className="input-field"
                    value={form.partnerCompanyId || ""}
                    onChange={(e) => setForm({ ...form, partnerCompanyId: e.target.value })}
                  >
                    <option value="">Select company...</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            <div className="flex items-end sm:col-span-full">
              <button
                className="btn-primary"
                onClick={() => void saveEventPerson()}
                disabled={!form.userId || selectedMains.length === 0}
              >
                <Plus className="mr-1 h-4 w-4" />{" "}
                {editId ? "Save person" : "Add person"}
              </button>
            </div>
            <p className="sm:col-span-full text-xs text-zinc-500">
              Selected roles are written to their sections (Judges, Speakers, Sponsors, etc.).
              Associated never appears on the public site.
            </p>
          </div>
        );
      }
      case "links":
        return (
          <div className="grid gap-3 sm:grid-cols-3">
            {editBanner("link")}
            <Field label="Label *">
              <input className="input-field" value={form.label || ""} onChange={(e) => setForm({ ...form, label: e.target.value })} />
            </Field>
            <Field label="URL *">
              <input className="input-field" value={form.url || ""} onChange={(e) => setForm({ ...form, url: e.target.value })} />
            </Field>
            <div className="flex items-end">
              <button className="btn-primary w-full" onClick={() => saveEntity("link", form)} disabled={!form.label || !form.url}>
                <Plus className="mr-1 h-4 w-4" /> {actionLabel("Add link", "Save link")}
              </button>
            </div>
          </div>
        );
      case "videos":
        return (
          <div className="space-y-3">
            {editBanner("video title")}
            {editId ? (
              <>
                <Field label="Title">
                  <input className="input-field max-w-sm" value={form.caption || ""} onChange={(e) => setForm({ ...form, caption: e.target.value })} />
                </Field>
                <button type="button" className="btn-primary" onClick={() => saveEntity("video", { caption: form.caption || null })}>
                  Save title
                </button>
              </>
            ) : (
              <VideoUpload
                folder={event.name}
                onUploaded={async (videoUrl) => {
                  await api(`/api/admin/events/${eventId}/detail`, {
                    method: "POST",
                    body: JSON.stringify({ entity: "video", data: { videoUrl } }),
                  });
                  await load();
                }}
              />
            )}
          </div>
        );
      case "photos":
        return (
          <div className="space-y-3">
            {editBanner("photo caption")}
            {!editId && (
              <PasteImageField
                label="Event gallery"
                imageUrl={null}
                onImageUrl={() => {}}
                folder={eventPhotoFolder}
                naming="sequential"
                multiple
                disabled={uploadingPhotos}
                existingUrls={(data?.photos || []).map((p) => p.imageUrl as string)}
                onMultipleUrls={addPhotoUrls}
                onGallerySync={syncGalleryFromFolder}
              />
            )}
            <Field label={editId ? "Caption" : "Optional caption for next upload"}>
              <input className="input-field max-w-sm" value={form.caption || ""} onChange={(e) => setForm({ ...form, caption: e.target.value })} />
            </Field>
            {editId && (
              <button
                type="button"
                className="btn-primary"
                onClick={() => saveEntity("photo", { caption: form.caption || null })}
              >
                Save caption
              </button>
            )}
          </div>
        );
      default:
        return null;
    }
  };

  const renderList = () => {
    if (tab === "basics" || tab === "packages" || tab === "rules") return null;

    if (tab === "people" && data) {
      const allGroups = buildEventPeopleGroups(data, people);
      const subRoleOptions = [
        ...new Set(allGroups.flatMap((g) => g.subRoles)),
      ].sort((a, b) => a.localeCompare(b));
      const groups = allGroups.filter((g) => {
        if (!matchesAnyFilter(eventMainRoleFilter, g.mainRoles)) return false;
        if (!matchesAnyFilter(eventSubRoleFilter, g.subRoles)) return false;
        if (!matchesAnyFilter(eventStatusFilter, g.statuses)) return false;
        return true;
      });
      return (
        <div>
          <div className="mb-4 flex flex-wrap items-end gap-4">
            <MultiFilterSelect
              label="Filter by main role"
              emptyLabel="All roles"
              options={EVENT_MAIN_ROLES.map((role) => ({ value: role, label: role }))}
              selected={eventMainRoleFilter}
              onChange={setEventMainRoleFilter}
            />
            <MultiFilterSelect
              label="Filter by sub-role"
              emptyLabel="All sub-roles"
              options={subRoleOptions.map((sub) => ({ value: sub, label: sub }))}
              selected={eventSubRoleFilter}
              onChange={setEventSubRoleFilter}
            />
            <MultiFilterSelect
              label="Filter by status"
              emptyLabel="All statuses"
              minWidthClassName="min-w-[150px]"
              options={STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              selected={eventStatusFilter}
              onChange={setEventStatusFilter}
            />
          </div>
          {groups.length === 0 ? (
            <p className="py-6 text-sm text-zinc-500">
              {allGroups.length === 0
                ? "No people on this event yet."
                : "No people match these filters."}
            </p>
          ) : (
            <ul className="divide-y divide-zinc-800 rounded-lg border border-zinc-800">
              {groups.map((group) => {
                const sponsorCo = group.assignments.find(
                  (a) => a.mainRole === "sponsor representative"
                );
                const partnerCo = group.assignments.find(
                  (a) => a.mainRole === "partner representative"
                );
                return (
                  <li
                    key={group.userId}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5 text-zinc-200">
                      <EntityLink
                        name={group.username}
                        href={group.linkedin}
                        className="font-medium"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {group.assignments
                          .filter((a) => a.mainRole !== "other")
                          .map((a) => (
                            <span
                              key={a.key}
                              className="inline-flex items-center gap-1.5 rounded-full bg-zinc-800 px-2 py-0.5 text-xs text-zinc-300"
                            >
                              {a.mainRole}
                              {a.subRole ? ` · ${a.subRole}` : ""}
                              <StatusBadge status={a.status} />
                            </span>
                          ))}
                        {group.assignments
                          .filter((a) => a.mainRole === "other")
                          .map((a) => (
                            <span
                              key={a.key}
                              className="rounded-full bg-emerald-950/60 px-2 py-0.5 text-xs text-emerald-300"
                            >
                              {a.subRole || "other"}
                            </span>
                          ))}
                      </div>
                      {(sponsorCo?.companyName || partnerCo?.companyName) && (
                        <p className="text-xs text-zinc-500">
                          {[sponsorCo?.companyName, partnerCo?.companyName]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const match = people.find((p) => p.id === group.userId);
                          setEmailPerson({
                            id: group.userId,
                            username: group.username,
                            email: match?.email || null,
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-700 px-2 py-1 text-xs text-zinc-200 hover:border-brand-500 hover:text-brand-300"
                        title="Send email"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Send email
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditId(group.userId);
                          setForm({
                            userId: group.userId,
                            mainRolesJson: stringifyMulti(group.mainRoles.filter((r) => r !== "other")),
                            subRolesJson: stringifyMulti(group.subRoles),
                            status: group.statuses[0] || "confirmed",
                            companyId: sponsorCo?.companyId || "",
                            partnerCompanyId: partnerCo?.companyId || "",
                            partnerNoCompany:
                              partnerCo && !partnerCo.companyId ? "true" : "",
                          });
                          setError("");
                        }}
                        className="text-brand-400 hover:text-brand-300"
                        title="Edit roles"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirm(`Remove ${group.username} from all roles on this event?`)) return;
                          setError("");
                          try {
                            for (const a of group.assignments) {
                              if (a.entity === "sponsor" || a.entity === "partner") {
                                const collection =
                                  a.entity === "sponsor" ? data.sponsors : data.partners;
                                const row = collection.find((x) => x.id === a.entityId);
                                if (row && Array.isArray(row.representatives)) {
                                  const reps = (
                                    row.representatives as { userId: string; status?: string }[]
                                  )
                                    .filter((r) => r.userId !== group.userId)
                                    .map((r) => ({
                                      userId: r.userId,
                                      status: (r.status as RoleStatus) || "confirmed",
                                    }));
                                  if (a.entity === "partner" && !row.companyId && reps.length === 0) {
                                    await deleteEntitySilent(a.entity, a.entityId);
                                  } else {
                                    await putEntity(a.entity, a.entityId, {
                                      companyId: row.companyId,
                                      customName: row.customName || null,
                                      partnerType: row.partnerType,
                                      customType: row.customType || null,
                                      status: row.status || "confirmed",
                                      representatives: reps,
                                    });
                                  }
                                }
                              } else {
                                await deleteEntitySilent(a.entity, a.entityId);
                              }
                            }
                            await load();
                          } catch (err) {
                            setError(
                              err instanceof Error ? err.message : "Failed to remove person"
                            );
                          }
                        }}
                        className="text-red-400 hover:text-red-300"
                        title="Remove from event"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      );
    }

    const rawItems = tabItems(tab);
    const items = [...rawItems].sort(
      (a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0)
    );
    if (items.length === 0) {
      return <p className="py-6 text-sm text-zinc-500">Nothing added yet for this section.</p>;
    }

    const itemId = (item: Item) => item.id as string;

    return (
      <div>
        {tab === "photos" && items.length > 0 && (
          <p className="mb-3 text-sm text-zinc-500">
            Drag a photo to its new place; the page scrolls when you reach the top or bottom. Or type a position. Trash deletes the image file from{" "}
            <code className="text-zinc-400">data/images/{eventPhotoFolder}</code>.
          </p>
        )}
        <SortableList<Item>
          key={tab}
          layout={tab === "photos" || tab === "videos" ? "grid" : "list"}
          items={items}
          onReorder={reorderItems}
          renderItem={(item: Item, index) => tab === "photos" || tab === "videos" ? (
            <div>
              {tab === "videos" ? (
                <video src={`${item.videoUrl}#t=0.1`} preload="metadata" muted className="aspect-[4/3] w-full bg-black object-contain" />
              ) : (
                <Thumb
                  photo={{ imageUrl: item.imageUrl as string, thumbUrl: item.thumbUrl as string | null }}
                  className="aspect-[4/3] w-full object-cover"
                />
              )}
              <div className="flex items-center gap-2 px-2 py-1.5 text-sm">
                <span className="min-w-0 flex-1 truncate text-zinc-200">{(item.caption as string) || (tab === "videos" ? "No title" : "No caption")}</span>
                <button type="button" onClick={() => startEditItem(item)} className="p-1 text-brand-400" title={tab === "videos" ? "Edit title" : "Edit caption"}>
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteEntity(entityMap[tab], item.id as string)}
                  className="p-1 text-red-400"
                  title={tab === "videos" ? "Delete video" : "Delete photo and remove file from folder"}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 text-sm text-zinc-200">
                  {tab === "tracks" && (
                    <div>
                      <p className="font-medium text-zinc-100">{item.name as string}</p>
                      {!!item.description && <p className="mt-1 text-zinc-400">{item.description as string}</p>}
                      {((item.subtracks as Item[]) ?? []).map((sub) => (
                        <p key={sub.id as string} className="mt-1 border-l border-zinc-700 pl-3 text-zinc-300">
                          {sub.name as string}
                          {!!sub.description && <span className="text-zinc-400">: {sub.description as string}</span>}
                        </p>
                      ))}
                    </div>
                  )}
                  {tab === "sponsors" && (
                    <div className="flex items-start gap-3">
                      {(item.companyLogo as string) ? (
                        <img
                          src={item.companyLogo as string}
                          alt=""
                          className="h-10 w-10 shrink-0 rounded object-contain bg-zinc-950"
                        />
                      ) : null}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <EntityLink
                            name={(item.companyName as string) || "Unknown"}
                            href={
                              (item.companyWebsite as string) ||
                              companies.find((c) => c.id === item.companyId)?.website
                            }
                            className="font-medium"
                          />
                          <StatusBadge status={item.status as string} />
                        </div>
                        {((item.resources as { label: string; url: string }[]) ?? []).length > 0 && (
                          <p className="mt-1 text-sm text-zinc-400">
                            Resources: {(item.resources as { label: string }[]).map((r) => r.label).join(", ")}
                          </p>
                        )}
                        {Array.isArray(item.representatives) &&
                          (item.representatives as Item[]).length > 0 && (
                            <div className="mt-1 space-y-1 text-zinc-400">
                              {(item.representatives as Item[]).map((representative) => (
                                <div
                                  key={representative.userId as string}
                                  className="flex flex-wrap items-center gap-2"
                                >
                                  <EntityLink
                                    name={(representative.username as string) || "Unknown"}
                                    href={representative.linkedin as string}
                                  />
                                  <StatusBadge status={representative.status as string} />
                                </div>
                              ))}
                            </div>
                          )}
                        {!!(item.companyInformation as string) && (
                          <p className="mt-1 text-zinc-500">{item.companyInformation as string}</p>
                        )}
                      </div>
                    </div>
                  )}
                  {(tab === "partners" || tab === "companyHosts") && (
                    <div className="flex items-start gap-3">
                      {(item.companyLogo as string) ? (
                        <img
                          src={item.companyLogo as string}
                          alt=""
                          className="h-10 w-10 shrink-0 rounded object-contain bg-zinc-950"
                        />
                      ) : null}
                      <div>
                        <div className="flex flex-wrap items-center gap-2 capitalize">
                          {tab === "partners" && (
                            <span>
                              {(item.partnerType as string)?.replace(/_/g, " ")}
                              {(item.customType as string) ? ` (${item.customType as string})` : ""}
                              {" — "}
                            </span>
                          )}
                          <EntityLink
                            name={
                              (item.companyName as string) ||
                              (item.customName as string) ||
                              companies.find((c) => c.id === item.companyId)?.name ||
                              "Partner"
                            }
                            href={
                              (item.companyWebsite as string) ||
                              companies.find((c) => c.id === item.companyId)?.website ||
                              (Array.isArray(item.representatives) &&
                                ((item.representatives as Item[])[0]?.linkedin as string)) ||
                              undefined
                            }
                            className="font-medium normal-case"
                          />
                          {!item.companyId && (
                            <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-xs normal-case text-zinc-400">
                              individual
                            </span>
                          )}
                          <StatusBadge status={item.status as string} />
                        </div>
                        {Array.isArray(item.representatives) &&
                          (item.representatives as Item[]).length > 0 && (
                            <div className="mt-1 space-y-1 text-zinc-400">
                              {(item.representatives as Item[]).map((representative) => (
                                <div
                                  key={representative.userId as string}
                                  className="flex flex-wrap items-center gap-2"
                                >
                                  <EntityLink
                                    name={(representative.username as string) || "Unknown"}
                                    href={representative.linkedin as string}
                                  />
                                  <StatusBadge status={representative.status as string} />
                                </div>
                              ))}
                            </div>
                          )}
                        {!!(item.companyInformation as string) && (
                          <p className="mt-1 text-zinc-500">{item.companyInformation as string}</p>
                        )}
                      </div>
                    </div>
                  )}
                  {tab === "prizes" && (
                    <span>
                      <strong>{item.prizeName as string}</strong>
                      {" — "}
                      {item.placement as string}
                      {item.customLabel ? ` (${item.customLabel as string})` : ""}
                      {item.amount ? ` · ${item.amount}` : ""}
                    </span>
                  )}
                  {tab === "schedule" && (
                    <div className="w-full space-y-2">
                      <p className={`font-medium ${item.isSkipped ? "text-zinc-500 line-through" : ""}`}>
                        {item.topic as string}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {isMultiDay && (
                          <label className="flex items-center gap-1 text-zinc-400">
                            Start day
                            <select
                              className="input-field !w-auto !py-1 !text-xs"
                              value={dateInputFromValue(item.startTime) || eventDays[0]}
                              onChange={(e) => {
                                const mins = minutesBetweenIso(
                                  item.startTime as string,
                                  item.endTime as string
                                );
                                void patchTimedRow(itemId(item), {
                                  startTime: dayTimeToIso(
                                    e.target.value,
                                    timeInputFromIso(item.startTime)
                                  ),
                                  minutes: mins,
                                });
                              }}
                            >
                              {dayOptionsWith(dateInputFromValue(item.startTime), eventDays).map(
                                (day) => (
                                  <option key={day} value={day}>
                                    {dayOptionLabel(day)}
                                  </option>
                                )
                              )}
                            </select>
                          </label>
                        )}
                        <label className="flex items-center gap-1 text-zinc-400">
                          Start
                          <input
                            type="time"
                            className="input-field !w-auto !py-1 !text-xs"
                            value={timeInputFromIso(item.startTime)}
                            onChange={(e) => {
                              const day = dateInputFromValue(item.startTime) || eventDays[0];
                              const mins = minutesBetweenIso(
                                item.startTime as string,
                                item.endTime as string
                              );
                              void patchTimedRow(itemId(item), {
                                startTime: dayTimeToIso(day, e.target.value),
                                minutes: mins,
                              });
                            }}
                          />
                        </label>
                        {isMultiDay && (
                          <label className="flex items-center gap-1 text-zinc-400">
                            End day
                            <select
                              className="input-field !w-auto !py-1 !text-xs"
                              value={dateInputFromValue(item.endTime) || eventDays[0]}
                              onChange={(e) => {
                                void patchTimedRow(itemId(item), {
                                  endTime: dayTimeToIso(
                                    e.target.value,
                                    timeInputFromIso(item.endTime)
                                  ),
                                });
                              }}
                            >
                              {dayOptionsWith(dateInputFromValue(item.endTime), eventDays).map(
                                (day) => (
                                  <option key={day} value={day}>
                                    {dayOptionLabel(day)}
                                  </option>
                                )
                              )}
                            </select>
                          </label>
                        )}
                        <label className="flex items-center gap-1 text-zinc-400">
                          End
                          <input
                            type="time"
                            className="input-field !w-auto !py-1 !text-xs"
                            value={timeInputFromIso(item.endTime)}
                            onChange={(e) => {
                              const day = dateInputFromValue(item.endTime) ||
                                dateInputFromValue(item.startTime) ||
                                eventDays[0];
                              void patchTimedRow(itemId(item), {
                                endTime: dayTimeToIso(day, e.target.value),
                              });
                            }}
                          />
                        </label>
                        <label className="flex items-center gap-1 text-zinc-400">
                          Mins
                          <input
                            type="number"
                            min={1}
                            className="input-field !w-16 !py-1 !text-xs"
                            defaultValue={minutesBetweenIso(
                              item.startTime as string,
                              item.endTime as string
                            )}
                            key={`${item.id}-mins-${item.startTime}-${item.endTime}`}
                            onBlur={(e) => {
                              const mins = Number(e.target.value);
                              if (!Number.isFinite(mins) || mins <= 0) return;
                              void patchTimedRow(itemId(item), { minutes: mins });
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  )}
                  {tab === "speakers" && (
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <EntityLink
                          name={(item.username as string) || "Unknown"}
                          href={item.linkedin as string}
                          className="font-medium"
                        />
                        {!!item.companyName && (
                          <span className="text-zinc-400">{item.companyName as string}</span>
                        )}
                        <StatusBadge status={item.status as string} />
                      </div>
                      {!!item.topic && <p className="mt-1 text-zinc-400">{item.topic as string}</p>}
                    </div>
                  )}
                  {tab === "judges" && (
                    <div className="flex flex-wrap items-center gap-2">
                      <EntityLink
                        name={(item.username as string) || "Unknown"}
                        href={item.linkedin as string}
                      />
                      <StatusBadge status={item.status as string} />
                    </div>
                  )}
                  {tab === "hosts" && (
                    <div className="flex flex-wrap items-center gap-2">
                      <EntityLink
                        name={(item.username as string) || "Unknown"}
                        href={item.linkedin as string}
                      />
                      <span className="text-zinc-400">
                        —
                        {(item.customType as string) ||
                          (item.hostType as string)?.replace(/_/g, " ")}
                        {(item.role as string) ? ` · ${item.role as string}` : ""}
                      </span>
                      <StatusBadge status={item.status as string} />
                    </div>
                  )}
                  {tab === "volunteers" && (
                    <div className="flex flex-wrap items-center gap-2">
                      <EntityLink
                        name={(item.username as string) || "Unknown"}
                        href={item.linkedin as string}
                      />
                      {(item.role as string) ? (
                        <span className="text-zinc-400">— {item.role as string}</span>
                      ) : null}
                      <StatusBadge status={item.status as string} />
                    </div>
                  )}
                  {tab === "associated" && (
                    <div className="flex flex-wrap items-center gap-2">
                      <EntityLink
                        name={(item.username as string) || "Unknown"}
                        href={item.linkedin as string}
                      />
                      {(item.role as string) ? (
                        <span className="text-zinc-400">— {item.role as string}</span>
                      ) : null}
                      <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-xs text-zinc-400">
                        admin only
                      </span>
                      <StatusBadge status={item.status as string} />
                    </div>
                  )}
                  {tab === "people" && null}
                  {tab === "links" && (
                    <a href={item.url as string} target="_blank" rel="noreferrer" className="text-brand-400 hover:underline">
                      {item.label as string}
                    </a>
                  )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => startEditItem(item)}
                className="text-brand-400 hover:text-brand-300"
                title="Edit"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => deleteEntity(entityMap[tab], item.id as string)}
                className="text-red-400 hover:text-red-300"
                title="Delete"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
        />
      </div>
    );
  };

  return (
    <div>
      <Link to="/admin/events" className="inline-flex items-center gap-1 text-sm text-brand-400 hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Events
      </Link>
      <h1 className="mt-2 text-2xl font-bold text-zinc-100">{event.name}</h1>
      <p className="text-sm text-zinc-400">
        {EVENT_TYPE_LABELS[event.type] || event.type}
        {event.isPartnerEvent && " · Partner event"}
        {isCompetition
          ? " · Tracks, prizes & judges enabled"
          : " · Workshop/mixer style (no tracks / prizes / judges)"}
      </p>

      <div className="mt-6 flex flex-wrap gap-1 border-b border-zinc-800">
        {visibleTabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => {
              setTab(t.key);
              setRecordPatch(null);
              setForm({});
              setEditId(null);
              setError("");
            }}
            className={`px-4 py-2 text-sm font-medium transition ${
              tab === t.key
                ? "border-b-2 border-brand-500 text-brand-400"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {t.label}
            {t.key !== "basics" && t.key !== "rules" && (
              <span className="ml-1 text-xs text-zinc-600">
                (
                {t.key === "people"
                  ? buildEventPeopleGroups(data, people).length
                  : t.key === "packages"
                    ? packageCount
                    : tabItems(t.key).length}
                )
              </span>
            )}
          </button>
        ))}
      </div>

      <p className="mt-4 text-sm text-zinc-500">{TAB_HELP[tab]}</p>
      {tab === "sponsors" && eventSponsors.length === 0 && companies.length === 0 && (
        <p className="mt-2 text-sm text-amber-400">Add sponsor companies under Admin → Companies first.</p>
      )}
      {(tab === "speakers" ||
        tab === "judges" ||
        tab === "hosts" ||
        tab === "volunteers" ||
        tab === "associated" ||
        tab === "people" ||
        tab === "partners") &&
        people.length === 0 && (
        <p className="mt-2 text-sm text-amber-400">Add people under Admin → People first.</p>
      )}

      {/* Stays mounted, so switching tabs keeps a package you are still editing. */}
      <div className="mt-4" hidden={tab !== "packages"}>
        <SponsorPackagesManager
          key={event.id}
          eventId={event.id}
          active={tab === "packages"}
          onCount={setPackageCount}
        />
      </div>
      {tab !== "packages" && (
        <>
          <div className="card mt-4">{renderAddForm()}</div>
          {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
          <div className="mt-4">{renderList()}</div>
        </>
      )}

      {emailPerson && event && (
        <SendEmailModal
          person={emailPerson}
          fixedEventId={event.id}
          fixedEventType={event.type}
          fixedEventName={event.name}
          onClose={() => setEmailPerson(null)}
        />
      )}
    </div>
  );
}
