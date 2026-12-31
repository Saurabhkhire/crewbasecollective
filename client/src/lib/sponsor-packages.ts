import { externalUrl, formatDate, formatDateShort, formatTime } from "@/lib/utils";

/**
 * Shapes in /data/sponsor-packages.json (built by buildSponsorPackagesPublic on the server).
 * The canonical types are in server/src/data/types.ts.
 */
export interface SponsorBenefit {
  id: string;
  title: string;
  detail: string | null;
}

export interface SponsorSubTier {
  id: string;
  name: string;
  amount: number;
  prizeAmount: number;
  /** Empty = prizes and operation costs. */
  customSplit: { id: string; name: string; percent: number }[];
  benefits: SponsorBenefit[];
}

export interface SponsorTier extends SponsorSubTier {
  kind: "tier" | "addon";
  subTiers: SponsorSubTier[];
}

export interface DeckWhen {
  dateMode: "none" | "date" | "month" | "between";
  date: string;
  endDate: string;
  month: string;
  weekday: string;
  dateTargeted: boolean;
  startTime: string;
  endTime: string;
  timeTargeted: boolean;
  venue: string;
  venueTargeted: boolean;
}

export type DeckSectionType =
  | "text"
  | "audience"
  | "turnout"
  | "recap"
  | "sponsors"
  | "partners"
  | "photos"
  | "links"
  | "tiers";

export interface DeckBox {
  id: string;
  label: string;
  value: string;
}

/** One past event in a "Past turnout" section. */
export interface DeckTurnout {
  id: string;
  title: string;
  url: string;
  boxes: DeckBox[];
}

export interface DeckLogo {
  id: string;
  /** Only in the CMS: the public file has the company's own name, website and logo instead. */
  companyId?: string | null;
  name: string;
  website: string;
  imageUrl: string;
}

export interface DeckLink {
  title: string;
  url: string;
}

export interface DeckSection {
  id: string;
  type: DeckSectionType;
  hidden: boolean;
  /** photos only: "top" = above the deck title, "end" = after the contact. */
  place: "flow" | "top" | "end";
  title: string;
  text: string;
  boxes: DeckBox[];
  events: DeckTurnout[];
  logos: DeckLogo[];
  links: DeckLink[];
  photos: string[];
  photoPosition: "top" | "above" | "between" | "below" | "left" | "right";
  photoLayout: "grid" | "strip" | "large";
}

export interface DeckBackground {
  /** A style from deck-theme.ts, or a color such as "#1a2b3c". */
  preset: string;
  imageUrl: string;
  /** How much of the picture the preset's color covers, in percent. */
  fade: number;
}

export interface DeckContact {
  text: string;
  emails: string[];
  linkedin: DeckLink[];
}

export interface PublicSponsorPackage {
  slug: string;
  title: string;
  tagline: string | null;
  /** The event slug is null when the event itself is not public. */
  event: { name: string; slug: string | null } | null;
  when: DeckWhen | null;
  coverImageUrl: string | null;
  /** Shown under the deck title. */
  links: DeckLink[];
  background: DeckBackground;
  sections: DeckSection[];
  contact: DeckContact;
  tiers: SponsorTier[];
  customSponsorship: boolean;
}

export function formatMoney(amount: number): string {
  return `$${amount.toLocaleString("en-US")}`;
}

/** Links to this site ("/events/...") stay as they are. */
export function deckHref(url: string): string | undefined {
  return url.startsWith("/") ? url : externalUrl(url) || undefined;
}

