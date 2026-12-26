/** What an import produces before anything is saved. The CMS shows it for review. */
export const COMPANY_SECTIONS = ["sponsors", "hosts", "partners"] as const;
export const PEOPLE_SECTIONS = ["judges", "speakers", "hostedBy", "volunteers"] as const;
export type CompanySection = (typeof COMPANY_SECTIONS)[number];
export type PeopleSection = (typeof PEOPLE_SECTIONS)[number];
export type EntrySection = CompanySection | PeopleSection;

/** A company or a person; `section` says which list on the event it goes to. */
export interface DraftEntry {
  section: EntrySection;
  name: string;
  /** People. The title only helps to recognise a person in text; it is never saved. */
  title: string;
  /** Kept only when it is a saved sponsor or partner organization */
  company: string;
  topic: string;
  /** Companies */
  website: string;
  description: string;
  partnerType: string;
  /** Both */
  linkedin: string;
  email: string;
}

export interface DraftSlot {
  day: string;
  startTime: string;
  endTime: string;
  topic: string;
  speakers: string[];
}

export interface DraftBasics {
  name: string;
  type: string;
  description: string;
  theme: string;
  eventDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  location: string;
  lumaLink: string;
  eventbriteLink: string;
  groupLink: string;
  rules: string;
  submission: string;
  judging: string;
}

export interface ImportDraft {
  basics: Partial<DraftBasics>;
  entries: DraftEntry[];
  schedule: DraftSlot[];
  tracks: { name: string; description: string }[];
  prizes: { placement: string; prizeName: string; amount: string; company: string }[];
  links: { label: string; url: string }[];
}

/** Names already in the CMS: they settle whether "Hosted by X" is a company or a person. */
export interface KnownNames {
  companies: Set<string>;
  people: Set<string>;
}

export const emptyDraft = (): ImportDraft => ({
  basics: {},
  entries: [],
  schedule: [],
  tracks: [],
  prizes: [],
  links: [],
});

export const newEntry = (
  section: EntrySection,
  name: string,
  rest: Partial<DraftEntry> = {}
): DraftEntry => ({
  section,
  name,
  title: "",
  company: "",
  topic: "",
  website: "",
  description: "",
  partnerType: "",
  linkedin: "",
  email: "",
  ...rest,
});

export const isPeopleSection = (s: EntrySection): s is PeopleSection =>
  (PEOPLE_SECTIONS as readonly string[]).includes(s);

/** Comparison key: "You.com" and "you com" are the same company. */
export const nameKey = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
