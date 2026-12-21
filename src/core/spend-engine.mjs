import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { promisify } from "node:util";
import * as zlib from "node:zlib";
import { clearAntigravityCache, readAntigravityCalls } from "./antigravity.mjs";
import { classifyModelFamily, computeTokenHeatLevel } from "./codes.mjs";
import { formatShortDateUtc, formatTokens, formatUsd } from "./format.mjs";

export { classifyModelFamily, formatShortDateUtc, formatTokens, formatUsd };

const execFileAsync = promisify(execFile);

export const DEFAULT_BASE_URL = "https://api.fluence.cloud/v1";
export const FLUENCE_SIGNUP_URL = "https://inference.fluence.cloud/r/6xvt5mm99b";
export const FLUENCE_INIT_CMD = "npx fluence-ai init";
/** The `code` of the error when the account's usage could not be read. */
export const FLUENCE_UNAVAILABLE = "fluence_unavailable";
export const PERIOD_KEYS = /** @type {const} */ (["all", "30d", "7d", "today"]);

const DAY_MS = 86_400_000;
const ACTIVITY_DAYS = 52 * 7;
const CATALOG_CACHE_TTL_MS = 60_000;

/** Flat OAuth subscription or non-metered providers that are strictly excluded from external API spend. */
export const EXCLUDED_EXTERNAL_PROVIDERS = new Set([
  "fluence",
  "fluence-anthropic",
  "openai",
  "openai-oauth",
  "openai-codex",
  "github-copilot",
  "copilot",
  "google",
  "google-vertex-oauth",
  "claude-code",
  "codex",
  "chatgpt",
  "vscode-lm",
  "ollama",
  "lmstudio",
]);

/** Providers that represent flat OAuth subscriptions when seen on BB threads. */
export const OAUTH_THREAD_PROVIDERS = new Set([
  "claude-code",
  "claude",
  "codex",
  "openai",
  "openai-oauth",
  "openai-codex",
  "github-copilot",
  "copilot",
  "google",
  "google-vertex-oauth",
  "chatgpt",
  "vscode-lm",
  "acp-antigravity",
  "antigravity",
]);

/** Known paid per-token external API providers tracked automatically in local logs. */
export const KNOWN_METERED_PROVIDERS = new Set([
  "justprosh",
  "openrouter",
  "deepseek",
  "together",
  "togetherai",
  "fireworks",
  "fireworks-ai",
  "groq",
  "mistral",
  "xai",
  "perplexity",
  "cerebras",
  "sambanova",
  "deepinfra",
  "novita",
  "siliconflow",
  "nebius",
  "hyperbolic",
  "parasail",
  "baseten",
  "replicate",
  "moonshot",
  "moonshotai",
  "chutes",
  "featherless",
  "cohere",
  "bedrock",
  "vertex",
  "azure",
  "zhipu",
  "zai",
  "dashscope",
  "alibaba",
  "volcengine",
  "minimax",
  "openai-native",
  "anthropic-api",
]);

const PROVIDER_DISPLAY_NAMES = {
  other: "Other API",
  fluence: "Fluence",
  "fluence-anthropic": "Fluence",
  justprosh: "JustProsh",
  openrouter: "OpenRouter",
  deepseek: "DeepSeek API",
  anthropic: "Anthropic API",
  "anthropic-api": "Anthropic API",
  "openai-native": "OpenAI API",
  together: "Together",
  togetherai: "Together",
  fireworks: "Fireworks",
  "fireworks-ai": "Fireworks",
  groq: "Groq",
  mistral: "Mistral",
  xai: "xAI",
  perplexity: "Perplexity",
  cerebras: "Cerebras",
  sambanova: "SambaNova",
  deepinfra: "DeepInfra",
  novita: "Novita",
  siliconflow: "SiliconFlow",
  nebius: "Nebius",
  hyperbolic: "Hyperbolic",
  parasail: "Parasail",
  baseten: "Baseten",
  replicate: "Replicate",
  moonshot: "Moonshot",
  zhipu: "Zhipu",
  zai: "Z.ai",
  dashscope: "DashScope",
  alibaba: "Alibaba",
  volcengine: "Volcengine",
  minimax: "MiniMax",
  opencode: "OpenCode Zen",
  huggingface: "Hugging Face",
  "vercel-ai-gateway": "Vercel AI Gateway",
};

const KEYCHAIN_SERVICES = ["fluence-ai-api-key", "codex-fluence-api-key"];
const REASONING_SUFFIX_RE = /(?:-(?:xhigh|very-high|high|medium|med|low|minimal|thinking|reasoning)|:(?:thinking|reasoning|extended))$/i;

/** @type {Map<string, { fetchedAt: number, models: any[] }>} */
const catalogCache = new Map();

/**
 * One local day of one model in one log file. `via` is empty for a subscription. `gateway` usage can still be
 * Fluence's own, and the ranking compares it with the account by UTC day, so it carries that day as well.
 * @typedef {[day: string, input: number, output: number, cached: number, model: string, unsplit: number, via: "" | "fluence" | "gateway", utcDay: string]} DailyUsage
 */

/** @typedef {{ mtimeMs: number, size: number, days: Array<DailyUsage>, answers?: string, hasCopies?: boolean }} FileScan */

/** @type {Map<string, FileScan>} */
const fileScanCache = new Map();
const SCAN_INDEX = { version: 7, file: "scan-index-v7.json", saveEveryMs: 5 * 60_000 };
let diskIndexLoaded = false;
let diskIndexSavedAt = 0;
let scanTimeZone;

export function clearCatalogCache() {
  catalogCache.clear();
}

export function clearFileScanCache() {
  fileScanCache.clear();
  clearAntigravityCache();
  diskIndexLoaded = false;
  diskIndexSavedAt = 0;
}

/**
 * Load the per-file scan index from `~/.cache/ai-spend`. The plugin, the CLI and the VS Code extension share it.
 * Skipped when tests supply custom directories so tests stay isolated.
 * @param {string} homeDir
 */
function ensureDiskScanIndexLoaded(homeDir) {
  if (diskIndexLoaded) return;
  diskIndexLoaded = true;
  try {
    const indexPath = path.join(homeDir, ".cache", "ai-spend", SCAN_INDEX.file);
    if (!existsSync(indexPath)) return;
    const raw = JSON.parse(readFileSync(indexPath, "utf8"));
    if (!raw || typeof raw !== "object" || raw.version !== SCAN_INDEX.version || raw.timeZone !== scanTimeZone || !raw.files || typeof raw.files !== "object") {
      return;
    }
    for (const [k, v] of Object.entries(raw.files)) {
      if (
        v &&
        typeof v === "object" &&
        typeof v.mtimeMs === "number" &&
        typeof v.size === "number" &&
        Array.isArray(v.days)
      ) {
        fileScanCache.set(k, v);
      }
    }
  } catch {
    // Ignore corrupt or unreadable cache index.
  }
}

/**
 * Save the scan index. A long-running host rereads the active sessions on every refresh, so it writes at intervals.
 * @param {string} homeDir
 */
function saveDiskScanIndex(homeDir) {
  if (Date.now() - diskIndexSavedAt < SCAN_INDEX.saveEveryMs) return;
  try {
    const dir = path.join(homeDir, ".cache", "ai-spend");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const indexPath = path.join(dir, SCAN_INDEX.file);
    const draft = `${indexPath}.${process.pid}`;
    writeFileSync(draft, JSON.stringify({
      version: SCAN_INDEX.version, timeZone: scanTimeZone, files: Object.fromEntries(fileScanCache),
    }), { mode: 0o600 });
    renameSync(draft, indexPath);
    diskIndexSavedAt = Date.now();
  } catch {
    // Non-fatal: in-memory cache still works.
  }
}

/**
 * Format a USD balance with two decimal places below $1,000 (e.g. "$49.98").
 * @param {number} value
 * @returns {string}
 */
export function formatBalanceUsd(value) {
  const n = Number.isFinite(value) ? Math.max(0, value) : 0;
  if (n >= 1000) return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `$${n.toFixed(2)}`;
}

const RATE_USD_FORMAT = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

/**
 * Format a USD rate per 1M tokens with up to four decimals for sub-cent prices (e.g. "$0.07", "$0.019", "$2.50").
 * @param {number} value
 * @returns {string}
 */
export function formatRatePerM(value) {
  const n = Number.isFinite(value) ? Math.max(0, value) : 0;
  return RATE_USD_FORMAT.format(n);
}

const MODEL_LAB_PREFIX_ALIASES = {
  anthropic: "anthropic",
  claude: "anthropic",
  openai: "openai",
  gpt: "openai",
  deepseek: "deepseek",
  google: "google",
  gemini: "google",
  vertex: "google",
  vertexai: "google",
  qwen: "qwen",
  alibaba: "qwen",
  alibabacloud: "qwen",
  dashscope: "qwen",
  moonshot: "moonshot",
  moonshotai: "moonshot",
  kimi: "moonshot",
  zai: "zai",
  zhipu: "zai",
  zhipuai: "zai",
  glm: "zai",
  minimax: "minimax",
  xai: "xai",
  grok: "xai",
  spacex: "xai",
  spacexai: "xai",
  spacexsi: "xai",
  mistral: "mistral",
  mistralai: "mistral",
  meta: "meta",
  metallama: "meta",
  llama: "meta",
  xiaomi: "xiaomi",
  mimo: "xiaomi",
  cohere: "cohere",
  perplexity: "perplexity",
  nvidia: "nvidia",
  microsoft: "microsoft",
  azure: "microsoft",
  amazon: "amazon",
  amazonbedrock: "amazon",
  bedrock: "amazon",
  bytedance: "bytedance",
  bytedanceseed: "bytedance",
  seed: "bytedance",
  stepfun: "stepfun",
  baidu: "baidu",
  together: "together",
  togetherai: "together",
  fireworks: "fireworks",
  fireworksai: "fireworks",
  groq: "groq",
  cerebras: "cerebras",
  fluence: "fluence",
  profile: "fluence",
};

const FAMILY_TO_LAB = {
  Anthropic: "anthropic",
  DeepSeek: "deepseek",
  GPT: "openai",
  Gemini: "google",
  Gemma: "google",
  Grok: "xai",
  Qwen: "qwen",
  Kimi: "moonshot",
  GLM: "zai",
  MiniMax: "minimax",
  Mistral: "mistral",
  Llama: "meta",
  MiMo: "xiaomi",
};

/**
 * Resolve the AI model lab logo identifier (e.g. "deepseek", "anthropic", "openai", "google", "qwen")
 * for a raw or catalog-matched model slug.
 * @param {string | null | undefined} modelSlug
 * @param {Record<string, any> | null | undefined} [catalogModel]
 * @returns {string}
 */
export function resolveModelVendor(modelSlug, catalogModel = null) {
  const raw = String(modelSlug || "").trim().toLowerCase();
  if (/^(?:fluence\/(?:cheapest|coder|architect|routines)(?:$|:)|profile\/)/.test(raw)) {
    return "fluence";
  }

  const catalogId = typeof catalogModel?.id === "string" ? catalogModel.id.trim().toLowerCase() : "";
  if (catalogId.includes("/")) {
    const catPrefix = catalogId.split("/")[0].replace(/[^a-z0-9]/g, "");
    if (catPrefix && MODEL_LAB_PREFIX_ALIASES[catPrefix]) {
      return MODEL_LAB_PREFIX_ALIASES[catPrefix];
    }
  }

  for (const field of [catalogModel?.vendor, catalogModel?.owned_by]) {
    if (typeof field === "string" && field.trim()) {
      const norm = field.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
      if (norm && MODEL_LAB_PREFIX_ALIASES[norm]) {
        return MODEL_LAB_PREFIX_ALIASES[norm];
      }
    }
  }

  const stripped = raw.replace(
    /^(?:(?:fluence(?:-anthropic)?|codex|opencode|claude-code|justprosh|openrouter)\/)+/,
    "",
  );
  if (stripped.includes("/")) {
    const prefix = stripped.split("/")[0].replace(/[^a-z0-9]/g, "");
    if (prefix && MODEL_LAB_PREFIX_ALIASES[prefix]) {
      return MODEL_LAB_PREFIX_ALIASES[prefix];
    }
  }

  const family = classifyModelFamily(catalogId || stripped || raw);
  return FAMILY_TO_LAB[family] ?? "";
}

/**
 * Resolve per-1M input, output, and cache-read rates for a thread receipt.
 * Uses Fluence pricing on Fluence threads and retail list pricing on external metered threads.
 * @param {Record<string, any> | null | undefined} catalogModel
 * @param {boolean} isFluence
 */
export function extractCatalogRates(catalogModel, isFluence) {
  const fluenceRates = normalizeRates(catalogModel?.pricing);
  const discount = Number(catalogModel?.discount_percent ?? catalogModel?.discountPercent) || 0;
  const listRates =
    normalizeRates(catalogModel?.list_pricing ?? catalogModel?.listPricing) ??
    (fluenceRates && discount > 0 && discount < 99
      ? Object.fromEntries(
          Object.entries(fluenceRates).map(([kind, rate]) => [kind, rate / (1 - discount / 100)]),
        )
      : fluenceRates);
  const chosen = isFluence ? fluenceRates : listRates;
  if (!chosen) return null;
  return {
    inputUsdPerM: chosen.input,
    outputUsdPerM: chosen.output,
    cacheReadUsdPerM: chosen.cacheRead,
    inputLabel: formatRatePerM(chosen.input),
    outputLabel: formatRatePerM(chosen.output),
    cacheReadLabel: formatRatePerM(chosen.cacheRead),
  };
}

/**
 * Format a receipt USD amount (always shows cents below $100 for precision, e.g. "$0.37", "$3.81").
 * @param {number} value
 * @returns {string}
 */
export function formatReceiptUsd(value) {
  const n = Number.isFinite(value) ? Math.max(0, value) : 0;
  if (n >= 1000) return `$${Math.round(n).toLocaleString("en-US")}`;
  if (n >= 100) return `$${Math.round(n)}`;
  return `$${n.toFixed(2)}`;
}

/**
 * @param {number} count
 * @returns {string}
 */
export function formatTokensLabel(count) {
  return `${formatTokens(count)} tok`;
}

/**
 * Return the device's calendar day at the time of the event, including DST.
 * @param {Date | number | string} input
 */
export function localDayString(input) {
  const d = input instanceof Date ? input : new Date(input);
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}

/**
 * Shift a date label without applying any timezone offset to it.
 * @param {string} dayStr
 * @param {number} deltaDays
 * @returns {string}
 */
