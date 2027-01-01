/** With at most one level of brackets, as LinkedText reads it. */
const ADDRESS = /^https?:\/\/(?:[^\s()]|\([^\s()]*\))+$/;

/**
 * Keeps links when text is pasted from a web page, Luma or a document: "Apply here" becomes
 * "[Apply here](https://...)". Pasting an address over selected words links those words.
 * Returns the new text of the field, or null to let the browser paste as usual.
 */
export function pasteWithLinks(e: React.ClipboardEvent<HTMLTextAreaElement>): string | null {
  const { value, selectionStart, selectionEnd } = e.currentTarget;
  const plain = e.clipboardData.getData("text/plain");
  const selected = value.slice(selectionStart, selectionEnd);
  let pasted = plain;

  if (selected.trim() && !/[[\]\n]/.test(selected) && ADDRESS.test(plain.trim())) {
    pasted = `[${selected}](${plain.trim()})`;
  } else {
    const html = e.clipboardData.getData("text/html");
    if (!html) return null;
    let from = 0;
    for (const a of new DOMParser().parseFromString(html, "text/html").querySelectorAll("a[href]")) {
      const href = a.getAttribute("href")!;
      const words = (a.textContent ?? "").replace(/\s+/g, " ").trim();
      if (!ADDRESS.test(href) || !words || /[[\]]/.test(words)) continue;
      const at = pasted.indexOf(words, from);
      if (at < 0) continue;
      // Words that are an address already turn into a link by themselves.
      const link = /^(https?:\/\/|www\.)\S+$/i.test(words) ? words : `[${words}](${href})`;
      pasted = pasted.slice(0, at) + link + pasted.slice(at + words.length);
      from = at + link.length;
    }
    if (pasted === plain) return null;
  }

  e.preventDefault();
  return value.slice(0, selectionStart) + pasted + value.slice(selectionEnd);
}
