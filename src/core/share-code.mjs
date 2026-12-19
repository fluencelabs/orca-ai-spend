/*
  A shared card is one line of text: v2_<period>.<totals>.<subscriptions>.<apis>.<icons>.<day>.<grid>.<theme>.
  Only numbers, colours and the codes of codes.mjs go in, so a private gateway, a path or a repository name never
  reaches a public link. The widget and the terminal view write it here; ../share.ts reads it. No Node imports.
*/

import { apiCode, familyCode, PLANS, toolCode } from "./codes.mjs";

export const SHARE_PERIODS = /** @type {const} */ (["all", "30d", "7d", "today"]);
export const GRID_CELLS = 364;
export const LEVELS = 5;
export const DAY_MS = 86_400_000;
export const MAX_TOKENS = 999_999_999_999_999;
export const MAX_CENTS = 99_999_999_999;

export const THEME_COLORS = /** @type {const} */ (["surface", "text", "muted", "subtle", "border", "recessed", "positive", "warning"]);

/** BB's default light theme, for a link that names no theme. */
export const DEFAULT_THEME = Object.freeze({
  dark: false,
  surface: "#ffffff",
  text: "#333333",
  muted: "#525252",
  subtle: "#636363",
  border: "#dfdfdf",
  recessed: "#f3f3f3",
  positive: "#417353",
  warning: "#82543b",
});

/** @param {number} value @param {number} max */
function count(value, max) {
  return Number.isFinite(value) && value > 0 ? Math.min(max, Math.round(value)) : 0;
}

/** @param {number} value */
const b36 = (value, max = MAX_TOKENS) => count(value, max).toString(36);
/** @param {number} usd */
const cents = (usd) => b36(usd * 100, MAX_CENTS);
/** @param {string[]} ids */
const codes = (ids) => [...new Set(ids.map(toolCode))].join("") || "0";

/**
 * Rows with the same code become one row, in the order of the first.
 * @template {{ id: string }} T
 * @param {T[]} rows @param {(id: string) => string} code @param {(into: T, row: T) => T} add
 * @returns {[string, T][]}
 */
function mergeRows(rows, code, add) {
  /** @type {Map<string, T>} */
  const merged = new Map();
  for (const row of rows) {
    const key = code(row.id);
    const prev = merged.get(key);
    merged.set(key, prev ? add(prev, row) : row);
  }
  return [...merged];
}

/**
 * Days as digits of one number, newest last, so the empty days at the start cost nothing.
 * @param {import("./share-code.mjs").ShareReport["activityGrid"]} grid
 */
function encodeGrid(grid) {
  if (grid.length !== GRID_CELLS || !grid.some((day) => day.level > 0)) return "0";
  const used = [...new Set(grid.filter((day) => day.level > 0).map((day) => familyCode(day.dominantFamily)))].sort();
  const radix = BigInt(1 + used.length * LEVELS);
  let packed = BigInt(0);
  for (const day of grid) {
    const level = Math.max(0, Math.min(LEVELS, Math.round(day.level)));
    const digit = level === 0 ? 0 : 1 + used.indexOf(familyCode(day.dominantFamily)) * LEVELS + (level - 1);
    packed = packed * radix + BigInt(digit);
  }
  const lastDay = Math.round(Date.parse(`${grid[GRID_CELLS - 1].date}T00:00:00.000Z`) / DAY_MS);
  return `${b36(lastDay)}-${used.join("")}-${packed.toString(36)}`;
}

/** @param {import("./share-code.mjs").CardTheme} theme */
function encodeTheme(theme) {
  return `${theme.dark ? "d" : "l"}${THEME_COLORS.map((name) => theme[name].slice(1).toLowerCase()).join("")}`;
}

/**
 * @param {import("./share-code.mjs").ShareReport} report
 * @param {import("./share-code.mjs").SharePeriod} key
 * @param {import("./share-code.mjs").CardTheme} [theme]
 * @param {number} [dayIdx] the day picked in the widget; the period's own when none is
 */
export function encodeShare(report, key, theme = DEFAULT_THEME, dayIdx = report.periods[key].defaultDayIdx) {
  const period = report.periods[key];
  const subscriptions = mergeRows(period.subscriptionRows, toolCode, (a, b) => ({ ...a, tokens: a.tokens + b.tokens }))
    .map(([code, row]) => `${code}-${b36(row.tokens)}-${Math.max(0, PLANS.indexOf(row.planLabel))}`);
  // A row without figures says that the account could not be read; a card has nothing to say about it.
  const apis = mergeRows(period.meteredApiRows.filter((row) => row.tokens > 0 || row.paidUsd > 0), apiCode, (a, b) => ({
    ...a,
    tokens: a.tokens + b.tokens,
    paidUsd: a.paidUsd + b.paidUsd,
    deltaUsd: a.deltaUsd + b.deltaUsd,
  })).map(([code, row]) => `${code}-${b36(row.tokens)}-${cents(row.paidUsd)}-${cents(row.deltaUsd)}`);
  const grid = encodeGrid(report.activityGrid);
  const day = report.activityGrid[dayIdx];
  return [
    `v2_${key}`,
    [b36(period.totalTokens), b36(period.inputTokens), b36(period.outputTokens), b36(period.cachePct, 100)].join("-"),
    subscriptions.join("_") || "0",
    apis.join("_") || "0",
    `${codes(period.subscriptionIcons)}-${codes(period.apiIcons)}`,
    grid === "0" || !day
      ? "0"
      : [b36(dayIdx), b36(day.totalTokens), b36(day.inputTokens), b36(day.outputTokens), cents(day.totalUsd), codes(day.activeTools)].join("-"),
    grid,
    encodeTheme(theme),
  ].join(".");
}
