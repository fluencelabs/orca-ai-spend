import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  definePluginApp,
  experimental_copyToClipboard,
  experimental_InfoSection as InfoSection,
  experimental_THREAD_INFO_SECTION_GROUPS,
  UrlLink,
  useBbNavigate,
  useRealtime,
  useRealtimeConnectionState,
  useRpc,
  type ExperimentalThreadInfoProps,
} from "@get-bb/plugin-sdk/app";
import type {
  PeriodKeyDto,
  RankingDto,
  rpcContract,
  SpendReportDto,
  ThreadReceiptDto,
  WidgetPlacementsDto,
} from "./contract.js";
import { isCurrentCalendar } from "./calendar.js";
import { DailyActivity, SpendOverview, SpendTables, TokenBreakdown } from "./card";
import { FluenceMark, ToolLogoSvg } from "./logos";
import { postHref } from "./post-links";
import { DEFAULT_THEME, encodeShare, PERIOD_LABELS, SHARE_TARGETS, shareHref, type CardTheme, type ShareTarget } from "./share";
import { readCardTheme } from "./theme";
import "./app.css";

type ViewDensity = "folded" | "middle" | "full";

const PERIOD_TABS: readonly PeriodKeyDto[] = ["all", "30d", "7d", "today"];

const REPORT_STORAGE_KEY = "ai-spend:report:v7";
const DENSITY_STORAGE_KEY = "ai-spend:density:v1";
const WIDGETS_STORAGE_KEY = "ai-spend:widgets:v1";
const INFO_OPEN_STORAGE_KEY = "ai-spend:info-open:v1";
const INITIAL_WIDGET_PLACEMENTS: WidgetPlacementsDto = {
  threadHeader: true,
  threadInfo: false,
  homepage: true,
};

let memoryCachedReport: SpendReportDto | null = null;
let memoryWidgetPlacements: WidgetPlacementsDto | null = null;
const widgetPlacementListeners = new Set<(next: WidgetPlacementsDto) => void>();

function isValidWidgetPlacements(value: unknown): value is WidgetPlacementsDto {
  if (!value || typeof value !== "object") return false;
  const obj = value as Partial<WidgetPlacementsDto>;
  return (
    typeof obj.threadHeader === "boolean" &&
    typeof obj.threadInfo === "boolean" &&
    typeof obj.homepage === "boolean"
  );
}

function readCachedWidgetPlacements(): WidgetPlacementsDto {
  if (memoryWidgetPlacements) return memoryWidgetPlacements;
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(WIDGETS_STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (isValidWidgetPlacements(parsed)) {
          memoryWidgetPlacements = parsed;
          return parsed;
        }
      }
    } catch {
      // Ignore storage unavailability.
    }
  }
  return { ...INITIAL_WIDGET_PLACEMENTS };
}

function broadcastWidgetPlacements(next: WidgetPlacementsDto): void {
  memoryWidgetPlacements = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(WIDGETS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota or storage unavailability.
    }
  }
  for (const listener of widgetPlacementListeners) {
    listener(next);
  }
}

function readInitialInfoOpen(defaultOpen: boolean): boolean {
  if (typeof window === "undefined") return defaultOpen;
  try {
    const raw = window.localStorage.getItem(INFO_OPEN_STORAGE_KEY);
    if (raw === "true") return true;
    if (raw === "false") return false;
  } catch {
    // Ignore storage errors.
  }
  return defaultOpen;
}

function isValidCachedReport(value: unknown): value is SpendReportDto {
  if (!value || typeof value !== "object") return false;
  const obj = value as Partial<SpendReportDto>;
  const p30 = obj.periods?.["30d"];
  return Boolean(
    typeof obj.generatedAt === "string" &&
      Array.isArray(obj.activityGrid) &&
      obj.activityGrid.length === 364 &&
      p30 &&
      typeof p30.totalTokensLabel === "string" &&
      Array.isArray(p30.meteredApiRows) &&
      Array.isArray(p30.subscriptionRows),
  );
}

function readCachedReport(): SpendReportDto | null {
  if (memoryCachedReport && isCurrentCalendar(memoryCachedReport)) return memoryCachedReport;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(REPORT_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isValidCachedReport(parsed) && isCurrentCalendar(parsed)) {
      memoryCachedReport = parsed;
      return parsed;
    }
  } catch {
    // Ignore storage unavailability or stale schema.
  }
  return null;
}

function writeCachedReport(report: SpendReportDto): void {
  memoryCachedReport = report;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(REPORT_STORAGE_KEY, JSON.stringify(report));
  } catch {
    // Ignore quota or storage unavailability.
  }
}

