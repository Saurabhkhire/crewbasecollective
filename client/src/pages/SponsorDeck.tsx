import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { PitchDeck } from "@/components/PitchDeck";
import { loadData } from "@/lib/api";
import type { PublicSponsorPackage } from "@/lib/sponsor-packages";

/** /packages/:slug — full-screen deck, so it sits outside the normal page layout. */
export default function SponsorDeckPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [pkg, setPkg] = useState<PublicSponsorPackage | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    loadData<{ packages: PublicSponsorPackage[] }>("/data/sponsor-packages.json")
      .then((data) => {
        const found = data.packages.find((p) => p.slug === slug);
        if (found) setPkg(found);
        else setMissing(true);
      })
      .catch(() => setMissing(true));
  }, [slug]);

  const exit = useCallback(() => navigate("/packages"), [navigate]);

  if (pkg) return <PitchDeck pkg={pkg} onExit={exit} />;
  return (
    <div className="grid min-h-screen place-items-center px-6 text-center">
      {missing ? (
        <div>
          <h1 className="section-title">This deck isn't available</h1>
          <Link to="/packages" className="mt-4 inline-block text-[var(--cyan)] hover:underline">
            See all sponsor packages
          </Link>
        </div>
      ) : (
        <Loader2 className="h-8 w-8 animate-spin text-[var(--cyan)]" />
      )}
    </div>
  );
}
