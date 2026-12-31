import type { DeckBackground } from "@/lib/sponsor-packages";

export interface DeckTheme {
  label: string;
  /** Solid color: also what fades a background picture. */
  base: string;
  /** CSS background painted instead of `base`: a gradient or a pattern. */
  paint?: string;
  light: boolean;
  text: string;
  muted: string;
  accent: string;
  panel: string;
  border: string;
}

const dark = (label: string, base: string, accent: string, paint?: string): DeckTheme => ({
  label,
  base,
  paint,
  light: false,
  text: "#ffffff",
  muted: "rgba(255, 255, 255, 0.76)",
  accent,
  // Darker than any background here, so text on it is always easier to read.
  panel: "rgba(0, 0, 0, 0.3)",
  border: "rgba(255, 255, 255, 0.2)",
});

const light = (label: string, base: string, accent: string, paint?: string): DeckTheme => ({
  label,
  base,
  paint,
  light: true,
  text: "#16191d",
  muted: "rgba(22, 25, 29, 0.74)",
  accent,
  panel: "rgba(255, 255, 255, 0.72)",
  border: "rgba(22, 25, 29, 0.17)",
});

const dots = (color: string, base: string) =>
  `radial-gradient(circle, ${color} 1.5px, transparent 2px) 0 0 / 24px 24px, ${base}`;
const grid = (color: string, base: string) =>
  `linear-gradient(${color} 1px, transparent 1px) 0 0 / 32px 32px, linear-gradient(90deg, ${color} 1px, transparent 1px) 0 0 / 32px 32px, ${base}`;
const stripes = (color: string, base: string) =>
  `repeating-linear-gradient(135deg, ${color} 0 2px, transparent 2px 22px), ${base}`;

