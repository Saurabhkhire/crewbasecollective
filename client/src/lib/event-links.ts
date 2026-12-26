/** Normalize Luma / Eventbrite links from array or legacy single-field JSON. */
export function normalizeEventLinks(
  links: string[] | undefined | null,
  legacy?: string | null
): string[] {
  const fromArray = (links ?? []).map((s) => s.trim()).filter(Boolean);
  if (fromArray.length) return fromArray;
  const single = legacy?.trim();
  return single ? [single] : [];
}

/** One event page: "Luma", "Eventbrite", a source from Settings, or a name typed by hand. */
export interface EventLink {
  source: string;
  url: string;
}

interface StoredLinks {
  lumaLinks?: string[];
  eventbriteLinks?: string[];
  pageLinks?: EventLink[];
  lumaLink?: string | null;
  eventbriteLink?: string | null;
}

export function linksFromEvent(event: StoredLinks): EventLink[] {
  return [
    ...normalizeEventLinks(event.lumaLinks, event.lumaLink).map((url) => ({ source: "Luma", url })),
    ...normalizeEventLinks(event.eventbriteLinks, event.eventbriteLink).map((url) => ({ source: "Eventbrite", url })),
    ...(event.pageLinks ?? []),
  ];
}

export const fullUrl = (url: string) => {
  const text = url.trim();
  return !text || /^[a-z]+:\/\//i.test(text) ? text : `https://${text}`;
};

/** Same page, whatever the tracking code or the short Luma address. */
export const linkKey = (url: string) =>
  fullUrl(url)
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/^lu\.ma\//, "luma.com/")
    .replace(/[?#].*$/, "")
    .replace(/\/$/, "");

/** The source a web address belongs to, or "" when none of them fits. */
export function sourceOfUrl(url: string, sources: string[]): string {
  const host = linkKey(url).split("/")[0];
  if (!host.includes(".")) return "";
  const labels = host.split(".");
  return (
    ["Luma", "Eventbrite", ...sources].find((s) => labels.includes(s.toLowerCase().replace(/[^\p{L}\p{N}-]+/gu, ""))) ?? ""
  );
}

export function linksToEvent(links: EventLink[]) {
  const rows = links
    .map((l) => ({ source: l.source.trim(), url: fullUrl(l.url) }))
    .filter((l, i, all) => l.url && all.findIndex((o) => linkKey(o.url) === linkKey(l.url)) === i);
  const of = (name: string) => rows.filter((l) => l.source.toLowerCase() === name).map((l) => l.url);
  return {
    lumaLinks: of("luma"),
    eventbriteLinks: of("eventbrite"),
    pageLinks: rows
      .filter((l) => !["luma", "eventbrite"].includes(l.source.toLowerCase()))
      .map((l) => ({ ...l, source: l.source || linkKey(l.url).split("/")[0] })),
  };
}
