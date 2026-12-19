/*
  The short codes a shared card and the ranking use for tools, metered APIs and plans; model families are in
  family-names.mjs. Anything outside these tables leaves the machine as "Other", so a private gateway or tool is never
  named. No Node imports: the widget loads this file. The site's browser code must not, as it would carry the names of
  API providers (scripts/build/check-supplier-bundles.mjs).
*/

/** Coding tools by code. `xx` stands for any tool outside the table. */
export const TOOLS = {
  cx: ["codex", "Codex"],
  cl: ["claude", "Claude Code"],
  ag: ["antigravity", "Antigravity"],
  gm: ["gemini", "Gemini CLI"],
  gk: ["grok", "Grok"],
  oc: ["opencode", "OpenCode"],
  cp: ["copilot", "Copilot"],
  cn: ["cline", "Cline"],
  rc: ["roo-code", "Roo Code"],
  pi: ["pi", "Pi"],
  xx: ["other", "Other"],
};

/** Metered APIs by code. `xx` stands for any API outside the table. */
export const APIS = {
  fc: ["fluence", "Fluence"],
  jp: ["justprosh", "JustProsh"],
  or: ["openrouter", "OpenRouter"],
  ds: ["deepseek", "DeepSeek API"],
  an: ["anthropic-api", "Anthropic API"],
  oa: ["openai-native", "OpenAI API"],
  tg: ["together", "Together"],
  fw: ["fireworks", "Fireworks"],
  gq: ["groq", "Groq"],
  ms: ["mistral", "Mistral"],
  xa: ["xai", "xAI"],
  pp: ["perplexity", "Perplexity"],
  cb: ["cerebras", "Cerebras"],
  sn: ["sambanova", "SambaNova"],
  di: ["deepinfra", "DeepInfra"],
  nv: ["novita", "Novita"],
  sf: ["siliconflow", "SiliconFlow"],
  nb: ["nebius", "Nebius"],
  hb: ["hyperbolic", "Hyperbolic"],
  ps: ["parasail", "Parasail"],
  bt: ["baseten", "Baseten"],
  rp: ["replicate", "Replicate"],
  mn: ["moonshot", "Moonshot"],
  zh: ["zhipu", "Zhipu"],
  zi: ["zai", "Z.ai"],
  dc: ["dashscope", "DashScope"],
  al: ["alibaba", "Alibaba"],
  vl: ["volcengine", "Volcengine"],
  mm: ["minimax", "MiniMax"],
  xx: ["other", "Other API"],
};

const API_ALIASES = {
  "fluence-anthropic": "fluence",
  anthropic: "anthropic-api",
  togetherai: "together",
  "fireworks-ai": "fireworks",
};

export const PLANS = ["Plan", "Free", "Plus", "Pro", "Max", "Team", "Enterprise", "Ultra", "—"];

/** @param {Record<string, readonly [string, string]>} table @param {string} id */
function codeOf(table, id) {
  return Object.keys(table).find((code) => table[code][0] === id) ?? "xx";
}

/** @param {string} id */
export const toolCode = (id) => codeOf(TOOLS, id);
/** @param {string} id */
export const apiCode = (id) => codeOf(APIS, API_ALIASES[id] ?? id);

export { classifyModelFamily, computeTokenHeatLevel, FAMILIES, familyCode } from "./family-names.mjs";
