import { randomBytes } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { apiCode, familyCode, toolCode } from "./codes.mjs";
import { fetchTwice, localDayString, matchCatalogModel, shiftUtcDay } from "./spend-engine.mjs";

/*
  The ranking of AI builders, the machine's side (docs/specs/vibe-coder-ranking.md): daily totals go out once the member
  joined from this machine, and only then. A row holds a day, a tool code, a way of paying, a catalog model or its family,
  token counts and money. Prompts, answers, paths, repository names, hostnames and private gateway names never leave.
*/

export const RANKING_URL = "https://inference.fluence.cloud";
/** Grows when the rows mean something new. 2: Pi's sessions. The server keeps Pi's rows when engine 1 sends the same days. */
const ENGINE = "2";
const YEAR = 363;
const MAX_ROWS = 6000;
const SQUARES = 24;

/**
 * Fluence usage of the account is left out: the server has it. Gateway rows go out whole, by UTC day, and the server takes
 * out what the account already counts.
 * @param {import("./spend-engine.mjs").Usage} usage
 * @param {string} [since] first day to send; a year back when left out
 */
export function rankingRows(usage, since) {
  const local = localDayString(usage.now);
  const utc = usage.now.toISOString().slice(0, 10);
  const to = local > utc ? local : utc;
  const oldest = shiftUtcDay(local < utc ? local : utc, -YEAR);
  const from = since && since > oldest ? since : oldest;

  /** @type {Map<string, string>} */
  const models = new Map();
  /** @param {string} name @param {string} family */
  const modelOf = (name, family) => {
    const raw = String(name || "").trim().toLowerCase();
    let model = models.get(raw);
    if (model === undefined) {
      const match = matchCatalogModel(raw, usage.catalog);
      model = match ? String(match.id).toLowerCase() : "";
      models.set(raw, model);
    }
    return model || `~${family}`;
  };

  /** @type {Map<string, { day: string, tool: string, via: string, model: string, input: number, output: number, cached: number, paid: number, save: number }>} */
  const rows = new Map();
  /** @param {string} day @param {string} tool @param {string} via @param {string} model @param {{ input: number, output: number, cached: number, paid?: number, save?: number }} counts */
  const add = (day, tool, via, model, counts) => {
    if (day < from || day > to) return;
    const key = `${day}|${tool}|${via}|${model}`;
    const row = rows.get(key) ?? { day, tool, via, model, input: 0, output: 0, cached: 0, paid: 0, save: 0 };
    row.input += counts.input;
    row.output += counts.output;
    row.cached += counts.cached;
    row.paid += counts.paid ?? 0;
    row.save += counts.save ?? 0;
    rows.set(key, row);
  };

  for (const entry of /** @type {any[]} */ (usage.subscriptionEntries)) {
    add(entry.day, toolCode(entry.toolId), "sub", modelOf(entry.model, entry.family), {
      // A log without a split has the total alone; it counts as input.
      input: entry.totalTokens - entry.outputTokens, output: entry.outputTokens, cached: entry.cachedTokens,
    });
  }
  for (const entry of /** @type {any[]} */ (usage.gatewayEntries)) {
    add(entry.utcDay, toolCode(entry.toolId), "gw", modelOf(entry.model, entry.family), {
      input: entry.inputTokens, output: entry.outputTokens, cached: entry.cachedTokens,
    });
  }
  for (const entry of /** @type {any[]} */ (usage.externalEntries)) {
    if (entry.gateway) continue;
    add(entry.day, toolCode(entry.toolId), apiCode(entry.providerId), modelOf(entry.modelId, entry.family), {
      input: entry.totalTokens - entry.output, output: entry.output, cached: entry.cacheRead,
      paid: entry.externalCost * 1e6, save: entry.wouldSave * 1e6,
    });
  }

  /** @param {number} value */
  const whole = (value) => Math.max(0, Math.round(value));
  const sent = [...rows.values()]
    .map((row) => {
      const input = whole(row.input);
      return { ...row, input, output: whole(row.output), cached: Math.min(input, whole(row.cached)), paid: whole(row.paid), save: whole(row.save) };
    })
    .filter((row) => row.input + row.output > 0)
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : b.input - a.input));
  if (sent.length > MAX_ROWS) throw new Error(`Too many usage rows to send (${sent.length})`);

  /** @type {Record<string, string>} */
  const plans = {};
  for (const [tool, plan] of Object.entries(usage.planByTool)) {
    if (plan && plan !== "—" && sent.some((row) => row.via === "sub" && row.tool === toolCode(tool))) plans[toolCode(tool)] = plan;
  }
  return { from, to, rows: sent, plans };
}

