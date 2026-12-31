import { useContext, useDeferredValue, useRef } from "react";
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import { DeckBackdrop, LiveDeck } from "@/components/PitchDeck";
import {
  ContactFields,
  DeckImageField,
  IconButton,
  LinksField,
  LocalDeckContext,
  move,
  SectionsEditor,
  standardSections,
  uid,
  WhenFields,
  whenFromEvent,
  type DeckCompany,
  type DeckEvent,
  type Update,
} from "@/components/admin/DeckFields";
import { DECK_THEME_GROUPS, deckTheme, DEFAULT_BACKGROUND, isColor } from "@/lib/deck-theme";
import {
  formatMoney,
  splitParts,
  type DeckBackground,
  type DeckContact,
  type DeckLink,
  type DeckSection,
  type DeckWhen,
  type PublicSponsorPackage,
  type SponsorSubTier,
  type SponsorTier,
} from "@/lib/sponsor-packages";

interface FormBenefit {
  id: string;
  title: string;
  detail: string;
}

/** Text while it is being typed, so "12." and "0.5" can be entered. */
interface FormSplit {
  id: string;
  name: string;
  percent: string;
}

/** The form keeps the split as a percentage, so it survives while the amount is being retyped. */
interface FormSubTier {
  id: string;
  name: string;
  amount: number;
  prizePercent: number;
  customSplit: FormSplit[];
  benefits: FormBenefit[];
}

interface FormTier extends FormSubTier {
  kind: SponsorTier["kind"];
  subTiers: FormSubTier[];
}

/** Everything on a deck, as it is being edited. */
export interface DeckForm {
  title: string;
  tagline: string;
  coverImageUrl: string;
  links: DeckLink[];
  background: DeckBackground;
  when: DeckWhen | null;
  sections: DeckSection[];
  contact: DeckContact;
  tiers: FormTier[];
  customSponsorship: boolean;
}

const newBenefit = (title = ""): FormBenefit => ({ id: uid(), title, detail: "" });
const newSubTier = (): FormSubTier => ({
  id: uid(),
  name: "",
  amount: 0,
  prizePercent: 50,
  customSplit: [],
  benefits: [newBenefit()],
});
const newTier = (kind: FormTier["kind"] = "tier"): FormTier => ({ ...newSubTier(), kind, subTiers: [] });
const withNewIds = <T extends { id: string }>(rows: T[]): T[] => rows.map((row) => ({ ...row, id: uid() }));
const copySubTier = <T extends FormSubTier>(t: T): T => ({
  ...t,
  id: uid(),
  name: t.name && `${t.name} copy`,
  customSplit: withNewIds(t.customSplit),
  benefits: withNewIds(t.benefits),
});
export const emptyDeck = (emails: string[] = []): DeckForm => ({
  title: "",
  tagline: "",
  coverImageUrl: "",
  links: [],
  background: DEFAULT_BACKGROUND,
  when: null,
  sections: standardSections(),
  contact: { text: "", emails, linkedin: [] },
  tiers: [newTier()],
  customSponsorship: true,
});

const prizesOf = (t: FormSubTier) => Math.round((t.amount * t.prizePercent) / 100);
const toNumber = (value: string) => Math.max(0, Math.floor(Number(value) || 0));

function toFormSubTier(t: SponsorSubTier): FormSubTier {
  return {
    id: t.id,
    name: t.name,
    amount: t.amount,
    prizePercent: t.amount ? (t.prizeAmount / t.amount) * 100 : 50,
    customSplit: t.customSplit.map((part) => ({ ...part, percent: String(part.percent) })),
    benefits: t.benefits.map((b) => ({ ...b, detail: b.detail || "" })),
  };
}

export const toFormTiers = (tiers: SponsorTier[]): FormTier[] =>
  tiers.map((t) => ({ ...toFormSubTier(t), kind: t.kind, subTiers: t.subTiers.map(toFormSubTier) }));

function toSubTier(t: FormSubTier): SponsorSubTier {
  return {
    id: t.id,
    name: t.name.trim(),
    amount: t.amount,
    prizeAmount: prizesOf(t),
    customSplit: t.customSplit
      .filter((part) => part.name.trim() || Number(part.percent))
      .map((part) => ({ id: part.id, name: part.name.trim(), percent: Number(part.percent) || 0 })),
    benefits: t.benefits
      .filter((b) => b.title.trim() || b.detail.trim())
      .map((b) => ({ id: b.id, title: b.title.trim(), detail: b.detail.trim() || null })),
  };
}

