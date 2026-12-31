import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import {
  canPickTier,
  CUSTOM_TIER,
  deckHref,
  formatMoney,
  pickLabel,
  picksTotal,
  SPONSORSHIP_EMAIL,
  sponsorshipMailto,
  splitParts,
  whenItems,
  type DeckBackground,
  type DeckBox,
  type DeckLink,
  type DeckSection,
  type PublicSponsorPackage,
  type SponsorPick,
  type SponsorSubTier,
  type SponsorTier,
} from "@/lib/sponsor-packages";
import { deckColors, deckTheme } from "@/lib/deck-theme";
import { cn } from "@/lib/utils";

/** Tier id → id of the picked choice (the tier itself or one of its sub-tiers). */
type Picks = Record<string, string>;

const linkClass = "text-[var(--deck-accent)] hover:underline";

/**
 * True while the deck is drawn for the PDF: no buttons or inputs, and always the wide layout, also
 * when the PDF is made on a phone. Blocks with `data-keep` are not cut by a page break if possible.
 */
const PdfContext = createContext(false);

/** The preset's color or gradient, with the chosen picture on top of it. */
export function DeckBackdrop({ background }: { background: DeckBackground }) {
  const theme = deckTheme(background.preset);
  return (
    <>
      <div className="absolute inset-0" style={{ background: theme.paint ?? theme.base }} />
      {background.imageUrl && (
        <>
          <img src={background.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0" style={{ background: theme.base, opacity: background.fade / 100 }} />
        </>
      )}
    </>
  );
}

interface DownloadButtonProps {
  className?: string;
  onError?: (message: string) => void;
  iconOnly?: boolean;
}

/** Makes a sponsorship deck PDF. The PDF code loads on the first click. */
export function DownloadDeckButton({
  pkg,
  standalone,
  ...props
}: DownloadButtonProps & { pkg: () => PublicSponsorPackage | null; standalone?: boolean }) {
  return (
    <DownloadPdfButton
      {...props}
      make={async () => {
        const deck = pkg();
        if (!deck) return;
        props.onError?.("");
        const { downloadDeckPdf } = await import("@/lib/deck-pdf");
        await downloadDeckPdf(deck, standalone);
      }}
    />
  );
}

/** Runs `make`, which saves a PDF on the visitor's device, and shows how it is going. */
export function DownloadPdfButton({
  make,
  className,
  onError,
  iconOnly,
}: DownloadButtonProps & { make: () => Promise<void> }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const label =
    state === "busy" ? "Making the PDF…" : state === "failed" && !onError ? "Download failed, try again" : "Download PDF";
  const download = async () => {
    setState("busy");
    try {
      await make();
      setState("idle");
    } catch (err) {
      console.error(err);
      setState("failed");
      onError?.("The PDF could not be made. Try again, or remove the picture you added last.");
    }
  };
  return (
    <button
      type="button"
      className={cn("inline-flex shrink-0 items-center gap-2", className)}
      disabled={state === "busy"}
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
      onClick={download}
    >
      {state === "busy" ? <Loader2 size={iconOnly ? 18 : 16} className="animate-spin" /> : <Download size={iconOnly ? 18 : 16} />}
      {!iconOnly && <span aria-live="polite">{label}</span>}
    </button>
  );
}

function DeckAnchor({ url, className, children }: { url: string; className?: string; children: React.ReactNode }) {
  const href = deckHref(url);
  if (!href) return <>{children}</>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  );
}

function DeckLinks({ links, className }: { links: DeckLink[]; className?: string }) {
  if (!links.length) return null;
  return (
    <ul className={cn("space-y-2", className)}>
      {links.map((link, i) => (
        <li key={i} className="break-words">
          <DeckAnchor url={link.url} className={linkClass}>
            {link.title || link.url}
          </DeckAnchor>
        </li>
      ))}
    </ul>
  );
}

