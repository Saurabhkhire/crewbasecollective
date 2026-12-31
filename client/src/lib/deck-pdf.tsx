import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { jsPDF } from "jspdf";
import { domToCanvas } from "modern-screenshot";
import { DeckBackdrop, DeckContent } from "@/components/PitchDeck";
import { deckColors } from "@/lib/deck-theme";
import type { DeckBackground, PublicSponsorPackage } from "@/lib/sponsor-packages";

/** Links in the PDF to pages of this site must work outside of it, also when made in the local CMS. */
const SITE_URL = "https://crewbasecollective.com";

/** A4 in points, and the size of a page while it is laid out on screen. */
const PDF_WIDTH = 595.28;
const PDF_HEIGHT = 841.89;
const PAGE_WIDTH = 900;
const PAGE_HEIGHT = Math.floor((PAGE_WIDTH * PDF_HEIGHT) / PDF_WIDTH);
const MARGIN = 48;
const ROOM = PAGE_HEIGHT - 2 * MARGIN;
const POINTS = PDF_WIDTH / PAGE_WIDTH;

interface Span {
  top: number;
  bottom: number;
}

interface Word extends Span {
  text: string;
  left: number;
  width: number;
}

/** Every word with its place on the page, for page breaks and for the selectable text layer. */
function findWords(root: HTMLElement, origin: DOMRect): Word[] {
  const words: Word[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    const node = walker.currentNode;
    for (const match of (node.textContent ?? "").matchAll(/\S+/g)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const box = range.getBoundingClientRect();
      if (!box.width) continue;
      words.push({
        text: match[0],
        left: box.left - origin.left,
        width: box.width,
        top: box.top - origin.top,
        bottom: box.bottom - origin.top,
      });
    }
  }
  return words;
}

/** Where each page starts: no line, picture or (if it fits on a page) block is cut in two. */
function pageStarts(height: number, fine: Span[], blocks: Span[]): number[] {
  const cutAt = (start: number, spans: Span[]) => {
    let y = start + ROOM;
    for (let moved = true; moved; ) {
      moved = false;
      for (const span of spans) {
        if (span.top < y - 1 && span.bottom > y + 1) {
          y = span.top;
          moved = true;
        }
      }
    }
    return y;
  };
  const starts = [0];
  for (;;) {
    const start = starts[starts.length - 1];
    if (height - start <= ROOM) return starts;
    let next = cutAt(start, [...fine, ...blocks]);
    // A block that would leave most of a page empty may be split between its lines.
    if (next < start + ROOM * 0.35) next = cutAt(start, fine);
    if (next < start + ROOM * 0.35) next = start + ROOM;
    starts.push(next);
  }
}

async function loadPictures(root: HTMLElement) {
  await Promise.all(
    [...root.querySelectorAll("img")].map(async (img) => {
      img.loading = "eager";
      // A picture that can't be opened is left out instead of failing the whole PDF.
      await img.decode().catch(() => img.naturalWidth || img.remove());
    })
  );
}

export function downloadDeckPdf(pkg: PublicSponsorPackage, standalone?: boolean) {
  return downloadPdf(pkg.title, pkg.background, <DeckContent pkg={pkg} standalone={standalone} pdf />);
}

/** `children` is drawn outside of the app, so it can't use the router or other page context. */
export async function downloadPdf(title: string, background: DeckBackground, children: React.ReactNode) {
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.inert = true;
  host.style.cssText = "position:absolute;left:-10000px;top:0;pointer-events:none";
  document.body.append(host);
  const root = createRoot(host);
  try {
    flushSync(() =>
      root.render(
        <div
          style={{ ...deckColors(background), position: "relative", overflow: "hidden", width: PAGE_WIDTH, height: PAGE_HEIGHT }}
        >
          <DeckBackdrop background={background} />
          <div style={{ position: "absolute", left: 0, top: MARGIN, width: PAGE_WIDTH, overflow: "hidden" }}>
            <div style={{ padding: `0 ${MARGIN}px` }}>{children}</div>
          </div>
        </div>
      )
    );
    const page = host.firstElementChild as HTMLElement;
    const view = page.lastElementChild as HTMLElement;
    const content = view.firstElementChild as HTMLElement;
    await Promise.all([loadPictures(page), document.fonts.ready]);

    const origin = content.getBoundingClientRect();
    const span = (el: Element, extra = 0): Span => {
      const box = el.getBoundingClientRect();
      return { top: box.top - origin.top, bottom: box.bottom - origin.top + extra };
    };
    const words = findWords(content, origin);
    const starts = pageStarts(
      origin.height,
      [...words, ...[...content.querySelectorAll("img")].map((el) => span(el))],
      [
        ...[...content.querySelectorAll("[data-keep]")].map((el) => span(el)),
        // A heading stays with what comes after it.
        ...[...content.querySelectorAll("h2, h3")].map((el) => span(el, 70)),
      ]
    );
    const links = [...content.querySelectorAll("a")].flatMap((a) =>
      [...a.getClientRects()].map((box) => ({
        url: new URL(a.getAttribute("href") ?? "", SITE_URL).href,
        left: box.left - origin.left,
        width: box.width,
        top: box.top - origin.top,
        bottom: box.bottom - origin.top,
      }))
    );

    const pdf = new jsPDF({ unit: "pt", format: "a4", compress: true });
    pdf.setProperties({ title });
    for (const [i, start] of starts.entries()) {
      const end = starts[i + 1] ?? origin.height;
      view.style.height = `${end - start}px`;
      content.style.marginTop = `${-start}px`;
      const canvas = await domToCanvas(page, { width: PAGE_WIDTH, height: PAGE_HEIGHT, scale: 2 });
      if (i) pdf.addPage("a4");
      const onPage = (s: Span) => s.top >= start - 1 && s.top < end - 1;
      const y = (value: number) => (value - start + MARGIN) * POINTS;
      // Under the picture of the page, so the text can be searched and copied.
      for (const word of words.filter(onPage)) {
        // The built-in PDF font only has Western letters.
        if (/[^\u0020-\u00ff]/.test(word.text)) continue;
        pdf.setFontSize((word.bottom - word.top) * 0.78 * POINTS);
        pdf.text(`${word.text} `, word.left * POINTS, y(word.top + (word.bottom - word.top) * 0.78));
      }
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, PDF_WIDTH, PDF_HEIGHT);
      canvas.width = 0;
      for (const link of links.filter(onPage)) {
        pdf.link(link.left * POINTS, y(link.top), link.width * POINTS, (link.bottom - link.top) * POINTS, { url: link.url });
      }
    }
    const name = title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 80);
    pdf.save(`${name || "pitch-deck"}.pdf`);
  } finally {
    root.unmount();
    host.remove();
  }
}
