/**
 * Turns pasted event text into an ImportDraft with fixed rules: no AI, no network.
 *
 * It walks the lines and keeps a "current section" set by headings ("Judges", "Agenda:",
 * "Hosted by Acme"). Lines it cannot place stay in the description, so nothing pasted is lost.
 */
import { addDays, findDate, findTime, fromMinutes, toMinutes } from "./dates.js";
import {
  emptyDraft,
  isPeopleSection,
  nameKey,
  newEntry,
  type DraftEntry,
  type DraftSlot,
  type EntrySection,
  type ImportDraft,
  type KnownNames,
} from "./draft.js";

type Section =
  | EntrySection
  | "anyHost"
  | "schedule"
  | "tracks"
  | "prizes"
  | "links"
  | "rules"
  | "submission"
  | "judging"
  | "description"
  | "name"
  | "date"
  | "time"
  | "location"
  | "theme"
  | "type";

interface Heading {
  section: Section;
  partnerType?: string;
}

const HEADINGS: [RegExp, Heading][] = [
  [/^(judges?|jury|judging panel|judges? (and|&) mentors?)$/, { section: "judges" }],
  [/^((guest|keynote|featured) )?(speakers?|panell?ists?|keynotes?)( line ?up)?$/, { section: "speakers" }],
  [/^((title|gold|silver|bronze|platinum|prize|event|api|tool) )?sponsors?$|^sponsored by$|^powered by$/, { section: "sponsors" }],
  [/^venue (partners?|sponsors?|hosts?)$/, { section: "partners", partnerType: "venue" }],
  [/^community partners?$/, { section: "partners", partnerType: "community" }],
  [/^media partners?$/, { section: "partners", partnerType: "media" }],
  [/^(food|catering|beverage) (partners?|sponsors?)$/, { section: "partners", partnerType: "food" }],
  [/^(ventures?|vc|investment) partners?$/, { section: "partners", partnerType: "ventures" }],
  [/^((event|supporting|other) )?partners?$|^in partnership with$|^partnered with$/, { section: "partners", partnerType: "other" }],
  [/^(host(ing)? (compan(y|ies)|organi[sz]ations?)|company hosts?)$/, { section: "hosts" }],
  [/^hosted by people$/, { section: "hostedBy" }],
  [/^((event|co-?) ?)?hosts?$|^(co-?)?hosted by( (and )?people)?$|^organi[sz](ers?|ed by)$|^presented by$/, { section: "anyHost" }],
  [/^volunteers?$/, { section: "volunteers" }],
  [/^((event|tentative|full|day|detailed|hackathon) )?(schedule|agenda|timeline|itinerary|program(me)?|run of show)$/, { section: "schedule" }],
  [/^((hackathon|challenge|competition) )?tracks?$|^challenges$/, { section: "tracks" }],
  [/^(prizes?|awards?|rewards?|prize pool|prizes? (and|&) awards?|awards? (and|&) prizes?)$/, { section: "prizes" }],
  [/^((useful|important|helpful|event) )?links?$|^resources$/, { section: "links" }],
  [/^((event|hackathon|general|official) )?(rules|requirements|guidelines|eligibility)( (and|&) (rules|requirements|guidelines|eligibility|regulations))?$/, { section: "rules" }],
  [/^(submissions?|how to submit|what to submit|submission (guidelines|requirements|details|instructions|rules|process))$/, { section: "submission" }],
  [/^(judging|(judging|evaluation) (criteria|process|rubric)|how (judging works|projects are judged)|evaluation)$/, { section: "judging" }],
  [/^(about|about (the|this) (event|hackathon)|(event )?description|overview|details|event details|summary)$/, { section: "description" }],
  [/^(event )?(name|title)$|^event$/, { section: "name" }],
  [/^(event )?dates?$|^when$|^date (and|&) time$|^day$/, { section: "date" }],
  [/^(event )?(time|timings?|hours)$/, { section: "time" }],
  [/^(event )?(venue|location|address|place)$|^where$/, { section: "location" }],
  [/^(event )?theme$/, { section: "theme" }],
  [/^(event )?(type|format)$/, { section: "type" }],
];
const LABELS = new Set<Section>(["name", "date", "time", "location", "theme", "type"]);

