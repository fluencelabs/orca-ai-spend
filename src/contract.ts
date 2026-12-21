import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

export const periodKeySchema = z.enum(["all", "30d", "7d", "today"]);

export const fluenceModelRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  paidUsd: z.number(),
  paidLabel: z.string(),
  savedUsd: z.number(),
  savedLabel: z.string(),
});

export const externalUsageRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  via: z.string(),
  paidUsd: z.number(),
  paidLabel: z.string(),
  wouldSaveUsd: z.number(),
  wouldSaveLabel: z.string(),
});

export const meteredApiRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  tokens: z.number(),
  tokensLabel: z.string(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  cachedTokens: z.number(),
  inOutLabel: z.string(),
  paidUsd: z.number(),
  paidLabel: z.string(),
  deltaUsd: z.number(),
  deltaLabel: z.string(),
  isSaved: z.boolean(),
});

export const subscriptionRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  tokens: z.number(),
  tokensLabel: z.string(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  cachedTokens: z.number(),
  inOutLabel: z.string(),
  planLabel: z.string(),
});

export const periodReportSchema = z.object({
  key: periodKeySchema,
  // Unified neutral usage & spend fields
  totalTokens: z.number(),
  totalTokensLabel: z.string(),
  inputTokens: z.number(),
  inputTokensLabel: z.string(),
  outputTokens: z.number(),
  outputTokensLabel: z.string(),
  cachePct: z.number(),
  cachePctLabel: z.string(),
  apiSpendUsd: z.number(),
  apiSpendLabel: z.string(),
  apiTokens: z.number(),
  apiTokensLabel: z.string(),
  apiIcons: z.array(z.string()),
  subscriptionTokens: z.number(),
  subscriptionTokensLabel: z.string(),
  subscriptionCount: z.number(),
  subscriptionCountLabel: z.string(),
  subscriptionIcons: z.array(z.string()),
  canSaveUsd: z.number(),
  canSaveLabel: z.string(),
  canSavePctLabel: z.string(),
  savedOnFluenceUsd: z.number(),
  savedOnFluenceLabel: z.string(),
  meteredApiRows: z.array(meteredApiRowSchema),
  subscriptionRows: z.array(subscriptionRowSchema),
  // Existing Fluence + external detail fields
  paidUsd: z.number(),
  paidLabel: z.string(),
  retailUsd: z.number(),
  retailLabel: z.string(),
  savedUsd: z.number(),
  savedLabel: z.string(),
  discountPct: z.number(),
  pctLabel: z.string(),
  fluenceTokens: z.number(),
  fluenceTokensLabel: z.string(),
  cachedTokens: z.number(),
  fluenceModels: z.array(fluenceModelRowSchema),
  hasExternalAnyPeriod: z.boolean(),
  externalSectionTitle: z.string(),
  externalEmptyMessage: z.string(),
  externalTokens: z.number(),
  externalTokensLabel: z.string(),
  externalPaidUsd: z.number(),
  externalPaidLabel: z.string(),
  projectedFluenceUsd: z.number(),
  projectedFluenceLabel: z.string(),
  wouldSaveUsd: z.number(),
  wouldSaveLabel: z.string(),
  projectedDiscountPct: z.number(),
  projectedPctLabel: z.string(),
  externalRows: z.array(externalUsageRowSchema),
  defaultDayIdx: z.number(),
});

export const activityGridDaySchema = z.object({
  index: z.number(),
  date: z.string(),
  label: z.string(),
  fluenceUsd: z.number(),
  externalUsd: z.number(),
  totalUsd: z.number(),
  totalTokens: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  activeTools: z.array(z.string()),
  dominantFamily: z.string().nullable(),
  level: z.union([
    z.literal(0),
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
  ]),
  hoverText: z.string(),
});

export const planSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  statusLabel: z.string(),
  tone: z.enum(["warn", "ok", "muted"]),
  usedPercent: z.number().nullable(),
  resetsLabel: z.string().nullable(),
});

export const spendReportSchema = z.object({
  mode: z.enum(["connected", "zero-key"]),
  generatedAt: z.string(),
  timeZone: z.string(),
  signupUrl: z.string(),
  initCommand: z.string(),
  periods: z.object({
    all: periodReportSchema,
    "30d": periodReportSchema,
    "7d": periodReportSchema,
    today: periodReportSchema,
  }),
  activityGrid: z.array(activityGridDaySchema),
  plan: planSummarySchema.nullable(),
  balanceUsd: z.number().nullable(),
  balanceLabel: z.string().nullable(),
  accountUnavailable: z.boolean().optional(),
  keyRefused: z.boolean().optional(),
});

