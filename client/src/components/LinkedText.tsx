/** `[words](https://...)`, full addresses, `www.` ones, and short ones with a path such as `lu.ma/event`. */
const LINK_RE =
  /\[([^\]\n]+)\]\((https?:\/\/(?:[^\s()]|\([^\s()]*\))+)\)|((?:https?:\/\/|www\.)[^\s<>]*[^\s<>.,;:!?'")\]]|(?<![\w@./-])(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s<>]*[^\s<>.,;:!?'")\]])/gi;

/** Text as it was written, with web addresses made clickable. */
export function LinkedText({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let end = 0;
  for (const match of text.matchAll(LINK_RE)) {
    const [whole, words, target, address] = match;
    const url = target ?? address;
    parts.push(
      text.slice(end, match.index),
      <a
        key={match.index}
        href={/^https?:\/\//i.test(url) ? url : `https://${url}`}
        target="_blank"
        rel="noopener noreferrer"
        className="break-words text-[var(--cyan)] underline-offset-2 hover:underline"
      >
        {words ?? address}
      </a>
    );
    end = match.index + whole.length;
  }
  return (
    <>
      {parts}
      {text.slice(end)}
    </>
  );
}
