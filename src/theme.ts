import { DEFAULT_THEME, THEME_COLORS, type CardTheme } from "./share";

/** The stylesheet variable behind each colour the shared card needs. */
const VARIABLES: Record<(typeof THEME_COLORS)[number], string> = {
  surface: "var(--card)",
  text: "var(--card-foreground)",
  muted: "var(--muted-foreground)",
  subtle: "var(--subtle-foreground)",
  border: "var(--border)",
  recessed: "var(--surface-recessed)",
  positive: "var(--c-positive)",
  warning: "var(--c-warning)",
};

/**
 * Reads the colours the widget has on screen, so a shared card keeps any BB theme, built-in or custom.
 * A canvas turns whatever the theme wrote (oklch, color-mix, transparency over the card) into plain sRGB.
 */
export function readCardTheme(card: Element): CardTheme {
  const context = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  if (!context) return DEFAULT_THEME;
  const probe = document.createElement("span");
  probe.hidden = true;
  card.append(probe);
  const computed = (value: string) => {
    probe.style.color = value;
    return getComputedStyle(probe).color;
  };
  const surface = computed(VARIABLES.surface);
  const hex = (color: string) => {
    for (const layer of [surface, color]) {
      context.fillStyle = layer;
      context.fillRect(0, 0, 1, 1);
    }
    return `#${[...context.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
  };
  const colors = Object.fromEntries(THEME_COLORS.map((name) => [name, hex(computed(VARIABLES[name]))])) as Omit<CardTheme, "dark">;
  const dark = hex(computed("light-dark(#000000, #ffffff)")) === "#ffffff";
  probe.remove();
  return { dark, ...colors };
}