export function shiftUtcDay(dayStr, deltaDays) {
  const ms = Date.parse(`${dayStr}T00:00:00.000Z`);
  return new Date(ms + deltaDays * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Compute local, end-exclusive period bounds for the 4 tabs: all (52 weeks), 30d, 7d, today.
 * @param {Date | number} [nowInput]
 * @returns {Record<"all" | "30d" | "7d" | "today", { from: string, to: string, fromMs: number, toMs: number }>}
 */
export function computePeriodBounds(nowInput = new Date()) {
  const today = localDayString(nowInput);
  const toMs = Date.parse(`${shiftUtcDay(today, 1)}T00:00:00`);
  /** @param {number} offsetDays */
  const make = (offsetDays) => {
    const from = shiftUtcDay(today, -offsetDays);
    return {
      from,
      to: today,
      fromMs: Date.parse(`${from}T00:00:00`),
      toMs,
    };
  };
  return {
    all: make(ACTIVITY_DAYS - 1),
    "30d": make(29),
    "7d": make(6),
    today: make(0),
  };
}

/**
 * @param {string} providerId
 * @returns {string}
 */
export function displayProviderName(providerId) {
  const key = String(providerId || "").trim().toLowerCase();
  if (!key) return "External API";
  if (PROVIDER_DISPLAY_NAMES[key]) return PROVIDER_DISPLAY_NAMES[key];
  return key
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Short display name for a provider inside daily hover tooltips (e.g. "JustProsh", "OpenRouter", "DeepSeek").
 * @param {string} providerId
 * @returns {string}
 */
export function hoverProviderName(providerId) {
  const full = displayProviderName(providerId);
  return full.replace(/\s+API$/i, "");
}

/**
 * Show the recorded daily total before the available token split and spend.
 * @param {{
 *   label: string,
 *   fluenceUsd?: number,
 *   externalByProvider?: Record<string, number>,
 *   inputTokens?: number,
 *   outputTokens?: number,
 *   totalTokens?: number,
 *   apiSpendUsd?: number,
 * }} day
 * @returns {string}
 */
export function formatDailyHover(day) {
  const hasUnifiedTokenFields =
    day.totalTokens !== undefined ||
    day.inputTokens !== undefined ||
    day.outputTokens !== undefined;
  if (hasUnifiedTokenFields) {
    const inputTokens = Math.max(0, Number(day.inputTokens || 0));
    const outputTokens = Math.max(0, Number(day.outputTokens || 0));
    const apiSpendUsd = Math.max(0, Number(day.apiSpendUsd ?? day.fluenceUsd ?? 0));
    const totalTokens = day.totalTokens ?? inputTokens + outputTokens;
    const parts = totalTokens > 0 ? [formatTokensLabel(totalTokens)] : [];
    if (inputTokens > 0 || outputTokens > 0) {
      parts.push(`${formatTokens(inputTokens)} in`);
      parts.push(`${formatTokens(outputTokens)} out`);
    }
    if (apiSpendUsd > 0) {
      parts.push(`${formatUsd(apiSpendUsd)} API`);
    }
    if (parts.length === 0) return `${day.label} · 0 tok`;
    return `${day.label} · ${parts.join(" · ")}`;
  }

  const parts = [];
  if ((day.fluenceUsd ?? 0) > 0) {
    parts.push(`${formatUsd(day.fluenceUsd ?? 0)} Fluence`);
  }
  const externalEntries = Object.entries(day.externalByProvider ?? {})
    .filter(([, amount]) => Number.isFinite(amount) && amount > 0)
    .sort((a, b) => b[1] - a[1]);
  for (const [providerId, amount] of externalEntries) {
    parts.push(`${formatUsd(amount)} ${hoverProviderName(providerId)}`);
  }
  if (parts.length === 0) return `${day.label} · $0`;
  return `${day.label} · ${parts.join(" + ")}`;
}

/**
 * Parse a rate value (USD per 1M tokens) safely.
 * @param {unknown} value
 * @param {number} fallback
 * @returns {number}
 */
function parseRate(value, fallback = 0) {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/**
 * Extract normalized rate tuple from a catalog rates object.
 * @param {Record<string, unknown> | null | undefined} rates
 */
function normalizeRates(rates) {
  if (!rates || typeof rates !== "object") return null;
  const input = parseRate(rates.input ?? rates.prompt, NaN);
  const output = parseRate(rates.output ?? rates.completion, NaN);
  if (!Number.isFinite(input) || !Number.isFinite(output)) return null;
  const cacheRead = parseRate(rates.cache_read ?? rates.cacheRead ?? rates.cached_input ?? rates.input_cache_read, input);
  const cacheWrite = parseRate(rates.cache_write ?? rates.cacheWrite ?? rates.input_cache_write, input);
  return { input, output, cacheRead, cacheWrite };
}

/**
 * Clean a raw model slug for catalog comparison.
 * @param {string} raw
 * @returns {string}
 */
export function stripModelReasoningSuffix(raw) {
  let slug = String(raw || "").trim().toLowerCase();
  while (REASONING_SUFFIX_RE.test(slug)) {
    slug = slug.replace(REASONING_SUFFIX_RE, "");
  }
  return slug;
}

/**
 * Match a raw or provider-prefixed model slug against Fluence `/v1/models` entries.
 * Handles exact match, bare slug match, and reasoning suffix stripping
 * (e.g. `gemini-4-hydrogen-low` -> `google/gemini-4-hydrogen`, `gpt-6.2-astra` -> `openai/gpt-6.2-astra`).
 * @param {string} modelSlug
 * @param {Array<Record<string, any>>} catalog
 */
export function matchCatalogModel(modelSlug, catalog) {
  if (!modelSlug || !Array.isArray(catalog) || catalog.length === 0) return null;
  const rawLower = String(modelSlug).trim().toLowerCase();
  const bareRaw = rawLower.includes("/") ? rawLower.slice(rawLower.indexOf("/") + 1) : rawLower;
  const strippedFull = stripModelReasoningSuffix(rawLower);
  const strippedBare = stripModelReasoningSuffix(bareRaw);

  /** @type {Array<{ model: any, id: string, bare: string }>} */
  const indexed = [];
  for (const model of catalog) {
    if (!model || typeof model.id !== "string") continue;
    const id = model.id.toLowerCase();
    const bare = id.includes("/") ? id.slice(id.indexOf("/") + 1) : id;
    indexed.push({ model, id, bare });
  }

  for (const candidate of [rawLower, strippedFull]) {
    const exact = indexed.find((item) => item.id === candidate);
    if (exact) return exact.model;
  }
  for (const candidate of [bareRaw, strippedBare]) {
    const bareMatch = indexed.find((item) => item.bare === candidate);
    if (bareMatch) return bareMatch.model;
  }
  // Fallback: match when catalog bare slug matches strippedBare with dots/dashes normalized
  const normTarget = strippedBare.replace(/[._]/g, "-");
  const normalizedMatch = indexed.find((item) => item.bare.replace(/[._]/g, "-") === normTarget);
  if (normalizedMatch) return normalizedMatch.model;
  return null;
}

/**
 * Price a token usage breakdown against a Fluence catalog model.
 * In OpenCode `session_message`, `input` is ALREADY uncached input tokens, separate from `cacheRead`.
 * @param {{ uncachedInput?: number, cacheRead?: number, cacheWrite?: number, output?: number, reasoning?: number }} tokens
 * @param {Record<string, any> | null} catalogModel
 * @returns {{ externalCost: number, fluenceCost: number, wouldSave: number, matched: boolean }}
 */
export function priceTokensAgainstCatalog(tokens, catalogModel) {
  const uncachedInput = Math.max(0, Number(tokens.uncachedInput || 0));
  const cacheRead = Math.max(0, Number(tokens.cacheRead || 0));
  const cacheWrite = Math.max(0, Number(tokens.cacheWrite || 0));
  const output = Math.max(0, Number(tokens.output || 0)) + Math.max(0, Number(tokens.reasoning || 0));

  const fluenceRates = normalizeRates(catalogModel?.pricing);
  const discount = Number(catalogModel?.discount_percent) || 0;
  const listRates = normalizeRates(catalogModel?.list_pricing) ?? (fluenceRates && discount > 0 && discount < 99
    ? Object.fromEntries(Object.entries(fluenceRates).map(([kind, rate]) => [kind, rate / (1 - discount / 100)]))
    : fluenceRates);
  if (!fluenceRates || !listRates) {
    return { externalCost: 0, fluenceCost: 0, wouldSave: 0, matched: false };
  }

  const calc = (r) =>
    (uncachedInput * r.input + cacheRead * r.cacheRead + cacheWrite * r.cacheWrite + output * r.output) / 1e6;

  const externalCost = calc(listRates);
  const fluenceCost = calc(fluenceRates);
  const wouldSave = Math.max(0, externalCost - fluenceCost);
  return { externalCost, fluenceCost, wouldSave, matched: true };
}

/**
 * Check if a model slug is a free-tier model that should be excluded from paid API tracking.
 * @param {string} providerId
 * @param {string} modelId
 * @returns {boolean}
 */
export function isFreeModel(providerId, modelId) {
  const slug = String(modelId || "").trim().toLowerCase();
  const prov = String(providerId || "").trim().toLowerCase();
  if (!slug) return false;
  if (slug.endsWith(":free") || slug.endsWith("-free") || slug === "free") return true;
  if (prov === "opencode" && (slug.includes("free") || slug.endsWith("-free"))) return true;
  return false;
}

/**
 * Safely parse a JSON file, returning null on missing/corrupt file.
 * @param {string} filePath
 * @returns {any}
 */
function readJsonSafe(filePath) {
  try {
    if (!filePath || !existsSync(filePath)) return null;
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Parse settings as OpenCode and Pi do: with comments and trailing commas. Null on a missing or broken file.
 * @param {string} filePath
 * @returns {any}
 */
function readSettings(filePath) {
  try {
    const outsideStrings = (text, pattern) => text.replace(pattern, (found) => (found[0] === '"' ? found : ""));
    const text = readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
    const bare = outsideStrings(text, /"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g);
    return JSON.parse(outsideStrings(bare, /"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/g));
  } catch {
    return null;
  }
}

/**
 * OpenCode's settings: `opencode.jsonc` next to `opencode.json` is read too, and its values win.
 * @param {string} configPath
 * @returns {Record<string, any> | null}
 */
function readOpenCodeSettings(configPath) {
  const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
  const merge = (under, over) => (isRecord(under) && isRecord(over)
    ? Object.fromEntries([...new Set([...Object.keys(under), ...Object.keys(over)])].map((key) => [key, key in over ? merge(under[key], over[key]) : under[key]]))
    : over);
  const files = [configPath, ...(path.basename(configPath) === "opencode.json" ? [`${configPath}c`] : [])].map(readSettings).filter(isRecord);
  return files.length > 0 ? files.reduce(merge) : null;
}

/**
 * Check if a string looks like a non-placeholder literal API key.
 * @param {unknown} value
 * @returns {string | null}
 */
function normalizeLiteralKey(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{env:") || /^[$!]/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Resolve the Fluence API key (read-only) following the exact spec order:
 * 1. Explicit plugin setting `apiKey`
 * 2. `process.env.FLUENCE_API_KEY`
 * 3. macOS Keychain (`fluence-ai-api-key`, then `codex-fluence-api-key`)
 * 4. Literal key in `~/.config/opencode/opencode.json` or `opencode.jsonc`
 * 5. Literal key in Pi's `~/.pi/agent/models.json` or `auth.json`
 * A provider named `fluence` at somebody else's address has somebody else's key, which must not go to Fluence.
 *
 * @param {{
 *   settingApiKey?: string | null,
 *   baseUrl?: string,
 *   env?: Record<string, string | undefined>,
 *   platform?: string,
 *   homeDir?: string,
 *   opencodeConfigPath?: string,
 *   execFileImpl?: (file: string, args: string[], opts?: any) => Promise<{ stdout: string, stderr: string }>,
 * }} [options]
 * @returns {Promise<{ apiKey: string | null, source: "setting" | "env" | "keychain" | "opencode" | "pi" | null }>}
 */
export async function resolveFluenceApiKey(options = {}) {
  const fromSetting = normalizeLiteralKey(options.settingApiKey);
  if (fromSetting) return { apiKey: fromSetting, source: "setting" };

  const env = options.env ?? process.env;
  const fromEnv = normalizeLiteralKey(env?.FLUENCE_API_KEY);
  if (fromEnv) return { apiKey: fromEnv, source: "env" };

  const platform = options.platform ?? process.platform;
  const execImpl = options.execFileImpl ?? execFileAsync;
  if (platform === "darwin") {
    for (const service of KEYCHAIN_SERVICES) {
      try {
        const { stdout } = await execImpl(
          "/usr/bin/security",
          ["find-generic-password", "-s", service, "-w"],
          { encoding: "utf8", timeout: 2000 },
        );
        const key = normalizeLiteralKey(stdout);
        if (key) return { apiKey: key, source: "keychain" };
      } catch {
        // Keychain entry absent or unavailable; continue to next source.
      }
    }
  }

  const homeDir = options.homeDir ?? os.homedir();
  const configPath = options.opencodeConfigPath ?? xdgFile(options, "XDG_CONFIG_HOME", ".config", "opencode", "opencode.json");
  const config = readOpenCodeSettings(configPath);
  for (const entry of [config?.providers?.fluence, config?.provider?.fluence]) {
    const url = openCodeBaseUrl(entry);
    if (url && !isFluenceUrl(url, options.baseUrl)) continue;
    const key = [entry?.settings?.apiKey, entry?.options?.apiKey, entry?.apiKey].map(normalizeLiteralKey).find(Boolean);
    if (key) return { apiKey: key, source: "opencode" };
  }

  const { auth, providers } = readPiSetup(piAgentDir(homeDir, envOf(options)), options.baseUrl);
  if (piBaseUrls(providers.fluence).every((url) => isFluenceUrl(url, options.baseUrl))) {
    const key = normalizeLiteralKey(auth.fluence?.key) ?? normalizeLiteralKey(providers.fluence?.apiKey);
    if (key) return { apiKey: key, source: "pi" };
  }

  return { apiKey: null, source: null };
}

/**
 * Whether an address is Fluence's, or the one the host is set to.
 * @param {unknown} url @param {string} [baseUrl]
 */
function isFluenceUrl(url, baseUrl) {
  const plain = (value) => String(value ?? "").trim().replace(/\/+$/, "").toLowerCase();
  return /^https:\/\/api\.fluence\.cloud(:443)?(\/|$)/.test(plain(url)) || Boolean(baseUrl && plain(url) === plain(baseUrl));
}

/** The provider names Fluence's own setup writes. */
const isFluenceName = (providerId) => providerId === "fluence" || providerId === "fluence-anthropic";

/** A provider's ID in the report. Somebody else's gateway under Fluence's name is not Fluence. */
const apiIdOf = (providerId) => (isFluenceName(providerId) ? "other" : providerId);

/** @param {any} entry */
const openCodeBaseUrl = (entry) =>
  entry?.options?.baseURL ?? entry?.options?.baseUrl ?? entry?.settings?.baseURL ?? entry?.settings?.baseUrl ?? entry?.baseURL ?? entry?.baseUrl;

/** Every address a Pi provider may call: its own, and those of single models. @param {any} entry @returns {string[]} */
const piBaseUrls = (entry) => [entry?.baseUrl, ...(Array.isArray(entry?.models) ? entry.models.map((model) => model?.baseUrl) : [])].filter(Boolean);

/** A given home directory stands alone: the settings of the running process describe another one. */
const envOf = (options) => options.env ?? (options.homeDir === undefined ? process.env : {});

/**
 * A file under an XDG folder. A host started outside the person's shell may lack the variable, and the other way round,
 * so the usual folder is the second choice.
 * @param {{ homeDir?: string, env?: Record<string, string | undefined> }} options
 * @param {"XDG_CONFIG_HOME" | "XDG_DATA_HOME"} name @param {string} usual @param {string[]} file
 */
function xdgFile(options, name, usual, ...file) {
  const own = envOf(options)[name];
  const moved = own && path.isAbsolute(own) ? path.join(own, ...file) : null;
  return moved && existsSync(moved) ? moved : path.join(options.homeDir ?? os.homedir(), usual, ...file);
}

/** @param {string} homeDir @param {Record<string, string | undefined>} env */
function piAgentDir(homeDir, env) {
  return piPath(env.PI_CODING_AGENT_DIR, homeDir) ?? path.join(homeDir, ".pi", "agent");
}

/** @param {unknown} raw @param {string} homeDir */
function piPath(raw, homeDir) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const full = raw.trim().replace(/^~(?=$|[\\/])/, () => homeDir);
  return path.isAbsolute(full) ? full : null;
}

/**
 * How Pi signs in to each provider, and the providers the person added.
 * @param {string} agentDir
 * @param {string} [baseUrl]
 * @returns {{ auth: Record<string, any>, providers: Record<string, any>, baseUrl?: string }}
 */
function readPiSetup(agentDir, baseUrl) {
  const record = (value) => (value && typeof value === "object" ? value : {});
  return {
    auth: record(readJsonSafe(path.join(agentDir, "auth.json"))),
    providers: record(readSettings(path.join(agentDir, "models.json"))?.providers),
    baseUrl,
  };
}

/** @param {unknown} url */
const isLocalUrl = (url) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(String(url ?? "").trim());

/**
 * Inspect `~/.config/opencode/opencode.json` for explicitly configured third-party metered providers.
 * @param {string} configPath
 * @param {Record<string, any> | null} [parsedConfig]
 * @param {string} [ownBaseUrl]
 * @returns {{ meteredProviders: Set<string>, fluenceProviders: Set<string>, anthropicHasApiKey: boolean }}
 */
function inspectOpenCodeConfig(configPath, parsedConfig, ownBaseUrl) {
  const meteredProviders = new Set();
  const fluenceProviders = new Set(["fluence", "fluence-anthropic"]);
  let anthropicHasApiKey = false;
  const config = parsedConfig ?? readOpenCodeSettings(configPath);
  if (!config || typeof config !== "object") {
    return { meteredProviders, fluenceProviders, anthropicHasApiKey };
  }
  const tables = [config.providers, config.provider].filter((t) => t && typeof t === "object");
  for (const table of tables) {
    for (const [rawId, entry] of Object.entries(table)) {
      const id = String(rawId).trim().toLowerCase();
      if (!id || !entry || typeof entry !== "object") continue;
      const baseUrl = openCodeBaseUrl(entry);
      const apiKey = entry.options?.apiKey ?? entry.settings?.apiKey ?? entry.apiKey;
      if (isFluenceUrl(baseUrl, ownBaseUrl)) {
        fluenceProviders.add(id);
        continue;
      }
      const isNamesake = isFluenceName(id) && /^https?:/i.test(String(baseUrl ?? "").trim());
      if (isNamesake) fluenceProviders.delete(id);
      // A model served on this machine is not a metered API.
      if (isLocalUrl(baseUrl)) continue;
      const hasCustomEndpoint = typeof baseUrl === "string" && baseUrl.trim().length > 0;
      const hasApiKey = typeof apiKey === "string" && apiKey.trim().length > 0;
      if (id === "anthropic" && hasApiKey) {
        anthropicHasApiKey = true;
      }
      if (EXCLUDED_EXTERNAL_PROVIDERS.has(id) && !isNamesake) continue;
      if (hasCustomEndpoint || hasApiKey) {
        meteredProviders.add(id);
      }
    }
  }
  return { meteredProviders, fluenceProviders, anthropicHasApiKey };
}

/**
 * Decide whether a local OpenCode provider + model row is a metered external API call.
 * @param {string} providerId
 * @param {string} modelId
 * @param {{ meteredProviders?: Set<string>, fluenceProviders?: Set<string>, anthropicHasApiKey?: boolean }} configMeta
 * @returns {boolean}
 */
export function isMeteredExternalProvider(providerId, modelId, configMeta) {
  const prov = String(providerId || "").trim().toLowerCase();
  if (!prov) return false;
  if (configMeta?.fluenceProviders?.has(prov)) return false;
  if (EXCLUDED_EXTERNAL_PROVIDERS.has(prov) && !(isFluenceName(prov) && configMeta?.meteredProviders?.has(prov))) return false;
  if (isFreeModel(prov, modelId)) return false;
  if (prov === "opencode") return false;
  if (prov === "anthropic") {
    return Boolean(configMeta?.anthropicHasApiKey);
  }
  if (KNOWN_METERED_PROVIDERS.has(prov)) return true;
  if (configMeta?.meteredProviders?.has(prov)) return true;
  return false;
}

/**
 * Normalize a timestamp value (seconds or milliseconds or ISO string) to epoch ms.
 * @param {unknown} raw
 * @returns {number}
 */
function toEpochMs(raw) {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw > 1e11 ? raw : raw * 1000;
  }
  if (typeof raw === "string") {
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 0) {
      return asNum > 1e11 ? asNum : asNum * 1000;
    }
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

/**
 * One more try when the connection breaks. Every request here may arrive twice without harm.
 * @param {typeof fetch} fetchImpl @param {string | URL} url @param {RequestInit} init
 */
export async function fetchTwice(fetchImpl, url, init) {
  try {
    return await fetchImpl(url, init);
  } catch (error) {
    // `fetch` reports a broken connection as a TypeError.
    if (!(error instanceof TypeError) || init.signal?.aborted) throw error;
    await new Promise((resolve) => { setTimeout(resolve, 300); });
    return fetchImpl(url, init);
  }
}

/**
 * Fetch public Fluence model catalog (`GET /v1/models?output_modalities=all`) with 60s in-memory cache.
 * @param {{
 *   baseUrl?: string,
 *   fetchImpl?: typeof fetch,
 *   nowMs?: number,
 *   bypassCache?: boolean,
 * }} [options]
 * @returns {Promise<Array<Record<string, any>>>}
 */
export async function fetchModelCatalog(options = {}) {
  const baseUrl = String(options.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const nowMs = options.nowMs ?? Date.now();
  const cached = catalogCache.get(baseUrl);
  if (!options.bypassCache && cached && nowMs - cached.fetchedAt < CATALOG_CACHE_TTL_MS) {
    return cached.models;
  }

  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== "function") return cached?.models ?? [];

  try {
    const res = await fetchTwice(fetchImpl, `${baseUrl}/models?output_modalities=all`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return cached?.models ?? [];
    const body = await res.json();
    const models = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : [];
    catalogCache.set(baseUrl, { fetchedAt: nowMs, models });
    return models;
  } catch {
    return cached?.models ?? [];
  }
}

/**
 * Run a read-only SQLite query with Node's `node:sqlite` or the `sqlite3` command, whichever is available.
 * An injected `execImpl` goes first.
 * @param {string} dbPath
 * @param {string} sql
 * @param {(file: string, args: string[], opts?: any) => Promise<{ stdout: string, stderr: string }>} [execImpl]
 * @returns {Promise<Array<Record<string, any>>>}
 */
async function querySqliteJson(dbPath, sql, execImpl) {
  if (!dbPath || !existsSync(dbPath)) return [];
  const withNode = async () => {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      return db.prepare(sql).all().map((row) => ({ ...row }));
    } finally {
      db.close();
    }
  };
  const withCommand = async () => {
    const { stdout } = await (execImpl ?? execFileAsync)(
      "sqlite3",
      ["-readonly", "-json", "-cmd", ".timeout 1500", dbPath, sql],
      { encoding: "utf8", timeout: 4000, maxBuffer: 16 * 1024 * 1024 },
    );
    const rows = JSON.parse(String(stdout || "").trim() || "[]");
    return Array.isArray(rows) ? rows : [];
  };
  for (const read of execImpl ? [withCommand, withNode] : [withNode, withCommand]) {
    try {
      return await read();
    } catch {
      // Try the other reader.
    }
  }
  return [];
}

/**
 * Scan OpenCode SQLite (`~/.local/share/opencode/opencode.db`) for metered external API calls.
 * Strictly excludes Fluence (counted via API), flat OAuth subscriptions, free models, and 0-token probes.
 * @param {{
 *   dbPath?: string,
 *   opencodeConfigPath?: string,
 *   opencodeConfig?: Record<string, any> | null,
 *   homeDir?: string,
 *   catalog?: Array<Record<string, any>>,
 *   sinceMs?: number,
 *   execFileImpl?: (file: string, args: string[], opts?: any) => Promise<{ stdout: string, stderr: string }>,
 * }} [options]
 */
export async function scanOpenCodeExternalUsage(options = {}) {
  const dbPath = options.dbPath ?? xdgFile(options, "XDG_DATA_HOME", path.join(".local", "share"), "opencode", "opencode.db");
  const configPath = options.opencodeConfigPath ?? xdgFile(options, "XDG_CONFIG_HOME", ".config", "opencode", "opencode.json");
  const configMeta = inspectOpenCodeConfig(configPath, options.opencodeConfig, options.baseUrl);
  const sinceMs = Math.max(0, Math.floor(options.sinceMs ?? 0));

  const sql = [
    // A forked session copies its answers: DISTINCT reads each once.
    "SELECT DISTINCT",
    "  time_created,",
    "  json_extract(data, '$.time.completed') AS completed,",
    "  json_extract(data, '$.model.providerID') AS provider_id,",
    "  json_extract(data, '$.model.id') AS model_id,",
    "  COALESCE(json_extract(data, '$.cost'), 0) AS cost,",
    "  COALESCE(json_extract(data, '$.tokens.input'), 0) AS input_tokens,",
    "  COALESCE(json_extract(data, '$.tokens.output'), 0) AS output_tokens,",
    "  COALESCE(json_extract(data, '$.tokens.reasoning'), 0) AS reasoning_tokens,",
    "  COALESCE(json_extract(data, '$.tokens.cache.read'), 0) AS cache_read_tokens,",
    "  COALESCE(json_extract(data, '$.tokens.cache.write'), 0) AS cache_write_tokens",
    "FROM session_message",
    "WHERE type IN ('assistant', 'compaction')",
    "  AND json_extract(data, '$.model.providerID') IS NOT NULL",
    sinceMs > 0 ? `  AND time_created >= ${sinceMs}` : "",
    ";",
  ].filter(Boolean).join("\n");

  const rows = await querySqliteJson(dbPath, sql, options.execFileImpl);
  const catalog = options.catalog ?? [];
  const entries = [];

  for (const row of rows) {
    const providerId = String(row.provider_id || "").trim().toLowerCase();
    const modelId = String(row.model_id || "").trim();
    if (!isMeteredExternalProvider(providerId, modelId, configMeta)) continue;

    const uncachedInput = Math.max(0, Number(row.input_tokens || 0));
    const output = Math.max(0, Number(row.output_tokens || 0));
    const reasoning = Math.max(0, Number(row.reasoning_tokens || 0));
    const cacheRead = Math.max(0, Number(row.cache_read_tokens || 0));
    const cacheWrite = Math.max(0, Number(row.cache_write_tokens || 0));
    const totalTokens = uncachedInput + output + reasoning + cacheRead + cacheWrite;
    if (totalTokens <= 0) continue;

    const timestampMs = toEpochMs(row.time_created);
    if (timestampMs <= 0) continue;

    const matchedModel = matchCatalogModel(modelId, catalog);
    const priced = priceTokensAgainstCatalog(
      { uncachedInput, cacheRead, cacheWrite, output, reasoning },
      matchedModel,
    );
    const recordedCost = Math.max(0, Number(row.cost || 0));
    const externalCost = recordedCost > 0 ? recordedCost : priced.externalCost;
    const fluenceCost = priced.matched ? priced.fluenceCost : externalCost;
    const wouldSave = Math.max(0, externalCost - fluenceCost);

    entries.push({
      source: "OpenCode",
      providerId: apiIdOf(providerId),
      modelId: modelId || "unknown",
      timestampMs,
      day: localDayString(timestampMs),
      totalTokens,
      uncachedInput,
      cacheRead,
      cacheWrite,
      output: output + reasoning,
      externalCost,
      fluenceCost,
      wouldSave,
    });
  }

  return entries;
}

/**
 * The globalStorage folders of VS Code and the editors built on it, where Cline and Roo Code keep their tasks.
 * @param {string} homeDir
 * @param {string} platform
 * @param {Record<string, string | undefined>} env
 * @param {string[]} editorDirs more of them: the folder of the editor that asks
 * @returns {Array<{ dir: string, tool: string }>}
 */
function defaultClineStorageDirs(homeDir, platform, env, editorDirs) {
  /** @param {string} name @param {string} usual the variable's folder and the usual one, as `xdgFile` reads them */
  const folders = (name, usual) => [usual, ...(env[name] && path.isAbsolute(env[name]) ? [env[name]] : [])];
  const apps =
    platform === "darwin"
      ? [path.join(homeDir, "Library", "Application Support")]
      : platform === "win32"
        ? [env.APPDATA || path.join(homeDir, "AppData", "Roaming")]
        : folders("XDG_CONFIG_HOME", path.join(homeDir, ".config"));
  const roots = apps.flatMap((dir) =>
    ["Code", "Code - Insiders", "Cursor", "VSCodium"].map((app) => path.join(dir, app, "User", "globalStorage")),
  );
  if (platform !== "darwin" && platform !== "win32") {
    // A window opened over SSH, in WSL, in a container or in a browser keeps its extensions' files on this side.
    roots.push(
      ...[".vscode-server", ".vscode-server-insiders", ".cursor-server", ".openvscode-server"].map((dir) =>
        path.join(homeDir, dir, "data", "User", "globalStorage"),
      ),
      ...folders("XDG_DATA_HOME", path.join(homeDir, ".local", "share")).map((dir) => path.join(dir, "code-server", "User", "globalStorage")),
    );
  }
  // One folder named twice would count its tasks twice.
  const once = new Map(
    [...roots, ...editorDirs].map((dir) => [platform === "win32" ? path.resolve(dir).toLowerCase() : path.resolve(dir), path.normalize(dir)]),
  );

  const extensions = [
    { id: "saoudrizwan.claude-dev", tool: "Cline" },
    { id: "rooveterinaryinc.roo-cline", tool: "Roo Code" },
  ];

  const results = [];
  for (const root of once.values()) {
    for (const ext of extensions) {
      results.push({ dir: path.join(root, ext.id, "tasks"), tool: ext.tool });
    }
  }
  return results;
}

/**
 * Scan local Cline / Roo Code task logs for metered external API spend.
 * @param {{
 *   homeDir?: string,
 *   platform?: string,
 *   clineStorageDirs?: Array<string | { dir: string, tool?: string }>,
 *   editorStorageDirs?: string[],
 *   catalog?: Array<Record<string, any>>,
 *   sinceMs?: number,
 * }} [options]
 */
export function scanClineRooUsage(options = {}, fluenceActivity = []) {
  const homeDir = options.homeDir ?? os.homedir();
  const platform = options.platform ?? process.platform;
  const sinceMs = Math.max(0, Math.floor(options.sinceMs ?? 0));
  const catalog = options.catalog ?? [];

  const targets = options.clineStorageDirs
    ? options.clineStorageDirs.map((item) =>
        typeof item === "string"
          ? { dir: item, tool: item.toLowerCase().includes("roo") ? "Roo Code" : "Cline" }
          : { dir: item.dir, tool: item.tool || "Cline" },
      )
    : defaultClineStorageDirs(homeDir, platform, envOf(options), options.editorStorageDirs ?? []);

  const entries = [];

  for (const { dir, tool } of targets) {
    if (!dir || !existsSync(dir)) continue;
    let taskEntries;
    try {
      taskEntries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const dirent of taskEntries) {
      if (!dirent.isDirectory()) continue;
      const taskDir = path.join(dir, dirent.name);
      const uiMessages = readJsonSafe(path.join(taskDir, "ui_messages.json"));
      if (!Array.isArray(uiMessages)) continue;

      for (const msg of uiMessages) {
        if (!msg || msg.say !== "api_req_started" || typeof msg.text !== "string") continue;
        let info;
        try {
          info = JSON.parse(msg.text);
        } catch {
          continue;
        }
        if (!info || typeof info !== "object") continue;

        const uncachedInput = Math.max(0, Number(info.tokensIn || 0));
        const output = Math.max(0, Number(info.tokensOut || 0));
        const cacheRead = Math.max(0, Number(info.cacheReads || 0));
        const cacheWrite = Math.max(0, Number(info.cacheWrites || 0));
        const totalTokens = uncachedInput + output + cacheRead + cacheWrite;
        const recordedCost = Math.max(0, Number(info.cost || 0));
        if (totalTokens <= 0 && recordedCost <= 0) continue;

        const providerRaw = String(info.apiProvider || info.provider || info.apiProtocol || "").trim().toLowerCase();
        const providerId =
          providerRaw === "openai"
            ? "openai-native"
            : providerRaw || (recordedCost > 0 ? "openrouter" : "");
        if (!providerId) continue;

        const modelId = String(info.model || info.modelId || info.apiModelId || "").trim();

        const timestampMs = toEpochMs(msg.ts ?? info.ts);
        if (timestampMs <= 0 || (sinceMs > 0 && timestampMs < sinceMs)) continue;
        const toolId = tool === "Roo Code" ? "roo-code" : "cline";
        const day = localDayString(timestampMs);
        const family = classifyModelFamily(modelId);
        if (providerId === "fluence" || providerId === "fluence-anthropic") {
          fluenceActivity.push({ day, family, toolId, totalTokens });
          continue;
        }
        if (EXCLUDED_EXTERNAL_PROVIDERS.has(providerId) || isFreeModel(providerId, modelId)) continue;

        const matchedModel = matchCatalogModel(modelId, catalog);
        const priced = priceTokensAgainstCatalog({ uncachedInput, cacheRead, cacheWrite, output }, matchedModel);
        const externalCost = recordedCost > 0 ? recordedCost : priced.externalCost;
        const fluenceCost = priced.matched ? priced.fluenceCost : externalCost;
        const wouldSave = Math.max(0, externalCost - fluenceCost);

        entries.push({
          source: tool,
          toolId,
          family,
          providerId,
          modelId: modelId || providerId,
          timestampMs,
          day,
          totalTokens,
          uncachedInput,
          cacheRead,
          cacheWrite,
          output,
          externalCost,
          fluenceCost,
          wouldSave,
        });
      }
    }
  }

  return entries;
}

/**
 * Fetch read-only Fluence usage summaries, key plan metadata, and optional account balance.
 * @param {{
 *   apiKey: string,
 *   baseUrl?: string,
 *   bounds: ReturnType<typeof computePeriodBounds>,
 *   timeZone: string,
 *   fetchImpl?: typeof fetch,
 * }} options
 */
export async function fetchFluenceData(options) {
  const baseUrl = String(options.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const headers = {
    Authorization: `Bearer ${options.apiKey}`,
    Accept: "application/json",
  };

  /** @param {string} urlPath */
  const getJson = async (urlPath) => {
    try {
      const res = await fetchTwice(fetchImpl, `${baseUrl}${urlPath}`, { method: "GET", headers });
      if (!res.ok) return { ok: false, status: res.status, data: null };
      const data = await res.json();
      return { ok: true, status: res.status, data };
    } catch {
      return { ok: false, status: 0, data: null };
    }
  };

  /** @param {"all" | "30d" | "7d" | "today"} key */
  const summary = (key) => {
    const { fromMs, toMs } = options.bounds[key];
    const query = new URLSearchParams({
      from: new Date(fromMs).toISOString(),
      to: new Date(toMs).toISOString(),
    });
    // Only the activity map consumes day buckets. The tabs use range totals.
    if (key === "all") query.set("timezone", options.timeZone);
    return getJson(`/usage/summary?${query}`);
  };

  // The member report pool admits two concurrent summaries per account.
  const [allRes, d30Res, keyRes, accountRes] = await Promise.all([
    summary("all"), summary("30d"), getJson("/key"), getJson("/account"),
  ]);
  const [d7Res, todayRes] = await Promise.all([summary("7d"), summary("today")]);

  const unwrapStats = (res) => {
    if (!res.ok || !res.data || typeof res.data !== "object") return null;
    return res.data.stats && typeof res.data.stats === "object" ? res.data.stats : res.data;
  };

  const summaries = {
    all: unwrapStats(allRes),
    "30d": unwrapStats(d30Res),
    "7d": unwrapStats(d7Res),
    today: unwrapStats(todayRes),
  };

  // A partial refresh would pair missing period totals with a populated map.
  const unavailable = [allRes, d30Res, d7Res, todayRes].every(res => res.status === 401 || res.status === 403);
  if (!unavailable && Object.values(summaries).some(stats => !stats)) {
    throw Object.assign(new Error("Incomplete Fluence usage report"), { code: FLUENCE_UNAVAILABLE });
  }

  const keyPlan = keyRes.ok ? (keyRes.data?.data?.plan ?? keyRes.data?.plan ?? null) : null;
  const accountData = accountRes.ok ? (accountRes.data?.account ?? accountRes.data ?? null) : null;
  const accountPlan = accountData?.plan ?? null;
  const rawPlan = keyPlan || accountPlan || null;

  let balanceUsd = null;
  if (accountData && accountData.balance_nano !== undefined && accountData.balance_nano !== null) {
    const parsed = Number(accountData.balance_nano) / 1e9;
    if (Number.isFinite(parsed)) balanceUsd = Math.max(0, parsed);
  }

  return {
    summaries,
    // 403 is a working key that may not read usage.
    keyRefused: unavailable && allRes.status === 401,
    keyReport: keyRes.ok ? keyRes.data : null,
    plan: formatPlanSummary(rawPlan),
    balanceUsd,
    balanceLabel: balanceUsd !== null ? formatBalanceUsd(balanceUsd) : null,
  };
}

/**
 * Format raw `/v1/key` plan data into footer display metadata.
 * @param {Record<string, any> | null} rawPlan
 */
export function formatPlanSummary(rawPlan) {
  if (!rawPlan || typeof rawPlan !== "object") return null;
  const id = String(rawPlan.id || rawPlan.plan || "").trim();
  if (!id) return null;
  const name = id
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");

  const usedPctRaw = rawPlan.used_percent;
  const usedPercent =
    typeof usedPctRaw === "number" && Number.isFinite(usedPctRaw)
      ? Math.max(0, Math.min(100, Math.round(usedPctRaw)))
      : null;
  const grantedNano = Number(rawPlan.granted_nano ?? rawPlan.included_nano ?? 0);
  const leftNano = Number(rawPlan.left_nano ?? -1);
  const isUsedUp =
    (usedPercent !== null && usedPercent >= 100) ||
    (grantedNano > 0 && leftNano === 0);

  let statusLabel = "Active";
  /** @type {"warn" | "ok" | "muted"} */
  let tone = "muted";
  if (isUsedUp) {
    statusLabel = "Used up";
    tone = "warn";
  } else if (usedPercent !== null) {
    const leftPct = Math.max(0, 100 - usedPercent);
    statusLabel = `${leftPct}% left`;
    tone = usedPercent >= 95 ? "warn" : "ok";
  } else if (rawPlan.status === "past_due") {
    statusLabel = "Past due";
    tone = "warn";
  } else if (rawPlan.status === "ending") {
    statusLabel = "Ending";
    tone = "muted";
  }

  const resetsDate = rawPlan.resets_at ? formatShortDateUtc(rawPlan.resets_at) : "";
  const resetsLabel = resetsDate ? `Resets ${resetsDate}` : null;

  return {
    id,
    name,
    statusLabel,
    tone,
    usedPercent,
    resetsLabel,
  };
}

/**
 * Human-friendly display name for a Fluence model ID.
 * @param {string} modelId
 * @param {Array<Record<string, any>>} catalog
 */
function displayFluenceModelName(modelId, catalog) {
  const matched = matchCatalogModel(modelId, catalog);
  if (matched && typeof matched.name === "string" && matched.name.trim()) {
    return matched.name.trim();
  }
  const bare = String(modelId || "").includes("/") ? String(modelId).split("/").slice(1).join("/") : String(modelId || "unknown");
  return bare;
}

/**
 * Build per-model Fluence rows for a period summary, grouping beyond top 4 into `<5th> + other`.
 * @param {Record<string, any> | null} stats
 * @param {Array<Record<string, any>>} catalog
 */
function buildFluenceModelRows(stats, catalog) {
  const rawModels = Array.isArray(stats?.models) ? stats.models : [];
  if (rawModels.length === 0) return [];

  const totalSavedUsd = Math.max(0, Number(stats?.saved_nano || 0) / 1e9);
  const totalPaidUsd = Math.max(0, Number(stats?.charged_nano || 0) / 1e9);

  const parsed = rawModels
    .map((m) => {
      const paidUsd = Math.max(0, Number(m.charged_nano || 0) / 1e9);
      const explicitSaved = m.saved_nano !== undefined && m.saved_nano !== null
        ? Math.max(0, Number(m.saved_nano) / 1e9)
        : null;
      const input = Math.max(0, Number(m.input_tokens || 0));
      const cached = Math.max(0, Number(m.cached_tokens || 0));
      const output = Math.max(0, Number(m.output_tokens || 0));
      const uncached = Math.max(0, input - cached);
      const matched = matchCatalogModel(m.model_id, catalog);
      const priced = priceTokensAgainstCatalog({ uncachedInput: uncached, cacheRead: cached, output }, matched);
      const estimatedSaved = priced.matched ? Math.max(0, priced.externalCost - paidUsd) : null;
      return {
        id: String(m.model_id || "unknown"),
        name: displayFluenceModelName(m.model_id, catalog),
        paidUsd,
        explicitSaved,
        estimatedSaved,
      };
    })
    .filter((m) => m.paidUsd > 0 || (m.explicitSaved ?? 0) > 0)
    .sort((a, b) => b.paidUsd - a.paidUsd);

  if (parsed.length === 0) return [];

  // Reconcile per-model savings against stats.saved_nano when individual saved_nano is absent.
  const hasAllExplicit = parsed.every((m) => m.explicitSaved !== null);
  let rows;
  if (hasAllExplicit) {
    rows = parsed.map((m) => ({
      id: m.id,
      name: m.name,
      paidUsd: m.paidUsd,
      savedUsd: m.explicitSaved ?? 0,
    }));
  } else {
    const estSum = parsed.reduce((sum, m) => sum + (m.estimatedSaved ?? 0), 0);
    rows = parsed.map((m) => {
      let savedUsd = 0;
      if (m.explicitSaved !== null) {
        savedUsd = m.explicitSaved;
      } else if (estSum > 0 && totalSavedUsd > 0) {
        savedUsd = ((m.estimatedSaved ?? 0) / estSum) * totalSavedUsd;
      } else if (totalPaidUsd > 0 && totalSavedUsd > 0) {
        savedUsd = (m.paidUsd / totalPaidUsd) * totalSavedUsd;
      } else {
        savedUsd = m.estimatedSaved ?? 0;
      }
      return { id: m.id, name: m.name, paidUsd: m.paidUsd, savedUsd };
    });
  }

  if (rows.length > 5) {
    const head = rows.slice(0, 4);
    const tail = rows.slice(4);
    const tailPaid = tail.reduce((s, r) => s + r.paidUsd, 0);
    const tailSaved = tail.reduce((s, r) => s + r.savedUsd, 0);
    head.push({
      id: `${tail[0].id}+other`,
      name: `${tail[0].name} + other`,
      paidUsd: tailPaid,
      savedUsd: tailSaved,
    });
    rows = head;
  }

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    paidUsd: r.paidUsd,
    paidLabel: formatUsd(r.paidUsd),
    savedUsd: r.savedUsd,
    savedLabel: formatUsd(r.savedUsd),
  }));
}

/**
 * Aggregate local external API entries for a specific period.
 * @param {Array<any>} entries
 * @param {{ fromMs: number, toMs: number }} bound
 * @param {"connected" | "zero-key"} mode
 * @param {string | null} singleExternalProviderId
 */
function buildExternalPeriodSlice(entries, bound, mode, singleExternalProviderId) {
  const inPeriod = entries.filter((e) => e.timestampMs >= bound.fromMs && e.timestampMs < bound.toMs);
  const totalTokens = inPeriod.reduce((s, e) => s + e.totalTokens, 0);
  const externalPaidUsd = inPeriod.reduce((s, e) => s + e.externalCost, 0);
  const projectedFluenceUsd = inPeriod.reduce((s, e) => s + e.fluenceCost, 0);
  const wouldSaveUsd = inPeriod.reduce((s, e) => s + Math.max(0, Number(e.wouldSave || 0)), 0);
  const projectedDiscountPct =
    externalPaidUsd > 0 ? Math.round((wouldSaveUsd / externalPaidUsd) * 100) : 0;

  let externalRows = [];
  if (mode === "zero-key" || !singleExternalProviderId) {
    /** @type {Map<string, { id: string, name: string, tools: Set<string>, paidUsd: number, wouldSaveUsd: number }>} */
    const byProvider = new Map();
    for (const e of inPeriod) {
      const existing = byProvider.get(e.providerId) ?? {
        id: e.providerId,
        name: displayProviderName(e.providerId),
        tools: new Set(),
        paidUsd: 0,
        wouldSaveUsd: 0,
      };
      if (e.source) existing.tools.add(e.source);
      existing.paidUsd += e.externalCost;
      existing.wouldSaveUsd += e.wouldSave;
      byProvider.set(e.providerId, existing);
    }
    externalRows = Array.from(byProvider.values())
      .sort((a, b) => b.paidUsd - a.paidUsd)
      .slice(0, 6)
      .map((item) => ({
        id: item.id,
        name: item.name,
        via: Array.from(item.tools).sort().join(", "),
        paidUsd: item.paidUsd,
        paidLabel: formatUsd(item.paidUsd),
        wouldSaveUsd: item.wouldSaveUsd,
        wouldSaveLabel: formatUsd(item.wouldSaveUsd),
      }));
  } else {
    /** @type {Map<string, { id: string, name: string, paidUsd: number, wouldSaveUsd: number }>} */
    const byModel = new Map();
    for (const e of inPeriod) {
      const key = e.modelId;
      const existing = byModel.get(key) ?? {
        id: key,
        name: key,
        paidUsd: 0,
        wouldSaveUsd: 0,
      };
      existing.paidUsd += e.externalCost;
      existing.wouldSaveUsd += e.wouldSave;
      byModel.set(key, existing);
    }
    externalRows = Array.from(byModel.values())
      .sort((a, b) => b.paidUsd - a.paidUsd)
      .slice(0, 6)
      .map((item) => ({
        id: item.id,
        name: item.name,
        via: "",
        paidUsd: item.paidUsd,
        paidLabel: formatUsd(item.paidUsd),
        wouldSaveUsd: item.wouldSaveUsd,
        wouldSaveLabel: formatUsd(item.wouldSaveUsd),
      }));
  }

  return {
    externalTokens: totalTokens,
    externalTokensLabel: formatTokensLabel(totalTokens),
    externalPaidUsd,
    externalPaidLabel: formatUsd(externalPaidUsd),
    projectedFluenceUsd,
    projectedFluenceLabel: formatUsd(projectedFluenceUsd),
    wouldSaveUsd,
    wouldSaveLabel: formatUsd(wouldSaveUsd),
    projectedDiscountPct,
    projectedPctLabel: `-${projectedDiscountPct}%`,
    externalRows,
  };
}

/**
 * Normalize a raw subscription tier string into a compact plan label.
 * Never returns raw tokens, emails, or account IDs.
 * @param {unknown} raw
 * @param {string} [fallback]
 * @returns {string}
 */
function normalizePlanTier(raw, fallback = "Plan") {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return fallback;
  if (s.includes("ultra")) return "Ultra";
  if (s.includes("max")) return "Max";
  if (s.includes("enterprise")) return "Enterprise";
  if (s.includes("team")) return "Team";
  if (s.includes("pro")) return "Pro";
  if (s.includes("plus")) return "Plus";
  if (s.includes("free")) return "Free";
  return fallback;
}

/**
 * Collect files matching a predicate recursively up to `maxDepth`, skipping old files when `sinceMs > 0`.
 * @param {string} rootDir
 * @param {number} maxDepth
 * @param {(name: string) => boolean} matchName
 * @param {number} sinceMs
 * @returns {Array<{ filePath: string, mtimeMs: number, size: number }>}
 */
function walkMatchingFiles(rootDir, maxDepth, matchName, sinceMs) {
  if (!rootDir || !existsSync(rootDir)) return [];
  /** @type {Array<{ filePath: string, mtimeMs: number, size: number }>} */
  const out = [];
  /** @param {string} dir @param {number} depth */
  const visit = (dir, depth) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < maxDepth) visit(fullPath, depth + 1);
      } else if (entry.isFile() && matchName(entry.name)) {
        try {
          const st = statSync(fullPath);
          if (sinceMs > 0 && st.mtimeMs < sinceMs - DAY_MS) continue;
          out.push({ filePath: fullPath, mtimeMs: st.mtimeMs, size: st.size });
        } catch {
          // Ignore unreadable or removed files.
        }
      }
    }
  };
  visit(rootDir, 0);
  return out;
}

/**
 * @param {Map<string, DailyUsage>} totals
 * @param {DailyUsage} entry
 */
function addDailyUsage(totals, [day, input, output, cached, model, unsplit, via, utcDay]) {
  const key = [day, model, via, utcDay].join("|");
  const row = totals.get(key) ?? [day, 0, 0, 0, model, 0, via, utcDay];
  row[1] += input;
  row[2] += output;
  row[3] += cached;
  row[5] += unsplit;
  totals.set(key, row);
}

/**
 * Who served a Claude Code answer. Anthropic's own answers have a plain model name and an Anthropic request ID.
 * Through a gateway the log keeps the gateway's model name and no request ID, and `requestedModel` holds
 * the name that was asked for, such as `fluence/architect`.
 * @param {string} model
 * @param {Record<string, any>} record
 * @returns {"" | "fluence" | "gateway"}
 */
function claudeRoute(model, record) {
  const asked = String(record.requestedModel || "").trim().toLowerCase();
  if (asked.startsWith("fluence/") || model.startsWith("fluence/")) return "fluence";
  return model.includes("/") || !String(record.requestId || "").startsWith("req_") ? "gateway" : "";
}

/** A short digest of an answer's ID keeps the index small. */
const answerKey = id => createHash("sha1").update(id).digest("base64url").slice(0, 10);

/**
 * Parse a single Claude Code JSONL file via non-blocking line streaming into compact per-day tuples.
 * Deduplicates streaming chunks by `message.id` and skips `<synthetic>` / 0-token lines.
 * Forked and resumed sessions copy earlier answers, so an answer counted in another file is left out.
 * @param {string} filePath
 * @param {Set<string>} counted
 * @returns {Promise<{ days: Array<DailyUsage>, answers: string[], hasCopies: boolean }>}
 */
async function parseClaudeJsonlStream(filePath, counted) {
  /** @type {Map<string, { day: string, utcDay: string, model: string, via: "" | "fluence" | "gateway", input: number, output: number, cached: number, total: number }>} */
  const byMessageId = new Map();
  let fallbackCounter = 0;

  const stream = createReadStream(filePath, { encoding: "utf8", highWaterMark: 256 * 1024 });
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of rl) {
      if (!line || !line.includes('"usage"') || !line.includes('"assistant"')) continue;
      let obj;
      try {
        obj = JSON.parse(line);
      } catch {
        continue;
      }
      if (!obj || obj.type !== "assistant" || !obj.message || typeof obj.message !== "object") {
        continue;
      }
      const model = String(obj.message.model || "").trim().toLowerCase();
      if (model === "<synthetic>") continue;
      const usage = obj.message.usage;
      if (!usage || typeof usage !== "object") continue;

      const uncachedIn = Math.max(0, Number(usage.input_tokens || 0));
      const cacheRead = Math.max(0, Number(usage.cache_read_input_tokens || 0));
      const cacheWrite = Math.max(0, Number(usage.cache_creation_input_tokens || 0));
      const output = Math.max(0, Number(usage.output_tokens || 0));
      const input = uncachedIn + cacheRead + cacheWrite;
      const total = input + output;
      if (total <= 0) continue;

      const timestampMs = toEpochMs(obj.timestamp);
      if (timestampMs <= 0) continue;

      const msgId =
        typeof obj.message.id === "string" && obj.message.id.trim()
          ? obj.message.id.trim()
          : `anon:${fallbackCounter++}`;
      const prev = byMessageId.get(msgId);
      if (!prev || total >= prev.total) {
        const via = claudeRoute(model, obj);
        byMessageId.set(msgId, {
          day: localDayString(timestampMs),
          utcDay: via === "gateway" ? new Date(timestampMs).toISOString().slice(0, 10) : "",
          model,
          via,
          input,
          output,
          cached: cacheRead,
          total,
        });
      }
    }
  } finally {
    rl.close();
    stream.destroy();
  }

  /** @type {Map<string, DailyUsage>} */
  const totals = new Map();
  const answers = [];
  let hasCopies = false;
  for (const [id, { day, utcDay, model, via, input, output, cached }] of byMessageId) {
    if (!id.startsWith("anon:")) {
      const key = answerKey(id);
      if (counted.has(key)) {
        hasCopies = true;
        continue;
      }
      answers.push(key);
    }
    addDailyUsage(totals, [day, input, output, cached, model, 0, via, utcDay]);
  }
  return { days: Array.from(totals.values()), answers, hasCopies };
}

/**
 * Read the logs that changed since the last scan. An answer counted in an unchanged log stays there. A log that left out
 * answers because another one had them is read again when an indexed log is deleted: it may hold the last copy.
 * @param {string} tool
 * @param {Array<{ filePath: string, mtimeMs: number, size: number }>} files
 * @param {(filePath: string, counted: Set<string>) => Promise<{ days: Array<any>, answers: string[], hasCopies: boolean }>} parse
 * @returns {Promise<boolean>} whether anything changed
 */
async function indexSessionLogs(tool, files, parse) {
  const keyOf = (file) => `${tool}:${file.filePath}`;
  const present = new Set(files.map(keyOf));
  const gone = [...fileScanCache.keys()].filter((key) => key.startsWith(`${tool}:`) && !present.has(key) && !existsSync(key.slice(tool.length + 1)));
  const lostAnswers = gone.some((key) => fileScanCache.get(key).answers);
  for (const key of gone) fileScanCache.delete(key);

  const isFresh = (file) => {
    const scan = fileScanCache.get(keyOf(file));
    // An index from before `hasCopies` does not say.
    return scan?.mtimeMs === file.mtimeMs && scan.size === file.size && !(lostAnswers && scan.hasCopies !== false);
  };
  const changed = files.filter((file) => !isFresh(file));
  if (changed.length === 0) return gone.length > 0;

  const counted = new Set();
  for (const file of files) {
    if (!isFresh(file)) continue;
    const { answers } = fileScanCache.get(keyOf(file));
    if (answers) for (const key of answers.split(" ")) counted.add(key);
  }
  for (const file of changed) {
    const { mtimeMs, size } = file;
    try {
      const { days, answers, hasCopies } = await parse(file.filePath, counted);
      for (const key of answers) counted.add(key);
      fileScanCache.set(keyOf(file), { mtimeMs, size, days, answers: answers.join(" "), hasCopies });
    } catch {
      // Never keep a partial read: the next scan tries again.
      fileScanCache.delete(keyOf(file));
    }
  }
  return true;
}

/**
 * Scan local Claude Code session JSONL logs (`~/.claude/projects/**\/*.jsonl`) with streaming & mtime+size caching.
 * @param {{
 *   claudeProjectsDir?: string,
 *   homeDir?: string,
 *   sinceMs?: number,
 *   useDiskCache?: boolean,
 * }} [options]
 */
async function scanClaudeCodeUsage(options = {}) {
  const homeDir = options.homeDir ?? os.homedir();
  const rootDir = options.claudeProjectsDir ?? path.join(homeDir, ".claude", "projects");
  const sinceMs = Math.max(0, Math.floor(options.sinceMs ?? 0));
  // Agents of a workflow keep their logs at <project>/<session>/subagents/workflows/<run>/.
  const files = walkMatchingFiles(rootDir, 5, (name) => name.endsWith(".jsonl"), sinceMs);
  const entries = [];
  const fluenceActivity = [];
  const dirty = await indexSessionLogs("claude", files, parseClaudeJsonlStream);

  for (const file of files) {
    const { days = [] } = fileScanCache.get(`claude:${file.filePath}`) ?? {};
    for (const [day, inputTokens, outputTokens, cachedTokens, model, , via, utcDay] of days) {
      const timestampMs = Date.parse(`${day}T12:00:00`);
      if (sinceMs > 0 && timestampMs < sinceMs) continue;
      const family = classifyModelFamily(model);
      const totalTokens = inputTokens + outputTokens;
      if (via === "fluence") {
        fluenceActivity.push({ day, family, toolId: "claude", totalTokens });
        continue;
      }
      entries.push({
        toolId: "claude",
        toolName: "Claude Code",
        family,
        model,
        timestampMs,
        day,
        inputTokens,
        outputTokens,
        cachedTokens,
        totalTokens,
        ...(via ? { via, utcDay } : {}),
      });
    }
  }

  return { entries, fluenceActivity, dirty };
}

/**
 * Split gateway usage into the part the Fluence account already reports for that day and model, and the rest.
 * The rest went through somebody else's gateway at a price the log does not know.
 * @param {Array<any>} gatewayEntries
 * @param {Array<Record<string, any>>} fluenceDays
 */
function splitGatewayUsage(gatewayEntries, fluenceDays) {
  const left = new Map();
  for (const day of fluenceDays) {
    for (const model of day?.models ?? []) {
      left.set(`${day.day}|${String(model?.model_id).toLowerCase()}`, Number(model?.tokens) || 0);
    }
  }
  const externalEntries = [];
  const fluenceActivity = [];
  for (const entry of gatewayEntries) {
    const { day, family, toolId, toolName, model, timestampMs, totalTokens } = entry;
    const key = `${day}|${model}`;
    const own = Math.min(totalTokens, left.get(key) ?? 0);
    if (own > 0) {
      left.set(key, left.get(key) - own);
      fluenceActivity.push({ day, family, toolId, totalTokens: own });
    }
    if (own === totalTokens) continue;
    const share = 1 - own / totalTokens;
    const cacheRead = Math.round(entry.cachedTokens * share);
    const output = Math.round(entry.outputTokens * share);
    externalEntries.push({
      source: toolName, toolId, family, providerId: "other", gateway: true, modelId: model, timestampMs, day,
      totalTokens: totalTokens - own,
      uncachedInput: totalTokens - own - output - cacheRead,
      cacheRead, cacheWrite: 0, output, externalCost: 0, fluenceCost: 0, wouldSave: 0,
    });
  }
  return { externalEntries, fluenceActivity };
}

/**
 * Node ends a Zstd decoder after one frame. Resume at its compressed byte
 * offset so a line split across frames still reaches the same JSONL reader.
 * @param {{ filePath: string, size: number }} file
 */
async function* codexChunks({ filePath, size }) {
  const blockSize = 256 * 1024;
  if (!filePath.endsWith(".zst")) {
    yield* createReadStream(filePath, { highWaterMark: blockSize });
    return;
  }
  let offset = 0;
  while (offset < size) {
    const source = createReadStream(filePath, { start: offset, highWaterMark: blockSize });
    const decoder = zlib.createZstdDecompress({ chunkSize: blockSize });
    source.on("error", error => decoder.destroy(error));
    try {
      yield* source.pipe(decoder);
      if (!decoder.bytesWritten) throw new Error("Empty Codex archive frame");
      offset += decoder.bytesWritten;
    } finally {
      source.destroy();
      decoder.destroy();
    }
  }
}

/** @param {Record<string, number>} usage */
function codexCounts(usage) {
  const input = Math.max(0, Number(usage.input_tokens || 0));
  const output = Math.max(0, Number(usage.output_tokens || 0));
  const cached = Math.max(0, Number(usage.cached_input_tokens || 0));
  // Older imported conversations report total_tokens with both components zero.
  const unsplit = input + output === 0 ? Math.max(0, Number(usage.total_tokens || 0)) : 0;
  return { input, output, cached, unsplit };
}

/**
 * Compute per-day deltas from cumulative counters, excluding inherited history.
 * @param {{ filePath: string, size: number }} file
 * @returns {Promise<{ days: Array<DailyUsage> }>}
 */
async function parseCodexJsonlStream(file) {
  /** @type {Map<string, DailyUsage>} */
  const totals = new Map();
  let model = "";
  let provider = "";
  let ordinal = -1;
  let ownedFrom = 0;
  let isFork = false;
  let previous = null;

  const stream = Readable.from(codexChunks(file), { objectMode: false });
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of rl) {
      ordinal++;
      const inherited = ordinal < ownedFrom;
      const header = line.slice(0, 256);
      if (ordinal && !header.includes("token_count") && !header.includes("turn_context")) continue;
      let obj;
      try {
        obj = JSON.parse(line);
      } catch {
        continue;
      }
      const payload = obj?.payload;
      if (ordinal === 0 && obj?.type === "session_meta") {
        provider = payload?.model_provider;
        if (provider && provider !== "openai" && provider !== "fluence") return { days: [] };
        isFork = Boolean(payload?.forked_from_id);
        // Independent subagents can also have this ordinal. Their history is their own.
        if (isFork) ownedFrom = payload.subagent_history_start_ordinal ?? 0;
        continue;
      }
      if (obj?.type === "turn_context") {
        model = payload?.model;
        continue;
      }
      if (!payload || payload.type !== "token_count" || !payload.info) continue;
      const timestampMs = toEpochMs(obj.timestamp);
      if (timestampMs <= 0) continue;

      const total = payload.info.total_token_usage;
      const last = payload.info.last_token_usage;
      if (!total && !last) continue;
      const current = codexCounts(total ?? last);
      let delta = current;
      if (total) {
        if (previous && current.input >= previous.input && current.output >= previous.output &&
            current.unsplit >= previous.unsplit) {
          delta = {
            input: current.input - previous.input,
            output: current.output - previous.output,
            cached: Math.max(0, current.cached - previous.cached),
            unsplit: current.unsplit - previous.unsplit,
          };
        } else if (last && (previous || (isFork && !inherited))) {
          // A resumed or forked session can start from an already counted balance.
          delta = codexCounts(last);
        }
        previous = current;
      }

      const { input, output, cached, unsplit } = delta;
      if (inherited || input + output + unsplit <= 0) continue;
      const day = localDayString(timestampMs);
      const slug = String(payload.info.model || model || (provider === "openai" ? "gpt" : "")).toLowerCase();
      addDailyUsage(totals, [day, input, output, Math.min(input, cached), slug, unsplit, provider === "fluence" ? "fluence" : "", ""]);
    }
  } finally {
    rl.close();
    stream.destroy();
  }

  return { days: Array.from(totals.values()) };
}