const URL_RE = /(?:https?:\/\/|www\.)[^\s<>()\[\]"']+[^\s<>()\[\]"'.,;:!?]|\b(?:linkedin\.com|lu\.ma|luma\.com|discord\.gg|chat\.whatsapp\.com)\/[^\s<>()\[\]"']+/gi;
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]*\w/;
const TITLE_RE =
  /\b(ceo|cto|coo|cfo|cmo|cpo|vp|svp|founder|co-?founder|founding|engineer|developer|devrel|director|manager|head|lead|president|partner|investor|principal|professor|researcher|scientist|designer|advocate|evangelist|architect|consultant|strategist|advisor|analyst|associate|officer|chief|product|marketing|growth|student|organizer|owner|entrepreneur|gm|ai\/ml)\b/i;
const COMPANY_RE =
  /\b(inc|llc|ltd|corp|labs?|ventures?|capital|collective|community|club|studios?|university|foundation|group|technologies|systems|network|cloud|house|hub|media|agency|ai)\b\.?$|\.(com|ai|io|dev|co|org|xyz|app)$/i;
const ADDRESS_RE =
  /\b\d{1,6}\s+[\w.' ]+\b(street|st|avenue|ave|road|rd|boulevard|blvd|drive|dr|lane|ln|way|plaza|square|sq|court|ct|place|pl|highway|hwy|parkway|pkwy|broadway)\b/i;

const EVENT_TYPES: [RegExp, string][] = [
  [/hackathon|\bhack (day|night)\b|buildathon/i, "hackathon"],
  [/pitch (competition|event|night|day|battle)/i, "pitch_competition"],
  [/workshop|bootcamp|masterclass/i, "workshop"],
  [/dinner|supper/i, "dinner"],
  [/demo (day|night)|demos?\b/i, "demo"],
  [/mixer|networking|happy hour|gathering|meet ?up|campfire|social/i, "mixer"],
];
export const guessEventType = (text: string) => EVENT_TYPES.find(([re]) => re.test(text))?.[1] ?? "";

const fixUrl = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const words = (s: string) => s.split(/\s+/).filter(Boolean);
/** Removes markdown, bullets and leading emoji. */
const strip = (line: string) =>
  clean(
    line
      .replace(/\[([^\]]+)\]\((\S+?)\)/g, "$1 ($2)")
      .replace(/^\s*(?:#{1,6}\s+|>\s*)/, "")
      .replace(/\*\*|__|~~|`/g, "")
      .replace(/^[\s•·●○◦▪■►▶‣*☐☑✅✔️–—-]+/u, "")
      .replace(/^(?:[\p{Extended_Pictographic}\u200d\ufe0f\u20e3]\s*)+/u, "")
  );
const isBullet = (line: string) => /^\s*(?:[•·●○◦▪■►▶‣*☐☑-]\s|\d{1,2}[.)]\s)/.test(line);

export function headingOf(text: string): Heading | null {
  const key = strip(text)
    .toLowerCase()
    .replace(/[:!.\s]+$/, "")
    .replace(/^(meet )?(the |our |this event'?s )+/, "")
    .replace(/^meet /, "");
  if (!key || key.length > 45) return null;
  return HEADINGS.find(([re]) => re.test(key))?.[1] ?? null;
}

/** A heading we have no section for ("How it works"): what follows is description again. */
function isOtherHeading(raw: string, text: string): boolean {
  if (!text || words(text).length > 8) return false;
  return /^\s*#{1,6}\s/.test(raw) || /^\s*(\*\*|__).+(\*\*|__):?\s*$/.test(raw) || /[^:]:$/.test(text)
    || /^(faqs?|rules|requirements|eligibility|team size|timeline.*|milestones|how it works|what to (expect|bring)|why (attend|join).*|who (should|can) .*|registration|note|contact( us)?|code of conduct|judging criteria|submission.*)$/i.test(text);
}

function takeContacts(line: string) {
  const urls = (line.match(URL_RE) ?? []).map(fixUrl);
  let rest = line.replace(URL_RE, " ");
  const email = EMAIL_RE.exec(rest)?.[0] ?? "";
  if (email) rest = rest.replace(email, " ");
  return {
    linkedin: urls.find((u) => /linkedin\.com/i.test(u)) ?? "",
    website: urls.find((u) => !/linkedin\.com/i.test(u)) ?? "",
    email,
    rest: clean(rest.replace(/\(\s*\)|\[\s*\]|\blinkedin\b\s*:?/gi, " ")).replace(/^[\s,|:–—-]+|[\s,|:–—(-]+$/g, ""),
  };
}

/** "Acme, Nebius and You.com" → three names, or null when it is not a plain list. */
function splitNames(text: string, maxWords: number): string[] | null {
  const parts = text.split(/\s*[,;|•·]\s*(?:and\s+)?|\s+(?:and|&)\s+/i).map(clean).filter(Boolean);
  return parts.length > 1 && parts.every((p) => words(p).length <= maxWords && /^[\p{Lu}\p{N}]/u.test(p) || /\.\w{2,3}$/.test(p))
    ? parts
    : null;
}

const looksLikeName = (s: string) =>
  words(s).length <= 5 && s.length <= 45 && /^\p{Lu}/u.test(s) && !/[.!?]$/.test(s.replace(/\b\p{Lu}\.$/u, "")) && !/\d{2,}/.test(s) && !/^(note|notes|important|please|disclaimer)$/i.test(s);

export function splitTitle(rest: string): { title: string; company: string } {
  const text = clean(rest.replace(/\p{Extended_Pictographic}/gu, " ").replace(/^[([\s]+|[)\]\s]+$/g, ""));
  const at = /^(.*?)(?:\s+at\s+|\s*@\s*)(.+)$/i.exec(text);
  if (at) return { title: clean(at[1].replace(/,$/, "")), company: clean(at[2]) };
  const [first, ...more] = text.split(/\s*(?:,|\||\s[-–—]\s|\()\s*/).filter(Boolean);
  if (!more.length) return TITLE_RE.test(text) ? { title: text, company: "" } : { title: "", company: text };
  const last = more.join(", ").replace(/\)$/, "");
  return TITLE_RE.test(first) || !TITLE_RE.test(last) ? { title: first, company: last } : { title: last, company: first };
}

/** "Jane Doe – CTO, Acme (linkedin…)" → one person; a one-line list → several. */
function readPeople(line: string, section: EntrySection, isList: boolean): DraftEntry[] {
  const { rest, website: _site, ...contact } = takeContacts(line);
  if (!rest) return [];
  // "Jane Doe, MongoDB" is one person and a company, not two people.
  const pair = /^(\S+\s[^,;|•·]+),\s*([^,;|•·]+)$/.exec(rest);
  const isPair = Boolean(pair && (words(pair[2]).length === 1 || COMPANY_RE.test(pair[2])));
  if (isList && !contact.linkedin && !isPair && !TITLE_RE.test(rest)) {
    const names = splitNames(rest, 4);
    if (names) return names.map((n) => newEntry(section, n));
  }
  const m = /^(.+?)(?:\s+[-–—|]\s*|\s*[:|]\s*|\s*,\s*|\s*\(|\s+(?=@)|$)(.*)$/.exec(rest);
  const name = clean(m?.[1] ?? rest);
  if (!looksLikeName(name)) return [];
  const more = clean(m?.[2] ?? "");
  return [newEntry(section, name, { ...contact, ...(more ? splitTitle(more) : {}) })];
}

function readCompanies(line: string, section: EntrySection, partnerType: string): DraftEntry[] {
  const { rest, ...contact } = takeContacts(line);
  if (!rest) return [];
  if (!contact.website && !contact.linkedin && !/\s[-–—]\s|:/.test(rest)) {
    const names = splitNames(rest, 4);
    if (names) return names.map((n) => newEntry(section, n, { partnerType }));
  }
  const m = /^(.+?)(?:\s+[-–—|]\s+|\s*:\s+|\s*\(|,\s+|$)(.*)$/.exec(rest);
  const name = clean(m?.[1] ?? rest);
  if (words(name).length > 6 || name.length > 60 || /[.!?]$/.test(name) || /\s(is|are|was|will|helps?|gives?|lets?)(\s|$)/.test(name)) return [];
  return [newEntry(section, name, { ...contact, partnerType, description: clean((m?.[2] ?? "").replace(/\)$/, "")) })];
}

/** "Hosted by X": a known name wins, then clues such as a job title or "Labs". */
export function classifyHost(name: string, known: KnownNames, clues: { title?: string; linkedin?: string } = {}): "hosts" | "hostedBy" {
  const key = nameKey(name);
  if (known.companies.has(key)) return "hosts";
  if (known.people.has(key)) return "hostedBy";
  if (clues.title || /linkedin\.com\/in\//i.test(clues.linkedin ?? "")) return "hostedBy";
  if (COMPANY_RE.test(name) || words(name).length === 1) return "hosts";
  return words(name).length <= 3 && words(name).every((w) => /^\p{Lu}[\p{L}'.-]*$/u.test(w)) ? "hostedBy" : "hosts";
}

const PLACEMENTS: [RegExp, string][] = [
  [/\b(1st|first)\b(\s+(place|prize))?|🥇/iu, "first"],
  [/\b(2nd|second)\b(\s+(place|prize))?|🥈|\brunner[- ]up\b/iu, "second"],
  [/\b(3rd|third)\b(\s+(place|prize))?|🥉/iu, "third"],
];
const AMOUNT_RE = /(?:[$€£]\s?[\d,.]*\d\s?[kKmM]?\+?|\b[\d,]*\d[kK]?\+?(?=\s+(?:in\s+)?(?:\w+\s+)?credits))(?:\s*(?:in|worth of)?\s*(?:\w+\s+)?(?:cash|credits?|gift ?cards?))?/;

function readPrize(line: string): ImportDraft["prizes"][number] | null {
  const text = strip(line);
  const placement = PLACEMENTS.find(([re]) => re.test(line));
  const amount = AMOUNT_RE.exec(text)?.[0] ?? "";
  if (!placement && !amount) return null;
  // "1st: $1,000 cash + $500 credits": all of it is the amount.
  const won = clean(placement ? text.replace(placement[0], " ") : text).replace(/^[\s,:|–—-]+/, "");
  if (placement && amount && won.startsWith(amount)) {
    const rest = won.slice(amount.length);
    if (/^\s*(cash prize)?\s*[+,&]/i.test(rest) && !/\b(best|use of|track|award)\b/i.test(rest)) {
      return { placement: placement[1], prizeName: "Overall", amount: won, company: "" };
    }
  }
  let name = amount ? text.replace(amount, " ").replace(/\(\s*(value|worth)\s*\)/i, " ") : text;
  if (placement) name = name.replace(placement[0], " ");
  name = clean(name.replace(/\(\s*\)/g, " ")).replace(/^[\s,:|–—-]+|[\s,:|–—-]+$/g, "").replace(/^(for|to)\s+(the\s+)?/i, "");
  const by = /\b(?:by|from)\s+(\p{Lu}[\w. ]{1,30})$/u.exec(name);
  return { placement: placement?.[1] ?? "winning", prizeName: name || (placement ? "Overall" : "Prize"), amount: clean(amount), company: by ? clean(by[1]) : "" };
}

/** Rows start as clock times; this fixes AM/PM order, missing ends and slots after midnight. */
export function finishSchedule(
  rows: { day: string; start: string; end: string | null; sure: boolean; topic: string; speakers?: string[] }[],
  eventEnd?: string,
  eventStart?: string
): DraftSlot[] {
  const out: DraftSlot[] = [];
  // "5:30 Doors open" at an evening event is 5:30 PM.
  let previous: { day: string; start: number } | null =
    eventStart && rows[0] && !rows[0].sure ? { day: rows[0].day, start: toMinutes(eventStart) - 60 } : null;
  const fixed = rows.map((row) => {
    let start = toMinutes(row.start);
    let end = row.end === null ? null : toMinutes(row.end);
    let day = row.day;
    if (previous && previous.day === row.day && start < previous.start) {
      if (!row.sure && start + 720 >= previous.start && start < 720) {
        start += 720;
        if (end !== null && end < 720) end += 720;
      } else if (previous.start >= 17 * 60 && start < 6 * 60) day = addDays(day, 1);
    }
    if (end !== null && !row.sure && end < start && end < 720) end += 720;
    previous = { day: row.day, start: day === row.day ? start : previous!.start };
    return { ...row, day, start, end };
  });
  fixed.forEach((row, i) => {
    const next = fixed[i + 1];
    let end = row.end;
    if (end === null && next && next.day === row.day && next.start > row.start) end = next.start;
    if (end === null && !next && eventEnd && toMinutes(eventEnd) > row.start) end = toMinutes(eventEnd);
    out.push({
      day: row.day,
      startTime: fromMinutes(row.start),
      endTime: fromMinutes(end ?? row.start + 30),
      topic: row.topic,
      speakers: row.speakers ?? [],
    });
  });
  return out;
}

/** "9:30 AM – 10:00 AM  Registration" or "Registration: 9:30 AM". */
function readSlot(text: string) {
  const time = findTime(text);
  if (!time) return null;
  const plain = text.replace(/\bnoon\b/gi, "12 PM").replace(/\bmidnight\b/gi, "12 AM");
  const trim = (s: string) => clean(s.replace(/^[\s,:|–—()\].•-]+|[\s,:|–—(\[@•-]+$/g, ""));
  const before = trim(plain.slice(0, time.index));
  const after = trim(plain.slice(time.index + time.text.length));
  if (before && after) return null; // a sentence that mentions a time
  return { time, topic: after || before };
}

export function parseText(
  input: string,
  known: KnownNames,
  /** Facts already read from a web page; the text then only fills the lists. */
  page?: { name?: string; eventDate?: string; startTime?: string; endTime?: string }
): ImportDraft {
  const draft = emptyDraft();
  const { basics } = draft;
  const lines = input.replace(/[\u200b\u2060\ufeff]/g, "").replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ").split("\n");
  const description: string[] = [];
  const slots: Parameters<typeof finishSchedule>[0] = [];

  let current: Heading = { section: "description" };
  let day = page?.eventDate ?? "";
  let last: DraftEntry | null = null;
  let waiting: (typeof slots)[number] | null = null;
  let sawSection = false;
  let prizeGiver = "";
  /** An empty line came just before this one. */
  let gap = false;
  let sawName = Boolean(page?.name);

  const addEntry = (rows: DraftEntry[]) => {
    draft.entries.push(...rows);
    last = rows.length === 1 ? rows[0] : null;
    return rows.length > 0;
  };
  const useDate = (text: string) => {
    const found = findDate(text);
    if (!found) return "";
    if (!basics.eventDate) {
      basics.eventDate = found.start;
      if (found.end) basics.endDate = found.end;
      day ||= found.start;
    }
    return found.text;
  };
  const useTime = (text: string) => {
    const found = findTime(text);
    if (!found || basics.startTime) return "";
    basics.startTime = found.start;
    if (found.end) basics.endTime = found.end;
    return found.text;
  };
  const useLabel = (section: Section, value: string) => {
    if (section === "date" || section === "time") {
      const date = useDate(value);
      useTime(value.replace(date, " "));
    } else if (section === "type") basics.type = guessEventType(value) || "other";
    else if (section === "name") {
      basics.name = value;
      sawName = true;
    } else if (section === "location") basics.location = clean([basics.location, value].filter(Boolean).join(", "));
    else if (section === "theme") basics.theme = value;
  };

  /** Reads a line as part of the current section; false means "not mine". */
  const readLine = (raw: string, text: string, heading: Heading, inline: boolean): boolean => {
    const { section } = heading;
    if (section === "schedule") {
      const date = findDate(text, day ? +day.slice(0, 4) : undefined);
      const dayNumber = /^day\s+(\d)\b/i.exec(text);
      if ((date || dayNumber) && !findTime(text.replace(date?.text ?? "", " "))) {
        const first = basics.eventDate ?? page?.eventDate;
        day = date?.start ?? (first ? addDays(first, +dayNumber![1] - 1) : day);
        return true;
      }
      const slot = readSlot(text);
      if (slot) {
        const row = { day, start: slot.time.start, end: slot.time.end, sure: slot.time.sure, topic: slot.topic.replace(/^[·•\s]+/, "") };
        slots.push(row);
        waiting = slot.topic ? null : row;
        return true;
      }
      if (waiting) {
        waiting.topic = text;
        waiting = null;
        return true;
      }
      return false;
    }
    if (section === "prizes") {
      // "Acme:" on its own line gives the prizes under it; "Acme: $500 cash" gives one.
      const giver = /^([\p{Lu}\p{N}][^:]{1,30}):(?:\s+(.+))?$/u.exec(text);
      if (giver && !giver[2] && !readPrize(raw)) {
        prizeGiver = giver[1];
        return true;
      }
      const listed = (name: string) => draft.entries.some((e) => ["sponsors", "hosts", "partners"].includes(e.section) && nameKey(e.name) === nameKey(name));
      const own = giver?.[2] && listed(giver[1]) ? giver : null;
      const prize = readPrize(own ? own[2] : raw);
      if (prize) draft.prizes.push({ ...prize, company: prize.company || (own ? own[1] : prizeGiver) });
      return Boolean(prize);
    }
    if (section === "rules" || section === "submission" || section === "judging") {
      // A list ends at the first plain paragraph after an empty line.
      if (gap && basics[section] && !isBullet(raw)) return false;
      basics[section] = [basics[section], isBullet(raw) ? `- ${text}` : text].filter(Boolean).join("\n");
      return true;
    }
    if (section === "tracks") {
      if (/^team size\s*:/i.test(text)) {
        basics.rules = [basics.rules, text].filter(Boolean).join("\n");
        return true;
      }
      const body = text.replace(/^track\s*(\d+|[a-z])\s*[:.\-–—]\s*/i, "");
      const m = /^(.{2,70}?)(?:\s*:\s+|\s+[-–—]\s+)(.+)$/.exec(body);
      const above = draft.tracks.at(-1);
      // "Example: …" and whole sentences explain the track above.
      if (above && m && (/^(an? )?(example|e\.g|goal|bonus|note)s?\b/i.test(m[1]) || words(m[1]).length > 6 || /^(the|it|this|each)\s.*\s[a-z]+s\s/i.test(m[1]))) {
        above.description = `${above.description}\n${body}`.trim();
      } else if (m) draft.tracks.push({ name: clean(m[1]), description: clean(m[2]) });
      else if (words(body).length <= 8 && !/[.!?]$/.test(body)) draft.tracks.push({ name: body, description: "" });
      else {
        const track = draft.tracks.at(-1);
        if (!track) return false;
        track.description = `${track.description}\n${body}`.trim();
      }
      return true;
    }
    if (section === "links") {
      const { rest, website, linkedin } = takeContacts(text);
      const url = website || linkedin;
      if (url) draft.links.push({ label: rest || new URL(url).hostname.replace(/^www\./, ""), url });
      return Boolean(url);
    }

    // Sponsors, partners, judges…
    const { rest, linkedin, website, email } = takeContacts(text);
    if (!rest) {
      if (!last) return false;
      last.linkedin ||= linkedin;
      last.website ||= website;
      last.email ||= email;
      return true;
    }
    if (section === "anyHost") {
      const names = inline ? splitNames(rest, 5) : null;
      if (names) {
        return addEntry(
          names.map((n) => {
            // "Jane Doe (Acme)" is a person with their organization.
            const [, name, org = ""] = /^(.*?)\s*(?:\(([^)]*)\))?[\s.]*$/.exec(n)!;
            const kind = org ? "hostedBy" : classifyHost(name, known);
            return newEntry(kind, name, kind === "hosts" ? { partnerType: "host" } : { company: org });
          })
        );
      }
      // Prose about the hosts, not a name.
      if (/^(who|what|why|how|when|where|together|join|our|we|this)\b/i.test(rest)) return false;
      const person = readPeople(text, "hostedBy", false)[0];
      const company = readCompanies(text, "hosts", "host")[0];
      const name = person?.name ?? company?.name;
      if (!name) return false;
      const kind = classifyHost(name, known, person);
      const row = kind === "hostedBy" ? person : company;
      return row ? addEntry([row]) : false;
    }
    if (isPeopleSection(section as EntrySection)) {
      // "Jane Doe" on one line and "CTO at Acme" on the next.
      const isTitleLine = TITLE_RE.test(rest) && (/\bat\b|@/.test(rest) || !/[:–—]|\s-\s/.test(rest)) && (!/[,|]/.test(rest) || TITLE_RE.test(rest.split(/[,|]/)[0]));
      if (last && !last.title && !last.company && isTitleLine && !isBullet(raw)) {
        Object.assign(last, splitTitle(rest));
        return true;
      }
      return addEntry(readPeople(text, section as EntrySection, true));
    }
    const { partnerType = "" } = heading;
    if (last && !last.description && !isBullet(raw) && words(rest).length > 6) {
      last.description = rest;
      last.website ||= website;
      return true;
    }
    return addEntry(readCompanies(text, section as EntrySection, partnerType));
  };

  // Three or more lines in a row that start with a time are a schedule, even with no heading.
  const isTimed = lines.map((l) => {
    const slot = readSlot(strip(l));
    return Boolean(slot?.topic && findTime(strip(l))!.index === 0);
  });
  const solid = lines.map((l, i) => i).filter((i) => lines[i].trim());
  const autoSchedule = new Set<number>();
  for (let i = 0; i < solid.length; i++) {
    let j = i;
    while (j < solid.length && isTimed[solid[j]]) j++;
    if (j - i >= 3) for (let k = i; k < j; k++) autoSchedule.add(solid[k]);
    i = Math.max(i, j - 1);
  }

  lines.forEach((raw, index) => {
    const text = strip(raw);
    gap = index > 0 && !strip(lines[index - 1]);
    if (!text) {
      if (current.section === "description" && description.length) description.push("");
      return;
    }

    for (const url of (text.match(URL_RE) ?? []).map(fixUrl)) {
      if (/^https?:\/\/(www\.)?(lu\.ma|luma\.com)\//i.test(url) && !/\/(calendar|user)\//.test(url)) basics.lumaLink ||= url;
      else if (/eventbrite\.\w+(\.\w+)?\/e\//i.test(url)) basics.eventbriteLink ||= url;
      else if (/discord\.(gg|com\/invite)|chat\.whatsapp\.com/i.test(url)) basics.groupLink ||= url;
    }

    const heading = headingOf(text);
    if (heading) {
      current = heading;
      last = null;
      waiting = null;
      sawSection ||= !LABELS.has(heading.section);
      return;
    }

    // "Judges: Jane, Sam" and "Hosted by Acme"
    const labelled = /^([^:]{2,40}):\s+(.+)$/.exec(text) ?? /^((?:co-?)?hosted by|sponsored by|powered by|organi[sz]ed by|presented by|in partnership with)\s+(.+)$/i.exec(text);
    const inline = labelled && headingOf(labelled[1]);
    if (labelled && inline) {
      last = null;
      if (inline.section === "description") {
        current = inline;
        description.push(labelled[2]);
      } else if (LABELS.has(inline.section)) {
        useLabel(inline.section, labelled[2]);
        current = { section: "description" };
      } else if (readLine(raw, labelled[2], inline, true)) {
        current = ["schedule", "prizes", "tracks", "links", "rules", "submission", "judging"].includes(inline.section) ? inline : { section: "description" };
      } else {
        current = inline;
        description.push(text);
      }
      return;
    }

    if (LABELS.has(current.section)) {
      const { section } = current;
      useLabel(section, text);
      // An address can run over two lines; everything else is a single value.
      if (section !== "location" || basics.location!.includes(",")) current = { section: "description" };
      return;
    }

    if (current.section !== "description") {
      const isGiver = current.section === "prizes" && isBullet(raw);
      if (isOtherHeading(raw, text) && !isGiver && !readSlot(text)?.topic) {
        current = { section: "description" };
        description.push("", text);
        return;
      }
      if (!readLine(raw, text, current, false)) {
        description.push(text);
        if (["rules", "submission", "judging"].includes(current.section)) current = { section: "description" };
      }
      return;
    }
    if (autoSchedule.has(index)) {
      readLine(raw, text, { section: "schedule" }, false);
      return;
    }

    if (!page && !sawSection) {
      // Loose facts at the top of the paste: title, date, time, address.
      const date = text.length < 110 ? useDate(text) : "";
      const time = text.length < 110 ? useTime(text.replace(date, " ")) : "";
      const left = clean(text.replace(date, " ").replace(time, " ").replace(/\b(mon|tues|wednes|thurs|fri|satur|sun)day\b|\b(p[ds]?t|e[ds]?t|c[ds]?t|gmt|utc)\b/gi, " ").replace(/[\s,|•·()–—-]+/g, " "));
      if ((date || time) && words(left).length <= 1) return;
      if (!basics.location && (ADDRESS_RE.test(text) || /📍/u.test(raw)) && text.length < 140) {
        basics.location = text;
        return;
      }
      if (!sawName && !takeContacts(text).rest) return; // a line with only a link
      if (!sawName && text.length <= 110 && !/[.!?]$/.test(text.replace(/!$/, ""))) {
        basics.name = date || time ? left : text;
        sawName = true;
        return;
      }
    }
    description.push(text);
  });

  if (slots.length) {
    const fallback = basics.eventDate ?? page?.eventDate ?? "";
    draft.schedule = finishSchedule(
      slots.filter((s) => s.topic).map((s) => ({ ...s, day: s.day || fallback })),
      basics.endTime ?? page?.endTime,
      basics.startTime ?? page?.startTime
    );
  }
  const body = description.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (body) basics.description = body;
  if (!basics.type) {
    const competition = draft.tracks.length || draft.prizes.length || draft.entries.some((e) => e.section === "judges");
    const type =
      guessEventType(basics.name ?? page?.name ?? "") ||
      (competition ? "hackathon" : page ? "" : guessEventType(body));
    if (type) basics.type = type;
  }
  return dedupe(draft);
}

/** The same person or company twice in one section becomes one row. */
export function dedupe(draft: ImportDraft): ImportDraft {
  const seen = new Map<string, DraftEntry>();
  for (const entry of draft.entries) {
    const key = `${entry.section}:${nameKey(entry.name)}`;
    const first = seen.get(key);
    if (!first) seen.set(key, entry);
    else for (const [k, v] of Object.entries(entry)) if (v && !first[k as keyof DraftEntry]) Object.assign(first, { [k]: v });
  }
  draft.entries = [...seen.values()];
  return draft;
}
