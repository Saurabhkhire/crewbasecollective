import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { PitchDeck } from "@/components/PitchDeck";
import { loadData } from "@/lib/api";
import { SPONSORSHIP_EMAIL, sponsorshipMailto, whenItems, type PublicSponsorPackage } from "@/lib/sponsor-packages";

/** "Universal Hackathon · Target date: March 2027" */
function deckSummary(pkg: PublicSponsorPackage): string {
  const date = whenItems(pkg.when).find((item) => item.label === "Date");
  return [pkg.event?.name, date && (date.targeted ? `Target date: ${date.value}` : date.value)]
    .filter(Boolean)
    .join(" · ");
}

export default function SponsorPackagesPage() {
  const [packages, setPackages] = useState<PublicSponsorPackage[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    loadData<{ packages: PublicSponsorPackage[] }>("/data/sponsor-packages.json")
      .then((data) => setPackages(data.packages))
      .catch(() => setError(true));
  }, []);

  const generalDecks = packages?.filter((pkg) => !pkg.event) ?? [];
  const [generalDeck, ...otherGeneralDecks] = generalDecks;
  const eventDecks = packages?.filter((pkg) => pkg.event) ?? [];

  return (
    <div className="mx-auto w-[90%] max-w-5xl space-y-10 pb-20 pt-[130px]">
      <Link to="/get-involved" className="inline-block text-sm text-[var(--cyan)] hover:underline">
        Back to Get Involved
      </Link>
      {generalDeck ? (
        <PitchDeck key={generalDeck.slug} pkg={generalDeck} />
      ) : (
        <article className="space-y-5">
          <p className="eyebrow">Sponsorship deck</p>
          <h1 className="section-title">Sponsor Crewbase Collective</h1>
          <p className="max-w-2xl text-[var(--muted)]">
            Help bring Bay Area builders and founders together at hackathons, pitch competitions,
            workshops, and meetups.
          </p>
          <p className="max-w-2xl text-[var(--muted)]">
            We can talk through ways to support prizes or event operations, or find a fit for a specific event.
          </p>
          <a className="btn-secondary inline-flex" href={sponsorshipMailto("Crewbase Collective")}>
            Email us about sponsorship
          </a>
          <p className="text-sm text-[var(--muted)]">{SPONSORSHIP_EMAIL}</p>
        </article>
      )}

      {!!otherGeneralDecks.length && (
        <section className="border-t border-[var(--border)] pt-6">
          <h2 className="text-xl font-bold text-white">Other general decks</h2>
          <ul className="mt-4 space-y-2">
            {otherGeneralDecks.map((pkg) => (
              <li key={pkg.slug}>
                <Link to={`/packages/${encodeURIComponent(pkg.slug)}`} className="text-[var(--cyan)] hover:underline">
                  {pkg.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="border-t border-[var(--border)] pt-6">
        <h2 className="text-xl font-bold text-white">Event sponsorship decks</h2>
        {error ? (
          <p className="mt-3 text-sm text-[var(--muted)]">Event decks couldn't load. Please try again shortly.</p>
        ) : !packages ? (
          <Loader2 aria-label="Loading event decks" className="mt-4 h-6 w-6 animate-spin text-[var(--cyan)]" />
        ) : !eventDecks.length ? (
          <p className="mt-3 text-sm text-[var(--muted)]">No event decks are published right now.</p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {eventDecks.map((pkg) => (
              <li key={pkg.slug}>
                <Link to={`/packages/${encodeURIComponent(pkg.slug)}`} className="card block h-full hover:border-[var(--cyan)]">
                  <span className="font-semibold text-white">{pkg.title}</span>
                  <span className="mt-1 block text-sm text-[var(--muted)]">{deckSummary(pkg)}</span>
                  <span className="mt-3 block text-sm text-[var(--cyan)]">Read sponsor deck</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
