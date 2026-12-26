import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Play } from "lucide-react";
import { loadData } from "@/lib/api";
import { priceRange, type PublicSponsorPackage } from "@/lib/sponsor-packages";
import { formatDate } from "@/lib/utils";

export default function SponsorPackagesPage() {
  const [packages, setPackages] = useState<PublicSponsorPackage[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    loadData<{ packages: PublicSponsorPackage[] }>("/data/sponsor-packages.json")
      .then((data) => setPackages(data.packages))
      .catch(() => setError(true));
  }, []);

  return (
    <div className="mx-auto w-[90%] max-w-6xl pb-20 pt-[130px]">
      <h1 className="section-title">Sponsor packages</h1>
      <p className="section-subtitle">
        Open a deck to see each tier, what it includes and where the money goes.
      </p>

      {error ? (
        <p className="mt-12 text-[var(--muted)]">
          Could not load the packages. Please try again shortly.
        </p>
      ) : !packages ? (
        <div className="mt-12 flex justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-[var(--cyan)]" />
        </div>
      ) : !packages.length ? (
        <p className="mt-12 text-[var(--muted)]">
          No packages are open right now.{" "}
          <Link to="/get-involved" className="text-[var(--cyan)] hover:underline">
            Tell us what you have in mind
          </Link>
        </p>
      ) : (
        <div className="mt-12 grid gap-5 sm:grid-cols-2">
          {packages.map((p) => (
            <Link key={p.slug} to={`/packages/${p.slug}`} className="card flex flex-col items-start">
              <h2 className="text-2xl font-bold text-white">{p.title}</h2>
              {p.event && (
                <p className="mt-2 text-sm text-[var(--muted)]">
                  {p.event.name}, {formatDate(p.event.eventDate)}
                </p>
              )}
              {p.tagline && <p className="mt-3 text-[var(--muted)]">{p.tagline}</p>}
              <p className="mb-6 mt-4 text-white">
                {[`${p.tiers.length} ${p.tiers.length === 1 ? "tier" : "tiers"}`, priceRange(p.tiers)]
                  .filter(Boolean)
                  .join(", ")}
              </p>
              <span className="mt-auto inline-flex items-center gap-2 font-semibold text-[var(--cyan)]">
                <Play size={18} /> Play the deck
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