/**
 * Read active and archived Codex sessions, counting each rollout only once.
 * @param {{
 *   codexSessionsDir?: string,
 *   homeDir?: string,
 *   sinceMs?: number,
 * }} [options]
 */
async function scanCodexUsage(options = {}) {
  const homeDir = options.homeDir ?? os.homedir();
  const rootDir = options.codexSessionsDir ?? path.join(homeDir, ".codex", "sessions");
  const archiveDir = path.join(path.dirname(rootDir), "archived_sessions");
  const sinceMs = Math.max(0, Math.floor(options.sinceMs ?? 0));
  const files = new Map();
  for (const dir of [rootDir, archiveDir]) {
    const logs = walkMatchingFiles(dir, 4, name => /\.jsonl(?:\.zst)?$/.test(name), sinceMs);
    for (const file of logs) {
      const rollout = path.basename(file.filePath, ".zst");
      const previous = files.get(rollout);
      if (!previous || file.mtimeMs > previous.mtimeMs) files.set(rollout, file);
    }
  }
  const entries = [];
  const fluenceActivity = [];
  let dirty = false;

  // Bound simultaneous decoders during the first index of a large archive.
  const pending = files.values();
  const canReadArchives = typeof zlib.createZstdDecompress === "function";
  let unreadLogs = 0;
  async function indexRollouts() {
    for (const file of pending) {
      const cacheKey = `codex:${file.filePath}`;
      const cached = fileScanCache.get(cacheKey);
      if (cached && cached.mtimeMs === file.mtimeMs && cached.size === file.size) continue;
      if (!canReadArchives && file.filePath.endsWith(".zst")) {
        // Left out of the index, so that a newer Node reads it.
        fileScanCache.delete(cacheKey);
        unreadLogs++;
        continue;
      }
      try {
        const { days } = await parseCodexJsonlStream(file);
        fileScanCache.set(cacheKey, { mtimeMs: file.mtimeMs, size: file.size, days });
        dirty = true;
      } catch {
        // A rollout can move or still be compressing. Never cache a partial read.
        fileScanCache.delete(cacheKey);
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, indexRollouts));

  for (const file of files.values()) {
    const cached = fileScanCache.get(`codex:${file.filePath}`);
    for (const [day, inputTokens, outputTokens, cachedTokens, model, unsplit, via] of cached?.days ?? []) {
      const timestampMs = Date.parse(`${day}T12:00:00`);
      if (sinceMs > 0 && timestampMs < sinceMs) continue;
      const family = classifyModelFamily(model);
      const totalTokens = inputTokens + outputTokens + unsplit;
      if (via === "fluence") {
        fluenceActivity.push({ day, family, toolId: "codex", totalTokens });
        continue;
      }
      entries.push({
        toolId: "codex",
        toolName: "Codex",
        family,
        model,
        timestampMs,
        day,
        inputTokens,
        outputTokens,
        cachedTokens,
        totalTokens,
      });
    }
  }

  return { entries, fluenceActivity, dirty, unreadLogs };
}

function localUsage(toolId, toolName, modelName, timestampMs, inputTokens, outputTokens, cachedTokens) {
  const model = String(modelName ?? "").trim().toLowerCase();
  return {
    toolId, toolName, family: classifyModelFamily(model), model, timestampMs, day: localDayString(timestampMs),
    inputTokens, outputTokens, cachedTokens, totalTokens: inputTokens + outputTokens,
  };
}

async function scanAntigravityUsage(homeDir, sinceMs) {
  const files = ["antigravity-cli", "antigravity", "antigravity-ide"].flatMap(app =>
    walkMatchingFiles(path.join(homeDir, ".gemini", app, "conversations"), 0, name => name.endsWith(".db"), 0),
  );
  const calls = await readAntigravityCalls(files);
  return calls.filter(call => call.timestampMs >= sinceMs).map(call => localUsage(
    "antigravity", "Antigravity", call.model, call.timestampMs,
    call.inputTokens, call.outputTokens, call.cachedTokens,
  ));
}

// Grok's usage.json contains the same calls at session, turn and model level.
// Only turns have both the end time and the complete non-overlapping counts.
function scanGrokUsage(homeDir, sinceMs) {
  const root = path.join(homeDir, ".grok", "sessions");
  const turns = new Map();
  for (const { filePath } of walkMatchingFiles(root, 4, name => name === "usage.json", sinceMs)) {
    const data = readJsonSafe(filePath);
    if (!data?.sessionId || !Array.isArray(data.turns)) continue;
    for (const turn of data.turns) {
      if (!Number.isSafeInteger(turn?.turnNumber)) continue;
      const timestampMs = toEpochMs(turn.endedAt);
      const { inputTokens, outputTokens, cachedReadTokens = 0 } = turn;
      if (timestampMs < sinceMs || ![inputTokens, outputTokens, cachedReadTokens].every(
        value => Number.isSafeInteger(value) && value >= 0,
      ) || cachedReadTokens > inputTokens || inputTokens + outputTokens <= 0) continue;
      // The input includes cached reads, and the output includes reasoning.
      turns.set(`${data.sessionId}:${turn.turnNumber}`, localUsage(
        "grok", "Grok", turn.primaryModelId, timestampMs, inputTokens, outputTokens, cachedReadTokens,
      ));
    }
  }
  return Array.from(turns.values());
}

async function scanGeminiCliUsage(homeDir, sinceMs) {
  const root = path.join(homeDir, ".gemini", "tmp");
  const messages = new Map();
  function record(message) {
    if (message?.type !== "gemini" || !message.id || !message.tokens) return;
    const timestampMs = toEpochMs(message.timestamp);
    if (timestampMs < sinceMs) return;
    const { input = 0, output = 0, cached = 0, tool = 0, thoughts = 0 } = message.tokens;
    if (![input, output, cached, tool, thoughts].every(v => Number.isSafeInteger(v) && v >= 0) ||
        cached > input || input + output + tool + thoughts <= 0) return;
    messages.set(message.id, localUsage(
      "gemini", "Gemini CLI", message.model, timestampMs, input + tool, output + thoughts, cached,
    ));
  }
  const logs = walkMatchingFiles(root, 4, name => /\.jsonl?$/.test(name), sinceMs);
  for (const { filePath } of logs) {
    if (!path.relative(root, filePath).split(path.sep).includes("chats")) continue;
    if (filePath.endsWith(".json")) {
      const session = readJsonSafe(filePath);
      if (Array.isArray(session?.messages)) session.messages.forEach(record);
      continue;
    }
    const stream = createReadStream(filePath, { encoding: "utf8" });
    try {
      // Appended revisions of one message share its id.
      for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
        if (!line.includes('"tokens"')) continue;
        try {
          record(JSON.parse(line));
        } catch {
          // A live log may end mid-record.
        }
      }
    } catch {
      // The session may have moved during enumeration.
    } finally {
      stream.destroy();
    }
  }
  return Array.from(messages.values());
}

