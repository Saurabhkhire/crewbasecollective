import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight, Maximize, Pause, Play, RotateCcw, X } from "lucide-react";
import {
  formatMoney,
  priceRange,
  type PublicSponsorPackage,
  type SponsorTier,
} from "@/lib/sponsor-packages";
import { formatDate, formatTime } from "@/lib/utils";
import "./pitch-deck.css";

const CONTACT_EMAIL = "events@crewbasecollective.com";

type Slide =
  | { kind: "cover" }
  | { kind: "photos"; photos: string[] }
  | { kind: "levels" }
  | { kind: "tier"; tier: SponsorTier }
  | { kind: "close" };

const PHOTOS_PER_SLIDE = 6;

function buildSlides(pkg: PublicSponsorPackage): Slide[] {
  const photoSlides: Slide[] = [];
  for (let i = 0; i < pkg.photos.length; i += PHOTOS_PER_SLIDE) {
    photoSlides.push({ kind: "photos", photos: pkg.photos.slice(i, i + PHOTOS_PER_SLIDE) });
  }
  return [
    { kind: "cover" },
    ...photoSlides,
    ...(pkg.tiers.length > 1 ? [{ kind: "levels" } as const] : []),
    ...pkg.tiers.map((tier) => ({ kind: "tier", tier }) as const),
    { kind: "close" },
  ];
}

/** How long a slide stays up while playing: longer when there is more to read. */
function slideSeconds(slide: Slide): number {
  if (slide.kind === "tier") return 5 + slide.tier.benefits.length * 1.5;
  return slide.kind === "cover" ? 5 : 8;
}

const slideLabel = (slide: Slide) =>
  slide.kind === "cover"
    ? "Cover"
    : slide.kind === "photos"
      ? "Past events"
    : slide.kind === "levels"
      ? "All tiers"
      : slide.kind === "tier"
        ? slide.tier.name
        : "Get in touch";

/** Pulls a leading figure out of a benefit, so "100-150 participants" shows the number large. */
function BenefitTitle({ text }: { text: string }) {
  const match = /^(\$?\d[\d,.]*(?:\s?[-–]\s?\$?\d[\d,.]*)?[kKmM%+x]*)\s+(.+)$/.exec(text);
  if (!match) return <>{text}</>;
  return (
    <>
      <b>{match[1]}</b> {match[2]}
    </>
  );
}