export const threadReceiptRatesSchema = z.object({
  inputUsdPerM: z.number(),
  outputUsdPerM: z.number(),
  cacheReadUsdPerM: z.number(),
  inputLabel: z.string(),
  outputLabel: z.string(),
  cacheReadLabel: z.string(),
});

export const threadReceiptSchema = z.object({
  hasData: z.boolean(),
  threadId: z.string(),
  isFluence: z.boolean(),
  providerId: z.string(),
  providerLabel: z.string(),
  paidUsd: z.number(),
  retailUsd: z.number(),
  savedUsd: z.number(),
  canSaveUsd: z.number(),
  discountPct: z.number(),
  canSavePct: z.number(),
  paidLabel: z.string(),
  retailLabel: z.string(),
  savedLabel: z.string(),
  savedDeltaLabel: z.string(),
  canSaveLabel: z.string(),
  pctLabel: z.string(),
  canSavePctLabel: z.string(),
  model: z.string(),
  modelVendor: z.string(),
  tokens: z.number(),
  tokensLabel: z.string(),
  inputTokens: z.number(),
  inputTokensLabel: z.string(),
  uncachedInputTokens: z.number(),
  uncachedInputTokensLabel: z.string(),
  outputTokens: z.number(),
  outputTokensLabel: z.string(),
  cachedTokens: z.number(),
  cachedTokensLabel: z.string(),
  cachedPct: z.number(),
  cachedLabel: z.string(),
  rates: threadReceiptRatesSchema.nullable(),
});

export const widgetPlacementsSchema = z.object({
  threadHeader: z.boolean(),
  threadInfo: z.boolean(),
  homepage: z.boolean(),
});

export const DEFAULT_WIDGET_PLACEMENTS = {
  threadHeader: true,
  threadInfo: false,
  homepage: true,
} as const;

/** The member's place among the AI builders, the place they would take, or nothing while the ranking is closed. */
export const rankingSchema = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("joined"),
    listed: z.boolean(),
    review: z.boolean(),
    rank: z.number().nullable(),
    rank_7: z.number().nullable(),
    rank_30: z.number().nullable(),
    people: z.number(),
    tokens: z.number(),
    url: z.string().nullable(),
  }),
  z.object({ state: z.literal("offer"), rank: z.number(), people: z.number() }),
  z.object({ state: z.literal("closed") }),
]);

export const rpcContract = defineRpcContract({
  getSpendReport: {
    input: z.null(),
    output: spendReportSchema,
    tags: () => ["spend-report"],
  },
  createShareLink: {
    input: z.object({ payload: z.string().max(1703) }).strict(),
    output: z.object({ url: z.url(), text: z.string() }),
  },
  getRanking: {
    input: z.null(),
    output: rankingSchema,
    tags: () => ["ranking"],
  },
  /** Starts joining from this machine and answers the page to finish on. */
  joinRanking: {
    input: z.null(),
    output: z.object({ url: z.url() }),
  },
  getThreadReceipt: {
    input: z.object({ threadId: z.string().min(1) }).strict(),
    output: threadReceiptSchema,
    tags: ({ threadId }) => [`thread-receipt:${threadId}`],
  },
  getWidgetPlacements: {
    input: z.null(),
    output: widgetPlacementsSchema,
    tags: () => ["widget-placements"],
  },
  setWidgetPlacements: {
    input: widgetPlacementsSchema.partial().strict(),
    output: widgetPlacementsSchema,
  },
});

export type SpendReportDto = z.infer<typeof spendReportSchema>;
export type PeriodReportDto = z.infer<typeof periodReportSchema>;
export type PeriodKeyDto = z.infer<typeof periodKeySchema>;
export type ThreadReceiptDto = z.infer<typeof threadReceiptSchema>;
export type ThreadReceiptRatesDto = z.infer<typeof threadReceiptRatesSchema>;
export type WidgetPlacementsDto = z.infer<typeof widgetPlacementsSchema>;
export type MeteredApiRowDto = z.infer<typeof meteredApiRowSchema>;
export type SubscriptionRowDto = z.infer<typeof subscriptionRowSchema>;
export type RankingDto = z.infer<typeof rankingSchema>;
export type ActivityGridDayDto = z.infer<typeof activityGridDaySchema>;