const hasTierContent = (t: FormSubTier) =>
  Boolean(t.name.trim() || t.amount || t.benefits.some((b) => b.title.trim() || b.detail.trim()));

export function toTiers(form: DeckForm): SponsorTier[] {
  return form.tiers.map((t) => ({
    ...toSubTier(t),
    kind: t.kind,
    subTiers: t.subTiers.filter(hasTierContent).map(toSubTier),
  }));
}

function MoneyInput({
  value,
  onChange,
  max,
  disabled,
  label,
}: {
  /** For inputs without a visible label. */
  label?: string;
  value: number;
  onChange: (value: number) => void;
  max?: number;
  disabled?: boolean;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-zinc-500">
        $
      </span>
      <input
        type="number"
        min={0}
        step={1}
        inputMode="numeric"
        aria-label={label}
        className="input-field !pl-7 disabled:opacity-50"
        placeholder="0"
        value={value || ""}
        disabled={disabled}
        onChange={(e) => onChange(Math.min(toNumber(e.target.value), max ?? Infinity))}
      />
    </div>
  );
}

function BenefitBlocks({
  benefits,
  onChange,
}: {
  benefits: FormBenefit[];
  onChange: (benefits: FormBenefit[]) => void;
}) {
  // The block to put the cursor in once it appears.
  const focusId = useRef<string | null>(null);

  const insertAfter = (index: number, blocks: FormBenefit[]) => {
    focusId.current = blocks[blocks.length - 1].id;
    onChange([...benefits.slice(0, index + 1), ...blocks, ...benefits.slice(index + 1)]);
  };
  const patch = (id: string, change: Partial<FormBenefit>) =>
    onChange(benefits.map((b) => (b.id === id ? { ...b, ...change } : b)));

  /** Pasting a list makes one block per line. */
  const paste = (e: React.ClipboardEvent<HTMLInputElement>, index: number) => {
    const lines = e.clipboardData
      .getData("text")
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*(?:[-*•]\s+)?/, "").trim())
      .filter(Boolean);
    if (lines.length < 2) return;
    e.preventDefault();
    const blocks = lines.map((line) => newBenefit(line));
    if (benefits[index].title.trim()) {
      insertAfter(index, blocks);
    } else {
      focusId.current = blocks[blocks.length - 1].id;
      onChange([...benefits.slice(0, index), ...blocks, ...benefits.slice(index + 1)]);
    }
  };

  return (
    <div>
      <p className="label">Benefits</p>
      <div className="space-y-2">
        {benefits.map((b, i) => (
          <div
            key={b.id}
            className="flex items-start gap-1 rounded-lg border border-zinc-800 bg-zinc-950/50 p-3"
          >
            <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
              <input
                className="input-field"
                aria-label={`Benefit ${i + 1}`}
                placeholder={i === 0 ? "e.g. 100-150 participants" : "e.g. Mandatory usage"}
                value={b.title}
                autoFocus={focusId.current === b.id}
                onChange={(e) => patch(b.id, { title: e.target.value })}
                onPaste={(e) => paste(e, i)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  insertAfter(i, [newBenefit()]);
                }}
              />
              <input
                className="input-field"
                aria-label={`Benefit ${i + 1} details`}
                placeholder="Details (optional)"
                value={b.detail}
                onChange={(e) => patch(b.id, { detail: e.target.value })}
              />
            </div>
            <IconButton
              label="Move benefit up"
              disabled={i === 0}
              onClick={() => onChange(move(benefits, i, -1))}
            >
              <ArrowUp size={16} />
            </IconButton>
            <IconButton
              label="Move benefit down"
              disabled={i === benefits.length - 1}
              onClick={() => onChange(move(benefits, i, 1))}
            >
              <ArrowDown size={16} />
            </IconButton>
            <IconButton
              label="Remove benefit"
              danger
              onClick={() => onChange(benefits.filter((x) => x.id !== b.id))}
            >
              <Trash2 size={16} />
            </IconButton>
          </div>
        ))}
      </div>
      <button
        type="button"
        className="mt-2 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium text-brand-300 hover:bg-zinc-800"
        onClick={() => insertAfter(benefits.length - 1, [newBenefit()])}
      >
        <Plus size={16} /> Add benefit
      </button>
      <p className="mt-1 text-xs text-zinc-500">
        Press Enter for the next block, or paste a list to get one block per line.
      </p>
    </div>
  );
}