function Photos({ section, beside }: { section: DeckSection; beside: boolean }) {
  const { photos, photoLayout } = section;
  const pdf = useContext(PdfContext);
  if (beside) {
    return (
      <div className={cn("grid content-start gap-3", photos.length > 1 && "grid-cols-2")}>
        {photos.map((url, i) => (
          <img
            key={url}
            src={url}
            alt=""
            className={cn(
              "aspect-[4/3] w-full rounded-lg object-cover",
              // An odd first photo takes the full width, so no gap is left.
              photos.length > 1 && photos.length % 2 === 1 && i === 0 && "col-span-2"
            )}
          />
        ))}
      </div>
    );
  }
  if (photoLayout === "strip" && !pdf) {
    return (
      <div
        className="flex snap-x gap-3 overflow-x-auto pb-2 print:flex-wrap"
        tabIndex={0}
        role="group"
        aria-label={`${section.title || "Photos"}, scroll sideways`}
      >
        {photos.map((url) => (
          <img key={url} src={url} alt="" className="h-52 w-auto max-w-[85%] shrink-0 snap-start rounded-lg object-cover sm:h-64" />
        ))}
      </div>
    );
  }
  // Paper can't be scrolled, so a strip becomes a grid there.
  const grid = photoLayout !== "large";
  return (
    <div className={cn("grid gap-3", grid && (pdf ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-3"))}>
      {photos.map((url) => (
        <img
          key={url}
          src={url}
          alt=""
          className={cn("w-full rounded-lg object-cover", grid ? "aspect-[4/3]" : "max-h-[34rem]")}
        />
      ))}
    </div>
  );
}

/** Price line, split and benefits; the same for a tier, an add-on and a sub-tier. */
function OptionDetails({ option, kind }: { option: SponsorSubTier; kind: SponsorTier["kind"] }) {
  const parts = splitParts(option, kind);
  return (
    <>
      {!!parts.length && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[var(--deck-muted)]">
          {parts.map((part, i) => (
            <li key={i} className="min-w-0 break-words">
              {part.name} {part.percent}%{option.amount > 0 && ` (${formatMoney(part.amount)})`}
            </li>
          ))}
        </ul>
      )}
      {!!option.benefits.length && (
        <ul className="mt-4 list-disc space-y-2 pl-5 text-sm">
          {option.benefits.map((benefit) => (
            <li key={benefit.id}>
              <span className="whitespace-pre-wrap font-medium">{benefit.title}</span>
              {benefit.detail && <p className="whitespace-pre-wrap text-[var(--deck-muted)]">{benefit.detail}</p>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function OptionTitle({
  option,
  kind,
  group,
  picked,
  onToggle,
  className,
}: {
  option: SponsorSubTier;
  kind: SponsorTier["kind"];
  /** Radio group name: only one tier can be picked on a deck. */
  group: string;
  picked: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const text = (
    <span className="min-w-0">
      {option.name}
      {option.amount > 0 && ` · ${formatMoney(option.amount)}`}
    </span>
  );
  if (useContext(PdfContext)) return <p className={cn("font-semibold", className)}>{text}</p>;
  return (
    <label className={cn("flex cursor-pointer items-start gap-3 font-semibold", className)}>
      <input
        type={kind === "tier" ? "radio" : "checkbox"}
        name={kind === "tier" ? group : undefined}
        className="mt-1 h-4 w-4 shrink-0 accent-[var(--deck-accent)]"
        checked={picked}
        // Not onChange: a picked radio button has to be clickable again to deselect it.
        onClick={onToggle}
        // Browsers ignore Space on a picked radio button.
        onKeyUp={(e) => {
          if (e.key !== " " || !picked || kind !== "tier") return;
          e.preventDefault();
          onToggle();
        }}
        onChange={() => {}}
      />
      {text}
    </label>
  );
}

function TierOption({
  tier,
  group,
  pickedId,
  onPick,
  children,
}: {
  tier: SponsorTier;
  group: string;
  pickedId?: string;
  onPick: (choiceId: string | null) => void;
  children?: React.ReactNode;
}) {
  const title = (option: SponsorSubTier, className?: string) => (
    <OptionTitle
      option={option}
      kind={tier.kind}
      group={group}
      picked={pickedId === option.id}
      onToggle={() => onPick(pickedId === option.id ? null : option.id)}
      className={className}
    />
  );
  return (
    <section
      data-keep
      className={cn(
        "min-w-0 break-words rounded-2xl border bg-[var(--deck-panel)] p-6 print:break-inside-avoid",
        pickedId ? "border-[var(--deck-accent)]" : "border-[var(--deck-border)]"
      )}
    >
      {canPickTier(tier) ? title(tier, "text-lg") : <h3 className="text-lg font-semibold">{tier.name}</h3>}
      <OptionDetails option={tier} kind={tier.kind} />
      {children}
      {!!tier.subTiers.length && (
        <div className="mt-5 space-y-3">
          {tier.subTiers.map((sub) => (
            <div
              key={sub.id}
              data-keep
              className={cn(
                "rounded-lg border p-4",
                sub.id === pickedId ? "border-[var(--deck-accent)]" : "border-[var(--deck-border)]"
              )}
            >
              {title(sub)}
              <OptionDetails option={sub} kind={tier.kind} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Tiers({
  tiers,
  picks,
  selected,
  mailto,
  idea,
  onPicks,
  onIdea,
}: {
  tiers: SponsorTier[];
  picks: Picks;
  selected: SponsorPick[];
  mailto: string | null;
  idea: string;
  onPicks: (picks: Picks) => void;
  onIdea: (idea: string) => void;
}) {
  const pdf = useContext(PdfContext);
  const radioGroup = useId();
  const total = picksTotal(selected);
  const unpriced = selected.some((p) => !p.choice.amount);
  const main = tiers.filter((t) => t.kind === "tier");
  const addons = tiers.filter((t) => t.kind === "addon");

  const pick = (tier: SponsorTier, choiceId: string | null) => {
    const next = { ...picks };
    // One tier at a time; add-ons go on top of it.
    for (const t of tier.kind === "tier" ? main : [tier]) delete next[t.id];
    if (choiceId) next[tier.id] = choiceId;
    onPicks(next);
  };
  const group = (list: SponsorTier[]) => (
    <div className={cn("grid items-start gap-4", pdf ? "grid-cols-2" : "md:grid-cols-2")}>
      {list.map((tier) => (
        <TierOption
          key={tier.id}
          tier={tier}
          group={radioGroup}
          pickedId={picks[tier.id]}
          onPick={(id) => pick(tier, id)}
        >
          {tier.id === CUSTOM_TIER.id && (
            <>
              <p className="mt-2 text-sm text-[var(--deck-muted)]">
                Have another budget or idea? {pdf ? "Tell" : "Select this and tell"} us what you'd like to sponsor.
              </p>
              {picks[tier.id] && (
                <label className="mt-4 block text-sm print:hidden">
                  Your budget or idea (optional)
                  <textarea
                    className="mt-1 block w-full rounded-lg border border-[var(--deck-border)] bg-transparent p-3"
                    rows={3}
                    maxLength={400}
                    value={idea}
                    onChange={(e) => onIdea(e.target.value)}
                  />
                </label>
              )}
            </>
          )}
        </TierOption>
      ))}
    </div>
  );
  return (
    <div className="space-y-5">
      {!!main.length && (
        <>
          {!pdf && (
            <p className="text-sm text-[var(--deck-muted)] print:hidden">
              {main.length > 1 || main[0].subTiers.length ? "Pick one option. " : ""}
              Click your choice again to deselect it.
            </p>
          )}
          {group(main)}
        </>
      )}
      {!!addons.length && (
        <>
          <div>
            <h3 className="text-lg font-semibold">Add-ons</h3>
            <p className="text-sm text-[var(--deck-muted)]">Add any of these to your choice.</p>
          </div>
          {group(addons)}
        </>
      )}
      {!!selected.length && (
        <div
          role="status"
          className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--deck-accent)] bg-[var(--deck-base)] p-4 print:static"
        >
          <div className="min-w-0 flex-1 basis-60 break-words">
            <p className="font-semibold">{selected.map(pickLabel).join(", ")}</p>
            {total > 0 && (
              <p className="text-sm text-[var(--deck-muted)]">
                {formatMoney(total)}
                {unpriced && " plus options without a listed price"}
              </p>
            )}
          </div>
          <div className="flex items-center gap-4 print:hidden">
            <button type="button" className="text-sm text-[var(--deck-muted)] hover:text-[var(--deck-text)]" onClick={() => onPicks({})}>
              Clear
            </button>
            {mailto && (
              <a className={cn("text-sm font-semibold", linkClass)} href={mailto}>
                Email us about this
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Boxes({ boxes }: { boxes: DeckBox[] }) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,10.5rem),1fr))] gap-3">
      {boxes.map((box) => (
        <div
          key={box.id}
          data-keep
          className="flex min-w-0 flex-col-reverse justify-end gap-1 rounded-xl border border-[var(--deck-border)] bg-[var(--deck-panel)] p-4 print:break-inside-avoid"
        >
          <dt className="text-sm text-[var(--deck-muted)]">{box.label}</dt>
          <dd
            className={cn("break-words font-bold text-[var(--deck-accent)]", box.value.length > 14 ? "text-lg" : "text-3xl")}
          >
            {box.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function hasContent(s: DeckSection, tiers: SponsorTier[]): boolean {
  if (s.type === "tiers") return tiers.length > 0;
  return Boolean(s.text || s.boxes.length || s.events.length || s.logos.length || s.links.length || s.photos.length);
}

function Section({ section: s, children }: { section: DeckSection; children?: React.ReactNode }) {
  const pdf = useContext(PdfContext);
  const position = s.photos.length ? s.photoPosition : null;
  const beside = position === "left" || position === "right";
  const photos = position && <Photos section={s} beside={beside} />;

  const body = (
    <div className="min-w-0 space-y-5">
      {s.text && <p className="whitespace-pre-wrap leading-relaxed text-[var(--deck-muted)]">{s.text}</p>}
      {position === "between" && photos}
      {!!s.boxes.length && <Boxes boxes={s.boxes} />}
      {s.events.map((event) => (
        <div key={event.id}>
          {event.title && (
            <h3 className="mb-3 break-words text-lg font-semibold print:break-after-avoid">
              <DeckAnchor
                url={event.url}
                className="underline decoration-[var(--deck-accent)] underline-offset-4 hover:text-[var(--deck-accent)]"
              >
                {event.title}
              </DeckAnchor>
            </h3>
          )}
          <Boxes boxes={event.boxes} />
        </div>
      ))}
      {!!s.logos.length && (
        <ul className={cn("grid gap-3", pdf ? "grid-cols-5" : "grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]")}>
          {s.logos.map((logo) => (
            <li key={logo.id} data-keep className="min-w-0 text-center text-sm print:break-inside-avoid">
              <DeckAnchor url={logo.website} className="block hover:text-[var(--deck-accent)]">
                {logo.imageUrl ? (
                  <>
                    <span className="mb-2 flex h-24 items-center justify-center rounded-lg bg-white p-3">
                      <img src={logo.imageUrl} alt="" className="max-h-full max-w-full object-contain" />
                    </span>
                    <span className="break-words">{logo.name}</span>
                  </>
                ) : (
                  <span className="flex h-24 items-center justify-center rounded-lg border border-[var(--deck-border)] p-3 font-semibold">
                    <span className="min-w-0 break-words">{logo.name}</span>
                  </span>
                )}
              </DeckAnchor>
            </li>
          ))}
        </ul>
      )}
      <DeckLinks links={s.links} />
      {children}
    </div>
  );

  return (
    <section id={pdf ? undefined : `deck-${s.id}`} className="scroll-mt-28">
      {position === "top" && <div className="mb-5">{photos}</div>}
      {s.title && (
        <h2 className="mb-4 break-words text-2xl font-bold">{s.title}</h2>
      )}
      <div className={beside ? cn("grid gap-6", pdf ? "grid-cols-2" : "md:grid-cols-2") : "space-y-5"}>
        {(position === "above" || position === "left") && photos}
        {body}
        {(position === "below" || position === "right") && photos}
      </div>
    </section>
  );
}

/** The deck itself, without a background. */
export function DeckContent({
  pkg,
  standalone,
  pdf = false,
}: {
  pkg: PublicSponsorPackage;
  /** Someone else's deck: nothing in it may point to Crewbase. */
  standalone?: boolean;
  pdf?: boolean;
}) {
  const [picks, setPicks] = useState<Picks>({});
  const [idea, setIdea] = useState("");
  const { event, contact } = pkg;
  const tiers = pkg.customSponsorship ? [...pkg.tiers, CUSTOM_TIER] : pkg.tiers;

  const sections = pkg.sections.filter((s) => !s.hidden && hasContent(s, tiers));
  const inFlow = sections.filter((s) => s.place === "flow");
  const selected = tiers.flatMap((tier) => {
    const choice = [tier, ...tier.subTiers].find((c) => c.id === picks[tier.id]);
    return choice ? [{ tier, choice }] : [];
  });
  const emails = contact.emails.length || standalone ? contact.emails : [SPONSORSHIP_EMAIL];
  const mailTo = (to: string[]) =>
    sponsorshipMailto(pkg.title, {
      eventName: event?.name,
      picks: selected,
      emails: to,
      idea: idea.trim(),
      greeting: standalone ? "Hi," : undefined,
    });
  const mailto = emails.length ? mailTo(emails) : null;
  const linkedin = contact.linkedin.filter((l) => l.url);
  const when = whenItems(pkg.when);
  const titled = inFlow.filter((s) => s.title);

  const show = (s: DeckSection) => (
    <Section key={s.id} section={s}>
      {s.type === "tiers" && (
        <Tiers
          tiers={tiers}
          picks={picks}
          selected={selected}
          mailto={mailto}
          idea={idea}
          onPicks={setPicks}
          onIdea={setIdea}
        />
      )}
    </Section>
  );

  return (
    <PdfContext.Provider value={pdf}>
      <article className="space-y-12">
        {sections.filter((s) => s.place === "top").map(show)}
        <header>
          <p className="mb-4 text-sm font-medium text-[var(--deck-accent)]">Sponsorship deck</p>
          <h1 className="break-words text-4xl font-bold tracking-tight">{pkg.title}</h1>
          {pkg.tagline && <p className="mt-3 text-lg text-[var(--deck-muted)]">{pkg.tagline}</p>}
          {event && event.name !== pkg.title && <p className="mt-4 font-semibold">{event.name}</p>}
          {!!when.length && (
            <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-4">
              {when.map((item) => (
                <div key={item.label} className="min-w-0">
                  <dt className="text-sm text-[var(--deck-muted)]">
                    {item.targeted ? `Target ${item.label.toLowerCase()}` : item.label}
                  </dt>
                  <dd className="break-words font-semibold">{item.value}</dd>
                </div>
              ))}
            </dl>
          )}
          <DeckLinks links={pkg.links} className="mt-5" />
          {pkg.coverImageUrl && (
            <img
              src={pkg.coverImageUrl}
              alt=""
              className="mt-6 max-h-[28rem] w-full rounded-xl bg-[var(--deck-panel)] object-contain"
            />
          )}
          {!pdf && titled.length > 2 && (
            <nav aria-label="Deck sections" className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm print:hidden">
              {titled.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={linkClass}
                  onClick={() => document.getElementById(`deck-${s.id}`)?.scrollIntoView({ behavior: "smooth" })}
                >
                  {s.title}
                </button>
              ))}
            </nav>
          )}
        </header>

        {inFlow.map(show)}

        {(contact.text || emails.length > 0 || linkedin.length > 0) && (
          <section className="border-t border-[var(--deck-border)] pt-6 print:break-inside-avoid" data-keep>
            <h2 className="text-2xl font-bold">Get in touch</h2>
            {contact.text && (
              <p className="mt-3 whitespace-pre-wrap leading-relaxed text-[var(--deck-muted)]">{contact.text}</p>
            )}
            {!pdf && mailto && (
              <a
                className="mt-4 inline-flex rounded-lg border border-[var(--deck-accent)] px-5 py-3 text-sm font-semibold print:hidden"
                href={mailto}
              >
                {selected.length ? "Email us about your selection" : "Email us"}
              </a>
            )}
            <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              {emails.map((email) => (
                <li key={email} className="break-all">
                  <a className={linkClass} href={mailTo([email])}>
                    {email}
                  </a>
                </li>
              ))}
              {linkedin.map((l, i) => (
                <li key={i}>
                  <DeckAnchor url={l.url} className={linkClass}>
                    {l.title ? `${l.title} on LinkedIn` : "LinkedIn"}
                  </DeckAnchor>
                </li>
              ))}
            </ul>
          </section>
        )}
        {sections.filter((s) => s.place === "end").map(show)}
      </article>
    </PdfContext.Provider>
  );
}

/** The backdrop stays in view while the deck scrolls over it, so a picture is never stretched. */
export function DeckPanel({
  background,
  className,
  children,
}: {
  background: DeckBackground;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn("relative isolate overflow-clip", className)}
      style={{ ...deckColors(background), backgroundColor: deckTheme(background.preset).base }}
    >
      <div className="absolute inset-0 -z-10" aria-hidden="true">
        <div className="sticky top-0 h-screen max-h-full">
          <DeckBackdrop background={background} />
        </div>
      </div>
      {children}
    </div>
  );
}

/** The deck in a small box that scrolls. Only to look at: nothing in it can be clicked or focused. */
export function LiveDeck({ pkg, standalone }: { pkg: PublicSponsorPackage; standalone?: boolean }) {
  return (
    <div
      className="h-80 overflow-y-auto rounded-lg border border-zinc-600 shadow-lg"
      role="region"
      aria-label="Live preview of the deck"
      tabIndex={0}
    >
      <DeckPanel background={pkg.background} className="min-h-full p-8 [zoom:0.6]">
        <div
          className="mx-auto max-w-4xl"
          ref={(el) => {
            if (el) el.inert = true;
          }}
        >
          <DeckContent pkg={pkg} standalone={standalone} pdf />
        </div>
      </DeckPanel>
    </div>
  );
}

export const downloadClass = "text-sm text-[var(--deck-muted)] hover:text-[var(--deck-text)] print:hidden";

export function PitchDeck({
  pkg,
  standalone,
  onExit,
}: {
  pkg: PublicSponsorPackage;
  standalone?: boolean;
  /** Shows the deck as a preview dialog. */
  onExit?: () => void;
}) {
  const { background } = pkg;
  const download = <DownloadDeckButton pkg={() => pkg} standalone={standalone} className={downloadClass} />;
  const content = <DeckContent pkg={pkg} standalone={standalone} />;

  if (!onExit) {
    const body = (
      <>
        <div className="mb-4 flex justify-end">{download}</div>
        {content}
      </>
    );
    // The default look is the website's own background.
    return background.preset === "crewbase" && !background.imageUrl ? (
      <div style={deckColors(background)}>{body}</div>
    ) : (
      <DeckPanel background={background} className="rounded-2xl p-5 sm:p-10">
        {body}
      </DeckPanel>
    );
  }

  return (
    <DeckDialog label={`${pkg.title} preview`} background={background} download={download} onExit={onExit}>
      {content}
    </DeckDialog>
  );
}

/** A deck in a window on top of the page. */
export function DeckDialog({
  label,
  background,
  download,
  onExit,
  children,
}: {
  label: string;
  background: DeckBackground;
  download: React.ReactNode;
  onExit: () => void;
  children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onClose={onExit}
      className="m-auto max-h-[90vh] w-[92%] max-w-5xl overflow-y-auto rounded-xl border border-white/20 p-0 backdrop:bg-black/75"
    >
      <DeckPanel background={background} className="p-5 sm:p-8">
        <div className="mb-5 flex items-center justify-end gap-6">
          {download}
          <button
            type="button"
            className="rounded-lg border border-[var(--deck-border)] px-4 py-2 text-sm font-semibold"
            onClick={() => dialog.current?.close()}
          >
            Close
          </button>
        </div>
        {children}
      </DeckPanel>
    </dialog>
  );
}
