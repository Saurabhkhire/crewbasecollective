/** Shapes in /data/sponsor-packages.json (built by buildSponsorPackagesPublic on the server). */
export interface SponsorBenefit {
  id: string;
  title: string;
  detail: string | null;
}

export interface SponsorTier {
  id: string;
  name: string;
  amount: number;
  prizeAmount: number;
  benefits: SponsorBenefit[];
}

export interface PackageEvent {
  name: string;
  /** null when the event itself is not public. */
  slug: string | null;
  eventDate: string;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
}

export interface PublicSponsorPackage {
  slug: string;
  title: string;
  tagline: string | null;
  event: PackageEvent | null;
  coverImageUrl: string | null;
  photos: string[];
  tiers: SponsorTier[];
}

export function formatMoney(amount: number): string {
  return `$${amount.toLocaleString("en-US")}`;
}

/** "$2,000 – $10,000", one amount, or "" when no tier has an amount. */
export function priceRange(tiers: Pick<SponsorTier, "amount">[]): string {
  const amounts = tiers.map((t) => t.amount).filter((a) => a > 0);
  if (!amounts.length) return "";
  const min = Math.min(...amounts);
  const max = Math.max(...amounts);
  return min === max ? formatMoney(min) : `${formatMoney(min)} – ${formatMoney(max)}`;
}
