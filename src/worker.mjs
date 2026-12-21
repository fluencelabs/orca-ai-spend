import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { collectUsage, spendReport } from "./engine.mjs";
import { openPanel } from "./open-panel.mjs";
import { claimJoin, leaveRanking, pendingJoin, rankingState, RANKING_URL, readSource, startJoin } from "./ranking.mjs";

/*
  The plugin's own process: reads local usage, answers the panel and keeps today's figure in the status bar. Nothing about
  this machine leaves it before its owner joins the ranking or shares a card.
*/

const STALE_MS = 45_000;
const REFRESH_EVERY_MS = 5 * 60_000;
/** A start without prices or the account is read again soon, then half as often each time until the regular refresh. */
const FIRST_RETRY_MS = 15_000;
/** Below the two minutes Orca gives a request. */
const ANSWER_WITHIN_MS = 90_000;
const JOIN_POLL_MS = 3_000;
const JOIN_EXPIRES_MS = 15 * 60_000;
const KEY = "apiKey";

/** @typedef {import("./engine.mjs").SpendReport} Report */

/** @param {Report} report */
const isToday = (report) =>
  report.timeZone === Intl.DateTimeFormat().resolvedOptions().timeZone &&
  new Date(report.generatedAt).toDateString() === new Date().toDateString();

/**
 * Today's figure for the status bar.
 * @param {Report} report
 */
export function todayLabel(report) {
  const { totalTokensLabel, apiSpendUsd, apiSpendLabel } = report.periods.today;
  if (apiSpendUsd > 0 && report.mode === "connected" && !report.accountUnavailable && !report.keyRefused) {
    return `ϕ ${apiSpendLabel} · ${totalTokensLabel} tokens`;
  }
  return apiSpendUsd > 0 ? `${totalTokensLabel} tokens · ${apiSpendLabel}` : `${totalTokensLabel} tokens`;
}

/** @param {string | undefined} homeDir */
const widgetsPath = (homeDir) => path.join(homeDir ?? os.homedir(), ".cache", "ai-spend", "orca-widgets.json");

/** @param {string | undefined} homeDir */
function readWidgets(homeDir) {
  try {
    const raw = JSON.parse(readFileSync(widgetsPath(homeDir), "utf8"));
    return { statusBar: raw?.statusBar !== false };
  } catch {
    return { statusBar: true };
  }
}

/** @param {string | undefined} homeDir @param {{ statusBar: boolean }} widgets */
function writeWidgets(homeDir, widgets) {
  try {
    const file = widgetsPath(homeDir);
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const draft = `${file}.${process.pid}`;
    writeFileSync(draft, JSON.stringify(widgets), { mode: 0o600 });
    renameSync(draft, file);
  } catch {
    // Non-fatal: in-memory state still updates the host.
  }
}

/**
 * @param {any} orca
 * @param {{ homeDir?: string, env?: Record<string, string | undefined>, platform?: string, fetchImpl?: typeof fetch, show?: () => Promise<void>, answerWithinMs?: number }} [options] for tests
 */
