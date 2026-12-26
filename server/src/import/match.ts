/** Finds the saved company or person a found row is about, so nothing is created twice. */
import type { Company, EventRecord, Person } from "../data/types.js";
import { isPeopleSection, nameKey, type DraftEntry, type DraftSlot, type ImportDraft } from "./draft.js";
import { addDays } from "./dates.js";

/** Many companies share these addresses, so they say nothing about which company it is. */
const SHARED_SITE =
  /(^|\.)(linkedin|luma|lu|eventbrite|partiful|meetup|x|twitter|instagram|facebook|youtube|youtu|github|google|notion|linktr|discord|whatsapp|medium|substack|bit|tinyurl|devpost)\.\w+$/;

function siteKey(website: string | null | undefined): string {
  try {
    const host = new URL(/^https?:/i.test(website ?? "") ? website! : `https://${website}`).hostname.replace(/^www\./, "");
    return host.includes(".") && !SHARED_SITE.test(host) ? host : "";
  } catch {
    return "";
  }
}

/** "InsForge, Inc." and "InsForge" are the same company. */
const companyKey = (name: string) => nameKey(name.replace(/[\s,]+(inc|llc|ltd|corp|gmbh)\.?\s*$/i, "")) || nameKey(name);
const profileKey = (url: string | null | undefined) =>
  /linkedin\.com\/in\/([^/?#\s]+)/i.exec(url ?? "")?.[1].toLowerCase() ?? "";
const emailKey = (email: string | null | undefined) => (email ?? "").trim().toLowerCase();

/** Same name first, then the same website. */
export function findCompany(list: Company[], name: string, website?: string | null): Company | undefined {
  const site = siteKey(website);
  return (
    list.find((c) => nameKey(c.name) === nameKey(name)) ??
    list.find((c) => companyKey(c.name) === companyKey(name)) ??
    (site ? list.find((c) => siteKey(c.website) === site) : undefined)
  );
}

/** Same name first, then the same LinkedIn profile or email. */
export function findPerson(list: Person[], name: string, linkedin?: string | null, email?: string | null): Person | undefined {
  const profile = profileKey(linkedin);
  const mail = emailKey(email);
  return (
    list.find((p) => nameKey(p.username) === nameKey(name)) ??
    list.find((p) => (profile && profileKey(p.linkedin) === profile) || (mail && emailKey(p.email) === mail))
  );
}

export const companyInfo = (e: DraftEntry) => ({
  website: e.website || null,
  linkedin: e.linkedin || null,
  email: e.email || null,
  information: e.description || null,
});
/** Job titles are never kept, and an employer only as a link to a saved organization. */
export const personInfo = (e: DraftEntry, companies: Company[]) => ({
  companyId: (e.company && findCompany(companies, e.company)?.id) || null,
  linkedin: e.linkedin || null,
  email: e.email || null,
});

const same = (a: unknown, b: unknown) => {
  const key = (v: unknown) => String(v ?? "").trim().replace(/\s+/g, " ").replace(/\/$/, "").toLowerCase();
  return key(a) === key(b);
};

/** Which saved details the found ones would fill in, and which they contradict. */
export function compareInfo(saved: object, found: object): { fills: string[]; differs: string[] } {
  const fills: string[] = [];
  const differs: string[] = [];
  for (const [key, value] of Object.entries(found)) {
    const now = (saved as Record<string, unknown>)[key];
    if (!value || same(now, value)) continue;
    (now ? differs : fills).push(key);
  }
  return { fills, differs };
}

/** Is this company or person already in that list of the event? */
export function isOnEvent(record: EventRecord, entry: Pick<DraftEntry, "section">, id: string): boolean {
  switch (entry.section) {
    case "sponsors":
      return record.sponsors.some((s) => s.companyId === id);
    case "hosts":
      return record.partners.some((p) => p.companyId === id && p.partnerType === "host");
    case "partners":
      return record.partners.some((p) => p.companyId === id && p.partnerType !== "host");
    case "judges":
      return record.judges.some((j) => j.userId === id);
    case "speakers":
      return record.speakers.some((s) => s.userId === id);
    case "volunteers":
      return record.hosts.some((h) => h.userId === id && h.hostType === "volunteer");
    case "hostedBy":
      return record.hosts.some((h) => h.userId === id && h.hostType !== "volunteer");
  }
}

const toIso = (day: string, time: string) => new Date(`${day}T${time}`).toISOString();

export function slotTimes(record: EventRecord, slot: DraftSlot) {
  const day = slot.day || record.event.eventDate;
  return {
    startTime: toIso(day, slot.startTime),
    endTime: toIso(slot.endTime < slot.startTime ? addDays(day, 1) : day, slot.endTime),
  };
}

export const hasSlot = (record: EventRecord, slot: DraftSlot) => {
  if (!slot.startTime || !slot.endTime) return false;
  const { startTime } = slotTimes(record, slot);
  return record.schedule.some((s) => s.startTime === startTime && nameKey(s.topic) === nameKey(slot.topic));
};
export const hasTrack = (record: EventRecord, track: ImportDraft["tracks"][number]) =>
  record.tracks.some((t) => nameKey(t.name) === nameKey(track.name));
export const hasPrize = (record: EventRecord, prize: ImportDraft["prizes"][number]) =>
  record.prizes.some((p) => p.placement === prize.placement && nameKey(p.prizeName) === nameKey(prize.prizeName));
export const hasLink = (record: EventRecord, link: ImportDraft["links"][number]) =>
  record.links.some((l) => same(l.url, link.url));

export interface Match {
  /** Name it is saved under, or null when it would be created. */
  saved: string | null;
  onEvent: boolean;
  fills: string[];
  differs: string[];
}

/** Takes out what the event already has; the rest is worth showing. */
export function whatIsNew(draft: ImportDraft, record: EventRecord | null, companies: Company[], people: Person[]) {
  let already = 0;
  const fresh = <T>(rows: T[], has: (record: EventRecord, row: T) => boolean) =>
    rows.filter((row) => {
      if (!record || !has(record, row)) return true;
      already++;
      return false;
    });

  const matches: Match[] = [];
  const listed = draft.entries.filter((e) => !isPeopleSection(e.section)).map((e) => e.name);
  const known = draft.entries.map((e) => {
    if (!isPeopleSection(e.section) || !e.company) return { ...e, title: "" };
    const company = findCompany(companies, e.company)?.name ?? listed.find((n) => nameKey(n) === nameKey(e.company)) ?? "";
    return { ...e, title: "", company };
  });
  const entries = known.filter((entry) => {
    const person = isPeopleSection(entry.section);
    const found = person
      ? findPerson(people, entry.name, entry.linkedin, entry.email)
      : findCompany(companies, entry.name, entry.website);
    const { fills, differs } = found
      ? compareInfo(found, person ? personInfo(entry, companies) : companyInfo(entry))
      : { fills: [], differs: [] };
    const onEvent = Boolean(found && record && isOnEvent(record, entry, found.id));
    if (onEvent && entry.section === "speakers" && entry.topic && !record!.speakers.find((s) => s.userId === found!.id)!.topic) {
      fills.push("topic");
    }
    if (onEvent && !fills.length && !differs.length) {
      already++;
      return false;
    }
    matches.push({ saved: found ? ("username" in found ? found.username : found.name) : null, onEvent, fills, differs });
    return true;
  });

  return {
    draft: {
      ...draft,
      entries,
      schedule: fresh(draft.schedule, hasSlot),
      tracks: fresh(draft.tracks, hasTrack),
      prizes: fresh(draft.prizes, hasPrize),
      links: fresh(draft.links, hasLink),
    },
    matches,
    already,
  };
}
