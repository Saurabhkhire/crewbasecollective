import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { PitchDeck } from "@/components/PitchDeck";
import { loadData } from "@/lib/api";
import type { PublicSponsorPackage } from "@/lib/sponsor-packages";

export default function SponsorDeckPage() {
  const { slug } = useParams();
  const [result, setResult] = useState<{ slug?: string; pkg?: PublicSponsorPackage } | null>(null);

  useEffect(() => {
    let active = true;
    loadData<{ packages: PublicSponsorPackage[] }>("/data/sponsor-packages.json")
      .then(({ packages }) => {
        if (active) setResult({ slug, pkg: packages.find((p) => p.slug === slug) });
      })
      .catch(() => {
        if (active) setResult({ slug });
      });
    return () => { active = false; };
  }, [slug]);

  const pkg = result?.slug === slug ? result?.pkg : undefined;

  return (
    <div className="mx-auto w-[90%] max-w-5xl pb-20 pt-[130px] print:py-8">
      <div className="mb-6 flex flex-wrap gap-4 text-sm print:hidden">
        <Link to="/packages" className="text-[var(--cyan)] hover:underline">All sponsorship decks</Link>
        {pkg?.event?.slug && (
          <Link to={`/events/${encodeURIComponent(pkg.event.slug)}`} className="text-[var(--muted)] hover:text-white">
            Back to event
          </Link>
        )}
      </div>
      {pkg ? <PitchDeck key={pkg.slug} pkg={pkg} /> : !result || result.slug !== slug ? (
        <Loader2 aria-label="Loading deck" className="h-8 w-8 animate-spin text-[var(--cyan)]" />
      ) : (
        <h1 className="section-title">This deck isn't available</h1>
      )}
    </div>
  );
}