/**
 * Scan OpenCode SQLite (`opencode.db`) in a single query for both metered external API calls
 * and non-metered subscription/free rows (e.g. OpenCode Free, Copilot).
 * Strictly excludes Fluence (counted via API) from both buckets.
 * @param {{
 *   dbPath?: string,
 *   opencodeConfigPath?: string,
 *   homeDir?: string,
 *   catalog?: Array<Record<string, any>>,
 *   sinceMs?: number,
 *   execFileImpl?: (file: string, args: string[], opts?: any) => Promise<{ stdout: string, stderr: string }>,
 * }} [options]
 */
async function scanOpenCodeCombinedUsage(options = {}) {
  const dbPath = options.dbPath ?? xdgFile(options, "XDG_DATA_HOME", path.join(".local", "share"), "opencode", "opencode.db");
  if (!dbPath || !existsSync(dbPath)) {
    return { externalEntries: [], subscriptionEntries: [], fluenceActivity: [] };
  }
  const configPath = options.opencodeConfigPath ?? xdgFile(options, "XDG_CONFIG_HOME", ".config", "opencode", "opencode.json");
  const configMeta = inspectOpenCodeConfig(configPath, options.opencodeConfig, options.baseUrl);
  const sinceMs = Math.max(0, Math.floor(options.sinceMs ?? 0));
  const catalog = options.catalog ?? [];

  const sql = [
    // A forked session copies its answers: DISTINCT reads each once.
    "SELECT DISTINCT",
    "  time_created,",
    "  json_extract(data, '$.time.completed') AS completed,",
    "  json_extract(data, '$.model.providerID') AS provider_id,",
    "  json_extract(data, '$.model.id') AS model_id,",
    "  COALESCE(json_extract(data, '$.cost'), 0) AS cost,",
    "  COALESCE(json_extract(data, '$.tokens.input'), 0) AS input_tokens,",
    "  COALESCE(json_extract(data, '$.tokens.output'), 0) AS output_tokens,",
    "  COALESCE(json_extract(data, '$.tokens.reasoning'), 0) AS reasoning_tokens,",
    "  COALESCE(json_extract(data, '$.tokens.cache.read'), 0) AS cache_read_tokens,",
    "  COALESCE(json_extract(data, '$.tokens.cache.write'), 0) AS cache_write_tokens",
    "FROM session_message",
    "WHERE type IN ('assistant', 'compaction')",
    "  AND json_extract(data, '$.model.providerID') IS NOT NULL",
    sinceMs > 0 ? `  AND time_created >= ${sinceMs}` : "",
    ";",
  ].filter(Boolean).join("\n");

  const rows = await querySqliteJson(dbPath, sql, options.execFileImpl);
  const externalEntries = [];
  const subscriptionEntries = [];
  const fluenceActivity = [];

  for (const row of rows) {
    const providerId = String(row.provider_id || "").trim().toLowerCase();
    const modelId = String(row.model_id || "").trim();
    if (!providerId) continue;

    const uncachedInput = Math.max(0, Number(row.input_tokens || 0));
    const output = Math.max(0, Number(row.output_tokens || 0));
    const reasoning = Math.max(0, Number(row.reasoning_tokens || 0));
    const cacheRead = Math.max(0, Number(row.cache_read_tokens || 0));
    const cacheWrite = Math.max(0, Number(row.cache_write_tokens || 0));
    const inputTokens = uncachedInput + cacheRead + cacheWrite;
    const outputTokens = output + reasoning;
    const totalTokens = inputTokens + outputTokens;
    if (totalTokens <= 0) continue;

    const timestampMs = toEpochMs(row.time_created);
    if (timestampMs <= 0) continue;

    const day = localDayString(timestampMs);
    const family = classifyModelFamily(modelId);
    if (configMeta.fluenceProviders.has(providerId)) {
      fluenceActivity.push({ day, family, toolId: "opencode", totalTokens });
      continue;
    }

    if (isMeteredExternalProvider(providerId, modelId, configMeta)) {
      const matchedModel = matchCatalogModel(modelId, catalog);
      const priced = priceTokensAgainstCatalog(
        { uncachedInput, cacheRead, cacheWrite, output, reasoning },
        matchedModel,
      );
      const recordedCost = Math.max(0, Number(row.cost || 0));
      const externalCost = recordedCost > 0 ? recordedCost : priced.externalCost;
      const fluenceCost = priced.matched ? priced.fluenceCost : externalCost;
      const wouldSave = Math.max(0, externalCost - fluenceCost);

      externalEntries.push({
        source: "OpenCode",
        toolId: "opencode",
        family,
        providerId: apiIdOf(providerId),
        modelId: modelId || "unknown",
        timestampMs,
        day,
        totalTokens,
        uncachedInput,
        cacheRead,
        cacheWrite,
        output: outputTokens,
        externalCost,
        fluenceCost,
        wouldSave,
      });
      continue;
    }

    // Avoid double-counting Claude Code / Codex if mirrored via OpenCode
    if (providerId === "claude-code" || providerId === "codex" || providerId === "openai-codex") {
      continue;
    }

    const isCopilot = providerId === "github-copilot" || providerId === "copilot";
    subscriptionEntries.push({
      toolId: isCopilot ? "copilot" : "opencode",
      harnessId: "opencode",
      toolName: isCopilot ? "Copilot" : "OpenCode",
      family,
      model: modelId.toLowerCase(),
      timestampMs,
      day,
      inputTokens,
      outputTokens,
      cachedTokens: cacheRead,
      totalTokens,
    });
  }

  return { externalEntries, subscriptionEntries, fluenceActivity };
}

