import { APIS, FAMILIES, PLANS, TOOLS, type CodeEntry as Entry } from "./core/codes.mjs";
import { formatShortDateUtc, formatTokens, formatUsd } from "./core/format.mjs";
import {
  DAY_MS, DEFAULT_THEME, GRID_CELLS, LEVELS, MAX_CENTS, MAX_TOKENS, SHARE_PERIODS, THEME_COLORS,
  type CardTheme, type SharePeriod,
} from "./core/share-code.mjs";

/* Reads a shared card; core/share-code.mjs writes it and says what goes in. */

export { DEFAULT_THEME, encodeShare, GRID_CELLS, SHARE_PERIODS, THEME_COLORS, type CardTheme, type SharePeriod, type ShareReport } from "./core/share-code.mjs";

export const PERIOD_LABELS: Record<SharePeriod, string> = {
  all: "All time",
  "30d": "30d",
  "7d": "7d",
  today: "Today",
};

const PAYLOAD_RE = /^v2_[a-z0-9._-]{10,1700}$/;

/** What the card draws: the fields of the widget's own report that its body reads. */
export interface CardPeriod {
  totalTokensLabel: string;
  /** Absent in a link that carries no input and output split. */
  inputTokensLabel?: string;
  outputTokensLabel?: string;
  cachePctLabel?: string;
  subscriptionCount: number;
  subscriptionIcons: string[];
  subscriptionTokensLabel: string;
  /** Null in a link that covers metered APIs only. */
  subscriptionRows: {
    id: string;
    name: string;
    tokensLabel: string;
    inOutLabel?: string;
    planLabel: string;
  }[] | null;
  apiSpendLabel: string;
  apiIcons: string[];
  apiTokensLabel: string;
  meteredApiRows: {
    id: string;
    name: string;
    tokensLabel: string;
    inOutLabel?: string;
    paidLabel: string;
    deltaLabel: string;
    isSaved: boolean;
  }[];
  canSaveUsd: number;
  canSaveLabel: string;
  canSavePctLabel: string;
  savedOnFluenceLabel: string;
  savedLabel: string;
}

export interface CardDay {
  index: number;
  hoverText: string;
  activeTools: string[];
  dominantFamily: string | null;
  level: number;
}

export interface SharedCard {
  period: SharePeriod;
  theme: CardTheme;
  card: CardPeriod;
  /** Null when the link has no day with activity. */
  activity: { grid: CardDay[]; selectedIdx: number } | null;
  /** Metered APIs other than Fluence, for the price comparison after sign-in. */
  external: { id: string; tokens: number; paidUsd: number; savedUsd: number }[];
  tools: string[];
}

class Malformed extends Error {}

function decodeTheme(raw: string | undefined): CardTheme {
  if (raw === undefined) return DEFAULT_THEME;
  if (!/^[dl][0-9a-f]{48}$/.test(raw)) throw new Malformed();
  const colors = Object.fromEntries(THEME_COLORS.map((name, i) => [name, `#${raw.slice(1 + i * 6, 7 + i * 6)}`]));
  return { dark: raw[0] === "d", ...(colors as Omit<CardTheme, "dark">) };
}

function num(raw: string | undefined, max = MAX_TOKENS): number {
  if (!raw || !/^[0-9a-z]{1,11}$/.test(raw)) throw new Malformed();
  const value = Number.parseInt(raw, 36);
  // One spelling per number, so one card has one link.
  if (value > max || value.toString(36) !== raw) throw new Malformed();
  return value;
}

function fields(raw: string, length: number): string[] {
  const parts = raw.split("-");
  if (parts.length !== length) throw new Malformed();
  return parts;
}

function rows<T>(raw: string, table: Record<string, Entry>, length: number, read: (entry: Entry, parts: string[]) => T): T[] {
  if (raw === "0") return [];
  const seen = new Set<string>();
  return raw.split("_").map((item) => {
    const [code, ...parts] = fields(item, length);
    if (!Object.hasOwn(table, code) || seen.has(code)) throw new Malformed();
    seen.add(code);
    return read(table[code], parts);
  });
}

function tools(raw: string): string[] {
  if (raw === "0") return [];
  const found = raw.match(/../g) ?? [];
  if (found.join("") !== raw || new Set(found).size !== found.length || found.some((code) => !Object.hasOwn(TOOLS, code))) {
    throw new Malformed();
  }
  return found.map((code) => TOOLS[code][0]);
}

function bigFromBase36(raw: string): bigint {
  if (!/^[1-9a-z][0-9a-z]*$/.test(raw)) throw new Malformed();
  let value = BigInt(0);
  for (const digit of raw) value = value * BigInt(36) + BigInt(Number.parseInt(digit, 36));
  return value;
}