/**
 * What the browser shows before the person joins: 30-day tokens and the last days' squares.
 * @param {import("./spend-engine.mjs").SpendReport} report
 */
function preview(report) {
  const squares = report.activityGrid.slice(-SQUARES)
    .map((day) => (day.level > 0 ? `${familyCode(day.dominantFamily)}${day.level}` : "a0")).join("");
  return { tokens: Math.round(report.periods["30d"].totalTokens), squares };
}

const UNLINKED = { token: null, through: null, at: 0, place: null };

/** @param {string} homeDir */
const sourceFile = (homeDir) => path.join(homeDir, ".fluence", "usage-source.json");

/**
 * This machine's random ID, the token that sends its totals, the last day sent, and the last answer with its time. All
 * clients on the machine share it, so one of them syncs for all.
 * @param {string} [homeDir]
 * @returns {import("./ranking.mjs").Source}
 */
export function readSource(homeDir = os.homedir()) {
  try {
    const saved = JSON.parse(readFileSync(sourceFile(homeDir), "utf8"));
    if (typeof saved.machine === "string" && /^[A-Za-z0-9_-]{32,64}$/.test(saved.machine)) {
      return {
        machine: saved.machine,
        token: typeof saved.token === "string" && saved.token.startsWith("flr_") ? saved.token : null,
        through: typeof saved.through === "string" ? saved.through : null,
        at: Number(saved.at) || 0,
        place: saved.place && typeof saved.place === "object" ? saved.place : null,
      };
    }
  } catch {
    // No file yet, or not ours: a new ID is made below.
  }
  return { machine: randomBytes(24).toString("base64url"), ...UNLINKED };
}

/** @param {ReturnType<typeof readSource>} source @param {string} [homeDir] */
export function writeSource(source, homeDir = os.homedir()) {
  writePrivate(sourceFile(homeDir), source);
}

/** The site ends a join nobody finished in this time. */
const JOIN_EXPIRES_MS = 15 * 60_000;

/** @param {string} homeDir */
const joinFile = (homeDir) => path.join(homeDir, ".fluence", "usage-join.json");

/** @param {string} file @param {unknown} value */
function writePrivate(file, value) {
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const draft = `${file}.${process.pid}.tmp`;
  writeFileSync(draft, JSON.stringify(value), { mode: 0o600 });
  chmodSync(draft, 0o600);
  renameSync(draft, file);
}

/**
 * The join this person has yet to finish in the browser, whichever client started it, or null. It outlives that client:
 * the next one to ask for the ranking collects the token.
 * @param {string} [homeDir]
 * @returns {import("./ranking.mjs").PendingJoin | null}
 */
export function pendingJoin(homeDir = os.homedir()) {
  try {
    const { url, code, secret, until } = JSON.parse(readFileSync(joinFile(homeDir), "utf8"));
    const isOpen = [url, code, secret].every((part) => typeof part === "string" && part) && until > Date.now();
    return isOpen && !readSource(homeDir).token ? { url, code, secret, until } : null;
  } catch {
    return null;
  }
}

/** The hosts of AI Spend by name. The site tells BB, VS Code and the rest apart; the machine's label names the host. */
const HOSTS = { bb: "BB", cli: "Terminal", vscode: "VS Code", orca: "Orca", claude: "Claude Code", pi: "Pi", cmux: "cmux", opencode: "OpenCode" };