/** Providers of Pi that only take a plan. The others take a plan when the person signed in with an account. */
const PI_PLAN_PROVIDERS = /^(?:openai-codex|github-copilot|google-ai-ultra|kimi-coding|opencode-go|zai|zai-coding-cn|(?:qwen|xiaomi)-token-plan.*)$/;
const PI_ACCOUNT_PROVIDERS = new Set(["anthropic", "openai", "xai", "meta"]);
const LOCAL_PROVIDERS = new Set(["ollama", "lmstudio", "llama.cpp", "llama-cpp"]);

/** Pi's names for metered APIs that the report knows under another one. */
const PI_API_IDS = {
  openai: "openai-native",
  "amazon-bedrock": "bedrock",
  "google-vertex": "vertex",
  "azure-openai-responses": "azure",
  moonshotai: "moonshot",
  "moonshotai-cn": "moonshot",
  "minimax-cn": "minimax",
};

/**
 * One local day of one model of one provider in one Pi session.
 * @typedef {[day: string, input: number, cacheRead: number, cacheWrite: number, output: number, model: string, provider: string, cost: number]} PiDailyUsage
 */

/**
 * Parse a Pi session. `/fork` and `/clone` copy earlier entries, so an answer counted in another session is left out.
 * Summaries and tools that asked a model record usage without naming it: they belong to the model at work.
 * @param {string} filePath
 * @param {Set<string>} counted
 * @returns {Promise<{ days: Array<PiDailyUsage>, answers: string[], hasCopies: boolean }>}
 */