function readInitialDensity(defaultDensity: ViewDensity, persist: boolean): ViewDensity {
  if (!persist || typeof window === "undefined") return defaultDensity;
  try {
    const stored = window.localStorage.getItem(DENSITY_STORAGE_KEY);
    if (stored === "folded" || stored === "middle" || stored === "full") {
      return stored;
    }
  } catch {
    // Ignore storage errors.
  }
  return defaultDensity;
}

function InfoIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  );
}

function CopyIcon({ size = 11 }: { size?: number }) {
  return (
    <svg
      className="fl-copy-ico"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

function CheckIcon({ size = 11 }: { size?: number }) {
  return (
    <svg
      className="fl-copy-ico"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--c-positive)"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function CaretIcon() {
  return (
    <svg
      className="fl-bb-caret"
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function DensityIcon({ mode }: { mode: ViewDensity }) {
  if (mode === "folded") {
    return (
      <svg
        width="12.5"
        height="12.5"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <rect x="2" y="6" width="12" height="4" rx="1.2" />
      </svg>
    );
  }
  if (mode === "middle") {
    return (
      <svg
        width="12.5"
        height="12.5"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <rect x="2" y="2.5" width="12" height="4" rx="1" />
        <rect x="2" y="9" width="12" height="4.5" rx="1" />
      </svg>
    );
  }
  return (
    <svg
      width="12.5"
      height="12.5"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="12" height="3.2" rx="0.9" />
      <rect x="2" y="7" width="5.2" height="7" rx="0.9" />
      <rect x="8.8" y="7" width="5.2" height="7" rx="0.9" />
    </svg>
  );
}

function ViewDensityToggle({
  density,
  onChange,
}: {
  density: ViewDensity;
  onChange: (next: ViewDensity) => void;
}) {
  const options: readonly { key: ViewDensity; title: string }[] = [
    { key: "folded", title: "Folded view" },
    { key: "middle", title: "Medium view" },
    { key: "full", title: "Full view" },
  ];
  return (
    <div className="fl-view-toggle" role="group" aria-label="View density">
      {options.map((item) => (
        <button
          key={item.key}
          type="button"
          className="fl-vt-btn"
          title={item.title}
          aria-label={item.title}
          aria-pressed={density === item.key}
          onClick={(event) => {
            event.stopPropagation();
            onChange(item.key);
          }}
        >
          <DensityIcon mode={item.key} />
        </button>
      ))}
    </div>
  );
}

function useSpendReportData() {
  const rpc = useRpc<typeof rpcContract>();
  const connectionState = useRealtimeConnectionState();
  const [report, setReport] = useState<SpendReportDto | null>(() => readCachedReport());
  const [error, setError] = useState<string | null>(null);
  const hasConnectedRef = useRef(false);

  const load = useCallback(() => {
    let active = true;
    rpc
      .call("getSpendReport", null)
      .then((next) => {
        if (!active) return;
        writeCachedReport(next);
        setReport(next);
        setError(null);
      })
      .catch(() => {
        if (active) setError("Could not read usage");
      });
    return () => {
      active = false;
    };
  }, [rpc]);

  useEffect(() => load(), [load]);

  useEffect(() => {
    const refreshCalendar = () => {
      if (document.visibilityState === "visible" && (!report || !isCurrentCalendar(report))) load();
    };
    const timer = window.setInterval(refreshCalendar, 60_000);
    document.addEventListener("visibilitychange", refreshCalendar);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshCalendar);
    };
  }, [load, report]);

  useRealtime("spend-updated", () => {
    load();
  });

  useEffect(() => {
    if (connectionState === "connected") {
      if (hasConnectedRef.current) {
        load();
      } else {
        hasConnectedRef.current = true;
      }
    }
  }, [connectionState, load]);

  return { report, error };
}

function useWidgetPlacements() {
  const rpc = useRpc<typeof rpcContract>();
  const [placements, setPlacements] = useState<WidgetPlacementsDto>(() =>
    readCachedWidgetPlacements(),
  );

  useEffect(() => {
    const onLocalUpdate = (next: WidgetPlacementsDto) => {
      setPlacements(next);
    };
    widgetPlacementListeners.add(onLocalUpdate);
    return () => {
      widgetPlacementListeners.delete(onLocalUpdate);
    };
  }, []);

  const load = useCallback(() => {
    let active = true;
    rpc
      .call("getWidgetPlacements", null)
      .then((next) => {
        if (!active || !isValidWidgetPlacements(next)) return;
        broadcastWidgetPlacements(next);
      })
      .catch(() => {
        // Keep local/default placements when server lacks or fails RPC.
      });
    return () => {
      active = false;
    };
  }, [rpc]);

  useEffect(() => load(), [load]);

  useRealtime("widgets-updated", (payload) => {
    if (isValidWidgetPlacements(payload)) {
      broadcastWidgetPlacements(payload);
    } else {
      load();
    }
  });

  const updatePlacements = useCallback(
    (patch: Partial<WidgetPlacementsDto>) => {
      const current = readCachedWidgetPlacements();
      const optimistic: WidgetPlacementsDto = {
        threadHeader: patch.threadHeader ?? current.threadHeader,
        threadInfo: patch.threadInfo ?? current.threadInfo,
        homepage: patch.homepage ?? current.homepage,
      };
      broadcastWidgetPlacements(optimistic);
      rpc
        .call("setWidgetPlacements", patch)
        .then((saved) => {
          if (isValidWidgetPlacements(saved)) {
            broadcastWidgetPlacements(saved);
          }
        })
        .catch(() => {
          // Local placement already updated in storage.
        });
    },
    [rpc],
  );

  return { placements, updatePlacements };
}

function useThreadReceiptData(threadId: string, enabled = true) {
  const rpc = useRpc<typeof rpcContract>();
  const connectionState = useRealtimeConnectionState();
  const [receipt, setReceipt] = useState<ThreadReceiptDto | null>(null);
  const hasConnectedRef = useRef(false);

  const load = useCallback(() => {
    if (!enabled || !threadId) return () => {};
    let active = true;
    rpc
      .call("getThreadReceipt", { threadId })
      .then((next) => {
        if (!active) return;
        setReceipt(next);
      })
      .catch(() => {
        // Keep last valid snapshot on transient fetch error.
      });
    return () => {
      active = false;
    };
  }, [enabled, rpc, threadId]);

  useEffect(() => load(), [load]);

  useRealtime("thread-spend-updated", (payload) => {
    const updatedThreadId =
      typeof payload === "object" &&
      payload !== null &&
      "threadId" in payload &&
      typeof (payload as { threadId?: unknown }).threadId === "string"
        ? (payload as { threadId: string }).threadId
        : null;
    if (!updatedThreadId || updatedThreadId === threadId) {
      load();
    }
  });

  useRealtime("spend-updated", () => {
    load();
  });

  useEffect(() => {
    if (connectionState === "connected") {
      if (hasConnectedRef.current) {
        load();
      } else {
        hasConnectedRef.current = true;
      }
    }
  }, [connectionState, load]);

  return receipt;
}

/** The member's place, read again whenever the server has a newer one. */
function useRanking(): RankingDto {
  const rpc = useRpc<typeof rpcContract>();
  const [ranking, setRanking] = useState<RankingDto>({ state: "closed" });
  const load = useCallback(() => {
    rpc.call("getRanking", null).then(setRanking, () => {
      // Keep the last place on a transient failure.
    });
  }, [rpc]);
  useEffect(() => load(), [load]);
  useRealtime("ranking-updated", load);
  return ranking;
}

/** The place, a link to the member's page; before joining, the place these tokens would take, which starts joining. */
function RankLine({ ranking }: { ranking: Exclude<RankingDto, { state: "closed" }> }) {
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  if (ranking.state === "joined") {
    if (ranking.review || ranking.rank === null) return <span>Rank in review</span>;
    const place = <>You’re <strong>#{ranking.rank.toLocaleString("en-US")}</strong></>;
    return ranking.url ? <UrlLink href={ranking.url} target="_blank" rel="noopener noreferrer">{place}</UrlLink> : <span>{place}</span>;
  }
  return (
    <button type="button" className="fl-join" title="Join the ranking" disabled={state === "busy"} onClick={() => {
      setState("busy");
      rpc.call("joinRanking", null).then(({ url }) => { navigate.openUrl(url); setState("idle"); }, () => setState("failed"));
    }}>{state === "failed" ? "Try again" : <>You’d be <strong>#{ranking.rank.toLocaleString("en-US")}</strong></>}</button>
  );
}

const SHARE_ICONS: Record<ShareTarget, string> = {
  x: "M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z",
  facebook: "M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z",
  threads: "M18.263 11.097c-.03-3.486-1.92-5.586-5.111-5.586-2.13 0-3.922.963-4.863 2.499l2.062 1.438c.535-.843 1.272-1.543 2.628-1.543 1.528 0 2.318.85 2.544 2.431a15 15 0 0 0-2.236-.173c-4.125 0-6.068 1.867-6.068 4.336s1.943 3.99 4.804 3.99c3.139 0 5.013-2.115 5.781-4.735.798.361 1.348 1.204 1.348 2.47 0 3.387-3.907 5.232-7.22 5.232-4.885 0-8.077-3.207-8.077-8.424 0-6.392 4.223-10.487 9.9-10.487 3.808 0 5.69 1.671 6.97 3.914l2.108-1.475C21.44 2.078 18.331 0 13.663 0 6.227 0 1.168 5.277 1.168 12.934c0 7 4.953 11.066 10.856 11.066 4.878 0 9.809-2.846 9.809-7.716 0-2.545-1.46-4.231-3.569-5.187m-6.33 4.855c-1.077 0-2.026-.512-2.026-1.453 0-1.483 1.822-1.934 3.606-1.934.678 0 1.34.045 1.927.173-.422 1.927-1.671 3.215-3.508 3.214Z",
};

const SHARE_LABELS: Record<ShareTarget, string> = {
  x: "Share on X",
  facebook: "Share on Facebook",
  threads: "Share on Threads",
};

/**
 * Shares the open period in the widget's own colours. Fluence saves the card when the reader picks a target; from a linked
 * machine the plugin saves it first, so the card carries its owner's name and place.
 */
function ShareRow({ report, periodKey, dayIdx, linked }: { report: SpendReportDto; periodKey: PeriodKeyDto; dayIdx: number; linked: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const rowRef = useRef<HTMLSpanElement | null>(null);
  const [theme, setTheme] = useState<CardTheme>(DEFAULT_THEME);
  const navigate = useBbNavigate();
  const [copy, setCopy] = useState<"idle" | "busy" | "copied" | "failed">("idle");
  const payload = useMemo(() => encodeShare(report, periodKey, theme, dayIdx), [report, periodKey, theme, dayIdx]);
  const origin = new URL(report.signupUrl).origin;

  // The theme can change at any time, so it is read again whenever someone reaches for Share.
  const readTheme = useCallback(() => {
    const card = rowRef.current?.closest(".fl-w-card");
    if (!card) return DEFAULT_THEME;
    const next = readCardTheme(card);
    setTheme((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    return next;
  }, []);
  useEffect(() => {
    readTheme();
  }, [readTheme]);
  useEffect(() => {
    if (copy !== "copied" && copy !== "failed") return;
    const timer = setTimeout(() => setCopy("idle"), copy === "copied" ? 1300 : 4000);
    return () => clearTimeout(timer);
  }, [copy]);

  const copyLink = async () => {
    setCopy("busy");
    try {
      const { url } = await rpc.call("createShareLink", { payload: encodeShare(report, periodKey, readTheme(), dayIdx) });
      setCopy((await experimental_copyToClipboard({ text: url })) ? "copied" : "failed");
    } catch {
      setCopy("failed");
    }
  };
  const copyLabel = copy === "copied" ? "Copied" : copy === "failed" ? "Could not create the link" : "Copy link";

  return (
    <span ref={rowRef} className="fl-share" role="group" aria-label="Share" onPointerEnter={readTheme} onFocus={readTheme}>
      <span className="fl-share-label">Share</span>
      {SHARE_TARGETS.map((target) => (
        <UrlLink
          key={target}
          className="fl-share-btn"
          href={shareHref(origin, payload, target)}
          target="_blank"
          rel="noopener noreferrer"
          title={SHARE_LABELS[target]}
          aria-label={SHARE_LABELS[target]}
          onClick={linked ? (event) => {
            event.preventDefault();
            rpc.call("createShareLink", { payload }).then(({ url, text }) => navigate.openUrl(postHref(target, url, text)), () => setCopy("failed"));
          } : undefined}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d={SHARE_ICONS[target]} />
          </svg>
        </UrlLink>
      ))}
      <button
        type="button"
        className="fl-share-btn"
        data-failed={copy === "failed" ? "true" : undefined}
        title={copyLabel}
        aria-label={copyLabel}
        disabled={copy === "busy"}
        onClick={() => void copyLink()}
      >
        {copy === "copied" ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
      </button>
    </span>
  );
}

function AgentUsageSpendWidget({
  defaultDensity = "folded",
  persistDensity = false,
}: {
  defaultDensity?: ViewDensity;
  persistDensity?: boolean;
}) {
  const { report, error } = useSpendReportData();
  const ranking = useRanking();
  const [density, setDensityState] = useState<ViewDensity>(() =>
    readInitialDensity(defaultDensity, persistDensity),
  );
  const [periodKey, setPeriodKey] = useState<PeriodKeyDto>("30d");
  const [selectedDayIdx, setSelectedDayIdx] = useState<number | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [infoPinned, setInfoPinned] = useState(false);
  const [copied, setCopied] = useState(false);
  const infoWrapRef = useRef<HTMLSpanElement | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const infoId = useId();

  const setDensity = useCallback(
    (next: ViewDensity) => {
      setDensityState(next);
      if (persistDensity && typeof window !== "undefined") {
        try {
          window.localStorage.setItem(DENSITY_STORAGE_KEY, next);
        } catch {
          // Ignore storage unavailability.
        }
      }
    },
    [persistDensity],
  );

  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      if (infoWrapRef.current && !infoWrapRef.current.contains(event.target as Node)) {
        setInfoPinned(false);
        setInfoOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setInfoPinned(false);
        setInfoOpen(false);
      }
    };
    document.addEventListener("click", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handlePeriodChange = (nextKey: PeriodKeyDto) => {
    setPeriodKey(nextKey);
    setSelectedDayIdx(null);
  };

  const handleCopyInit = async () => {
    if (!report) return;
    await experimental_copyToClipboard({ text: report.initCommand });
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1300);
  };

  if (!report || density === "folded") {
    const summary = report?.periods[periodKey];
    const canSave = summary && summary.canSaveUsd > 0;
    const savings = canSave ? summary.canSaveLabel : summary?.savedUsd ? summary.savedLabel : null;
    const place = ranking.state === "joined" && ranking.rank !== null && !ranking.review ? `You’re #${ranking.rank.toLocaleString("en-US")}` : null;
    return (
      <div className="fl-spend-root">
        <div className="fl-w-card is-folded">
          <div className="fl-folded-row">
            {summary ? (
              <button
                type="button"
                className="fl-folded-main"
                onClick={() => setDensity("middle")}
                aria-label="Expand AI Spend"
              >
                <span className="fl-folded-totals">
                  <span>
                    <strong>{summary.totalTokensLabel}</strong> tokens
                  </span>
                  <span>
                    <strong>{summary.apiSpendLabel}</strong> API<span className="fl-spend-label"> spend</span>
                  </span>
                </span>
                <span className="fl-folded-detail">
                  <TokenBreakdown period={summary} />
                  {savings || place ? (
                    <span className="fl-folded-saving" data-saved={!canSave}>
                      <FluenceMark size={15} />
                      {savings ? <span>{canSave ? "Can save" : "Saved"} {savings}</span> : null}
                      {place ? <span className="fl-folded-rank">{place}</span> : null}
                    </span>
                  ) : null}
                </span>
              </button>
            ) : (
              <span className="fl-loading-inline" role="status">{error ?? "Syncing usage…"}</span>
            )}
            <div className="fl-folded-right">
              <span className="fl-folded-period">{PERIOD_LABELS[periodKey]}</span>
              <ViewDensityToggle density={density} onChange={setDensity} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const period = report.periods[periodKey];
  const grid = report.activityGrid;
  const activeDayIdx = selectedDayIdx ?? period.defaultDayIdx;
  const showCanSave = period.canSaveUsd > 0;

  return (
    <div className="fl-spend-root">
      <div className={`fl-w-card is-${density}`}>
        <div className="fl-w-head">
          <div className="fl-p-tabs" role="tablist" aria-label="Time period">
            {PERIOD_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                className="fl-p-tab"
                aria-selected={periodKey === tab}
                onClick={() => handlePeriodChange(tab)}
              >
                {PERIOD_LABELS[tab]}
              </button>
            ))}
          </div>
          <div className="fl-w-head-right">
            <ShareRow report={report} periodKey={periodKey} dayIdx={activeDayIdx} linked={ranking.state === "joined"} />
            <span
              ref={infoWrapRef}
              className="fl-info-wrap"
              onMouseEnter={() => setInfoOpen(true)}
              onMouseLeave={() => {
                if (!infoPinned) setInfoOpen(false);
              }}
            >
              <button
                type="button"
                className="fl-info-btn"
                aria-label="About usage tracking"
                aria-expanded={infoOpen}
                aria-describedby={infoOpen ? infoId : undefined}
                onClick={(event) => {
                  event.stopPropagation();
                  const next = !infoPinned;
                  setInfoPinned(next);
                  setInfoOpen(next);
                }}
                onFocus={() => setInfoOpen(true)}
                onBlur={() => {
                  if (!infoPinned) setInfoOpen(false);
                }}
              >
                <InfoIcon />
              </button>
              {infoOpen ? (
                <span className="fl-info-pop" id={infoId} role="tooltip">
                  Track token usage and API costs across your coding agents.
                  Compare your API spend with Fluence rates.
                </span>
              ) : null}
            </span>
            <ViewDensityToggle density={density} onChange={setDensity} />
          </div>
        </div>

        <SpendOverview
          period={period}
          rank={ranking.state === "closed" || (ranking.state === "joined" && ranking.rank === null && !ranking.review) ? undefined : <RankLine ranking={ranking} />}
          savingLink={(figure) => (
            <UrlLink href={report.signupUrl} target="_blank" rel="noopener noreferrer">
              {figure}
            </UrlLink>
          )}
        />

        <DailyActivity grid={grid} activeIdx={activeDayIdx} onSelect={setSelectedDayIdx} />

        {density === "full" ? (
          <>
            <SpendTables period={period} />

            {showCanSave && report.mode === "zero-key" ? (
              <div className="fl-save-foot">
                <span className="fl-save-foot-left">
                  <FluenceMark size={15} />
                  <span>
                    Can save <strong>{period.canSaveLabel}</strong> on metered APIs via Fluence
                  </span>
                </span>
                <span className="fl-save-foot-actions">
                  <button
                    type="button"
                    className="fl-inline-cmd fl-mono"
                    onClick={() => void handleCopyInit()}
                  >
                    <span>{copied ? "Copied" : report.initCommand}</span>
                    {copied ? <CheckIcon /> : <CopyIcon />}
                  </button>
                  <UrlLink
                    className="fl-inline-link"
                    href={report.signupUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open Fluence →
                  </UrlLink>
                </span>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

function ProviderLogo({ id, isFluence, size = 14 }: { id: string; isFluence: boolean; size?: number }) {
  const resolved = id || (isFluence ? "fluence" : "other");
  if (resolved === "fluence") {
    return <FluenceMark size={size} />;
  }
  return <ToolLogoSvg id={resolved} size={size} />;
}

/** Strictly thread-only receipt card (never shows global totals, plan, or balance). */
export function ThreadReceiptCard({
  receipt,
  collapsible = false,
  defaultOpen = false,
}: {
  receipt: ThreadReceiptDto;
  collapsible?: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState<boolean>(() =>
    collapsible ? readInitialInfoOpen(defaultOpen) : true,
  );
  const showCanSave = !receipt.isFluence && receipt.canSaveUsd > 0;
  const providerName = receipt.providerLabel || (receipt.isFluence ? "Fluence" : "External API");
  const rates = receipt.rates;

  const toggleOpen = () => {
    const next = !open;
    setOpen(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(INFO_OPEN_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors.
      }
    }
  };

  const body = (
    <>
      <div className="fl-kv-top">
        <div className="fl-kv-row">
          <span className="fl-kv-k">Provider</span>
          <span className="fl-kv-v">
            {receipt.isFluence ? (
              <FluenceMark size={14} />
            ) : (
              <ProviderLogo id={receipt.providerId} isFluence={false} size={14} />
            )}
            <span>{providerName}</span>
          </span>
        </div>
        <div className="fl-kv-row">
          <span className="fl-kv-k">Model</span>
          <span className="fl-kv-v">
            {receipt.modelVendor ? <ToolLogoSvg id={receipt.modelVendor} size={14} /> : null}
            <span>{receipt.model}</span>
          </span>
        </div>
      </div>

      <div className="fl-ledger">
        <span />
        <span className="fl-l-head">Tokens</span>
        <span className="fl-l-head">
          Cost <span className="fl-l-unit">/1M</span>
        </span>

        <span className="fl-l-k">Input</span>
        <span className="fl-l-tok fl-mono">{receipt.uncachedInputTokensLabel}</span>
        <span className="fl-l-rate fl-mono">{rates ? rates.inputLabel : "—"}</span>

        <span className="fl-l-k">Output</span>
        <span className="fl-l-tok fl-mono">{receipt.outputTokensLabel}</span>
        <span className="fl-l-rate fl-mono">{rates ? rates.outputLabel : "—"}</span>

        <span className="fl-l-k">
          Cached
          {receipt.cachedPct > 0 ? <span className="fl-l-pct"> · {receipt.cachedLabel}</span> : null}
        </span>
        <span className="fl-l-tok fl-mono">{receipt.cachedTokensLabel}</span>
        <span className="fl-l-rate fl-mono">{rates ? rates.cacheReadLabel : "—"}</span>
      </div>

      {showCanSave ? (
        <div className="fl-bb-cansave-row">
          <span className="fl-kv-k">Can save</span>
          <span className="fl-kv-v fl-bb-v-cansave fl-mono">
            <FluenceMark size={14} />
            <span>
              {receipt.canSaveLabel}
              {receipt.canSavePctLabel ? ` (${receipt.canSavePctLabel})` : ""}
            </span>
          </span>
        </div>
      ) : null}
    </>
  );

  if (collapsible) {
    return (
      <div className="fl-spend-root">
        <div className="fl-bb-pop is-collapsible">
          <button
            type="button"
            className="fl-fold-bar fl-mono"
            aria-expanded={open}
            onClick={toggleOpen}
          >
            <span className="fl-fold-bar-left">
              <ProviderLogo id={receipt.providerId} isFluence={receipt.isFluence} size={14} />
              <strong className="fl-bb-pill-paid">{receipt.paidLabel}</strong>
              <span className="fl-bb-pill-dot">·</span>
              <span className="fl-bb-pill-tok">{receipt.tokensLabel}</span>
            </span>
            <span className="fl-fold-bar-right">
              {!open && receipt.cachedPct > 0 ? <span>{receipt.cachedLabel} cache</span> : null}
              <CaretIcon />
            </span>
          </button>
          {open ? <div className="fl-fold-body">{body}</div> : null}
        </div>
      </div>
    );
  }

  return (
    <div className="fl-spend-root">
      <div className="fl-bb-pop is-floating">{body}</div>
    </div>
  );
}

interface ThreadHeaderActionProps {
  threadId: string;
  projectId: string | null;
  isCompactViewport: boolean;
}

function ThreadHeaderSpendAction({
  threadId,
  isCompactViewport,
}: ThreadHeaderActionProps) {
  const { placements } = useWidgetPlacements();
  const receipt = useThreadReceiptData(threadId, placements.threadHeader);
  const [openState, setOpenState] = useState<{
    threadId: string;
    top: number;
    right: number;
  } | null>(null);
  const pillRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  const open = placements.threadHeader && openState?.threadId === threadId;

  const measureCoords = useCallback((): { top: number; right: number } | null => {
    const el = pillRef.current;
    if (!el || typeof window === "undefined") return null;
    const rect = el.getBoundingClientRect();
    const rawRight = window.innerWidth - rect.right;
    const maxRight = Math.max(8, window.innerWidth - 272);
    return {
      top: Math.round(rect.bottom + 6),
      right: Math.round(Math.max(8, Math.min(maxRight, rawRight))),
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (pillRef.current?.contains(target) || popRef.current?.contains(target)) {
        return;
      }
      setOpenState(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenState(null);
      }
    };
    const onReposition = () => {
      const next = measureCoords();
      if (next) {
        setOpenState((prev) => (prev?.threadId === threadId ? { threadId, ...next } : prev));
      }
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open, threadId, measureCoords]);

  if (!placements.threadHeader || !receipt?.hasData) return null;

  const providerName = receipt.providerLabel || (receipt.isFluence ? "Fluence" : "External API");

  return (
    <span className="fl-spend-root fl-bb-header-slot">
      <button
        ref={pillRef}
        type="button"
        className="fl-bb-pill fl-mono"
        aria-expanded={open}
        aria-haspopup="dialog"
        title={`${providerName} · ${receipt.paidLabel} · ${receipt.tokensLabel} tok`}
        onClick={(event) => {
          event.stopPropagation();
          if (open) {
            setOpenState(null);
            return;
          }
          const measured = measureCoords() ?? { top: 44, right: 16 };
          setOpenState({ threadId, ...measured });
        }}
      >
        <ProviderLogo id={receipt.providerId} isFluence={receipt.isFluence} size={14} />
        <span className="fl-bb-pill-paid">{receipt.paidLabel}</span>
        {!isCompactViewport ? (
          <>
            <span className="fl-bb-pill-dot">·</span>
            <span className="fl-bb-pill-tok">{receipt.tokensLabel}</span>
          </>
        ) : null}
        <CaretIcon />
      </button>
      {open && openState && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={popRef}
              role="dialog"
              aria-label="Thread spend"
              className="fl-spend-root fl-bb-floating-pop"
              style={{
                position: "fixed",
                top: `${openState.top}px`,
                right: `${openState.right}px`,
                zIndex: 9999,
              }}
            >
              <ThreadReceiptCard receipt={receipt} />
            </div>,
            document.body,
          )
        : null}
    </span>
  );
}

function ThreadSpendInfoSection({ threadId }: ExperimentalThreadInfoProps) {
  const { placements } = useWidgetPlacements();
  const receipt = useThreadReceiptData(threadId, placements.threadInfo);
  if (!placements.threadInfo || !receipt?.hasData) return null;

  return (
    <InfoSection label="Thread spend">
      <ThreadReceiptCard receipt={receipt} collapsible />
    </InfoSection>
  );
}

function SpendNavPanel() {
  return (
    <div className="fl-page-scroll">
      <div className="fl-page-inner">
        <AgentUsageSpendWidget defaultDensity="full" />
      </div>
    </div>
  );
}

function SpendHomepageSection() {
  const { placements } = useWidgetPlacements();
  if (!placements.homepage) {
    return <span data-fl-hidden="true" hidden />;
  }
  return <AgentUsageSpendWidget defaultDensity="folded" persistDensity />;
}

function PlacementGraphic({ slot }: { slot: "threadHeader" | "threadInfo" | "homepage" }) {
  if (slot === "threadHeader") {
    return (
      <svg className="fl-mini-win" viewBox="0 0 46 30" fill="none" aria-hidden="true">
        <line x1="0" y1="9" x2="46" y2="9" stroke="var(--c-line-strong)" strokeWidth="1" />
        <line x1="33" y1="9" x2="33" y2="30" stroke="var(--c-line)" strokeWidth="1" />
        <rect x="20" y="2.5" width="12" height="4.5" rx="1.5" fill="var(--c-accent)" />
        <rect x="14" y="11.5" width="17" height="13" rx="2" fill="var(--c-surface)" stroke="var(--c-accent)" strokeWidth="1.2" />
      </svg>
    );
  }
  if (slot === "threadInfo") {
    return (
      <svg className="fl-mini-win" viewBox="0 0 46 30" fill="none" aria-hidden="true">
        <line x1="0" y1="7" x2="46" y2="7" stroke="var(--c-line)" strokeWidth="1" />
        <line x1="29" y1="7" x2="29" y2="30" stroke="var(--c-line-strong)" strokeWidth="1" />
        <rect x="31.5" y="16" width="12" height="11" rx="1.8" fill="var(--c-accent)" />
      </svg>
    );
  }
  return (
    <svg className="fl-mini-win" viewBox="0 0 46 30" fill="none" aria-hidden="true">
      <line x1="10" y1="0" x2="10" y2="30" stroke="var(--c-line)" strokeWidth="1" />
      <rect x="15" y="6" width="25" height="9" rx="2" fill="var(--c-surface)" stroke="var(--c-line-strong)" strokeWidth="1" />
      <rect x="15" y="18" width="25" height="6.5" rx="1.8" fill="var(--c-accent)" />
    </svg>
  );
}

export function SpendSettingsSection() {
  const { placements, updatePlacements } = useWidgetPlacements();
  const navigate = useBbNavigate() as ReturnType<typeof useBbNavigate> & {
    toPluginPanel?: (panelId: string) => void;
  };

  const items: readonly {
    key: keyof WidgetPlacementsDto;
    name: string;
    detail: string;
    ariaLabel: string;
  }[] = [
    {
      key: "threadHeader",
      name: "Thread header",
      detail: "Top bar pill and spend popover",
      ariaLabel: "Show widget in thread header",
    },
    {
      key: "threadInfo",
      name: "Thread info",
      detail: "Card in the right thread info panel",
      ariaLabel: "Show widget in thread info panel",
    },
    {
      key: "homepage",
      name: "Home page",
      detail: "Summary card below New thread",
      ariaLabel: "Show widget on home page",
    },
  ];

  return (
    <div className="fl-spend-root">
      <div className="fl-widgets-wrap">
        <div className="fl-widgets-card">
          {items.map((item) => {
            const checked = placements[item.key];
            const toggle = () => updatePlacements({ [item.key]: !checked });
            return (
              <div
                key={item.key}
                className="fl-place-row"
                onClick={toggle}
              >
                <div className="fl-place-left">
                  <PlacementGraphic slot={item.key} />
                  <div className="fl-place-text">
                    <span className="fl-place-name">{item.name}</span>
                    <span className="fl-place-sub">{item.detail}</span>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  className="fl-switch"
                  aria-checked={checked}
                  aria-label={item.ariaLabel}
                  onClick={(event) => {
                    event.stopPropagation();
                    toggle();
                  }}
                >
                  <span className="fl-switch-thumb" />
                </button>
              </div>
            );
          })}
        </div>
        {typeof navigate.toPluginPanel === "function" ? (
          <div className="fl-widgets-foot">
            <button
              type="button"
              className="fl-open-panel-btn"
              onClick={() => navigate.toPluginPanel?.("spend")}
            >
              Open AI Spend →
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default definePluginApp((app) => {
  app.slots.navPanel({
    id: "spend",
    title: "AI Spend",
    icon: "Activity",
    path: "spend",
    component: SpendNavPanel,
  });

  app.slots.homepageSection({
    id: "agent-api-spend",
    title: "AI Spend",
    component: SpendHomepageSection,
  });

  app.slots.settingsSection({
    id: "spend-overview",
    title: "Widgets",
    component: SpendSettingsSection,
  });

  const slotsWithHeader = app.slots as typeof app.slots & {
    experimental_threadHeaderAction?: (registration: {
      id: string;
      title: string;
      component: React.ComponentType<ThreadHeaderActionProps>;
    }) => void;
  };
  slotsWithHeader.experimental_threadHeaderAction?.({
    id: "thread-spend",
    title: "Thread spend",
    component: ThreadHeaderSpendAction,
  });

  app.slots.experimental_threadInfoSection({
    id: "thread-spend-info",
    group: experimental_THREAD_INFO_SECTION_GROUPS.related,
    order: 40,
    component: ThreadSpendInfoSection,
  });
});
