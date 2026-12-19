/* Number and date labels of the widget and of the shared card. No Node imports: the browser loads this file. */

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Format a USD amount matching the Fluence Agent API Spend visual contract.
 * @param {number} value
 * @returns {string}
 */
export function formatUsd(value) {
  const n = Number.isFinite(value) ? Math.max(0, value) : 0;
  if (n === 0) return "$0";
  if (n >= 1000) return `$${Math.round(n).toLocaleString("en-US")}`;
  if (n >= 20) return `$${Math.round(n)}`;
  return `$${n.toFixed(2)}`;
}

/**
 * Format token counts compactly (e.g. "6.97B", "342M", "4.12M", "18.4K", "0").
 * @param {number} count
 * @returns {string}
 */
export function formatTokens(count) {
  const n = Number.isFinite(count) ? Math.max(0, count) : 0;
  if (n === 0) return "0";
  if (n >= 1e9) {
    const v = n / 1e9;
    return `${v >= 100 ? Math.round(v) : v >= 10 ? v.toFixed(1) : v.toFixed(2)}B`;
  }
  if (n >= 1e6) {
    const v = n / 1e6;
    return `${v >= 100 ? Math.round(v) : v >= 10 ? v.toFixed(1) : v.toFixed(2)}M`;
  }
  if (n >= 1e3) {
    const v = n / 1e3;
    return `${v >= 100 ? Math.round(v) : v >= 10 ? v.toFixed(1) : v.toFixed(2)}K`;
  }
  return String(Math.round(n));
}

/**
 * Format a UTC date as "Dec 27" / "Dec 11".
 * @param {Date | number | string} input
 * @returns {string}
 */
export function formatShortDateUtc(input) {
  const d = typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input)
    ? new Date(`${input}T00:00:00.000Z`)
    : new Date(input);
  if (Number.isNaN(d.getTime())) return "";
  return `${SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