/** Any number of named parts, each with its own percentage. */
function CustomSplit({
  parts,
  amount,
  onChange,
}: {
  parts: FormSplit[];
  amount: number;
  onChange: (parts: FormSplit[]) => void;
}) {
  const patch = (id: string, change: Partial<FormSplit>) =>
    onChange(parts.map((part) => (part.id === id ? { ...part, ...change } : part)));
  const total = Number(parts.reduce((sum, part) => sum + (Number(part.percent) || 0), 0).toFixed(2));
  const left = Number((100 - total).toFixed(2));
  // The same tolerance as checkSplit() on the server.
  const complete = Math.abs(left) <= 0.11;
  const shares = parts.map((part) => (amount * (Number(part.percent) || 0)) / 100);
  // Once complete, rounded the way the deck does it.
  const amounts = complete
    ? splitParts(
        {
          id: "",
          name: "",
          amount,
          prizeAmount: 0,
          customSplit: parts.map((part) => ({ ...part, percent: Number(part.percent) || 0 })),
          benefits: [],
        },
        "tier"
      ).map((part) => part.amount)
    : shares.map(Math.round);
  return (
    <div className="space-y-2">
      {parts.map((part, i) => (
        <div key={part.id} className="flex items-center gap-2">
          <input
            className="input-field min-w-0 flex-1"
            aria-label={`Part ${i + 1} name`}
            placeholder="e.g. Marketing"
            value={part.name}
            onChange={(e) => patch(part.id, { name: e.target.value })}
          />
          <div className="relative w-24 shrink-0">
            <input
              type="number"
              min={0}
              max={100}
              step="any"
              inputMode="decimal"
              className="input-field !pr-7"
              aria-label={`Part ${i + 1} percent`}
              placeholder="0"
              value={part.percent}
              onChange={(e) => patch(part.id, { percent: e.target.value })}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-zinc-500">%</span>
          </div>
          {amount > 0 && (
            <span className="w-20 shrink-0 text-right text-sm tabular-nums text-zinc-400">
              {formatMoney(amounts[i])}
            </span>
          )}
          <IconButton
            label={`Remove part ${i + 1}`}
            danger
            disabled={parts.length === 1}
            onClick={() => onChange(parts.filter((x) => x.id !== part.id))}
          >
            <Trash2 size={16} />
          </IconButton>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium text-brand-300 hover:bg-zinc-800"
          onClick={() => onChange([...parts, { id: uid(), name: "", percent: left > 0 ? String(left) : "" }])}
        >
          <Plus size={16} /> Add part
        </button>
        <p className={`text-sm ${complete ? "text-zinc-400" : "text-amber-300"}`} role="status">
          {complete
            ? "Adds up to 100%"
            : `Adds up to ${total}%, ${left > 0 ? `${left}% left` : `${-left}% too much`}`}
        </p>
      </div>
    </div>
  );
}

/** How the amount is divided: prizes and operation costs, or the organiser's own parts. */
function Distribution({
  tier,
  kind,
  onChange,
}: {
  tier: FormSubTier;
  kind: FormTier["kind"];
  onChange: (change: Partial<FormSubTier>) => void;
}) {
  const prizes = prizesOf(tier);
  const percent = Math.round(tier.prizePercent);
  const custom = tier.customSplit.length > 0;
  const setPrizes = (value: number) => onChange({ prizePercent: (value / tier.amount) * 100 });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="label !mb-0">Distribution</p>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-200">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand-500"
            checked={custom}
            onChange={(e) =>
              onChange({
                customSplit: e.target.checked
                  ? [
                      { id: uid(), name: "Prizes", percent: String(percent) },
                      { id: uid(), name: "Operation costs", percent: String(100 - percent) },
                    ]
                  : [],
              })
            }
          />
          Custom distribution
        </label>
      </div>
      {custom ? (
        <CustomSplit
          parts={tier.customSplit}
          amount={tier.amount}
          onChange={(customSplit) => onChange({ customSplit })}
        />
      ) : kind === "addon" ? (
        <p className="text-sm text-zinc-400">Add-ons show no distribution unless you make a custom one.</p>
      ) : (
        <div>
          <div className="flex justify-between text-sm text-zinc-300">
            <span>Prizes {percent}%</span>
            <span>Operation costs {100 - percent}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            className="mt-2 w-full accent-brand-500"
            aria-label="Share that goes to prizes"
            aria-valuetext={`${percent}% prizes, ${100 - percent}% operation costs`}
            value={percent}
            onChange={(e) => onChange({ prizePercent: Number(e.target.value) })}
          />
          <div className="mt-2 grid grid-cols-2 gap-4">
            <label>
              <span className="label">Prizes</span>
              <MoneyInput value={prizes} max={tier.amount} disabled={!tier.amount} onChange={setPrizes} />
            </label>
            <label>
              <span className="label">Operation costs</span>
              <MoneyInput
                value={tier.amount - prizes}
                max={tier.amount}
                disabled={!tier.amount}
                onChange={(value) => setPrizes(tier.amount - value)}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}

/** Name, amount, distribution and benefits: the same fields for a tier, an add-on and a sub-tier. */
function TierFields({
  tier,
  kind,
  what,
  index,
  count,
  placeholder,
  typeField,
  onChange,
  onMove,
  onCopy,
  onRemove,
}: {
  tier: FormSubTier;
  kind: FormTier["kind"];
  /** "tier" or "sub-tier", for labels. */
  what: string;
  index: number;
  count: number;
  placeholder: string;
  typeField?: React.ReactNode;
  onChange: (change: Partial<FormSubTier>) => void;
  onMove: (by: number) => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  return (
    <>
      <div className="flex flex-wrap items-end gap-1">
        <div className={`grid min-w-0 flex-1 basis-64 gap-4 ${typeField ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
          {typeField}
          <label>
            <span className="label">Name</span>
            <input
              className="input-field"
              placeholder={placeholder}
              value={tier.name}
              onChange={(e) => onChange({ name: e.target.value })}
            />
          </label>
          <label>
            <span className="label">Amount</span>
            <MoneyInput value={tier.amount} onChange={(amount) => onChange({ amount })} />
          </label>
        </div>
        <div className="flex">
          <IconButton label={`Move ${what} up`} disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp size={18} />
          </IconButton>
          <IconButton label={`Move ${what} down`} disabled={index === count - 1} onClick={() => onMove(1)}>
            <ArrowDown size={18} />
          </IconButton>
          <IconButton label={`Copy ${what}`} onClick={onCopy}>
            <Copy size={18} />
          </IconButton>
          <IconButton label={`Remove ${what}`} danger onClick={onRemove}>
            <Trash2 size={18} />
          </IconButton>
        </div>
      </div>
      <Distribution tier={tier} kind={kind} onChange={onChange} />
      <BenefitBlocks benefits={tier.benefits} onChange={(benefits) => onChange({ benefits })} />
    </>
  );
}

function TierCard({
  tier,
  index,
  count,
  onChange,
  onMove,
  onCopy,
  onRemove,
}: {
  tier: FormTier;
  index: number;
  count: number;
  onChange: (change: Partial<FormTier>) => void;
  onMove: (by: number) => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  const { subTiers } = tier;
  const setSubTiers = (next: FormSubTier[]) => onChange({ subTiers: next });
  return (
    <section className="card space-y-5" aria-label={tier.name || `Tier ${index + 1}`}>
      <TierFields
        tier={tier}
        kind={tier.kind}
        what="tier"
        index={index}
        count={count}
        placeholder={tier.kind === "addon" ? "e.g. Lunch sponsor" : "e.g. Gold"}
        typeField={
          <label>
            <span className="label">Type</span>
            <select
              className="input-field"
              value={tier.kind}
              onChange={(e) => onChange({ kind: e.target.value as FormTier["kind"] })}
            >
              <option value="tier">Tier</option>
              <option value="addon">Add-on</option>
            </select>
          </label>
        }
        onChange={onChange}
        onMove={onMove}
        onCopy={onCopy}
        onRemove={onRemove}
      />

      <div className="space-y-4 border-t border-zinc-800 pt-4">
        <div>
          <h3 className="font-medium text-zinc-100">Sub-tiers (optional)</h3>
          <p className="mt-1 text-xs text-zinc-400">
            Other versions of {tier.name || "this tier"}, each at its own full price. Leave the amount of the tier
            itself empty if only the sub-tiers can be picked.
          </p>
        </div>
        {subTiers.map((sub, i) => (
          <section
            key={sub.id}
            className="space-y-5 rounded-lg border border-zinc-700 p-4"
            aria-label={sub.name || `Sub-tier ${i + 1}`}
          >
            <TierFields
              tier={sub}
              kind={tier.kind}
              what="sub-tier"
              index={i}
              count={subTiers.length}
              placeholder="e.g. With a workshop"
              onChange={(change) => setSubTiers(subTiers.map((s) => (s.id === sub.id ? { ...s, ...change } : s)))}
              onMove={(by) => setSubTiers(move(subTiers, i, by))}
              onCopy={() => setSubTiers([...subTiers.slice(0, i + 1), copySubTier(sub), ...subTiers.slice(i + 1)])}
              onRemove={() => {
                if (hasTierContent(sub) && !confirm(`Remove ${sub.name || "this sub-tier"}?`)) return;
                setSubTiers(subTiers.filter((s) => s.id !== sub.id));
              }}
            />
          </section>
        ))}
        <button
          type="button"
          className="btn-secondary"
          onClick={() =>
            setSubTiers([
              ...subTiers,
              // Starts with the tier's distribution.
              { ...newSubTier(), prizePercent: tier.prizePercent, customSplit: withNewIds(tier.customSplit) },
            ])
          }
        >
          <Plus className="mr-1 h-4 w-4" /> Add sub-tier
        </button>
      </div>
    </section>
  );
}

/** The first distribution that does not add up to 100%, in words, or null. */
export function splitProblem(tiers: SponsorTier[]): string | null {
  for (const t of tiers.flatMap((tier) => [tier, ...tier.subTiers])) {
    const total = t.customSplit.reduce((sum, part) => sum + part.percent, 0);
    if (t.customSplit.length && Math.abs(total - 100) > 0.11) {
      return `The distribution of ${t.name || "an unnamed tier"} adds up to ${Number(total.toFixed(2))}%. It has to be 100%.`;
    }
  }
  return null;
}

type DeckParts = Pick<
  PublicSponsorPackage,
  "title" | "tagline" | "coverImageUrl" | "links" | "background" | "when" | "sections" | "contact" | "tiers" | "customSponsorship"
>;

export const deckParts = (form: DeckForm): DeckParts => ({
  title: form.title.trim(),
  tagline: form.tagline.trim() || null,
  coverImageUrl: form.coverImageUrl || null,
  links: form.links.filter((l) => l.url.trim()),
  background: form.background,
  when: form.when,
  sections: form.sections,
  contact: form.contact,
  tiers: toTiers(form),
  customSponsorship: form.customSponsorship,
});

/** What the deck shows, with the same clean-up as publicDeckSections() on the server. */
export function previewDeck(
  deck: DeckParts,
  event: PublicSponsorPackage["event"] = null,
  companies: DeckCompany[] = []
): PublicSponsorPackage {
  return {
    ...deck,
    slug: "preview",
    title: deck.title || "Untitled deck",
    event,
    sections: deck.sections.map((s) => ({
      ...s,
      boxes: s.boxes.filter((b) => b.value.trim()),
      events: s.events
        .map((e) => ({ ...e, boxes: e.boxes.filter((b) => b.value.trim()) }))
        .filter((e) => e.boxes.length),
      links: s.links.filter((l) => l.url.trim()),
      logos: s.logos.flatMap((l) => {
        if (!l.companyId) return l.name || l.imageUrl ? [l] : [];
        const company = companies.find((c) => c.id === l.companyId);
        return company
          ? [{ id: l.id, name: company.name, website: company.website ?? "", imageUrl: company.logoUrl ?? "" }]
          : [];
      }),
    })),
    contact: { ...deck.contact, emails: deck.contact.emails.map((e) => e.trim()).filter(Boolean) },
    tiers: deck.tiers
      .filter((t) => t.name || t.amount || t.benefits.length || t.subTiers.length)
      .map((t) => ({ ...t, name: t.name || "Unnamed tier" })),
  };
}

/** The same for a deck of an event, which gives the date, venue and cover when those are not set. */
export function previewEventDeck(
  deck: DeckParts,
  event: (DeckEvent & { coverImageUrl: string | null }) | null,
  companies: DeckCompany[]
): PublicSponsorPackage {
  return previewDeck(
    {
      ...deck,
      when: deck.when ?? (event && whenFromEvent(event)),
      coverImageUrl: deck.coverImageUrl || event?.coverImageUrl || null,
    },
    event && { name: event.name, slug: event.isPublished ? event.slug : null },
    companies
  );
}

function BackgroundFields({
  background,
  preview,
  onChange,
}: {
  background: DeckBackground;
  /** The deck so far, shown with the chosen background. */
  preview: PublicSponsorPackage;
  onChange: Update<DeckBackground>;
}) {
  const local = useContext(LocalDeckContext);
  const setPreset = (preset: string) => onChange((prev) => ({ ...prev, preset }));
  const custom = isColor(background.preset);
  const swatch = (preset: string, children: React.ReactNode) => (
    <label
      key={preset}
      className="relative isolate flex h-12 cursor-pointer items-center gap-2 overflow-hidden rounded-lg border border-zinc-600 px-3 text-sm font-medium has-[:checked]:ring-2 has-[:checked]:ring-brand-400 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-white"
      style={{ color: deckTheme(preset).text }}
    >
      <span className="absolute inset-0 -z-10">
        <DeckBackdrop background={{ preset, imageUrl: "", fade: 0 }} />
      </span>
      {children}
    </label>
  );
  return (
    <section className="card mt-4 space-y-5" aria-label="Background">
      <div>
        <h2 className="font-semibold text-zinc-100">Background</h2>
        <p className="mt-1 text-sm text-zinc-400">Pick a style and your deck below changes right away.</p>
      </div>
      <div className="sticky top-2 z-10">
        <LiveDeck pkg={preview} standalone={local} />
      </div>
      {DECK_THEME_GROUPS.map((group) => (
        <fieldset key={group.label}>
          <legend className="label">{group.label}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {Object.entries(group.themes).map(([preset, theme]) =>
              swatch(
                preset,
                <>
                  <input
                    type="radio"
                    name="deck-background"
                    className="h-4 w-4 shrink-0 accent-brand-500"
                    checked={background.preset === preset}
                    onChange={() => setPreset(preset)}
                  />
                  <span className="min-w-0 leading-tight">{theme.label}</span>
                </>
              )
            )}
          </div>
        </fieldset>
      ))}
      <label className="flex w-fit cursor-pointer items-center gap-3 text-sm text-zinc-200">
        <input
          type="color"
          className={`h-10 w-16 cursor-pointer rounded-lg border bg-transparent p-1 ${
            custom ? "border-brand-400 ring-2 ring-brand-400" : "border-zinc-600"
          }`}
          value={custom ? background.preset : deckTheme(background.preset).base}
          onChange={(e) => setPreset(e.target.value)}
        />
        {custom ? `Your own color: ${background.preset}` : "Or pick any color"}
      </label>
      <DeckImageField
        label="Background picture (optional)"
        imageUrl={background.imageUrl || null}
        onImageUrl={(imageUrl) => onChange((prev) => ({ ...prev, imageUrl }))}
      />
      {background.imageUrl && (
        <label className="block">
          <span className="label">Picture strength: {100 - background.fade}%</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            className="w-full accent-brand-500"
            value={100 - background.fade}
            onChange={(e) => {
              const fade = 100 - Number(e.target.value);
              onChange((prev) => ({ ...prev, fade }));
            }}
          />
          <span className="mt-1 block text-xs text-zinc-400">
            Lower is easier to read. The style above tints the picture and sets the text color, so pick a light style for a
            light picture.
          </span>
        </label>
      )}
    </section>
  );
}

/** Every field of a deck. Used by the CMS and by /pitch-deck-create. */
export function DeckEditor<T extends DeckForm>({
  form,
  event = null,
  events = [],
  companies = [],
  besideTitle,
  belowTitle,
  onChange,
}: {
  form: T;
  /** The event this deck is for: gives the date, venue and cover when those are not set. */
  event?: (DeckEvent & { coverImageUrl: string | null }) | null;
  events?: DeckEvent[];
  companies?: DeckCompany[];
  besideTitle?: React.ReactNode;
  belowTitle?: React.ReactNode;
  onChange: Update<T>;
}) {
  const set = (change: Partial<DeckForm>) => onChange((prev) => ({ ...prev, ...change }));
  const setTiers = (tiers: FormTier[]) => set({ tiers });
  // Text and pictures may follow a moment later, so typing stays fast; the background never waits.
  const settled = useDeferredValue(form);
  const preview = {
    ...previewEventDeck(deckParts(settled), event, companies),
    background: form.background,
  };
  return (
    <>
      <section className="card mt-6 grid gap-4 sm:grid-cols-2">
        <label className={besideTitle ? "" : "sm:col-span-2"}>
          <span className="label">Title</span>
          <input
            className="input-field"
            placeholder="e.g. Sponsor our next hackathon"
            value={form.title}
            onChange={(e) => set({ title: e.target.value })}
          />
        </label>
        {besideTitle}
        <label className="sm:col-span-2">
          <span className="label">Subtitle (optional)</span>
          <input
            className="input-field"
            placeholder="Shown under the title"
            value={form.tagline}
            onChange={(e) => set({ tagline: e.target.value })}
          />
        </label>
        {belowTitle}
      </section>

      <WhenFields when={form.when} event={event} onChange={(when) => set({ when })} />

      <section className="card mt-4">
        <DeckImageField
          label="Cover picture"
          imageUrl={form.coverImageUrl || null}
          onImageUrl={(coverImageUrl) => set({ coverImageUrl })}
        />
        <p className="mt-1 text-xs text-zinc-400">
          Shown at the top of the deck.
          {event?.coverImageUrl && !form.coverImageUrl ? " Without one, the event cover is used." : ""}
        </p>
        <div className="mt-5">
          <LinksField label="Links under the deck title" links={form.links} onChange={(links) => set({ links })} />
        </div>
      </section>

      <BackgroundFields
        background={form.background}
        preview={preview}
        onChange={(change) => onChange((prev) => ({ ...prev, background: change(prev.background) }))}
      />

      <SectionsEditor
        sections={form.sections}
        events={events}
        companies={companies}
        onChange={(change) => onChange((prev) => ({ ...prev, sections: change(prev.sections) }))}
      />

      <h2 className="mt-8 text-lg font-semibold text-zinc-100">Tiers and add-ons</h2>
      <p className="mt-1 text-sm text-zinc-400">Sponsors pick one tier or sub-tier, plus any add-ons.</p>
      <label className="card mt-3 flex cursor-pointer items-start gap-3 !p-4">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 shrink-0 accent-brand-500"
          checked={form.customSponsorship}
          onChange={(e) => set({ customSponsorship: e.target.checked })}
        />
        <span>
          <span className="block text-sm font-medium text-zinc-100">Offer a custom sponsorship</span>
          <span className="mt-1 block text-sm text-zinc-400">
            Adds a "Custom sponsorship" option after your tiers, where sponsors can write their own budget or idea.
          </span>
        </span>
      </label>
      <div className="mt-3 space-y-4">
        {form.tiers.map((tier, i) => (
          <TierCard
            key={tier.id}
            tier={tier}
            index={i}
            count={form.tiers.length}
            onChange={(change) =>
              setTiers(form.tiers.map((t) => (t.id === tier.id ? { ...t, ...change } : t)))
            }
            onMove={(by) => setTiers(move(form.tiers, i, by))}
            onCopy={() =>
              setTiers([
                ...form.tiers.slice(0, i + 1),
                {
                  ...copySubTier(tier),
                  subTiers: tier.subTiers.map((x) => ({ ...copySubTier(x), name: x.name })),
                },
                ...form.tiers.slice(i + 1),
              ])
            }
            onRemove={() => {
              const filled = hasTierContent(tier) || tier.subTiers.length > 0;
              if (filled && !confirm(`Remove ${tier.name || "this tier"}?`)) return;
              setTiers(form.tiers.filter((t) => t.id !== tier.id));
            }}
          />
        ))}
      </div>
      <button
        type="button"
        className="btn-secondary mt-4"
        onClick={() => setTiers([...form.tiers, newTier()])}
      >
        <Plus className="mr-1 h-4 w-4" /> Add tier
      </button>
      <button
        type="button"
        className="btn-secondary ml-3 mt-4"
        onClick={() => setTiers([...form.tiers, newTier("addon")])}
      >
        <Plus className="mr-1 h-4 w-4" /> Add add-on
      </button>

      <ContactFields contact={form.contact} onChange={(contact) => set({ contact })} />
    </>
  );
}