function Split({ tier }: { tier: SponsorTier }) {
  const operations = tier.amount - tier.prizeAmount;
  const parts = [
    { key: "prizes", label: "Prizes", value: tier.prizeAmount },
    { key: "operations", label: "Operation costs", value: operations },
  ].filter((p) => p.value > 0);
  return (
    <div className="deck-split">
      <p>Where the money goes</p>
      <div className="deck-bar" aria-hidden>
        {parts.map((p) => (
          <span key={p.key} className={`is-${p.key}`} style={{ flexGrow: p.value }} />
        ))}
      </div>
      <dl>
        {parts.map((p) => (
          <div key={p.key} className={`is-${p.key}`}>
            <dt>{p.label}</dt>
            <dd>
              {formatMoney(p.value)} <small>{Math.round((p.value / tier.amount) * 100)}%</small>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Full-screen, playable version of a sponsor package. Used by the public page and the CMS preview. */
export function PitchDeck({ pkg, onExit }: { pkg: PublicSponsorPackage; onExit: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const touchX = useRef<number | null>(null);
  const slides = buildSlides(pkg);
  const last = slides.length - 1;
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [pickedId, setPickedId] = useState<string | null>(null);

  /** Manual navigation pauses, so the deck never moves on while someone is reading. */
  const goTo = useCallback(
    (next: number) => {
      setPlaying(false);
      setIndex(Math.max(0, Math.min(last, next)));
    },
    [last]
  );

  const togglePlay = useCallback(() => {
    if (!playing && index === last) setIndex(0);
    setPlaying(!playing);
  }, [playing, index, last]);

  // Load the pictures while the first slide is up, so their slide never opens empty.
  const { photos } = pkg;
  useEffect(() => {
    for (const url of photos) new Image().src = url;
  }, [photos]);

  useEffect(() => {
    root.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") goTo(index + 1);
      else if (e.key === "ArrowLeft" || e.key === "PageUp") goTo(index - 1);
      else if (e.key === "Home") goTo(0);
      else if (e.key === "End") goTo(last);
      else if (e.key === "Escape") onExit();
      else if (e.key === " " && !(e.target as HTMLElement).closest("button, a")) togglePlay();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo, index, last, onExit, togglePlay]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.();
  };

  const slide = slides[index];
  const { event } = pkg;
  const range = priceRange(pkg.tiers);
  const maxAmount = Math.max(...pkg.tiers.map((t) => t.amount), 1);
  const picked = pkg.tiers.find((t) => t.id === pickedId);
  const subject = `Sponsorship: ${picked ? `${picked.name}, ` : ""}${pkg.title}`;

  return (
    <div
      ref={root}
      className="deck"
      role="dialog"
      aria-modal="true"
      aria-label={`${pkg.title} sponsor deck`}
      tabIndex={-1}
      onTouchStart={(e) => {
        touchX.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const moved = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(moved) > 60) goTo(index + (moved < 0 ? 1 : -1));
      }}
    >
      {slide.kind === "cover" && pkg.coverImageUrl && (
        <img className="deck-backdrop" src={pkg.coverImageUrl} alt="" />
      )}
      <header className="deck-top">
        <nav className="deck-progress" aria-label="Slides">
          {slides.map((s, i) => (
            <button
              key={i}
              type="button"
              title={slideLabel(s)}
              aria-label={`Slide ${i + 1}: ${slideLabel(s)}`}
              aria-current={i === index ? "step" : undefined}
              onClick={() => goTo(i)}
            >
              <span
                className={i < index ? "is-done" : i === index ? "is-now" : ""}
                style={
                  i === index
                    ? {
                        animationDuration: `${slideSeconds(s)}s`,
                        animationPlayState: playing ? "running" : "paused",
                      }
                    : undefined
                }
                onAnimationEnd={() => {
                  if (index === last) setPlaying(false);
                  else setIndex(index + 1);
                }}
              />
            </button>
          ))}
        </nav>
        <div className="deck-meta">
          <span>{pkg.title}</span>
          <button type="button" className="deck-icon" onClick={onExit} aria-label="Close deck">
            <X size={20} />
          </button>
        </div>
      </header>

      <main key={index} className={`deck-slide is-${slide.kind}`} aria-live={playing ? "off" : "polite"}>
        {slide.kind === "cover" && (
          <div className="deck-cover">
            <img src="/logo-mark.png" alt="Crewbase Collective" />
            <h1>{pkg.title}</h1>
            {pkg.tagline && <p className="deck-lead">{pkg.tagline}</p>}
            {event && (
              <p className="deck-event">
                <strong>{event.name}</strong>
                <span>
                  {formatDate(event.eventDate)}
                  {event.endDate && event.endDate !== event.eventDate
                    ? ` – ${formatDate(event.endDate)}`
                    : ""}
                  {event.startTime ? `, ${formatTime(event.startTime)}` : ""}
                  {event.startTime && event.endTime ? ` – ${formatTime(event.endTime)}` : ""}
                </span>
                {event.location && <span>{event.location}</span>}
              </p>
            )}
            <button type="button" className="deck-cta" onClick={() => setPlaying(!playing)}>
              {playing ? <Pause size={20} /> : <Play size={20} />}
              {playing ? "Pause" : "Play the deck"}
            </button>
          </div>
        )}

        {slide.kind === "photos" && (
          <div className="deck-photos">
            <h2>From our past events</h2>
            <div className={`deck-grid is-${slide.photos.length}`}>
              {slide.photos.map((url, i) => (
                <img key={url} src={url} alt="" style={{ "--i": i } as CSSProperties} />
              ))}
            </div>
          </div>
        )}

        {slide.kind === "levels" && (
          <div className="deck-levels">
            <h2>{pkg.tiers.length} ways to sponsor</h2>
            {range && <p className="deck-lead">{range}. Pick a tier to see what it includes.</p>}
            <div className="deck-steps">
              {pkg.tiers.map((tier, i) => (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => goTo(index + 1 + i)}
                  style={
                    {
                      "--h": `${Math.round(30 + 70 * Math.sqrt(tier.amount / maxAmount))}%`,
                      "--i": i,
                    } as CSSProperties
                  }
                >
                  {tier.amount > 0 && <strong>{formatMoney(tier.amount)}</strong>}
                  <span>{tier.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {slide.kind === "tier" && (
          <div className={`deck-tier ${slide.tier.benefits.length > 6 ? "is-dense" : ""}`}>
            <section>
              <h2>{slide.tier.name}</h2>
              {slide.tier.amount > 0 && (
                <>
                  <p className="deck-amount">{formatMoney(slide.tier.amount)}</p>
                  <Split tier={slide.tier} />
                </>
              )}
            </section>
            {slide.tier.benefits.length > 0 && (
              <ul>
                {slide.tier.benefits.map((b, i) => (
                  <li key={b.id} style={{ "--i": i } as CSSProperties}>
                    <h3>
                      <BenefitTitle text={b.title} />
                    </h3>
                    {b.detail && <p>{b.detail}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {slide.kind === "close" && (
          <div className="deck-close">
            <h2>Sponsor {event ? event.name : "Crewbase Collective"}</h2>
            <p className="deck-lead">
              Pick the tier you like and email us. We'll reply with next steps.
            </p>
            <div className="deck-pick" role="group" aria-label="Tier">
              {pkg.tiers.map((tier) => (
                <button
                  key={tier.id}
                  type="button"
                  aria-pressed={tier.id === pickedId}
                  onClick={() => {
                    setPlaying(false);
                    setPickedId(tier.id === pickedId ? null : tier.id);
                  }}
                >
                  {tier.name}
                  {tier.amount > 0 && <span>{formatMoney(tier.amount)}</span>}
                </button>
              ))}
            </div>
            <a
              className="deck-cta"
              href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}`}
            >
              {picked ? `Email us about ${picked.name}` : "Email us"}
            </a>
            <p className="deck-address">{CONTACT_EMAIL}</p>
          </div>
        )}
      </main>

      <footer className="deck-controls">
        <button
          type="button"
          className="deck-icon"
          onClick={() => goTo(index - 1)}
          disabled={index === 0}
          aria-label="Previous slide"
        >
          <ChevronLeft size={22} />
        </button>
        <button
          type="button"
          className="deck-icon is-play"
          onClick={togglePlay}
          aria-label={playing ? "Pause" : index === last ? "Replay" : "Play"}
        >
          {playing ? <Pause size={22} /> : index === last ? <RotateCcw size={20} /> : <Play size={22} />}
        </button>
        <button
          type="button"
          className="deck-icon"
          onClick={() => goTo(index + 1)}
          disabled={index === last}
          aria-label="Next slide"
        >
          <ChevronRight size={22} />
        </button>
        <span>
          {index + 1} / {slides.length}
        </span>
        <button type="button" className="deck-icon" onClick={toggleFullscreen} aria-label="Full screen">
          <Maximize size={18} />
        </button>
      </footer>
    </div>
  );
}