/** @param {string} client @param {string} [platform] */
export const machineLabel = (client, platform = process.platform) =>
  `${platform === "darwin" ? "Mac" : platform === "win32" ? "Windows" : "Linux"} · ${/** @type {Record<string, string>} */ (HOSTS)[client] ?? client}`;

class RankingError extends Error {
  /** @param {number} status @param {string} message */
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** @param {string} route @param {RequestInit & { origin?: string, fetchImpl?: typeof fetch, timeoutMs?: number }} options */
async function call(route, { origin = RANKING_URL, fetchImpl = fetch, timeoutMs = 20_000, ...init }) {
  const response = await fetchTwice(fetchImpl, new URL(route, origin), {
    ...init,
    headers: { "content-type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new RankingError(response.status, body?.error?.message ?? `Fluence answered HTTP ${response.status}`);
  return { status: response.status, body };
}

/**
 * Starts joining from this machine. The person finishes in the browser at `url`; `claimJoin` then collects the token.
 * @param {{ client: keyof typeof HOSTS, report: import("./spend-engine.mjs").SpendReport, homeDir?: string, origin?: string, fetchImpl?: typeof fetch }} options
 */
export async function startJoin({ client, report, homeDir = os.homedir(), origin, fetchImpl }) {
  const source = readSource(homeDir);
  writeSource(source, homeDir);
  const { body } = await call("/api/top/link", {
    method: "POST", origin, fetchImpl,
    body: JSON.stringify({
      machine: source.machine, client: client === "bb" || client === "vscode" ? client : "cli", label: machineLabel(client), ...preview(report),
    }),
  });
  const { url, code, secret } = /** @type {{ url: string, code: string, secret: string }} */ (body);
  writePrivate(joinFile(homeDir), { url, code, secret, until: Date.now() + JOIN_EXPIRES_MS });
  return { url, code, secret };
}

/**
 * True once the browser finished and the token is saved; false while it has not. Throws when the link is over.
 * @param {{ code: string, secret: string, homeDir?: string, origin?: string, fetchImpl?: typeof fetch }} options
 */
export async function claimJoin({ code, secret, homeDir = os.homedir(), origin, fetchImpl }) {
  const { status, body } = await call("/api/top/link/claim", { method: "POST", origin, fetchImpl, body: JSON.stringify({ code, secret }) }).catch((error) => {
    // A newer join has a code of its own and stays open.
    if (error.status === 410 && pendingJoin(homeDir)?.code === code) rmSync(joinFile(homeDir), { force: true });
    throw error;
  });
  if (status === 202) return false;
  const source = readSource(homeDir);
  // The same link always brings the same token, and another client may have collected it and sent the totals already.
  if (source.token !== body.token) writeSource({ ...source, ...UNLINKED, token: body.token }, homeDir);
  rmSync(joinFile(homeDir), { force: true });
  return true;
}

/**
 * Sends the days since the last sync and the week before them, and answers the person's place. Null when this machine has
 * not joined, or no longer belongs to an account. Days with logs this Node cannot read would replace fuller ones sent by
 * another client, so nothing goes out and the last place stands.
 * @param {{ usage: import("./spend-engine.mjs").Usage, homeDir?: string, origin?: string, fetchImpl?: typeof fetch }} options
 */
export async function syncRanking({ usage, homeDir = os.homedir(), origin, fetchImpl }) {
  const source = readSource(homeDir);
  if (!source.token || usage.catalog.length === 0) return null;
  if (usage.unreadLogs) return source.place;
  const week = shiftUtcDay(usage.now.toISOString().slice(0, 10), -7);
  const since = source.through ? shiftUtcDay(source.through, -3) : undefined;
  const { from, to, rows, plans } = rankingRows(usage, since && since < week ? since : since && week);
  try {
    const { body } = await call("/api/top/usage", {
      method: "POST", origin, fetchImpl, headers: { authorization: `Bearer ${source.token}` },
      body: JSON.stringify({ engine: ENGINE, from, to, plans, rows }),
    });
    const place = /** @type {import("./ranking.mjs").Place} */ (body);
    // The person left, or joined anew, while this was on its way.
    if (readSource(homeDir).token !== source.token) return null;
    writeSource({ ...source, through: usage.now.toISOString().slice(0, 10), at: usage.now.getTime(), place }, homeDir);
    return place;
  } catch (error) {
    if (!(error instanceof RankingError) || error.status !== 401) throw error;
    if (readSource(homeDir).token === source.token) writeSource({ machine: source.machine, ...UNLINKED }, homeDir);
    return null;
  }
}

/**
 * Takes this machine out of the ranking and deletes what it sent.
 * @param {{ homeDir?: string, origin?: string, fetchImpl?: typeof fetch }} [options]
 */
export async function leaveRanking({ homeDir = os.homedir(), origin, fetchImpl } = {}) {
  // Who leaves does not come back through a join left open.
  rmSync(joinFile(homeDir), { force: true });
  const source = readSource(homeDir);
  if (!source.token) return false;
  try {
    await call("/api/top/usage", { method: "DELETE", origin, fetchImpl, headers: { authorization: `Bearer ${source.token}` } });
  } catch (error) {
    // The site no longer knows this machine: it left already, perhaps with a request whose answer got lost.
    if (!(error instanceof RankingError) || error.status !== 401) throw error;
  }
  rmSync(sourceFile(homeDir), { force: true });
  return true;
}

/**
 * The place a total would take now, or null while the ranking is closed. Asks for public numbers only and says nothing
 * about the person.
 * @param {number} tokens
 * @param {{ origin?: string, fetchImpl?: typeof fetch }} [options]
 */
export async function wouldBe(tokens, { origin, fetchImpl } = {}) {
  // An extra line under somebody's totals is not worth a long wait.
  const { body } = await call("/api/top/thresholds", { origin, fetchImpl, timeoutMs: 5_000 });
  if (!body?.open || !(tokens > 0)) return null;
  const month = body["30d"] ?? { people: 0, tokens: [] };
  const above = month.tokens.filter((/** @type {number} */ value) => value >= tokens).length;
  // Below the last threshold published the exact place is unknown.
  if (above === month.tokens.length && month.people > above) return null;
  return { rank: above + 1, people: /** @type {number} */ (month.people) };
}

/** One sync every five minutes serves every client on the machine. */
const SYNC_EVERY = 5 * 60_000;

/**
 * What a client shows beside the totals: the person's place once this machine is linked, the place it would take before,
 * or nothing while the ranking is closed. Syncs a linked machine when the last answer is old, or when asked to.
 * @param {{ usage: import("./spend-engine.mjs").Usage, report: import("./spend-engine.mjs").SpendReport, force?: boolean, homeDir?: string, origin?: string, fetchImpl?: typeof fetch }} options
 * @returns {Promise<import("./ranking.mjs").RankingState>}
 */
export async function rankingState({ usage, report, force = false, homeDir = os.homedir(), origin, fetchImpl }) {
  const pending = pendingJoin(homeDir);
  // Not finished, over, or no connection: the offer stands.
  if (pending) await claimJoin({ ...pending, homeDir, origin, fetchImpl }).catch(() => {});
  const { token, at, place: last } = readSource(homeDir);
  if (token) {
    const fresh = !force && last && usage.now.getTime() - at < SYNC_EVERY;
    const place = fresh ? last : await syncRanking({ usage, homeDir, origin, fetchImpl });
    if (place) return { state: "joined", ...place };
    // Still linked, with nothing to send yet: never offer the place this person already has.
    if (readSource(homeDir).token) return last ? { state: "joined", ...last } : { state: "closed" };
  }
  const offer = await wouldBe(report.periods["30d"].totalTokens, { origin, fetchImpl });
  return offer ? { state: "offer", ...offer } : { state: "closed" };
}