export function start(orca, { homeDir, env, platform, fetchImpl = fetch, show = openPanel, answerWithinMs = ANSWER_WITHIN_MS } = {}) {
  /** @type {{ at: number, report: Report } | null} */
  let cached = null;
  /** @type {Promise<Report> | null} */
  let running = null;
  /** @type {import("./ranking.mjs").RankingState} */
  let ranking = { state: "closed" };
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let joinTimer;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let retryTimer;
  let retryMs = FIRST_RETRY_MS;
  /** The figures held lack prices or the Fluence account. */
  let incomplete = false;
  /** Fluence did not accept the key kept here. */
  let refused = false;
  let stopped = false;
  let widgets = readWidgets(homeDir);
  let hidStatusBar = !widgets.statusBar;

  /** @param {unknown} error */
  const log = (error) => {
    if (!stopped) orca.log(error instanceof Error ? error.message : String(error));
  };
  /** @param {string} event */
  const post = (event) => {
    if (!stopped) orca.panels.post(event, {});
  };

  function retrySoon() {
    if (stopped || retryMs >= REFRESH_EVERY_MS) return;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => refresh().catch(log), retryMs);
    retryMs *= 2;
  }

  /** One scan at a time. @param {boolean} [joined] @returns {Promise<Report>} */
  function refresh(joined = false) {
    if (running) return running;
    const scan = (async () => {
      const settingApiKey = await orca.secrets.get(KEY).catch(() => null);
      const usage = await collectUsage({
        settingApiKey, homeDir, env, platform, fetchImpl,
        // Today's figures with the account are worth more than fresh ones without it.
        acceptMissingAccount: !(cached && isToday(cached.report) && !cached.report.accountUnavailable),
      });
      refused = Boolean(settingApiKey) && usage.keyRefused === true;
      const report = spendReport(usage);
      cached = { at: Date.now(), report };
      post("spend-updated");
      if (!stopped) {
        const update = widgets.statusBar
          ? { id: "today", text: todayLabel(report), tooltip: "AI Spend today", ...(hidStatusBar ? { visible: true } : {}) }
          : { id: "today", visible: false };
        if (widgets.statusBar) hidStatusBar = false;
        void orca.host.call("statusBar.update", update).catch(log);
      }
      void updateRanking(usage, report, joined);
      incomplete = usage.catalog.length === 0 || usage.accountUnavailable;
      if (incomplete) retrySoon();
      else retryMs = FIRST_RETRY_MS;
      return report;
    })();
    running = scan;
    scan.then(() => {
      running = null;
    }, () => {
      running = null;
      if (incomplete) retrySoon();
    });
    return scan;
  }

  /** @param {import("./engine.mjs").Usage} usage @param {Report} report @param {boolean} force */
  async function updateRanking(usage, report, force) {
    try {
      let next = await rankingState({ usage, report, force, homeDir, fetchImpl });
      // The person left while this was on its way.
      if (next.state === "joined" && !readSource(homeDir).token) next = { state: "closed" };
      if (JSON.stringify(next) === JSON.stringify(ranking)) return;
      ranking = next;
      post("ranking-updated");
    } catch {
      // Fluence is unreachable: the last place stays and the next refresh asks again.
    }
  }

  /** The last report at once, refreshed behind it when old. */
  function load() {
    if (!cached || !isToday(cached.report)) return refresh();
    if (Date.now() - cached.at >= STALE_MS) refresh().catch(log);
    return Promise.resolve(cached.report);
  }

  /** Waits for the browser to finish joining, then sends this machine's totals at once. @param {{ code: string, secret: string }} link @param {number} until */
  function awaitJoin(link, until) {
    clearTimeout(joinTimer);
    joinTimer = setTimeout(async () => {
      if (stopped || Date.now() > until) return;
      try {
        if (await claimJoin({ ...link, homeDir, fetchImpl })) {
          await running?.catch(() => {});
          await refresh(true).catch(log);
          return;
        }
      } catch (error) {
        // The link is over, or was replaced by a newer one.
        if (/** @type {{ status?: number }} */ (error).status === 410) return;
      }
      awaitJoin(link, until);
    }, JOIN_POLL_MS);
  }

  const handlers = {
    async getSpendReport() {
      /** @type {ReturnType<typeof setTimeout> | undefined} */
      let timer;
      const pending = new Promise((resolve) => {
        timer = setTimeout(() => resolve({ pending: true }), answerWithinMs);
      });
      try {
        return await Promise.race([load(), pending]);
      } finally {
        clearTimeout(timer);
      }
    },
    getRanking: async () => ranking,
    async joinRanking() {
      const { url, code, secret } = await startJoin({ client: "orca", report: await load(), homeDir, fetchImpl });
      awaitJoin({ code, secret }, Date.now() + JOIN_EXPIRES_MS);
      return { url };
    },
    /** @param {{ payload: string }} input */
    async createShareLink({ payload }) {
      const { token } = readSource(homeDir);
      const response = await fetchImpl(new URL("/s/new", RANKING_URL), {
        method: "POST",
        // From a linked machine the card shows its owner's name and place.
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ card: payload }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`Fluence could not save the card (HTTP ${response.status})`);
      const { url, text } = await response.json();
      return { url, text };
    },
    hasKey: async () => ({ saved: Boolean(await orca.secrets.get(KEY)), refused }),
    getWidgets: async () => ({ ...widgets }),
    /** @param {{ statusBar?: boolean }} input */
    async setWidgets(input) {
      const next = { statusBar: typeof input?.statusBar === "boolean" ? input.statusBar : widgets.statusBar };
      widgets = next;
      writeWidgets(homeDir, next);
      if (!stopped) {
        if (next.statusBar) {
          hidStatusBar = false;
          void orca.host.call("statusBar.update", {
            id: "today",
            text: cached ? todayLabel(cached.report) : "AI Spend",
            tooltip: "AI Spend today",
            visible: true,
          }).catch(log);
        } else {
          hidStatusBar = true;
          void orca.host.call("statusBar.update", { id: "today", visible: false }).catch(log);
        }
      }
      post("widgets-updated");
      return { ...widgets };
    },
    /** @param {{ key: string | null }} input */
    async setKey({ key }) {
      if (key) {
        // Orca keeps no secret without a system keyring, and trying again would not change that.
        const { status } = await orca.host.call("secrets.protection", {});
        if (status === "unavailable") return { saved: false, keyring: false };
        await orca.secrets.set(KEY, key);
      } else {
        await orca.secrets.delete(KEY);
      }
      void Promise.resolve(running).catch(() => {}).then(() => refresh()).catch(log);
      return { saved: Boolean(key) };
    },
  };
  for (const [name, handler] of Object.entries(handlers)) orca.panels.handle(name, handler);

  orca.commands.register("open", () => show());
  orca.commands.register("refresh", () => {
    refresh().catch(log);
  });
  orca.commands.register("toggleStatusBar", () => handlers.setWidgets({ statusBar: !widgets.statusBar }));
  orca.commands.register("leave", async () => {
    clearTimeout(joinTimer);
    await leaveRanking({ homeDir, fetchImpl });
    // The place is gone now; whether there is one to offer needs an answer from Fluence.
    ranking = { state: "closed" };
    post("ranking-updated");
    await running?.catch(() => {});
    refresh().catch(log);
  });

  // Orca may have been closed while the person was in the browser.
  const pending = pendingJoin(homeDir);
  if (pending) awaitJoin(pending, pending.until);

  refresh().catch(log);
  const timer = setInterval(() => refresh().catch(log), REFRESH_EVERY_MS);
  return () => {
    stopped = true;
    clearInterval(timer);
    clearTimeout(retryTimer);
    clearTimeout(joinTimer);
  };
}

/** @type {(() => void) | undefined} */
let stop;

/** @param {any} orca */
export default function activate(orca) {
  stop = start(orca);
}

export function deactivate() {
  stop?.();
}
