/** Saves the rows that were kept: main records in Companies / People first, then the event. Never images. */
import {
  createCompany,
  createPerson,
  getEventRecord,
  listCompanies,
  listPeople,
  saveEventRecord,
  updateCompany,
  updatePerson,
} from "../data/repository.js";
import {
  isCompetitionEvent,
  newId,
  type Company,
  type PartnerType,
  type Person,
  type PrizePlacement,
  type RoleStatus,
} from "../data/types.js";
import { isPeopleSection, nameKey, type DraftEntry, type ImportDraft, type KnownNames } from "./draft.js";
import {
  companyInfo,
  findCompany,
  findPerson,
  hasLink,
  hasPrize,
  hasSlot,
  hasTrack,
  isOnEvent,
  personInfo,
  slotTimes,
} from "./match.js";

export function knownNames(): KnownNames {
  return {
    companies: new Set(listCompanies().map((c) => nameKey(c.name))),
    people: new Set(listPeople().map((p) => nameKey(p.username))),
  };
}

/** Rows to save; `replace` swaps details already saved in the main lists, otherwise only empty ones are filled. */
export type ApplyRows = Omit<ImportDraft, "basics" | "entries"> & { entries: (DraftEntry & { replace: boolean })[] };

/** Keeps the values that would change `current`; blanks never erase anything. */
function changes<T extends object>(current: T, incoming: Partial<T>, replace: boolean): Partial<T> {
  const out: Partial<T> = {};
  for (const key of Object.keys(incoming) as (keyof T)[]) {
    if (incoming[key] && incoming[key] !== current[key] && (replace || !current[key])) out[key] = incoming[key];
  }
  return out;
}

export function applyRows(eventId: string, draft: ApplyRows, status: RoleStatus) {
  const record = getEventRecord(eventId);
  if (!record) throw new Error("Event not found");

  const competition = isCompetitionEvent(record.event.type);
  const done = { added: 0, already: 0, companies: 0, people: 0, updated: 0, skipped: 0 };

  const companies = listCompanies();
  const saveCompany = (name: string, info: Partial<Company> = {}, replace = false): Company => {
    const found = findCompany(companies, name, info.website);
    if (!found) {
      const row = createCompany({ logoUrl: null, website: null, linkedin: null, email: null, information: null, ...info, name });
      companies.push(row);
      done.companies++;
      return row;
    }
    const patch = changes(found, info, replace);
    if (Object.keys(patch).length) {
      Object.assign(found, updateCompany(found.id, patch));
      done.updated++;
    }
    return found;
  };

  const people = listPeople();
  const savePerson = (name: string, info: Partial<Person> = {}, replace = false): Person => {
    const found = findPerson(people, name, info.linkedin, info.email);
    if (!found) {
      const row = createPerson({
        email: null, linkedin: null, phone: null, notes: null, companyId: null,
        ...info,
        roles: [],
        username: name,
      });
      people.push(row);
      done.people++;
      return row;
    }
    const patch = changes(found, info, replace);
    if (Object.keys(patch).length) {
      Object.assign(found, updatePerson(found.id, patch));
      done.updated++;
    }
    return found;
  };

  for (const slot of draft.schedule) {
    if (hasSlot(record, slot)) {
      done.already++;
      continue;
    }
    record.schedule.push({
      id: newId(),
      ...slotTimes(record, slot),
      topic: slot.topic,
      sortOrder: record.schedule.length,
      isSkipped: false,
      speakers: slot.speakers.map((name, i) => ({ id: newId(), userId: savePerson(name).id, sortOrder: i })),
    });
    done.added++;
  }

  // Companies first: a judge may work for a sponsor that is new too.
  const entries = [...draft.entries].sort((a, b) => +isPeopleSection(a.section) - +isPeopleSection(b.section));
  for (const entry of entries) {
    const name = entry.name.trim();
    if (entry.section === "judges" && !competition) {
      done.skipped++;
      continue;
    }
    if (isPeopleSection(entry.section)) {
      const person = savePerson(name, personInfo(entry, companies), entry.replace);
      if (isOnEvent(record, entry, person.id)) {
        const talk = entry.section === "speakers" && record.speakers.find((s) => s.userId === person.id);
        if (talk && !talk.topic && entry.topic) talk.topic = entry.topic;
        done.already++;
        continue;
      }
      const base = { id: newId(), userId: person.id, status };
      if (entry.section === "judges") {
        record.judges.push({ ...base, role: null, sortOrder: record.judges.length });
      } else if (entry.section === "speakers") {
        record.speakers.push({
          ...base,
          topic: entry.topic || null,
          sortOrder: record.speakers.length,
        });
      } else {
        record.hosts.push({
          ...base,
          hostType: entry.section === "volunteers" ? "volunteer" : "host",
          customType: null,
          role: null,
          sortOrder: record.hosts.length,
        });
      }
    } else {
      const company = saveCompany(name, companyInfo(entry), entry.replace);
      if (isOnEvent(record, entry, company.id)) {
        done.already++;
        continue;
      }
      const base = { id: newId(), companyId: company.id, status, representatives: [] };
      if (entry.section === "sponsors") {
        record.sponsors.push({ ...base, resources: [], personId: null, sortOrder: record.sponsors.length });
      } else {
        const type = entry.section === "hosts" ? "host" : entry.partnerType && entry.partnerType !== "host" ? entry.partnerType : "other";
        record.partners.push({
          ...base,
          customName: null,
          partnerType: type as PartnerType,
          customType: null,
          sortOrder: record.partners.length,
        });
      }
    }
    done.added++;
  }

  if (!competition) done.skipped += draft.tracks.length + draft.prizes.length;
  else {
    for (const track of draft.tracks) {
      if (hasTrack(record, track)) {
        done.already++;
        continue;
      }
      record.tracks.push({ id: newId(), name: track.name, description: track.description || null, subtracks: [], sortOrder: record.tracks.length });
      done.added++;
    }
    for (const prize of draft.prizes) {
      const { placement, prizeName } = prize;
      if (hasPrize(record, prize)) {
        done.already++;
        continue;
      }
      // "Best use of InsForge" belongs to InsForge when that company exists.
      const about = /\buse of (?:the )?(.+)$/i.exec(prizeName)?.[1] ?? "";
      const company = prize.company ? saveCompany(prize.company) : (about ? findCompany(companies, about) : undefined);
      record.prizes.push({
        id: newId(),
        trackId: null,
        sponsorId: record.sponsors.find((s) => s.companyId === company?.id)?.id ?? null,
        companyId: company?.id ?? null,
        placement: placement as PrizePlacement,
        customLabel: null,
        prizeName,
        amount: prize.amount || null,
        currency: "USD",
        sortOrder: record.prizes.length,
      });
      done.added++;
    }
  }

  for (const link of draft.links) {
    if (hasLink(record, link)) {
      done.already++;
      continue;
    }
    record.links.push({ id: newId(), label: link.label, url: link.url, sortOrder: record.links.length });
    done.added++;
  }

  saveEventRecord(record);
  return done;
}