/** Grouped as in the editor. Keys are saved with a deck: never rename one. */
export const DECK_THEME_GROUPS: { label: string; themes: Record<string, DeckTheme> }[] = [
  {
    label: "Plain dark",
    themes: {
      crewbase: {
        ...dark("Crewbase dark", "#081321", "#09f7df"),
        muted: "#9aabba",
        panel: "rgba(8, 24, 39, 0.85)",
        border: "rgba(81, 227, 255, 0.2)",
      },
      dark: dark("Charcoal", "#131416", "#8fc7ff"),
      black: dark("Black", "#000000", "#ffffff"),
      navy: dark("Navy", "#0c1f4a", "#9cc2ff"),
      forest: dark("Forest", "#0d2f24", "#8ce0b0"),
      wine: dark("Wine", "#3d0f1f", "#ffb3c4"),
      plum: dark("Plum", "#2a1746", "#d3b5ff"),
      cocoa: dark("Cocoa", "#2e1f17", "#f2c290"),
    },
  },
  {
    label: "Plain light",
    themes: {
      light: { ...light("White", "#ffffff", "#0a5cad"), panel: "rgba(243, 245, 247, 0.88)" },
      warm: light("Warm cream", "#fbf5ea", "#a03c12"),
      gray: light("Light gray", "#eceef1", "#2f4b7c"),
      mint: light("Mint", "#e2f5ea", "#0e6640"),
      blush: light("Blush", "#fce9ec", "#a3224a"),
      lavender: light("Lavender", "#eee9fb", "#5a35b0"),
      butter: light("Butter", "#fff4c9", "#7a4b00"),
      ice: light("Ice blue", "#e3f1fb", "#0b5688"),
    },
  },
  {
    label: "Gradients",
    themes: {
      sunset: dark("Sunset", "#3b1637", "#ffc27a", "linear-gradient(160deg, #2a1037, #571d40 60%, #7c332f)"),
      ocean: dark("Ocean", "#07304a", "#8ae6f2", "linear-gradient(160deg, #061a3a, #07466a 60%, #0a5f6b)"),
      aurora: dark("Aurora", "#0e2a3a", "#9af5c4", "linear-gradient(150deg, #160f3c, #0d3a4d 50%, #0c5a48)"),
      galaxy: dark("Galaxy", "#1a1140", "#d9b8ff", "linear-gradient(150deg, #0a0b24, #2b1461 55%, #5a1b63)"),
      ember: dark("Ember", "#3a1210", "#ffc38f", "linear-gradient(160deg, #170a0c, #54160f 60%, #7d330b)"),
      midnight: dark("Midnight", "#10182b", "#a9c4ff", "linear-gradient(180deg, #05070f, #1a2a4f)"),
      sky: light("Sky", "#eaf3fd", "#2a4dbf", "linear-gradient(160deg, #dcecfd, #f1effc)"),
      peach: light("Peach", "#ffeee0", "#9c3413", "linear-gradient(160deg, #fff3d8, #ffdcd2)"),
      candy: light("Candy", "#f7e6fa", "#7f2a94", "linear-gradient(150deg, #ffe0ec, #e4e2ff)"),
      meadow: light("Meadow", "#eaf6e0", "#2b6418", "linear-gradient(160deg, #f6f9d9, #d3f0e2)"),
      dawn: light("Dawn", "#f5ecf2", "#8b2f5c", "linear-gradient(180deg, #dfe8fb, #fde9e0)"),
      pearl: light("Pearl", "#f1f2f5", "#3a4a6b", "linear-gradient(150deg, #ffffff, #e0e4ec)"),
    },
  },
  {
    label: "Patterns",
    themes: {
      "dots-dark": dark("Dots, dark", "#14161c", "#8fc7ff", dots("rgba(255, 255, 255, 0.13)", "#14161c")),
      "grid-dark": dark("Grid, dark", "#0a1a2b", "#7fe3f5", grid("rgba(127, 227, 245, 0.1)", "#0a1a2b")),
      "stripes-dark": dark("Stripes, dark", "#241433", "#ffc27a", stripes("rgba(255, 255, 255, 0.07)", "#241433")),
      "glow-dark": dark(
        "Spotlight",
        "#0b0d18",
        "#b9b3ff",
        "radial-gradient(circle at 80% 10%, rgba(104, 84, 255, 0.45), transparent 45%), radial-gradient(circle at 10% 90%, rgba(0, 170, 190, 0.32), transparent 45%), #0b0d18"
      ),
      "dots-light": light("Dots, light", "#fbfbf9", "#0a5cad", dots("rgba(22, 25, 29, 0.14)", "#fbfbf9")),
      "grid-light": light("Graph paper", "#f7fafd", "#1c4f9c", grid("rgba(28, 79, 156, 0.12)", "#f7fafd")),
      "stripes-light": light("Stripes, light", "#fff7ee", "#a03c12", stripes("rgba(160, 60, 18, 0.09)", "#fff7ee")),
      "glow-light": light(
        "Soft glow",
        "#fdfcff",
        "#5a35b0",
        "radial-gradient(circle at 85% 10%, rgba(255, 190, 150, 0.5), transparent 45%), radial-gradient(circle at 10% 85%, rgba(150, 190, 255, 0.5), transparent 45%), #fdfcff"
      ),
    },
  },
];

const THEMES: Record<string, DeckTheme> = Object.assign({}, ...DECK_THEME_GROUPS.map((g) => g.themes));

export const isColor = (preset: string) => /^#[0-9a-f]{6}$/i.test(preset);

/** How bright a color looks, from 0 (black) to 1 (white), as in the WCAG contrast formula. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The style of a deck. For someone's own color, the text is black or white, whichever reads best. */
export function deckTheme(preset: string): DeckTheme {
  if (!isColor(preset)) return THEMES[preset] ?? THEMES.crewbase;
  const isLight = luminance(preset) > 0.179;
  const text = isLight ? "#000000" : "#ffffff";
  return { ...(isLight ? light : dark)("Your color", preset, text), text, muted: text };
}

export const DEFAULT_BACKGROUND: DeckBackground = { preset: "crewbase", imageUrl: "", fade: 80 };

/** Colors for everything inside a deck. Set here because the CMS and the website have different styles. */
export function deckColors({ preset }: DeckBackground): React.CSSProperties {
  const t = deckTheme(preset);
  return {
    "--deck-text": t.text,
    "--deck-muted": t.muted,
    "--deck-accent": t.accent,
    "--deck-panel": t.panel,
    "--deck-base": t.base,
    "--deck-border": t.border,
    color: t.text,
    colorScheme: t.light ? "light" : "dark",
  } as React.CSSProperties;
}