function decodeGrid(raw: string, dayRaw: string): SharedCard["activity"] {
  if (raw === "0") {
    if (dayRaw !== "0") throw new Malformed();
    return null;
  }
  const [lastRaw, used, packedRaw] = fields(raw, 3);
  const lastDay = num(lastRaw, 100_000);
  if (!used || [...used].some((letter, i) => !Object.hasOwn(FAMILIES, letter) || (i > 0 && letter <= used[i - 1]))) throw new Malformed();
  const radix = BigInt(1 + used.length * LEVELS);
  let packed = bigFromBase36(packedRaw);
  const [indexRaw, tokensRaw, inputRaw, outputRaw, centsRaw, toolsRaw] = fields(dayRaw, 6);
  const selectedIdx = num(indexRaw, GRID_CELLS - 1);
  const total = num(tokensRaw);
  const input = num(inputRaw);
  const output = num(outputRaw);
  const spent = num(centsRaw, MAX_CENTS) / 100;
  if (input + output > total) throw new Malformed();

  const grid = new Array<CardDay>(GRID_CELLS);
  for (let index = GRID_CELLS - 1; index >= 0; index--) {
    const digit = Number(packed % radix);
    packed /= radix;
    const label = formatShortDateUtc((lastDay - (GRID_CELLS - 1 - index)) * DAY_MS);
    grid[index] = {
      index,
      hoverText: label,
      activeTools: [],
      dominantFamily: digit === 0 ? null : FAMILIES[used[Math.floor((digit - 1) / LEVELS)]],
      level: digit === 0 ? 0 : ((digit - 1) % LEVELS) + 1,
    };
  }
  if (packed !== BigInt(0)) throw new Malformed();

  const selected = grid[selectedIdx];
  selected.activeTools = tools(toolsRaw);
  selected.hoverText = [
    selected.hoverText,
    `${formatTokens(total)} tok`,
    ...(input > 0 || output > 0 ? [`${formatTokens(input)} in`, `${formatTokens(output)} out`] : []),
    ...(spent > 0 ? [`${formatUsd(spent)} API`] : []),
  ].join(" · ");
  return { grid, selectedIdx };
}

/** Reads a v2 link, or null when any part of it is not one `encodeShare` writes. */
export function decodeShare(payload: string): SharedCard | null {
  if (!PAYLOAD_RE.test(payload)) return null;
  try {
    const parts = payload.split(".");
    // Links from plugin 0.1.1 end at the grid.
    if (parts.length !== 7 && parts.length !== 8) return null;
    const [head, totals, subsRaw, apisRaw, iconsRaw, dayRaw, gridRaw, themeRaw] = parts;
    const period = head.slice(3) as SharePeriod;
    if (!SHARE_PERIODS.includes(period)) return null;

    const [totalRaw, inputRaw, outputRaw, cacheRaw] = fields(totals, 4);
    const total = num(totalRaw);
    const input = num(inputRaw);
    const output = num(outputRaw);
    const cachePct = num(cacheRaw, 100);
    if (input + output > total) return null;

    const subscriptions = rows(subsRaw, TOOLS, 3, ([id, name], [tokens, plan]) => ({
      id,
      name,
      tokens: num(tokens),
      planLabel: PLANS[num(plan, PLANS.length - 1)],
    }));
    const apis = rows(apisRaw, APIS, 4, ([id, name], [tokens, paid, delta]) => ({
      id,
      name,
      tokens: num(tokens),
      paidCents: num(paid, MAX_CENTS),
      deltaCents: num(delta, MAX_CENTS),
    }));
    const fluence = apis.find((row) => row.id === "fluence");
    const external = apis.filter((row) => row !== fluence);
    if (external.some((row) => row.deltaCents > row.paidCents)) return null;
    const [subIcons, apiIcons] = fields(iconsRaw, 2).map(tools);

    const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
    const subscriptionTokens = sum(subscriptions.map((row) => row.tokens));
    const externalCents = sum(external.map((row) => row.paidCents));
    const canSaveCents = sum(external.map((row) => row.deltaCents));
    const canSavePct = externalCents > 0 ? Math.round((canSaveCents / externalCents) * 100) : 0;
    const savedUsd = (fluence?.deltaCents ?? 0) / 100;

    return {
      period,
      theme: decodeTheme(themeRaw),
      card: {
        totalTokensLabel: formatTokens(total),
        inputTokensLabel: formatTokens(input),
        outputTokensLabel: formatTokens(output),
        cachePctLabel: `${cachePct}% cached`,
        subscriptionCount: subscriptions.length,
        subscriptionIcons: subIcons,
        subscriptionTokensLabel: formatTokens(subscriptionTokens),
        subscriptionRows: subscriptions.map((row) => ({
          id: row.id,
          name: row.name,
          tokensLabel: formatTokens(row.tokens),
          planLabel: row.planLabel,
        })),
        apiSpendLabel: formatUsd(sum(apis.map((row) => row.paidCents)) / 100),
        apiIcons,
        apiTokensLabel: formatTokens(sum(apis.map((row) => row.tokens))),
        meteredApiRows: apis.map((row) => ({
          id: row.id,
          name: row.name,
          tokensLabel: formatTokens(row.tokens),
          paidLabel: row === fluence || row.paidCents > 0 ? formatUsd(row.paidCents / 100) : "–",
          deltaLabel: row.deltaCents > 0 ? `${row === fluence ? "-" : ""}${formatUsd(row.deltaCents / 100)}` : "",
          isSaved: row === fluence,
        })),
        canSaveUsd: canSaveCents / 100,
        canSaveLabel: formatUsd(canSaveCents / 100),
        canSavePctLabel: canSavePct > 0 ? `-${canSavePct}%` : "",
        savedOnFluenceLabel: savedUsd > 0 ? `-${formatUsd(savedUsd)}` : "",
        savedLabel: formatUsd(savedUsd),
      },
      activity: decodeGrid(gridRaw, dayRaw),
      external: external.map((row) => ({
        id: row.id,
        tokens: row.tokens,
        paidUsd: row.paidCents / 100,
        savedUsd: row.deltaCents / 100,
      })),
      tools: [...new Set([...subIcons, ...apiIcons])],
    };
  } catch (error) {
    if (error instanceof Malformed) return null;
    throw error;
  }
}

/** One plain line about the card, for posts and link previews. */
export function shareSummary(period: SharePeriod, card: Pick<CardPeriod, "totalTokensLabel" | "apiSpendLabel">): string {
  return `AI Spend, ${PERIOD_LABELS[period].toLowerCase()}: ${card.totalTokensLabel} tokens, ${card.apiSpendLabel} API spend`;
}

export { postHref, shareHref, SHARE_TARGETS, type ShareTarget } from "./post-links";
