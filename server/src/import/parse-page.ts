/** Reads a public event page: Luma, Eventbrite, Partiful, any page with schema.org Event data, or else its plain text. */
import { classifyHost, dedupe, guessEventType, parseText, splitTitle } from "./parse-text.js";
import { newEntry, type ImportDraft, type KnownNames } from "./draft.js";

type Json = Record<string, any>;

const MAX_BYTES = 5 * 1024 * 1024;

function checkUrl(raw: string): URL {
  const url = new URL(raw);
  const host = url.hostname;
  // Only public sites: the CMS must not be used to read things on this computer or network.
  if (!/^https?:$/.test(url.protocol) || !host.includes(".") || /^[\d.]+$|^\[/.test(host) || host.endsWith(".local")) {
    throw new Error("That link is not a public web page");
  }
  return url;
}

export async function fetchPage(raw: string): Promise<{ html: string; url: string }> {
  let url = checkUrl(raw);
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; event-import)", Accept: "text/html" },
    });
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) {
      url = checkUrl(new URL(next, url).href);
      continue;
    }
    if (!res.ok) {
      throw new Error(`The page did not open (${res.status}). Copy the text from the page and paste it here instead.`);
    }
    if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error("That page is too large to import");
    return { html: (await res.text()).slice(0, MAX_BYTES), url: url.href };
  }
  throw new Error("That link redirects too many times");
}

const decode = (s: string) =>
  s
    .replace(/&#x([\da-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&(apos|rsquo|lsquo);/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

export const htmlToText = (html: string) =>
  decode(
    html
      .replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, "")
      // Keep where a link goes: "register on Luma (https://luma.com/x)".
      .replace(/<a\b[^>]*\bhref="(https?:[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) =>
        label.includes(href) ? label : `${label} (${href})`
      )
      .replace(/<li\b[^>]*>/gi, "\n- ")
      .replace(/<h[1-6]\b[^>]*>/gi, "\n\n## ")
      .replace(/<br\s*\/?>|<\/(p|div|h[1-6]|li|ul|ol|tr|section)>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  ).replace(/\n{3,}/g, "\n\n");

function jsonScripts(html: string, attribute: RegExp): Json[] {
  const out: Json[] = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!attribute.test(m[1])) continue;
    try {
      const data = JSON.parse(m[2]);
      out.push(...(Array.isArray(data) ? data : (data["@graph"] ?? [data])));
    } catch {
      // Not valid JSON: skip this block.
    }
  }
  return out;
}

const meta = (html: string, name: string) => {
  const tag = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]).find((t) => new RegExp(`(?:property|name)=["']${name}["']`, "i").test(t));
  return decode(/content="([^"]*)"|content='([^']*)'/i.exec(tag ?? "")?.slice(1).find(Boolean) ?? "");
};

/** The clock time at the venue. Offsets already are local; UTC needs the event's time zone. */
function localParts(value: unknown, timeZone?: string): { day: string; time: string } | null {
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2})[\d:.]*(Z)?)?/.exec(String(value ?? ""));
  if (!m) return null;
  if (!m[3]) return { day: m[1], time: m[2] ?? "" };
  const text = new Date(String(value)).toLocaleString("sv-SE", timeZone ? { timeZone } : {});
  return { day: text.slice(0, 10), time: text.slice(11, 16) };
}

function placeText(location: unknown): string {
  const place = (Array.isArray(location) ? location[0] : location) as Json | string | undefined;
  if (!place) return "";
  if (typeof place === "string") return place;
  if (place["@type"] === "VirtualLocation") return "Online";
  const a = place.address;
  const parts = typeof a === "string"
    ? [place.name, a]
    : /,\s*[A-Z]{2}$/.test(String(place.name ?? "")) // already "San Francisco, CA"
      ? [place.name]
      : [place.name, a?.streetAddress, a?.addressLocality, [a?.addressRegion, a?.postalCode].filter(Boolean).join(" ")];
  const out: string[] = [];
  for (const part of parts.map((p) => String(p ?? "").trim())) {
    if (part && !out.some((o) => o.toLowerCase().includes(part.toLowerCase()))) out.push(part);
  }
  return out.join(", ");
}

/** Luma stores its description as a rich-text tree. */
function lumaText(node: Json | undefined): string {
  if (!node) return "";
  if (node.type === "text") {
    const href = node.marks?.find((m: Json) => m.type === "link")?.attrs?.href;
    return href && !String(node.text).includes(href) ? `${node.text} (${href})` : (node.text ?? "");
  }
  if (node.type === "hard_break") return "\n";
  const inner = (node.content ?? []).map(lumaText).join("");
  if (node.type === "heading") return `\n## ${inner}\n`;
  if (node.type === "list_item") return `- ${inner.trim()}\n`;
  return node.type === "paragraph" ? `${inner}\n` : inner;
}

