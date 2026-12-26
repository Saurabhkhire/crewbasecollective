/** Reads CSV, Excel (.xlsx) and cells copied from a spreadsheet. */
import readXlsx from "read-excel-file/node";
import { findDate, findTime } from "./dates.js";
import { dedupe, finishSchedule, guessEventType, headingOf } from "./parse-text.js";
import { emptyDraft, isPeopleSection, newEntry, type DraftBasics, type EntrySection, type ImportDraft } from "./draft.js";

type Row = string[];
export interface Sheet {
  name: string;
  rows: Row[];
}

export type TableKind = EntrySection | "schedule" | "tracks" | "prizes" | "links" | "event";

/** RFC 4180 style CSV; the separator (comma, semicolon or tab) is found from the first line. */
export function parseCsv(input: string): Row[] {
  const text = input.replace(/^\ufeff/, "");
  const first = text.slice(0, text.search(/\r?\n|$/));
  const sep = ["\t", ";", ","].map((s) => [s, first.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: Row[] = [];
  let row: Row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else if (c !== "\r") cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}

/** Excel keeps times as dates in 1899 and as fractions of a day. */
function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) {
    const iso = value.toISOString();
    if (value.getUTCFullYear() < 1902) return iso.slice(11, 16);
    return iso.slice(11, 16) === "00:00" ? iso.slice(0, 10) : `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
  }
  return String(value).trim();
}

export async function readWorkbook(buffer: Buffer): Promise<Sheet[]> {
  const sheets = await readXlsx(buffer);
  return sheets.map((s) => ({
    name: s.sheet,
    rows: s.data.map((r) => r.map(cellText)).filter((r) => r.some(Boolean)),
  }));
}

const COLUMNS: Record<string, RegExp> = {
  section: /^(section|category|list|group)$/,
  name: /^((full|person|company|judge|speaker|host|sponsor|partner|volunteer|track|prize|event|organi[sz]ation) )?(name|title of event)$|^(judge|speaker|host|sponsor|partner|volunteer|person|track|prize|event)$/,
  title: /^(job |person )?(title|position|designation|headline)$/,
  role: /^(role|type|partner type|event type)$/,
  company: /^(company|organi[sz]ation|employer|affiliation|works at|sponsored by|prize sponsor)$/,
  linkedin: /^linked ?in( (url|link|profile))?$/,
  website: /^(website|web ?site|site|url|link|web|homepage)( (url|link))?$/,
  email: /^e-?mail( address)?$/,
  description: /^(description|about|details|info|information|bio|notes)$/,
  topic: /^(topic|session|activity|agenda( item)?|talk( title)?|item|what)$/,
  speakers: /^(speakers|presenters?|led by)$/,
  date: /^((event|start) )?(date|day)$/,
  endDate: /^end (date|day)$/,
  start: /^(start( time)?|from|begins?|time)$/,
  end: /^(end( time)?|to|until|ends?)$/,
  amount: /^(amount|value|prize money|worth)$/,
  placement: /^(place|placement|rank)$/,
  location: /^(location|venue|address|where|place name)$/,
  theme: /^theme$/,
};
const columnOf = (header: string) => {
  const key = header.toLowerCase().replace(/[_*:]+/g, " ").replace(/\s+/g, " ").trim();
  return Object.keys(COLUMNS).find((k) => COLUMNS[k].test(key)) ?? null;
};

/** Pasted cells count as a table when the first line has at least two known column names. */
export const looksLikeTable = (text: string) => {
  const rows = parseCsv(text);
  return rows.length > 1 && rows[0].length > 1 && rows[0].filter(columnOf).length >= 2;
};

function kindOf(text: string): { kind: TableKind; partnerType?: string } | null {
  const trimmed = text.replace(/\.[a-z]+$/i, "").replace(/[_-]+/g, " ").trim();
  if (/^(event|basics|event (info|details|basics)|info)$/i.test(trimmed)) return { kind: "event" };
  const heading = headingOf(trimmed) ?? headingOf(trimmed.split(" ").at(-1) ?? "");
  if (!heading) return null;
  if (heading.section === "anyHost") return { kind: /by|people|organi/i.test(trimmed) ? "hostedBy" : "hosts" };
  const kinds: string[] = ["sponsors", "hosts", "partners", "judges", "speakers", "volunteers", "schedule", "tracks", "prizes", "links"];
  return kinds.includes(heading.section) ? { kind: heading.section as TableKind, partnerType: heading.partnerType } : null;
}

const BASIC_KEYS: Record<string, keyof DraftBasics> = {
  name: "name", event: "name", "event name": "name", title: "name", type: "type", "event type": "type",
  description: "description", about: "description", theme: "theme", location: "location", venue: "location", address: "location",
  date: "eventDate", "event date": "eventDate", "start date": "eventDate", "end date": "endDate",
  "start time": "startTime", start: "startTime", time: "startTime", "end time": "endTime", end: "endTime",
  luma: "lumaLink", "luma link": "lumaLink", eventbrite: "eventbriteLink", "eventbrite link": "eventbriteLink",
  rules: "rules", submission: "submission", submissions: "submission", judging: "judging", "judging criteria": "judging",
  "group link": "groupLink", discord: "groupLink", whatsapp: "groupLink",
};

function setBasic(basics: Partial<DraftBasics>, label: string, value: string) {
  const key = BASIC_KEYS[label.toLowerCase().replace(/[_*:]+/g, " ").trim()];
  if (!key || !value) return;
  if (key === "eventDate" || key === "endDate") {
    const date = findDate(value);
    if (date) basics[key] = date.start;
    if (date?.end && key === "eventDate") basics.endDate = date.end;
  } else if (key === "startTime" || key === "endTime") {
    const time = findTime(value);
    if (time) basics[key] = time.start;
    if (time?.end && key === "startTime") basics.endTime ??= time.end;
  } else basics[key] = key === "type" ? guessEventType(value) || value.toLowerCase().replace(/\s+/g, "_") : value;
}

const PLACES: [RegExp, string][] = [[/1|first|gold/i, "first"], [/2|second|silver/i, "second"], [/3|third|bronze/i, "third"]];

/** @param chosen What the user said the file contains; otherwise it is worked out per row, sheet and file name. */
export function parseSheets(sheets: Sheet[], fileName: string, chosen: TableKind | "" , eventDate: string): ImportDraft {
  const draft = emptyDraft();
  const slots: (Parameters<typeof finishSchedule>[0][number])[] = [];
  let understood = false;

  for (const sheet of sheets) {
    const [header, ...body] = sheet.rows;
    if (!header) continue;

    // Two columns of "Venue | AWS Loft"
    const pairs = sheet.rows.filter((r) => BASIC_KEYS[(r[0] ?? "").toLowerCase().replace(/[_*:]+/g, " ").trim()]);
    const isPairs = header.length <= 2 && pairs.length >= 2 && !chosen;
    if (isPairs) {
      for (const [label, value] of pairs) setBasic(draft.basics, label, value ?? "");
      understood = true;
      continue;
    }

    const cols = header.map(columnOf);
    const bySheet = chosen ? { kind: chosen } : (kindOf(sheet.name) ?? kindOf(fileName));
    const byColumns: { kind: TableKind } | null =
      cols.includes("topic") && cols.includes("start") ? { kind: "schedule" }
      : cols.includes("placement") ? { kind: "prizes" }
      : cols.includes("location") && cols.includes("date") ? { kind: "event" }
      : null;

    for (const cells of body) {
      const v: Record<string, string> = {};
      cols.forEach((c, i) => {
        if (c && cells[i]) v[c] ||= cells[i];
      });
      const rowKind = v.section ? kindOf(v.section) : null;
      const found = rowKind ?? bySheet ?? byColumns;
      if (!found) continue;
      const { kind } = found;
      const name = v.name ?? v.topic ?? "";
      understood = true;

      if (kind === "event") {
        header.forEach((h, i) => setBasic(draft.basics, h, cells[i] ?? ""));
        if (v.section && name) draft.basics.name = name;
      } else if (kind === "schedule") {
        const time = findTime([v.start, v.end].filter(Boolean).join(" - "));
        const topic = v.topic ?? v.name ?? v.description;
        if (!time || !topic) continue;
        slots.push({
          day: (v.date && findDate(v.date)?.start) || eventDate,
          start: time.start,
          end: time.end,
          sure: time.sure,
          topic,
          speakers: (v.speakers ?? "").split(/\s*[,;]\s*/).filter(Boolean),
        });
      } else if (!name) continue;
      else if (kind === "tracks") draft.tracks.push({ name, description: v.description ?? "" });
      else if (kind === "links") {
        if (v.website) draft.links.push({ label: name, url: v.website });
      } else if (kind === "prizes") {
        const place = PLACES.find(([re]) => re.test(v.placement ?? ""))?.[1] ?? "winning";
        draft.prizes.push({ placement: place, prizeName: name, amount: v.amount ?? "", company: v.company ?? "" });
      } else {
        const people = isPeopleSection(kind);
        const partnerType = kind === "hosts" ? "host" : kind === "partners" ? (rowKind?.partnerType ?? kindOf(`${v.role ?? ""} partner`)?.partnerType ?? "other") : "";
        draft.entries.push(
          newEntry(kind, name, {
            title: people ? (v.title ?? v.role ?? "") : "",
            company: people ? (v.company ?? "") : "",
            topic: people ? (v.topic ?? "") : "",
            website: people ? "" : (v.website ?? ""),
            description: people ? "" : (v.description ?? ""),
            linkedin: v.linkedin ?? "",
            email: v.email ?? "",
            partnerType,
          })
        );
      }
    }
  }
  if (!understood) {
    throw new Error("Could not tell what this table contains. Choose it under “Contains”, or add a Section column.");
  }
  const day = draft.basics.eventDate;
  draft.schedule = finishSchedule(slots.map((s) => ({ ...s, day: s.day || day || "" })));
  return dedupe(draft);
}
