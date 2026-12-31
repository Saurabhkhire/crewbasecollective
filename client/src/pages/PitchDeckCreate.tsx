import { useCallback, useEffect, useState } from "react";
import { FileText } from "lucide-react";
import { DownloadDeckButton, PitchDeck } from "@/components/PitchDeck";
import { DeckEditor, deckParts, emptyDeck, previewDeck, splitProblem, toTiers } from "@/components/admin/DeckEditor";
import { LocalDeckContext } from "@/components/admin/DeckFields";
import type { PublicSponsorPackage } from "@/lib/sponsor-packages";

/**
 * Anyone with the address can make a deck here and download it. Nothing is uploaded or stored: the
 * deck only exists in this tab. No page links here on purpose.
 */
export default function PitchDeckCreatePage() {
  const [form, setForm] = useState(emptyDeck);
  const [touched, setTouched] = useState(false);
  const [preview, setPreview] = useState<PublicSponsorPackage | null>(null);
  const [error, setError] = useState("");
  const closePreview = useCallback(() => setPreview(null), []);

  useEffect(() => {
    const title = document.title;
    document.title = "Create a pitch deck";
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex";
    document.head.append(robots);
    return () => {
      document.title = title;
      robots.remove();
    };
  }, []);

  useEffect(() => {
    if (!touched) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [touched]);

  const deck = () => {
    const problem = splitProblem(toTiers(form));
    setError(problem ?? "");
    return problem ? null : previewDeck(deckParts(form));
  };

  return (
    <LocalDeckContext.Provider value>
      <main className="deck-editor mx-auto w-[92%] max-w-4xl pt-12">
        <h1 className="text-3xl font-bold">Create a pitch deck</h1>
        <p className="mt-2 text-zinc-400">
          Your deck stays in this browser tab. Nothing is uploaded or saved, so download the PDF before you close the
          page.
        </p>
        <DeckEditor
          form={form}
          onChange={(change) => {
            setTouched(true);
            setForm(change);
          }}
        />
        <div className="sticky bottom-0 z-10 mt-8 border-t border-zinc-800 bg-zinc-900 py-4">
          {error && (
            <p role="alert" className="mb-3 text-sm text-red-300">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <DownloadDeckButton className="btn-primary" standalone onError={setError} pkg={deck} />
            <button type="button" className="btn-secondary" onClick={() => setPreview(deck())}>
              <FileText className="mr-1 h-4 w-4" /> Preview deck
            </button>
          </div>
        </div>
        {preview && <PitchDeck pkg={preview} standalone onExit={closePreview} />}
      </main>
    </LocalDeckContext.Provider>
  );
}