export function parsePage(html: string, url: string, known: KnownNames): ImportDraft {
  const ld = jsonScripts(html, /ld\+json/i).find((d) => /Event|Hackathon/.test(String(d["@type"])));
  const props: Json | undefined = jsonScripts(html, /__NEXT_DATA__/)[0]?.props?.pageProps;
  const luma: Json | undefined = props?.initialData?.data;
  const event: Json = luma?.event ?? {};

  const name = decode(String(event.name ?? ld?.name ?? "")) || meta(html, "og:title");
  const start = localParts(ld?.startDate ?? event.start_at, event.timezone);
  const end = localParts(ld?.endDate ?? event.end_at, event.timezone);
  // Eventbrite's schema.org text is only a one-line summary; the full text is in its page data.
  const eventbrite = ((props?.context?.structuredContent?.modules ?? []) as Json[])
    .filter((m) => m.type === "text")
    .map((m) => String(m.text ?? ""))
    .join("\n");
  const summary = meta(html, "og:description") || meta(html, "description");
  const structured = Boolean(ld || luma?.event);
  const body = structured
    ? lumaText(luma?.description_mirror) || htmlToText(eventbrite || String(ld?.description ?? "")) || summary
    : htmlToText((/<body\b[\s\S]*/i.exec(html)?.[0] ?? html).replace(/<(nav|header|footer|form)\b[\s\S]*?<\/\1>/gi, ""));

  const read = parseText(body, known, { name, eventDate: start?.day, startTime: start?.time, endTime: end?.time });
  if (!structured && !read.basics.eventDate && !read.entries.length && !read.schedule.length) {
    throw new Error("No event details found at that link. Copy the text from the page and paste it here instead.");
  }
  const draft: ImportDraft = {
    ...read,
    basics: {
      ...read.basics,
      name,
      type: read.basics.type || guessEventType(`${name}\n${body}`),
      location: placeText(ld?.location) || read.basics.location,
      // A whole page as text has menus and buttons in it, so only its summary is used.
      ...(structured ? {} : { description: summary }),
      ...(start ? { eventDate: start.day, startTime: start.time } : {}),
      // A party that ends at 1 AM is still a one-day event.
      ...(end ? { endTime: end.time, endDate: end.day !== start?.day && end.time > "06:00" ? end.day : "" } : {}),
    },
  };
  // The page's own link is the one being synced; links to the same event elsewhere are worth keeping.
  const host = new URL(url).hostname;
  if (/(^|\.)(luma\.com|lu\.ma)$/.test(host)) delete draft.basics.lumaLink;
  if (/eventbrite\./.test(host)) delete draft.basics.eventbriteLink;

  const organizers: Json[] = [ld?.organizer ?? []].flat();
  for (const o of organizers) {
    if (!o?.name || (o["@type"] === "Person" && luma?.hosts)) continue;
    const orgName = decode(String(o.name)).trim();
    // Partiful calls every host a person, companies too.
    const section = o["@type"] === "Person" ? classifyHost(orgName, known) : "hosts";
    draft.entries.push(newEntry(section, orgName, section === "hosts" ? { partnerType: "host" } : {}));
  }
  for (const h of (luma?.hosts ?? []) as Json[]) {
    // "Jane Doe (Acme)" is a person with their organization.
    const [, person = "", org = ""] = /^(.*?)\s*(?:\(([^)]*)\))?[\s.]*$/.exec(String(h.name ?? "").trim()) ?? [];
    if (!person) continue;
    const handle = String(h.linkedin_handle ?? "").trim();
    const linkedin = handle ? `https://www.linkedin.com${handle.startsWith("/") ? "" : "/in/"}${handle}` : "";
    if (known.companies.has(person.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")) || /\/company\//.test(handle) || (!linkedin && !org && classifyHost(person, known) === "hosts")) {
      draft.entries.push(newEntry("hosts", person, { partnerType: "host" }));
      continue;
    }
    // Bios are free text; only "Role @ Company" is safe to use.
    const bio = String(h.bio_short ?? "").split(/[\n|•]/)[0].trim();
    const role = bio.length <= 70 && /\s(@|at)\s|@/.test(bio) ? splitTitle(bio.replace(/@\s*(\w+)\.\w{1,3}$/, "@ $1")) : null;
    draft.entries.push(newEntry("hostedBy", person, { linkedin, ...(role?.title ? role : {}), ...(org ? { company: org } : {}) }));
  }
  for (const p of [ld?.performer ?? []].flat() as Json[]) {
    if (p?.name) draft.entries.push(newEntry("speakers", decode(String(p.name))));
  }
  for (const s of [ld?.sponsor ?? []].flat() as Json[]) {
    if (s?.name) draft.entries.push(newEntry("sponsors", decode(String(s.name)), { website: String(s.url ?? "") }));
  }
  return dedupe(draft);
}
