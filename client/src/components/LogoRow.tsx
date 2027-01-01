import { externalUrl } from "@/lib/utils";

export type LogoCompany = { id: string; name: string; logoUrl: string | null; website: string | null };

function LogoTile({ company, large }: { company: LogoCompany; large?: boolean }) {
  const href = externalUrl(company.website);
  const tile = `flex items-center justify-center rounded-xl bg-white ${
    large ? "h-28 w-[208px] max-w-[calc(50%-8px)] shrink-0 p-4 sm:max-w-none" : "h-20 w-40 shrink-0 p-3.5"
  }`;
  const content = company.logoUrl ? (
    <img src={company.logoUrl} alt={company.name} title={company.name} className="max-h-full max-w-full object-contain" />
  ) : (
    <span className="text-center font-semibold text-[#06111c]">{company.name}</span>
  );
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`${tile} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cyan)]`}
    >
      {content}
    </a>
  ) : (
    <div className={tile}>{content}</div>
  );
}

/** Up to 8 logos that stay still: one row on a very wide screen, else rows of four (or two on a phone). */
export function FeaturedLogos({ companies }: { companies: LogoCompany[] }) {
  return (
    <div className="mx-auto flex max-w-[880px] flex-wrap justify-center gap-4 min-[1840px]:relative min-[1840px]:left-1/2 min-[1840px]:w-[1776px] min-[1840px]:max-w-none min-[1840px]:-translate-x-1/2">
      {companies.map((c) => (
        <LogoTile key={c.id} company={c} large />
      ))}
    </div>
  );
}

/** One row that glides to the right and back. It stops under the pointer or keyboard focus. */
export function MovingLogos({ companies }: { companies: LogoCompany[] }) {
  return (
    <div className="logo-track">
      <div className="logo-track-row" style={{ animationDuration: `${Math.max(20, companies.length * 2.2)}s` }}>
        {companies.map((c) => (
          <LogoTile key={c.id} company={c} />
        ))}
      </div>
    </div>
  );
}