async function parsePiSession(filePath, counted) {
  /** @type {Map<string, PiDailyUsage>} */
  const totals = new Map();
  const answers = new Set();
  let hasCopies = false;
  let current = null;
  const stream = createReadStream(filePath, { encoding: "utf8", highWaterMark: 256 * 1024 });
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of rl) {
      if (!line.includes('"usage"')) continue;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      const source = entry?.type === "message" ? entry.message : entry;
      if (source?.provider && source.model) {
        current = { provider: String(source.provider).trim().toLowerCase(), model: String(source.model).trim().toLowerCase() };
      }
      const usage = source?.usage;
      if (!usage || typeof usage !== "object" || !current) continue;

      const count = (value) => Math.max(0, Number(value) || 0);
      // The input leaves the cache out, and the output includes reasoning.
      const [input, cacheRead, cacheWrite, output] = [usage.input, usage.cacheRead, usage.cacheWrite, usage.output].map(count);
      const total = input + cacheRead + cacheWrite + output;
      const timestampMs = toEpochMs(source.timestamp) || toEpochMs(entry.timestamp);
      if (total <= 0 || timestampMs <= 0) continue;

      const key = answerKey([timestampMs, source.responseId ?? entry.id ?? "", total].join("|"));
      if (answers.has(key)) continue;
      if (counted.has(key)) {
        hasCopies = true;
        continue;
      }
      answers.add(key);

      const { provider, model } = current;
      const day = localDayString(timestampMs);
      const row = totals.get([day, model, provider].join("|")) ?? [day, 0, 0, 0, 0, model, provider, 0];
      row[1] += input;
      row[2] += cacheRead;
      row[3] += cacheWrite;
      row[4] += output;
      row[7] += count(usage.cost?.total);
      totals.set([day, model, provider].join("|"), row);
    }
  } finally {
    rl.close();
    stream.destroy();
  }
  return { days: Array.from(totals.values()), answers: [...answers], hasCopies };
}

/**
 * Who pays for a Pi answer: the Fluence account, a metered API, a plan, or nobody.
 * @param {string} provider
 * @param {string} model
 * @param {number} cost
 * @param {ReturnType<typeof readPiSetup>} setup
 * @returns {"fluence" | "api" | "plan" | "free"}
 */
function piPayer(provider, model, cost, { auth, providers, baseUrl }) {
  const added = providers[provider];
  const urls = piBaseUrls(added);
  if ((urls.length > 0 || isFluenceName(provider)) && urls.every((url) => isFluenceUrl(url, baseUrl))) return "fluence";
  if (PI_PLAN_PROVIDERS.test(provider)) return "plan";
  if (PI_ACCOUNT_PROVIDERS.has(provider) && auth[provider]?.type === "oauth") return "plan";
  if (LOCAL_PROVIDERS.has(provider) || isLocalUrl(added?.baseUrl) || isFreeModel(provider, model)) return "free";
  return added || cost > 0 || KNOWN_METERED_PROVIDERS.has(provider) || PI_ACCOUNT_PROVIDERS.has(provider) || PI_API_IDS[provider] ? "api" : "free";
}

/**
 * Scan Pi's sessions (`~/.pi/agent/sessions/**\/*.jsonl`).
 * @param {{ homeDir: string, env: Record<string, string | undefined>, catalog: Array<Record<string, any>>, sinceMs: number, baseUrl?: string }} options
 */
async function scanPiUsage({ homeDir, env, catalog, sinceMs, baseUrl }) {
  const agentDir = piAgentDir(homeDir, env);
  const setup = readPiSetup(agentDir, baseUrl);
  const files = new Map();
  for (const dir of [
    path.join(agentDir, "sessions"),
    piPath(readJsonSafe(path.join(agentDir, "settings.json"))?.sessionDir, homeDir),
    piPath(env.PI_CODING_AGENT_SESSION_DIR, homeDir),
  ]) {
    for (const file of walkMatchingFiles(dir, 4, (name) => name.endsWith(".jsonl"), sinceMs)) files.set(file.filePath, file);
  }
  const dirty = await indexSessionLogs("pi", [...files.values()], parsePiSession);

  const externalEntries = [];
  const subscriptionEntries = [];
  const fluenceActivity = [];
  /** @type {Map<string, number>} */
  const plans = new Map();
  for (const filePath of files.keys()) {
    for (const [day, uncachedInput, cacheRead, cacheWrite, output, model, provider, cost] of fileScanCache.get(`pi:${filePath}`)?.days ?? []) {
      const timestampMs = Date.parse(`${day}T12:00:00`);
      if (timestampMs < sinceMs) continue;
      const family = classifyModelFamily(model);
      const inputTokens = uncachedInput + cacheRead + cacheWrite;
      const totalTokens = inputTokens + output;
      const payer = piPayer(provider, model, cost, setup);
      if (payer === "fluence") {
        fluenceActivity.push({ day, family, toolId: "pi", totalTokens });
        continue;
      }
      if (payer === "api") {
        const priced = priceTokensAgainstCatalog({ uncachedInput, cacheRead, cacheWrite, output }, matchCatalogModel(model, catalog));
        const externalCost = cost > 0 ? cost : priced.externalCost;
        const fluenceCost = priced.matched ? priced.fluenceCost : externalCost;
        externalEntries.push({
          source: "Pi", toolId: "pi", family, providerId: PI_API_IDS[provider] ?? apiIdOf(provider), modelId: model, timestampMs, day,
          totalTokens, uncachedInput, cacheRead, cacheWrite, output,
          externalCost, fluenceCost, wouldSave: Math.max(0, externalCost - fluenceCost),
        });
        continue;
      }
      const isCopilot = provider === "github-copilot";
      if (payer === "plan" && !isCopilot) plans.set(provider, (plans.get(provider) ?? 0) + totalTokens);
      subscriptionEntries.push({
        toolId: isCopilot ? "copilot" : "pi", harnessId: "pi", toolName: isCopilot ? "Copilot" : "Pi",
        family, model, timestampMs, day, inputTokens, outputTokens: output, cachedTokens: cacheRead, totalTokens,
      });
    }
  }
  const [leading] = [...plans].sort((a, b) => b[1] - a[1])[0] ?? [];
  const plan = !leading ? "Free" : leading === "google-ai-ultra" ? "Ultra" : chatgptPlan(setup.auth[leading]?.access) ?? "Plan";
  return { externalEntries, subscriptionEntries, fluenceActivity, plan, dirty };
}

/**
 * Detect local Claude Code subscription plan tier (e.g. "Max", "Pro", "Team", "Free").
 * Never returns credentials or tokens.
 * @param {{
 *   claudeCredentialsPath?: string,
 *   homeDir?: string,
 *   platform?: string,
 *   execFileImpl?: (file: string, args: string[], opts?: any) => Promise<{ stdout: string, stderr: string }>,
 * }} [options]
 * @returns {Promise<string>}
 */
async function detectClaudePlan(options = {}) {
  const homeDir = options.homeDir ?? os.homedir();
  const credPath = options.claudeCredentialsPath ?? path.join(homeDir, ".claude", ".credentials.json");
  const credJson = readJsonSafe(credPath);
  const fromFile =
    credJson?.claudeAiOauth?.subscriptionType ??
    credJson?.claudeAiOauth?.rateLimitTier ??
    credJson?.subscriptionType;
  if (fromFile) return normalizePlanTier(fromFile, "Plan");

  const platform = options.platform ?? process.platform;
  const allowKeychain =
    platform === "darwin" &&
    !options.claudeCredentialsPath &&
    (options.execFileImpl !== undefined || options.homeDir === undefined);
  if (allowKeychain) {
    const execImpl = options.execFileImpl ?? execFileAsync;
    try {
      const { stdout } = await execImpl(
        "/usr/bin/security",
        ["find-generic-password", "-s", "Claude Code-credentials", "-w"],
        { encoding: "utf8", timeout: 2000 },
      );
      const parsed = JSON.parse(String(stdout || "{}"));
      const tier = parsed?.claudeAiOauth?.subscriptionType ?? parsed?.claudeAiOauth?.rateLimitTier;
      if (tier) return normalizePlanTier(tier, "Plan");
    } catch {
      // Keychain entry absent or unavailable.
    }
  }

  const claudeJson = readJsonSafe(path.join(homeDir, ".claude.json"));
  const fallbackTier = claudeJson?.oauthAccount?.subscriptionType;
  if (fallbackTier) return normalizePlanTier(fallbackTier, "Plan");

  return "Plan";
}

/**
 * Detect local Codex / ChatGPT subscription plan tier from `~/.codex/auth.json` JWT payload.
 * Never returns tokens or email.
 * @param {{ codexAuthPath?: string, homeDir?: string }} [options]
 * @returns {string}
 */
function detectCodexPlan(options = {}) {
  const homeDir = options.homeDir ?? os.homedir();
  const authPath = options.codexAuthPath ?? path.join(homeDir, ".codex", "auth.json");
  const authJson = readJsonSafe(authPath);
  return chatgptPlan(authJson?.tokens?.id_token ?? authJson?.tokens?.access_token) ?? "Plan";
}

/**
 * The plan named in a ChatGPT token, or null.
 * @param {unknown} token
 */
function chatgptPlan(token) {
  if (typeof token !== "string" || !token.includes(".")) return null;
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    const planType = payload?.["https://api.openai.com/auth"]?.chatgpt_plan_type;
    return planType ? normalizePlanTier(planType, "Plan") : null;
  } catch {
    return null;
  }
}

/**
 * Detect Antigravity subscription plan tier if recorded locally.
 * @param {{ homeDir?: string }} [options]
 * @returns {string}
 */
function detectAntigravityPlan(options = {}) {
  const homeDir = options.homeDir ?? os.homedir();
  const candidates = [
    path.join(homeDir, ".gemini", "antigravity-cli", "account.json"),
    path.join(homeDir, ".gemini", "antigravity-cli", "settings.json"),
  ];
  for (const p of candidates) {
    const data = readJsonSafe(p);
    const tier = data?.plan ?? data?.tier ?? data?.subscriptionTier ?? data?.subscription_tier;
    if (tier) return normalizePlanTier(tier, "Plan");
  }
  return "Plan";
}

/**
 * Rank local harnesses independently of billing providers. Give priority to
 * the apps that ran the day's leading family, then order by total usage.
 * @param {Array<{toolId: string, harnessId?: string, family: string, totalTokens: number}>} entries
 * @param {string | null} [leader]
 */
function rankedHarnesses(entries, leader = null) {
  const totals = new Map();
  for (const { toolId, harnessId = toolId, family, totalTokens } of entries) {
    if (!harnessId || !(totalTokens > 0)) continue;
    const counts = totals.get(harnessId) ?? { all: 0, leading: 0 };
    counts.all += totalTokens;
    if (leader && family === leader) counts.leading += totalTokens;
    totals.set(harnessId, counts);
  }
  return [...totals].sort(([a, x], [b, y]) =>
    y.leading - x.leading || y.all - x.all || a.localeCompare(b),
  ).map(([id]) => id);
}

/**
 * Build the 52-week local activity grid across all agents.
 * @param {{
 *   today: string,
 *   fluenceDays: Array<Record<string, any>>,
 *   externalEntries: Array<any>,
 *   subscriptionEntries: Array<any>,
 *   apiActivity: Array<any>,
 * }} params
 */
function buildActivityGrid({ today, fluenceDays, externalEntries, subscriptionEntries, apiActivity }) {
  const startDay = shiftUtcDay(today, 1 - ACTIVITY_DAYS);
  /** @type {Map<string, Map<string, number>>} */
  const familiesByDay = new Map();
  /** @param {string} day @param {string} family @param {number} tokens */
  const addFamilyTokens = (day, family, tokens) => {
    if (!Number.isFinite(tokens) || tokens <= 0) return;
    const families = familiesByDay.get(day) ?? new Map();
    families.set(family, (families.get(family) ?? 0) + tokens);
    familiesByDay.set(day, families);
  };

  const harnessesByDay = new Map();
  for (const entry of [...subscriptionEntries, ...apiActivity]) {
    const sameDay = harnessesByDay.get(entry.day);
    if (sameDay) sameDay.push(entry);
    else harnessesByDay.set(entry.day, [entry]);
  }

  /** @type {Map<string, { usd: number, input: number, output: number }>} */
  const fluenceByDay = new Map();
  for (const d of fluenceDays || []) {
    if (!d || typeof d.day !== "string") continue;
    const usd = Math.max(0, Number(d.charged_nano || 0) / 1e9);
    const input = Math.max(0, Number(d.input_tokens || 0));
    // Fluence includes reasoning in output_tokens. OpenCode reports it separately.
    const output = Math.max(0, Number(d.output_tokens || 0));
    if (usd > 0 || input > 0 || output > 0) {
      const prev = fluenceByDay.get(d.day) ?? { usd: 0, input: 0, output: 0 };
      prev.usd += usd;
      prev.input += input;
      prev.output += output;
      fluenceByDay.set(d.day, prev);
      // Fluence includes local OpenCode calls. Its per-day model rows count them once.
      if (Array.isArray(d.models)) {
        for (const model of d.models) {
          addFamilyTokens(d.day, classifyModelFamily(model?.model_id), Number(model?.tokens));
        }
      }
    }
  }

  /** @type {Map<string, { usd: number, input: number, output: number }>} */
  const externalByDay = new Map();
  for (const e of externalEntries || []) {
    if (!e || !e.day) continue;
    const entryIn = Math.max(0, Number(e.uncachedInput || 0) + Number(e.cacheRead || 0) + Number(e.cacheWrite || 0));
    const entryOut = Math.max(0, Number(e.output || 0));
    if (!(e.externalCost > 0) && entryIn + entryOut <= 0) continue;
    const prev = externalByDay.get(e.day) ?? { usd: 0, input: 0, output: 0 };
    if (e.externalCost > 0) prev.usd += e.externalCost;
    prev.input += entryIn;
    prev.output += entryOut;
    externalByDay.set(e.day, prev);
    addFamilyTokens(e.day, e.family, entryIn + entryOut);
  }

  /** @type {Map<string, { input: number, output: number, unsplit: number }>} */
  const subsByDay = new Map();
  for (const s of subscriptionEntries || []) {
    if (!s || !s.day || !(s.totalTokens > 0)) continue;
    const prev = subsByDay.get(s.day) ?? { input: 0, output: 0, unsplit: 0 };
    prev.input += Math.max(0, Number(s.inputTokens || 0));
    prev.output += Math.max(0, Number(s.outputTokens || 0));
    prev.unsplit += s.totalTokens - s.inputTokens - s.outputTokens;
    subsByDay.set(s.day, prev);
    addFamilyTokens(s.day, s.family, s.totalTokens);
  }

  const grid = [];
  for (let i = 0; i < ACTIVITY_DAYS; i++) {
    const date = shiftUtcDay(startDay, i);
    const label = formatShortDateUtc(date);
    const fl = fluenceByDay.get(date);
    const ext = externalByDay.get(date);
    const sub = subsByDay.get(date);

    const fluenceUsd = fl?.usd ?? 0;
    const externalUsd = ext?.usd ?? 0;
    const totalUsd = fluenceUsd + externalUsd;

    const inputTokens = (fl?.input ?? 0) + (ext?.input ?? 0) + (sub?.input ?? 0);
    const outputTokens = (fl?.output ?? 0) + (ext?.output ?? 0) + (sub?.output ?? 0);
    const totalTokens = inputTokens + outputTokens + (sub?.unsplit ?? 0);

    const level = computeTokenHeatLevel(totalTokens);
    const families = familiesByDay.get(date);
    const dominantFamily = level === 0 ? null : [...(families ?? [])]
      .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))[0]?.[0] ?? "Other";

    const activeTools = rankedHarnesses(harnessesByDay.get(date) ?? [], dominantFamily);

    const hoverText = formatDailyHover({
      label,
      inputTokens,
      outputTokens,
      totalTokens,
      apiSpendUsd: totalUsd,
    });

    grid.push({
      index: i,
      date,
      label,
      fluenceUsd,
      externalUsd,
      totalUsd,
      totalTokens,
      inputTokens,
      outputTokens,
      activeTools: activeTools.slice(0, 6),
      dominantFamily,
      level,
      hoverText,
    });
  }
  return grid;
}

/**
 * Find the best default selected day index in `activityGrid` for a given period bound.
 * Prefers the highest-activity day in the period (by API spend, then total tokens), falling back to today.
 * @param {Array<{ index: number, date: string, totalUsd: number, totalTokens?: number }>} activityGrid
 * @param {{ from: string, to: string }} bound
 * @param {"all" | "30d" | "7d" | "today"} periodKey
 * @returns {number}
 */
function pickDefaultDayIndex(activityGrid, bound, periodKey) {
  if (periodKey === "today") return activityGrid.length - 1;
  let bestIdx = -1;
  let bestScore = 0;
  for (const cell of activityGrid) {
    if (cell.date < bound.from || cell.date > bound.to) continue;
    const tokens = Math.max(0, Number(cell.totalTokens || 0));
    const score = cell.totalUsd > 0 ? cell.totalUsd * 1e9 + tokens : tokens;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = cell.index;
    }
  }
  return bestIdx >= 0 ? bestIdx : activityGrid.length - 1;
}

/**
 * Read every local log, the Fluence account and the public price list: the one scan behind the BB plugin,
 * the CLI and the VS Code extension.
 * @param {{
 *   apiKey?: string | null,
 *   settingApiKey?: string | null,
 *   baseUrl?: string,
 *   now?: Date | number,
 *   env?: Record<string, string | undefined>,
 *   platform?: string,
 *   homeDir?: string,
 *   opencodeDbPath?: string,
 *   opencodeConfigPath?: string,
 *   opencodeConfig?: Record<string, any> | null,
 *   clineStorageDirs?: Array<string | { dir: string, tool?: string }>,
 *   editorStorageDirs?: string[],
 *   claudeProjectsDir?: string,
 *   claudeCredentialsPath?: string,
 *   codexSessionsDir?: string,
 *   codexAuthPath?: string,
 *   fetchImpl?: typeof fetch,
 *   execFileImpl?: (file: string, args: string[], opts?: any) => Promise<{ stdout: string, stderr: string }>,
 *   bypassCatalogCache?: boolean,
 *   acceptMissingAccount?: boolean,
 * }} [options]
 */
