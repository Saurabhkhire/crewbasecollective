/** /api/admin/import: read a link, text or file into a draft, then add the kept rows to an event. */
import { Router, type Response } from "express";
import multer from "multer";
import { z } from "zod";
import { buildDerivedData, getEventRecord, listCompanies, listPeople } from "../data/repository.js";
import { ROLE_STATUSES, type RoleStatus } from "../data/types.js";
import { applyRows, knownNames } from "./apply.js";
import { COMPANY_SECTIONS, PEOPLE_SECTIONS, type ImportDraft } from "./draft.js";
import { whatIsNew } from "./match.js";
import { fetchPage, parsePage } from "./parse-page.js";
import { looksLikeTable, parseCsv, parseSheets, readWorkbook, type TableKind } from "./parse-table.js";
import { parseText } from "./parse-text.js";

export const importRouter = Router();

/** What the user can say a table or list contains, with the heading that means the same in text. */
const KINDS: Record<string, string> = {
  sponsors: "Sponsors",
  hosts: "Hosting companies",
  partners: "Partners",
  hostedBy: "Hosted by people",
  judges: "Judges",
  speakers: "Speakers",
  volunteers: "Volunteers",
  schedule: "Schedule",
  tracks: "Tracks",
  prizes: "Prizes",
};
const kindOf = (value: unknown) => (typeof value === "string" && value in KINDS ? (value as TableKind) : "");

const file = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }).single("file");

function fail(res: Response, err: unknown) {
  const timedOut = err instanceof Error && err.name === "TimeoutError";
  const offline = err instanceof TypeError && err.message === "fetch failed";
  res.status(400).json({
    error: timedOut || offline
      ? "Could not open that link. Check it, or copy the text from the page and paste it here."
      : err instanceof Error ? err.message : "Import failed",
  });
}

/** What was found, without what the event already has. */
const preview = (draft: ImportDraft, eventId: unknown) =>
  whatIsNew(
    draft,
    typeof eventId === "string" && eventId ? getEventRecord(eventId) : null,
    listCompanies(),
    listPeople()
  );

const eventDateOf = (eventId: unknown) =>
  (typeof eventId === "string" && eventId && getEventRecord(eventId)?.event.eventDate) || "";

importRouter.post("/text", async (req, res) => {
  try {
    const { eventId } = req.body ?? {};
    const text = String(req.body?.text ?? "").trim();
    const kind = kindOf(req.body?.kind);
    if (!text) throw new Error("Paste a link or some text first");
    let draft: ImportDraft;
    if (/^(https?:\/\/|www\.|lu\.ma\/|luma\.com\/)\S+$/i.test(text)) {
      const page = await fetchPage(/^https?:/i.test(text) ? text : `https://${text}`);
      draft = parsePage(page.html, page.url, knownNames());
    } else if (looksLikeTable(text)) {
      draft = parseSheets([{ name: "", rows: parseCsv(text) }], "", kind, eventDateOf(eventId));
    } else {
      const page = kind ? { name: "", eventDate: eventDateOf(eventId) } : undefined;
      draft = parseText(kind ? `${KINDS[kind]}\n${text}` : text, knownNames(), page);
    }
    res.json(preview(draft, eventId));
  } catch (err) {
    fail(res, err);
  }
});

importRouter.post("/file", (req, res) => {
  file(req, res, async (uploadError) => {
    try {
      if (uploadError) throw uploadError;
      if (!req.file) throw new Error("Choose a file first");
      const { originalname: name, buffer } = req.file;
      const isZip = buffer.subarray(0, 2).toString() === "PK";
      if (/\.xls$/i.test(name) && !isZip) {
        throw new Error("Old .xls files can't be read. In Excel choose Save As, then .xlsx or CSV.");
      }
      if (!isZip && !/\.(csv|tsv|txt)$/i.test(name)) throw new Error("Use a .csv or .xlsx file");
      const sheets = isZip ? await readWorkbook(buffer) : [{ name: "", rows: parseCsv(buffer.toString("utf8")) }];
      if (!sheets.some((s) => s.rows.length > 1)) throw new Error("That file has no rows");
      const draft = parseSheets(sheets, name, kindOf(req.body?.kind), eventDateOf(req.body?.eventId));
      res.json(preview(draft, req.body?.eventId));
    } catch (err) {
      fail(res, err);
    }
  });
});

const TEMPLATE = `Section,Name,Company,Topic,Website,LinkedIn,Email,Description,Date,Start,End,Placement,Amount
Sponsor,Acme,,,https://acme.com,,,What Acme does,,,,,
Host,Example Labs,,,https://example.com,,,,,,,,
Venue partner,Example Loft,,,,,,,,,,,
Hosted by,Jane Doe,Example Labs,,,https://www.linkedin.com/in/example,,,,,,,
Judge,John Smith,Acme,,,,,,,,,,
Speaker,Priya Rao,Acme,Building agents,,,,,,,,,
Schedule,Doors open,,,,,,,2027-01-23,9:00 AM,9:30 AM,,
Track,Agents,,,,,,What the track is about,,,,,
Prize,Best use of Acme,Acme,,,,,,,,,1st,$500 cash
Link,Rules,,,https://example.com/rules,,,,,,,,
`;
importRouter.get("/template.csv", (_req, res) => {
  res.type("text/csv").attachment("event-import-template.csv").send(TEMPLATE);
});

const text = z.string().trim().default("");
const required = z.string().trim().min(1, "Every ticked row needs a name");
const day = z.string().refine(
  (v) => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))),
  "One of the dates is not valid"
);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Every schedule row needs a start and an end time");
const url = z.string().trim().regex(/^(https?:\/\/\S+)?$/i, "Links must start with http:// or https://");

const applySchema = z.object({
  eventId: z.string().min(1),
  status: z.enum(ROLE_STATUSES as [RoleStatus, ...RoleStatus[]]).default("confirmed"),
  draft: z.object({
    entries: z.array(
      z.object({
        section: z.enum([...COMPANY_SECTIONS, ...PEOPLE_SECTIONS]),
        name: required,
        title: text,
        company: text,
        topic: text,
        website: text,
        description: text,
        partnerType: z.enum(["", "host", "venue", "ventures", "community", "media", "food", "other"]).default(""),
        linkedin: text,
        replace: z.boolean().default(false),
        email: z.string().trim().email("One of the emails is not valid").or(z.literal("")).default(""),
      })
    ),
    schedule: z.array(
      z.object({ day, startTime: clock, endTime: clock, topic: required, speakers: z.array(z.string().trim().min(1)).default([]) })
    ),
    tracks: z.array(z.object({ name: required, description: text })),
    prizes: z.array(
      z.object({
        placement: z.enum(["first", "second", "third", "winning"]),
        prizeName: required,
        amount: text,
        company: text,
      })
    ),
    links: z.array(z.object({ label: required, url })),
  }),
});

importRouter.post("/apply", (req, res) => {
  const parsed = applySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0].message });
    return;
  }
  try {
    const { eventId, status, draft } = parsed.data;
    const result = applyRows(eventId, draft, status);
    buildDerivedData();
    res.json(result);
  } catch (err) {
    console.error(err);
    fail(res, err);
  }
});