function dateText(w: DeckWhen): string {
  if (w.dateMode === "date") {
    if (!w.date) return "";
    return w.endDate && w.endDate !== w.date
      ? `${formatDate(w.date)} to ${formatDate(w.endDate)}`
      : formatDate(w.date);
  }
  if (w.dateMode === "month") {
    const [year, month] = w.month.split("-").map(Number);
    if (!year || !month) return w.weekday;
    const text = new Date(year, month - 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
    return w.weekday ? `A ${w.weekday} in ${text}` : text;
  }
  if (w.dateMode === "between") {
    const from = w.date && formatDateShort(w.date);
    const to = w.endDate && formatDateShort(w.endDate);
    const range = from && to ? `between ${from} and ${to}` : from ? `from ${from}` : to ? `by ${to}` : "";
    const text = [w.weekday && `A ${w.weekday}`, range].filter(Boolean).join(" ");
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  return "";
}

/** The parts of "when and where" that are filled in. */
export function whenItems(w: DeckWhen | null): { label: string; value: string; targeted: boolean }[] {
  if (!w) return [];
  const start = formatTime(w.startTime);
  const end = formatTime(w.endTime);
  return [
    { label: "Date", value: dateText(w), targeted: w.dateTargeted || w.dateMode === "between" },
    {
      label: "Time",
      value: start && end ? `${start} to ${end}` : start ? `From ${start}` : end ? `Until ${end}` : "",
      targeted: w.timeTargeted,
    },
    { label: "Venue", value: w.venue, targeted: w.venueTargeted },
  ].filter((item) => item.value);
}

export interface SplitPart {
  name: string;
  percent: number;
  amount: number;
}

/** How the amount is divided, in whole dollars that add up to it. Empty when there is nothing to show. */
export function splitParts(option: SponsorSubTier, kind: SponsorTier["kind"]): SplitPart[] {
  const { amount, prizeAmount, customSplit } = option;
  const total = customSplit.reduce((sum, part) => sum + part.percent, 0);
  if (total > 0) {
    let percentSoFar = 0;
    let amountSoFar = 0;
    return customSplit.map(({ name, percent }) => {
      percentSoFar += percent;
      const upTo = Math.round((amount * percentSoFar) / total);
      const part = { name, percent, amount: upTo - amountSoFar };
      amountSoFar = upTo;
      return part;
    });
  }
  if (kind === "addon" || !amount) return [];
  const percent = Math.round((prizeAmount / amount) * 100);
  return [
    { name: "Prizes", percent, amount: prizeAmount },
    { name: "Operation costs", percent: 100 - percent, amount: amount - prizeAmount },
  ];
}

/** Added to the options of a deck that has `customSponsorship` on. */
export const CUSTOM_TIER: SponsorTier = {
  id: "custom",
  name: "Custom sponsorship",
  amount: 0,
  prizeAmount: 0,
  customSplit: [],
  benefits: [],
  kind: "tier",
  subTiers: [],
};

/** A tier with sub-tiers and no amount of its own is only a heading for them. */
export const canPickTier = (tier: SponsorTier) => tier.amount > 0 || !tier.subTiers.length;

export interface SponsorPick {
  tier: SponsorTier;
  /** The tier itself or one of its sub-tiers. */
  choice: SponsorSubTier;
}

export const pickLabel = ({ tier, choice }: SponsorPick) =>
  choice.id === tier.id ? tier.name : `${tier.name} – ${choice.name}`;

export const picksTotal = (picks: SponsorPick[]) => picks.reduce((sum, p) => sum + p.choice.amount, 0);

export const SPONSORSHIP_EMAIL = "events@crewbasecollective.com";

/** Mail programs on Windows cut off or refuse longer links. */
const MAX_MAILTO = 1900;

export function sponsorshipMailto(
  title: string,
  {
    eventName,
    picks = [],
    emails = [],
    idea = "",
    greeting = "Hi Crewbase Collective,",
  }: { eventName?: string; picks?: SponsorPick[]; emails?: string[]; idea?: string; greeting?: string } = {}
): string {
  const about = eventName || title;
  const total = picksTotal(picks);
  const build = (withBenefits: boolean) => {
    const body = [
      greeting,
      "",
      `I'm interested in sponsoring ${about}.`,
      "",
      ...(picks.length
        ? [
            `Deck: ${title}`,
            "Selected options:",
            ...picks.flatMap((p) => [
              `- ${pickLabel(p)}${p.choice.amount > 0 ? ` (${formatMoney(p.choice.amount)})` : ""}`,
              ...(p.tier.id === CUSTOM_TIER.id && idea ? [`    ${idea}`] : []),
              ...(withBenefits
                ? (p.choice.benefits.length ? p.choice : p.tier).benefits.map((b) => `    - ${b.title}${b.detail ? `: ${b.detail}` : ""}`)
                : []),
            ]),
            ...(total > 0 && picks.length > 1 ? [`Total: ${formatMoney(total)}`] : []),
            "",
          ]
        : []),
      "Could you share the next steps?",
      "",
      "Thanks,",
    ].join("\r\n");
    const to = (emails.length ? emails : [SPONSORSHIP_EMAIL]).join(",");
    return `mailto:${to}?subject=${encodeURIComponent(`Sponsorship: ${about}`)}&body=${encodeURIComponent(body)}`;
  };
  const full = build(true);
  return full.length <= MAX_MAILTO ? full : build(false);
}