export async function collectUsage(options = {}) {
  const now = options.now instanceof Date ? options.now : new Date(options.now ?? Date.now());
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const bounds = computePeriodBounds(now);
  const baseUrl = String(options.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const sinceMs = bounds.all.fromMs;

  const [{ apiKey }, catalog] = await Promise.all([
    options.apiKey !== undefined ? { apiKey: options.apiKey } : resolveFluenceApiKey({
      settingApiKey: options.settingApiKey,
      baseUrl,
      env: options.env,
      platform: options.platform,
      homeDir: options.homeDir,
      opencodeConfigPath: options.opencodeConfigPath,
      execFileImpl: options.execFileImpl,
    }),
    fetchModelCatalog({
      baseUrl,
      fetchImpl: options.fetchImpl,
      nowMs: now.getTime(),
      bypassCache: options.bypassCatalogCache,
    }),
  ]);

  if (scanTimeZone !== timeZone) {
    clearFileScanCache();
    scanTimeZone = timeZone;
  }
  const useDiskCache =
    (options.homeDir === undefined || options.homeDir === os.homedir()) &&
    options.claudeProjectsDir === undefined &&
    options.codexSessionsDir === undefined;
  const resolvedHomeDir = options.homeDir ?? os.homedir();
  if (useDiskCache) {
    ensureDiskScanIndexLoaded(resolvedHomeDir);
  }

  let accountUnavailable = false;
  const [fluenceData, openCodeCombined, antigravityEntries, geminiEntries, claudePlan, claudeScan, codexScan, piScan] =
    await Promise.all([
      apiKey
        ? fetchFluenceData({ apiKey, baseUrl, bounds, timeZone, fetchImpl: options.fetchImpl }).catch((error) => {
            if (!options.acceptMissingAccount || error?.code !== FLUENCE_UNAVAILABLE) throw error;
            accountUnavailable = true;
            return null;
          })
        : Promise.resolve(null),
      scanOpenCodeCombinedUsage({
        dbPath: options.opencodeDbPath,
        opencodeConfigPath: options.opencodeConfigPath,
        opencodeConfig: options.opencodeConfig,
        baseUrl,
        env: envOf(options),
        homeDir: options.homeDir,
        catalog,
        sinceMs,
        execFileImpl: options.execFileImpl,
      }),
      scanAntigravityUsage(resolvedHomeDir, sinceMs),
      scanGeminiCliUsage(resolvedHomeDir, sinceMs),
      detectClaudePlan({
        claudeCredentialsPath: options.claudeCredentialsPath,
        homeDir: options.homeDir,
        platform: options.platform,
        execFileImpl: options.execFileImpl,
      }),
      scanClaudeCodeUsage({
        claudeProjectsDir: options.claudeProjectsDir,
        homeDir: options.homeDir,
        sinceMs,
      }),
      scanCodexUsage({
        codexSessionsDir: options.codexSessionsDir,
        homeDir: options.homeDir,
        sinceMs,
      }),
      scanPiUsage({ homeDir: resolvedHomeDir, env: envOf(options), catalog, sinceMs, baseUrl }),
    ]);

  if (useDiskCache && (claudeScan.dirty || codexScan.dirty || piScan.dirty)) {
    saveDiskScanIndex(resolvedHomeDir);
  }

  const openCodeEntries = openCodeCombined.externalEntries;
  const openCodeSubEntries = openCodeCombined.subscriptionEntries;
  const codexEntries = codexScan.entries;
  const claudeEntries = claudeScan.entries.filter((e) => !e.via);
  const gatewayEntries = claudeScan.entries.filter((e) => e.via);
  // Without the account nobody can tell which gateway served a call, so those calls wait for it.
  const gateway = splitGatewayUsage(accountUnavailable ? [] : gatewayEntries, fluenceData?.summaries.all?.days ?? []);

  const fluenceActivity = [
    ...openCodeCombined.fluenceActivity,
    ...codexScan.fluenceActivity,
    ...claudeScan.fluenceActivity,
    ...gateway.fluenceActivity,
    ...piScan.fluenceActivity,
  ];
  const clineEntries = scanClineRooUsage({
    env: envOf(options),
    homeDir: options.homeDir,
    platform: options.platform,
    clineStorageDirs: options.clineStorageDirs,
    editorStorageDirs: options.editorStorageDirs,
    catalog,
    sinceMs,
  }, fluenceActivity);

  const planByTool = {
    claude: claudePlan,
    codex: detectCodexPlan({ codexAuthPath: options.codexAuthPath, homeDir: options.homeDir }),
    antigravity: detectAntigravityPlan({ homeDir: options.homeDir }),
    gemini: "—",
    grok: "—",
    opencode: "Free",
    copilot: "Pro",
    pi: piScan.plan,
  };

  const externalEntries = [...openCodeEntries, ...clineEntries, ...piScan.externalEntries, ...gateway.externalEntries];
  const subscriptionEntries = [
    ...claudeEntries,
    ...codexEntries,
    ...antigravityEntries,
    ...geminiEntries,
    ...scanGrokUsage(resolvedHomeDir, sinceMs),
    ...openCodeSubEntries,
    ...piScan.subscriptionEntries,
  ];

  return {
    now, timeZone, bounds, baseUrl, apiKey, catalog, fluenceData, planByTool,
    externalEntries, subscriptionEntries, gatewayEntries, fluenceActivity, accountUnavailable,
    keyRefused: fluenceData?.keyRefused === true,
    ...(codexScan.unreadLogs > 0 ? { unreadLogs: codexScan.unreadLogs } : {}),
  };
}

/**
 * Assemble the 4-period AI Spend report from a finished scan. Never includes secrets.
 * @param {Awaited<ReturnType<typeof collectUsage>>} usage
 */
export function spendReport(usage) {
  const {
    now, timeZone, bounds, apiKey, catalog, fluenceData, planByTool,
    externalEntries, subscriptionEntries, fluenceActivity,
  } = usage;
  const today = bounds.today.from;

  const hasFluenceUsage = Boolean(
    fluenceData &&
      Object.values(fluenceData.summaries).some(
        (s) => s && (Number(s.charged_nano || 0) > 0 || Number(s.requests || 0) > 0),
      ),
  );
  /** @type {"connected" | "zero-key"} */
  const mode = apiKey || hasFluenceUsage ? "connected" : "zero-key";

  const distinctExternalProviders = Array.from(new Set(externalEntries.map((e) => e.providerId)));
  const singleExternalProviderId = distinctExternalProviders.length === 1 ? distinctExternalProviders[0] : null;
  const externalSectionTitle = singleExternalProviderId
    ? `${hoverProviderName(singleExternalProviderId)} API`
    : "External APIs";

  const fluenceDays = fluenceData?.summaries.all?.days ?? [];
  // Local copies identify the harness only. The account already supplies their usage.
  const fluenceDates = new Set(fluenceDays.map(d => d?.day));
  const apiActivity = [...externalEntries, ...fluenceActivity.filter(e => fluenceDates.has(e.day))];
  const activityGrid = buildActivityGrid({ today, fluenceDays, externalEntries, subscriptionEntries, apiActivity });

  /** @type {Record<string, any>} */
  const periods = {};
  for (const key of PERIOD_KEYS) {
    const bound = bounds[key];
    const stats = fluenceData?.summaries?.[key] ?? null;
    const paidUsd = Math.max(0, Number(stats?.charged_nano || 0) / 1e9);
    const savedUsd = Math.max(0, Number(stats?.saved_nano || 0) / 1e9);
    const retailUsd = paidUsd + savedUsd;
    const discountPct = retailUsd > 0 ? Math.round((savedUsd / retailUsd) * 100) : 0;

    const fluenceInput = Math.max(0, Number(stats?.input_tokens || 0));
    const fluenceOutput = Math.max(0, Number(stats?.output_tokens || 0));
    const fluenceCached = Math.max(0, Number(stats?.cached_tokens || 0));
    const fluenceTokens = fluenceInput + fluenceOutput;
    const fluenceModels = buildFluenceModelRows(stats, catalog);

    const extSlice = buildExternalPeriodSlice(
      externalEntries,
      bound,
      mode,
      singleExternalProviderId,
    );

    // Aggregate metered API rows (Fluence + external providers) for neutral table
    const extInPeriod = externalEntries.filter(
      (e) => e.timestampMs >= bound.fromMs && e.timestampMs < bound.toMs,
    );
    let extInput = 0;
    let extOutput = 0;
    let extCached = 0;
    /** @type {Map<string, { id: string, name: string, tokens: number, inputTokens: number, outputTokens: number, cachedTokens: number, paidUsd: number, deltaUsd: number }>} */
    const extByProv = new Map();
    for (const e of extInPeriod) {
      const eIn = Math.max(
        0,
        Number(e.uncachedInput || 0) + Number(e.cacheRead || 0) + Number(e.cacheWrite || 0),
      );
      const eOut = Math.max(0, Number(e.output || 0));
      const eCached = Math.max(0, Number(e.cacheRead || 0));
      extInput += eIn;
      extOutput += eOut;
      extCached += eCached;

      const cur = extByProv.get(e.providerId) ?? {
        id: e.providerId,
        name: displayProviderName(e.providerId),
        tokens: 0,
        inputTokens: 0,
        outputTokens: 0,
        cachedTokens: 0,
        paidUsd: 0,
        deltaUsd: 0,
      };
      cur.tokens += eIn + eOut;
      cur.inputTokens += eIn;
      cur.outputTokens += eOut;
      cur.cachedTokens += eCached;
      cur.paidUsd += Math.max(0, Number(e.externalCost || 0));
      cur.deltaUsd += Math.max(0, Number(e.wouldSave || 0));
      extByProv.set(e.providerId, cur);
    }

    /** @type {Array<any>} */
    const meteredApiRows = [];
    if (paidUsd > 0 || fluenceTokens > 0) {
      meteredApiRows.push({
        id: "fluence",
        name: "Fluence",
        tokens: fluenceTokens,
        tokensLabel: formatTokens(fluenceTokens),
        inputTokens: fluenceInput,
        outputTokens: fluenceOutput,
        cachedTokens: fluenceCached,
        inOutLabel: `${formatTokens(fluenceInput)} in · ${formatTokens(fluenceOutput)} out`,
        paidUsd,
        paidLabel: formatUsd(paidUsd),
        deltaUsd: savedUsd,
        deltaLabel: savedUsd > 0 ? `-${formatUsd(savedUsd)}` : "",
        isSaved: true,
      });
    } else if (usage.accountUnavailable || usage.keyRefused) {
      meteredApiRows.push({
        id: "fluence", name: "Fluence", tokens: 0, tokensLabel: "–", inputTokens: 0, outputTokens: 0, cachedTokens: 0, inOutLabel: "",
        paidUsd: 0, paidLabel: usage.keyRefused ? "Key refused" : "Unavailable", deltaUsd: 0, deltaLabel: "", isSaved: true,
      });
    }
    for (const prov of extByProv.values()) {
      meteredApiRows.push({
        id: prov.id,
        name: prov.name,
        tokens: prov.tokens,
        tokensLabel: formatTokens(prov.tokens),
        inputTokens: prov.inputTokens,
        outputTokens: prov.outputTokens,
        cachedTokens: prov.cachedTokens,
        inOutLabel: `${formatTokens(prov.inputTokens)} in · ${formatTokens(prov.outputTokens)} out`,
        paidUsd: prov.paidUsd,
        paidLabel: prov.paidUsd > 0 ? formatUsd(prov.paidUsd) : "–",
        deltaUsd: prov.deltaUsd,
        deltaLabel: prov.deltaUsd > 0 ? formatUsd(prov.deltaUsd) : "",
        isSaved: false,
      });
    }
    meteredApiRows.sort((a, b) => {
      if (b.paidUsd !== a.paidUsd) return b.paidUsd - a.paidUsd;
      if (a.id === "fluence") return -1;
      if (b.id === "fluence") return 1;
      return b.tokens - a.tokens;
    });

    // Aggregate subscription rows for neutral table
    const subsInPeriod = subscriptionEntries.filter(
      (s) => s.timestampMs >= bound.fromMs && s.timestampMs < bound.toMs,
    );
    let subInput = 0;
    let subOutput = 0;
    let subCached = 0;
    /** @type {Map<string, { id: string, name: string, tokens: number, inputTokens: number, outputTokens: number, cachedTokens: number }>} */
    const subsByTool = new Map();
    for (const s of subsInPeriod) {
      subInput += s.inputTokens;
      subOutput += s.outputTokens;
      subCached += s.cachedTokens;
      const cur = subsByTool.get(s.toolId) ?? {
        id: s.toolId,
        name: s.toolName,
        tokens: 0,
        inputTokens: 0,
        outputTokens: 0,
        cachedTokens: 0,
      };
      cur.tokens += s.totalTokens;
      cur.inputTokens += s.inputTokens;
      cur.outputTokens += s.outputTokens;
      cur.cachedTokens += s.cachedTokens;
      subsByTool.set(s.toolId, cur);
    }

    const subscriptionRows = Array.from(subsByTool.values())
      .sort((a, b) => b.tokens - a.tokens)
      .map((item) => ({
        id: item.id,
        name: item.name,
        tokens: item.tokens,
        tokensLabel: formatTokens(item.tokens),
        inputTokens: item.inputTokens,
        outputTokens: item.outputTokens,
        cachedTokens: item.cachedTokens,
        inOutLabel: `${formatTokens(item.inputTokens)} in · ${formatTokens(item.outputTokens)} out`,
        planLabel: planByTool[/** @type {keyof typeof planByTool} */ (item.id)] ?? "Plan",
      }));

    const apiSpendUsd = paidUsd + extSlice.externalPaidUsd;
    const apiTokens = fluenceTokens + extSlice.externalTokens;
    const subscriptionTokens = subscriptionRows.reduce((sum, row) => sum + row.tokens, 0);
    const totalInputTokens = fluenceInput + extInput + subInput;
    const totalOutputTokens = fluenceOutput + extOutput + subOutput;
    const totalCachedTokens = fluenceCached + extCached + subCached;
    const totalTokens = fluenceTokens + extInput + extOutput + subscriptionTokens;
    const cachePct =
      totalInputTokens > 0
        ? Math.min(100, Math.round((totalCachedTokens / totalInputTokens) * 100))
        : 0;

    const canSaveUsd = Array.from(extByProv.values()).reduce((s, p) => s + p.deltaUsd, 0);
    const canSavePct =
      canSaveUsd > 0 && extSlice.externalPaidUsd > 0
        ? Math.round((canSaveUsd / extSlice.externalPaidUsd) * 100)
        : 0;

    periods[key] = {
      key,
      // Neutral unified summary fields
      totalTokens,
      totalTokensLabel: formatTokens(totalTokens),
      inputTokens: totalInputTokens,
      inputTokensLabel: formatTokens(totalInputTokens),
      outputTokens: totalOutputTokens,
      outputTokensLabel: formatTokens(totalOutputTokens),
      cachePct,
      cachePctLabel: `${cachePct}% cached`,
      apiSpendUsd,
      apiSpendLabel: formatUsd(apiSpendUsd),
      apiTokens,
      apiTokensLabel: formatTokens(apiTokens),
      apiIcons: rankedHarnesses(apiActivity.filter(e => e.day >= bound.from && e.day <= bound.to)),
      subscriptionTokens,
      subscriptionTokensLabel: formatTokens(subscriptionTokens),
      subscriptionCount: subscriptionRows.length,
      subscriptionCountLabel: subscriptionRows.length === 0 ? "None" : `${subscriptionRows.length} active`,
      subscriptionIcons: rankedHarnesses(subsInPeriod),
      canSaveUsd,
      canSaveLabel: formatUsd(canSaveUsd),
      canSavePctLabel: canSavePct > 0 ? `-${canSavePct}%` : "",
      savedOnFluenceUsd: savedUsd,
      savedOnFluenceLabel: savedUsd > 0 ? `-${formatUsd(savedUsd)}` : "",
      meteredApiRows,
      subscriptionRows,
      // Existing Fluence + external detail fields
      paidUsd,
      paidLabel: formatUsd(paidUsd),
      retailUsd,
      retailLabel: formatUsd(retailUsd),
      savedUsd,
      savedLabel: formatUsd(savedUsd),
      discountPct,
      pctLabel: `-${discountPct}%`,
      fluenceTokens,
      fluenceTokensLabel: formatTokensLabel(fluenceTokens),
      cachedTokens: fluenceCached,
      fluenceModels,
      hasExternalAnyPeriod: externalEntries.length > 0,
      externalSectionTitle,
      externalEmptyMessage: key === "today" ? "No external API calls today" : "No external API calls in this period",
      ...extSlice,
      defaultDayIdx: pickDefaultDayIndex(activityGrid, bound, key),
    };
  }

  return {
    mode,
    generatedAt: now.toISOString(),
    timeZone,
    signupUrl: FLUENCE_SIGNUP_URL,
    initCommand: FLUENCE_INIT_CMD,
    periods,
    activityGrid,
    plan: fluenceData?.plan ?? null,
    balanceUsd: fluenceData?.balanceUsd ?? null,
    balanceLabel: fluenceData?.balanceLabel ?? null,
    ...(usage.accountUnavailable ? { accountUnavailable: true } : {}),
    ...(usage.keyRefused ? { keyRefused: true } : {}),
    ...(usage.unreadLogs ? { unreadLogs: usage.unreadLogs } : {}),
  };
}

/**
 * Assemble the complete 4-period neutral AI Spend report across Subscriptions + Metered APIs.
 * Read-only, zero inference calls, never includes secrets.
 * @param {{
 *   settingApiKey?: string | null,
 *   baseUrl?: string,
 *   now?: Date | number,
 *   env?: Record<string, string | undefined>,
 *   platform?: string,
 *   homeDir?: string,
 *   opencodeDbPath?: string,
 *   opencodeConfigPath?: string,
 *   clineStorageDirs?: Array<string | { dir: string, tool?: string }>,
 *   claudeProjectsDir?: string,
 *   claudeCredentialsPath?: string,
 *   codexSessionsDir?: string,
 *   codexAuthPath?: string,
 *   fetchImpl?: typeof fetch,
 *   execFileImpl?: (file: string, args: string[], opts?: any) => Promise<{ stdout: string, stderr: string }>,
 *   bypassCatalogCache?: boolean,
 * }} [options]
 */
export async function buildSpendReport(options = {}) {
  return spendReport(await collectUsage(options));
}

/**
 * Compute a strictly thread-only spend & savings receipt for a single BB thread.
 * Matches either an OpenCode session in `opencode.db` (by `providerThreadId` / `sessionId`)
 * or BB thread events (`thread/tokenUsage/updated` + `thread/contextWindowUsage/updated`).
 * Never includes global account, period, plan, or balance fields.
 *
 * @param {{
 *   threadId: string,
 *   threadInfo?: { providerId?: string | null, model?: string | null, providerThreadId?: string | null } | null,
 *   threadEvents?: Array<Record<string, any>>,
 *   opencodeDbPath?: string,
 *   opencodeConfigPath?: string,
 *   homeDir?: string,
 *   baseUrl?: string,
 *   catalog?: Array<Record<string, any>>,
 *   fetchImpl?: typeof fetch,
 *   execFileImpl?: (file: string, args: string[], opts?: any) => Promise<{ stdout: string, stderr: string }>,
 * }} options
 */
export async function buildThreadReceipt(options) {
  const threadId = String(options.threadId || "").trim();
  const empty = {
    hasData: false,
    threadId,
    isFluence: false,
    providerId: "",
    providerLabel: "",
    paidUsd: 0,
    retailUsd: 0,
    savedUsd: 0,
    canSaveUsd: 0,
    discountPct: 0,
    canSavePct: 0,
    paidLabel: "$0.00",
    retailLabel: "$0.00",
    savedLabel: "$0.00",
    savedDeltaLabel: "-$0.00",
    canSaveLabel: "$0.00",
    pctLabel: "-0%",
    canSavePctLabel: "",
    model: "",
    modelVendor: "",
    tokens: 0,
    tokensLabel: "0",
    inputTokens: 0,
    inputTokensLabel: "0",
    uncachedInputTokens: 0,
    uncachedInputTokensLabel: "0",
    outputTokens: 0,
    outputTokensLabel: "0",
    cachedTokens: 0,
    cachedTokensLabel: "0",
    cachedPct: 0,
    cachedLabel: "0%",
    rates: null,
  };

  if (!threadId) return empty;

  const catalog = options.catalog ?? (await fetchModelCatalog({
    baseUrl: options.baseUrl,
    fetchImpl: options.fetchImpl,
  }));

  const events = Array.isArray(options.threadEvents) ? options.threadEvents : [];
  const threadInfo = options.threadInfo ?? null;

  // 1. Extract providerThreadId, model, and tokenUsage from BB thread events.
  let providerThreadId = threadInfo?.providerThreadId || null;
  let modelFromEvents = threadInfo?.model || "";
  /** @type {Record<string, any> | null} */
  let latestTokenUsage = null;
  let contextWindowCostUsd = null;

  // Events may arrive in asc or desc order; normalize by sorting ascending by seq/createdAt.
  const orderedEvents = [...events].sort((a, b) => (Number(a?.seq || 0) - Number(b?.seq || 0)) || (Number(a?.createdAt || 0) - Number(b?.createdAt || 0)));

  for (const ev of orderedEvents) {
    if (!ev || typeof ev !== "object") continue;
    const data = ev.data && typeof ev.data === "object" ? ev.data : ev;
    const type = ev.type || data.type;

    if (typeof data.providerThreadId === "string" && data.providerThreadId.trim()) {
      providerThreadId = data.providerThreadId.trim();
    }
    if (type === "thread/tokenUsage/updated" && data.tokenUsage?.total) {
      latestTokenUsage = data.tokenUsage.total;
    }
    if (type === "thread/contextWindowUsage/updated" && data.contextWindowUsage) {
      const cwu = data.contextWindowUsage;
      if (typeof cwu.snapshot?.model === "string" && cwu.snapshot.model.trim()) {
        modelFromEvents = cwu.snapshot.model.trim();
      }
      if (typeof cwu.snapshot?.providerSessionId === "string" && cwu.snapshot.providerSessionId.trim() && !providerThreadId) {
        providerThreadId = cwu.snapshot.providerSessionId.trim();
      }
      if (cwu.cost && typeof cwu.cost.amount === "number" && Number.isFinite(cwu.cost.amount)) {
        contextWindowCostUsd = Math.max(0, cwu.cost.amount);
      }
    }
    if (typeof data.model === "string" && data.model.trim()) {
      modelFromEvents = data.model.trim();
    }
  }

  // 2. Try exact OpenCode session match in opencode.db first (gives exact per-turn tokens, cache, and model).
  const dbPath = options.opencodeDbPath ?? xdgFile(options, "XDG_DATA_HOME", path.join(".local", "share"), "opencode", "opencode.db");
  const configPath = options.opencodeConfigPath ?? xdgFile(options, "XDG_CONFIG_HOME", ".config", "opencode", "opencode.json");
  const sessionLookupId = providerThreadId || threadId;

  if (sessionLookupId && existsSync(dbPath)) {
    const escapedId = sessionLookupId.replace(/'/g, "''");
    const sql = [
      "SELECT",
      "  json_extract(data, '$.model.providerID') AS provider_id,",
      "  json_extract(data, '$.model.id') AS model_id,",
      "  COALESCE(json_extract(data, '$.cost'), 0) AS cost,",
      "  COALESCE(json_extract(data, '$.tokens.input'), 0) AS input_tokens,",
      "  COALESCE(json_extract(data, '$.tokens.output'), 0) AS output_tokens,",
      "  COALESCE(json_extract(data, '$.tokens.reasoning'), 0) AS reasoning_tokens,",
      "  COALESCE(json_extract(data, '$.tokens.cache.read'), 0) AS cache_read_tokens,",
      "  COALESCE(json_extract(data, '$.tokens.cache.write'), 0) AS cache_write_tokens",
      "FROM session_message",
      `WHERE session_id = '${escapedId}'`,
      "  AND type IN ('assistant', 'compaction')",
      "  AND json_extract(data, '$.model.providerID') IS NOT NULL;",
    ].join("\n");

    const rows = await querySqliteJson(dbPath, sql, options.execFileImpl);
    if (rows.length > 0) {
      const configMeta = inspectOpenCodeConfig(configPath, null, options.baseUrl);
      let paidUsd = 0;
      let retailUsd = 0;
      let canSaveUsd = 0;
      let totalTokens = 0;
      let totalInputAll = 0;
      let totalUncachedInputAll = 0;
      let totalOutputAll = 0;
      let totalCacheRead = 0;
      let hasFluenceRow = false;
      let primaryModel = "";
      let primaryModelTokens = -1;
      /** @type {Record<string, any> | null} */
      let primaryMatched = null;
      let primaryFluenceModel = "";
      let primaryFluenceModelTokens = -1;
      /** @type {Record<string, any> | null} */
      let primaryFluenceMatched = null;
      let primaryExternalProv = "";
      let primaryExternalTokens = -1;
      let countedRows = 0;

      for (const row of rows) {
        const prov = String(row.provider_id || "").trim().toLowerCase();
        const mod = String(row.model_id || "").trim();
        const isFluence = configMeta.fluenceProviders.has(prov);
        const isMetered = isFluence || isMeteredExternalProvider(prov, mod, configMeta);
        if (!isMetered || isFreeModel(prov, mod)) continue;

        const uncachedInput = Math.max(0, Number(row.input_tokens || 0));
        const output = Math.max(0, Number(row.output_tokens || 0));
        const reasoning = Math.max(0, Number(row.reasoning_tokens || 0));
        const cacheRead = Math.max(0, Number(row.cache_read_tokens || 0));
        const cacheWrite = Math.max(0, Number(row.cache_write_tokens || 0));
        const turnInput = uncachedInput + cacheRead + cacheWrite;
        const turnUncachedInput = uncachedInput + cacheWrite;
        const turnOutput = output + reasoning;
        const turnTokens = turnInput + turnOutput;
        if (turnTokens <= 0) continue;

        const matched = matchCatalogModel(mod, catalog);

        countedRows += 1;
        totalTokens += turnTokens;
        totalInputAll += turnInput;
        totalUncachedInputAll += turnUncachedInput;
        totalOutputAll += turnOutput;
        totalCacheRead += cacheRead;
        if (turnTokens > primaryModelTokens) {
          primaryModelTokens = turnTokens;
          primaryModel = mod;
          primaryMatched = matched;
        }
        if (isFluence && turnTokens > primaryFluenceModelTokens) {
          primaryFluenceModelTokens = turnTokens;
          primaryFluenceModel = mod;
          primaryFluenceMatched = matched;
        }
        if (!isFluence && turnTokens > primaryExternalTokens) {
          primaryExternalTokens = turnTokens;
          primaryExternalProv = prov;
        }

        const priced = priceTokensAgainstCatalog(
          { uncachedInput, cacheRead, cacheWrite, output, reasoning },
          matched,
        );
        const recordedCost = Math.max(0, Number(row.cost || 0));
        if (isFluence) {
          hasFluenceRow = true;
          paidUsd += recordedCost > 0 ? recordedCost : priced.fluenceCost;
          retailUsd += priced.matched ? priced.externalCost : (recordedCost > 0 ? recordedCost : 0);
        } else {
          const extCost = recordedCost > 0 ? recordedCost : priced.externalCost;
          paidUsd += extCost;
          retailUsd += extCost;
          if (priced.matched) {
            canSaveUsd += Math.max(0, extCost - priced.fluenceCost);
          }
        }
      }

      if (countedRows > 0 && totalTokens > 0) {
        const effectiveCanSaveUsd = hasFluenceRow ? 0 : canSaveUsd;
        const savedUsd = Math.max(0, retailUsd - paidUsd);
        const discountPct = retailUsd > 0 ? Math.round((savedUsd / retailUsd) * 100) : 0;
        const canSavePct = effectiveCanSaveUsd > 0 && paidUsd > 0 ? Math.round((effectiveCanSaveUsd / paidUsd) * 100) : 0;
        const cachedPct = totalInputAll > 0 ? Math.round((totalCacheRead / totalInputAll) * 100) : 0;
        const chosenModel = hasFluenceRow && primaryFluenceModel ? primaryFluenceModel : primaryModel;
        const chosenMatched = hasFluenceRow && primaryFluenceModel ? primaryFluenceMatched : primaryMatched;
        const bareModel = chosenModel.includes("/") ? chosenModel.split("/").slice(1).join("/") : chosenModel;
        const providerId = hasFluenceRow ? "fluence" : apiIdOf(primaryExternalProv || "other");
        const providerLabel = hasFluenceRow ? "Fluence" : hoverProviderName(providerId);
        return {
          hasData: true,
          threadId,
          isFluence: hasFluenceRow,
          providerId,
          providerLabel,
          paidUsd,
          retailUsd,
          savedUsd,
          canSaveUsd: effectiveCanSaveUsd,
          discountPct,
          canSavePct,
          paidLabel: formatReceiptUsd(paidUsd),
          retailLabel: formatReceiptUsd(retailUsd),
          savedLabel: formatReceiptUsd(savedUsd),
          savedDeltaLabel: `-${formatReceiptUsd(savedUsd)}`,
          canSaveLabel: formatReceiptUsd(effectiveCanSaveUsd),
          pctLabel: `-${discountPct}%`,
          canSavePctLabel: canSavePct > 0 ? `-${canSavePct}%` : "",
          model: bareModel || "unknown",
          modelVendor: resolveModelVendor(chosenModel, chosenMatched),
          tokens: totalTokens,
          tokensLabel: formatTokens(totalTokens),
          inputTokens: totalInputAll,
          inputTokensLabel: formatTokens(totalInputAll),
          uncachedInputTokens: totalUncachedInputAll,
          uncachedInputTokensLabel: formatTokens(totalUncachedInputAll),
          outputTokens: totalOutputAll,
          outputTokensLabel: formatTokens(totalOutputAll),
          cachedTokens: totalCacheRead,
          cachedTokensLabel: formatTokens(totalCacheRead),
          cachedPct,
          cachedLabel: `${cachedPct}%`,
          rates: extractCatalogRates(chosenMatched, hasFluenceRow),
        };
      }
    }
  }

  // 3. Fallback: compute from BB's native `thread/tokenUsage/updated` event for non-OAuth metered threads.
  const providerIdLower = String(threadInfo?.providerId || "").trim().toLowerCase();
  if (OAUTH_THREAD_PROVIDERS.has(providerIdLower) && !modelFromEvents.toLowerCase().startsWith("fluence/")) {
    return empty;
  }
  if (!latestTokenUsage) return empty;

  const rawInput = Math.max(0, Number(latestTokenUsage.inputTokens || 0));
  const rawOutput = Math.max(0, Number(latestTokenUsage.outputTokens || 0));
  const rawReasoning = Math.max(0, Number(latestTokenUsage.reasoningOutputTokens || 0));
  const cacheRead = Math.max(0, Number(latestTokenUsage.cacheReadInputTokens ?? latestTokenUsage.cachedInputTokens ?? 0));
  const cacheWrite = Math.max(0, Number(latestTokenUsage.cacheWriteInputTokens || 0));
  const reportedTotal = Math.max(0, Number(latestTokenUsage.totalTokens || 0));

  // Detect whether `inputTokens` includes `cacheRead` (OpenAI style) or excludes it (Anthropic/OpenCode style).
  const includesCacheInInput =
    cacheRead > 0 &&
    rawInput >= cacheRead &&
    (reportedTotal === 0 || Math.abs(rawInput + rawOutput - reportedTotal) <= Math.max(10, rawReasoning + cacheWrite));

  const uncachedInput = includesCacheInInput ? Math.max(0, rawInput - cacheRead) : rawInput;
  const totalInputAll = uncachedInput + cacheRead + cacheWrite;
  const totalTokens = reportedTotal > 0 ? reportedTotal : totalInputAll + rawOutput + rawReasoning;
  if (totalTokens <= 0) return empty;

  const matched = matchCatalogModel(modelFromEvents, catalog);
  if (!matched && contextWindowCostUsd === null) return empty;

  const isFluenceThread =
    providerIdLower.includes("fluence") ||
    modelFromEvents.toLowerCase().startsWith("fluence/");
  if (!isFluenceThread && !KNOWN_METERED_PROVIDERS.has(providerIdLower) && contextWindowCostUsd === null) {
    return empty;
  }

  const priced = priceTokensAgainstCatalog(
    { uncachedInput, cacheRead, cacheWrite, output: rawOutput, reasoning: rawReasoning },
    matched,
  );
  let paidUsd = 0;
  let retailUsd = 0;
  let canSaveUsd = 0;
  if (isFluenceThread) {
    paidUsd = priced.matched ? priced.fluenceCost : (contextWindowCostUsd ?? 0);
    retailUsd = priced.matched ? priced.externalCost : paidUsd;
  } else {
    const extCost =
      contextWindowCostUsd !== null && contextWindowCostUsd > 0
        ? contextWindowCostUsd
        : (priced.matched ? priced.externalCost : 0);
    paidUsd = extCost;
    retailUsd = extCost;
    if (priced.matched) {
      canSaveUsd = Math.max(0, extCost - priced.fluenceCost);
    }
  }
  const savedUsd = Math.max(0, retailUsd - paidUsd);
  const discountPct = retailUsd > 0 ? Math.round((savedUsd / retailUsd) * 100) : 0;
  const canSavePct = canSaveUsd > 0 && paidUsd > 0 ? Math.round((canSaveUsd / paidUsd) * 100) : 0;
  const cachedPct = totalInputAll > 0 ? Math.round((cacheRead / totalInputAll) * 100) : 0;
  const totalOutputAll = rawOutput + rawReasoning;
  const totalUncachedInputAll = Math.max(0, totalInputAll - cacheRead);
  const displayModel = modelFromEvents
    ? (modelFromEvents.includes("/") ? modelFromEvents.split("/").slice(1).join("/") : modelFromEvents)
    : (matched?.id ? String(matched.id).split("/").slice(1).join("/") : "unknown");
  const rawProv = providerIdLower.replace(/^acp-/, "");
  const providerId = isFluenceThread ? "fluence" : (rawProv ? apiIdOf(rawProv) : "other");
  const providerLabel = isFluenceThread ? "Fluence" : hoverProviderName(providerId);
  const effectiveCanSaveUsd = isFluenceThread ? 0 : canSaveUsd;
  const effectiveCanSavePct = isFluenceThread ? 0 : canSavePct;

  return {
    hasData: true,
    threadId,
    isFluence: isFluenceThread,
    providerId,
    providerLabel,
    paidUsd,
    retailUsd,
    savedUsd,
    canSaveUsd: effectiveCanSaveUsd,
    discountPct,
    canSavePct: effectiveCanSavePct,
    paidLabel: formatReceiptUsd(paidUsd),
    retailLabel: formatReceiptUsd(retailUsd),
    savedLabel: formatReceiptUsd(savedUsd),
    savedDeltaLabel: `-${formatReceiptUsd(savedUsd)}`,
    canSaveLabel: formatReceiptUsd(effectiveCanSaveUsd),
    pctLabel: `-${discountPct}%`,
    canSavePctLabel: effectiveCanSavePct > 0 ? `-${effectiveCanSavePct}%` : "",
    model: displayModel,
    modelVendor: resolveModelVendor(modelFromEvents || matched?.id || displayModel, matched),
    tokens: totalTokens,
    tokensLabel: formatTokens(totalTokens),
    inputTokens: totalInputAll,
    inputTokensLabel: formatTokens(totalInputAll),
    uncachedInputTokens: totalUncachedInputAll,
    uncachedInputTokensLabel: formatTokens(totalUncachedInputAll),
    outputTokens: totalOutputAll,
    outputTokensLabel: formatTokens(totalOutputAll),
    cachedTokens: cacheRead,
    cachedTokensLabel: formatTokens(cacheRead),
    cachedPct,
    cachedLabel: `${cachedPct}%`,
    rates: extractCatalogRates(matched, isFluenceThread),
  };
}
