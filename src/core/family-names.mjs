/* Model families, their codes, and how busy a day was. No Node imports: browsers load this file. */

export const FAMILIES = {
  a: "Anthropic",
  b: "DeepSeek",
  c: "GLM",
  d: "GPT",
  e: "Gemini",
  f: "Gemma",
  g: "Grok",
  h: "Kimi",
  i: "Llama",
  j: "MiMo",
  k: "MiniMax",
  l: "Mistral",
  m: "Other",
  n: "Qwen",
};

/** @param {string | null} family */
export const familyCode = (family) => Object.keys(FAMILIES).find((letter) => FAMILIES[letter] === family) ?? "m";

/** @param {string | null | undefined} modelSlug */
export function classifyModelFamily(modelSlug) {
  const slug = String(modelSlug ?? "").trim().toLowerCase()
    .replace(/^(?:(?:fluence(?:-anthropic)?|codex|opencode|claude-code|justprosh|openrouter)\/)+/, "");
  if (/claude|anthropic|^(opus|sonnet|haiku)\b/.test(slug)) return "Anthropic";
  if (/gpt|codex|(?:^|[/_-])o[134](?:$|[-_])/.test(slug)) return "GPT";
  if (slug.includes("gemini")) return "Gemini";
  if (slug.includes("deepseek")) return "DeepSeek";
  if (/glm|zhipu|z-ai\//.test(slug)) return "GLM";
  if (/kimi|moonshot/.test(slug)) return "Kimi";
  if (/qwen|qwq/.test(slug)) return "Qwen";
  if (slug.includes("grok")) return "Grok";
  if (slug.includes("minimax")) return "MiniMax";
  if (/mistral|codestral|devstral/.test(slug)) return "Mistral";
  if (slug.includes("llama")) return "Llama";
  if (slug.includes("gemma")) return "Gemma";
  if (slug.includes("mimo")) return "MiMo";
  return "Other";
}

/**
 * Compute activity intensity from the combined daily token count.
 * @param {number} totalTokens
 * @returns {0 | 1 | 2 | 3 | 4 | 5}
 */
export function computeTokenHeatLevel(totalTokens) {
  if (!Number.isFinite(totalTokens) || totalTokens <= 0) return 0;
  if (totalTokens < 2e6) return 1;
  if (totalTokens < 25e6) return 2;
  if (totalTokens < 120e6) return 3;
  if (totalTokens < 500e6) return 4;
  return 5;
}
