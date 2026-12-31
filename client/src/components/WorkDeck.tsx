import { DeckDialog, downloadClass, DownloadPdfButton } from "@/components/PitchDeck";
import { DEFAULT_BACKGROUND } from "@/lib/deck-theme";
import { SPONSORSHIP_EMAIL } from "@/lib/sponsor-packages";
import { cn } from "@/lib/utils";
import { WORK_GROUPS } from "@/lib/work-with-us";

const TITLE = "Work with Crewbase Collective";

function Points({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h4 className="text-sm font-semibold text-[var(--deck-accent)]">{title}</h4>
      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm leading-relaxed">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/** Every way to work with us, from the same text as the cards on Get Involved. */
function WorkDeckContent({ pdf = false }: { pdf?: boolean }) {
  return (
    <article className="space-y-12">
      <header>
        <h1 className="break-words text-4xl font-bold tracking-tight">{TITLE}</h1>
        <p className="mt-3 max-w-2xl text-lg leading-relaxed text-[var(--deck-muted)]">
          We run hackathons, pitch competitions, workshops and mixers for builders and founders in the Bay Area and
          beyond. Here is every way to be part of it.
        </p>
      </header>

      {WORK_GROUPS.map((group) => (
        <section key={group.id}>
          <h2 className="text-2xl font-bold">{group.title}</h2>
          <p className="mt-1.5 text-[var(--deck-muted)]">{group.blurb}</p>
          <div className="mt-6 space-y-4">
            {group.options.map((option) => (
              <section
                key={option.type}
                data-keep
                className="rounded-2xl border border-[var(--deck-border)] bg-[var(--deck-panel)] p-6"
              >
                <h3 className="text-lg font-semibold">{option.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-[var(--deck-muted)]">{option.bestFor}</p>
                <div className={cn("mt-4 grid gap-5", pdf ? "grid-cols-3" : "md:grid-cols-3")}>
                  <Points title="What you get" items={option.get} />
                  <Points title="What we provide" items={option.provide} />
                  <Points title="How you contribute" items={option.contribute} />
                </div>
              </section>
            ))}
          </div>
        </section>
      ))}

      <section data-keep className="border-t border-[var(--deck-border)] pt-6">
        <h2 className="text-2xl font-bold">Ready to start?</h2>
        <p className="mt-3 leading-relaxed text-[var(--deck-muted)]">
          Pick an option and fill in its short form. If you're not sure which one fits, email us.
        </p>
        <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-[var(--deck-accent)]">
          {/* The window is already on this page. */}
          {pdf && (
            <li>
              <a href="/get-involved">crewbasecollective.com/get-involved</a>
            </li>
          )}
          <li>
            <a className="hover:underline" href={`mailto:${SPONSORSHIP_EMAIL}`}>
              {SPONSORSHIP_EMAIL}
            </a>
          </li>
        </ul>
      </section>
    </article>
  );
}

/** The deck in a window, like the sponsor deck preview. */
export function WorkDeckDialog({ onExit }: { onExit: () => void }) {
  return (
    <DeckDialog
      label={TITLE}
      background={DEFAULT_BACKGROUND}
      download={<DownloadWorkDeckButton className={downloadClass} />}
      onExit={onExit}
    >
      <WorkDeckContent />
    </DeckDialog>
  );
}

export function DownloadWorkDeckButton({ className }: { className?: string }) {
  return (
    <DownloadPdfButton
      className={className}
      make={async () => {
        const { downloadPdf } = await import("@/lib/deck-pdf");
        await downloadPdf(TITLE, DEFAULT_BACKGROUND, <WorkDeckContent pdf />);
      }}
    />
  );
}
