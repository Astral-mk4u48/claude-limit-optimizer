"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconAlertCircle,
  IconCheck,
  IconClock,
  IconCopy,
  IconDownload,
  IconEye,
  IconEyeOff,
  IconFileExport,
  IconKeyboard,
  IconRefresh,
  IconTerminal2,
  IconTrash,
} from "@tabler/icons-react";
import {
  estimateClaudeTokens,
  type UsageCheckResult,
} from "@/lib/analyzer";
import {
  buildMarkdownReport,
  buildReminderIcs,
  buildUsageCsv,
  buildWatchCommand,
} from "@/lib/exporters";
import {
  MODEL_LIST,
  REGISTERED_PROJECTS,
  type ClaudeModelId,
} from "@/lib/models";
import { STARTER_PRESETS, type StarterPreset } from "@/lib/presets";
import type { ReminderItem, WorkloadInput } from "@/lib/schemas";
import { QuotaMeters } from "./QuotaMeters";
import { RemindersPanel } from "./RemindersPanel";
import { ShortcutsModal } from "./ShortcutsModal";
import { WorkloadBurnPanel } from "./WorkloadBurnPanel";

interface ApiErrorState {
  code: string;
  message: string;
  field?: string;
}

function formatCountdown(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function OptimizerWorkbench() {
  const initialPreset = STARTER_PRESETS[0]!;

  const [mode, setMode] = useState<"headers" | "live">("headers");
  const [activePresetId, setActivePresetId] = useState<StarterPreset["id"] | null>(
    initialPreset.id
  );
  const [apiKey, setApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [projectName, setProjectName] = useState(initialPreset.projectName);
  const [strictProjectLookup, setStrictProjectLookup] = useState(false);
  const [model, setModel] = useState<ClaudeModelId>(initialPreset.model);
  const [rawHeaders, setRawHeaders] = useState(() => initialPreset.buildHeaders());
  const [workload, setWorkload] = useState<WorkloadInput>(initialPreset.workload);
  const [reminders, setReminders] = useState<ReminderItem[]>(initialPreset.reminders);

  const [result, setResult] = useState<UsageCheckResult | null>(null);
  const [history, setHistory] = useState<UsageCheckResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [apiError, setApiError] = useState<ApiErrorState | null>(null);
  const [shakeTarget, setShakeTarget] = useState<string | null>(null);

  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [windowResetReached, setWindowResetReached] = useState(false);
  const [triggeredBanner, setTriggeredBanner] = useState<string | null>(null);
  const [firedReminderIds, setFiredReminderIds] = useState<Record<string, boolean>>({});

  const [copiedReport, setCopiedReport] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [browserAlertsEnabled, setBrowserAlertsEnabled] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | "unsupported"
  >("default");

  const didInitialRun = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotificationPermission("unsupported");
    } else {
      setNotificationPermission(Notification.permission);
      if (Notification.permission === "granted") {
        setBrowserAlertsEnabled(true);
      }
    }
  }, []);

  const triggerShake = useCallback((target: string) => {
    setShakeTarget(target);
    window.setTimeout(() => {
      setShakeTarget((prev) => (prev === target ? null : prev));
    }, 260);
  }, []);

  const runUsageCheck = useCallback(
    async (overrides?: {
      mode?: "headers" | "live";
      apiKey?: string;
      projectName?: string;
      strictProjectLookup?: boolean;
      model?: ClaudeModelId;
      rawHeaders?: string;
      workload?: WorkloadInput;
    }) => {
      const reqMode = overrides?.mode ?? mode;
      const reqApiKey = overrides?.apiKey ?? apiKey;
      const reqProject = overrides?.projectName ?? projectName;
      const reqStrict = overrides?.strictProjectLookup ?? strictProjectLookup;
      const reqModel = overrides?.model ?? model;
      const reqHeaders = overrides?.rawHeaders ?? rawHeaders;
      const reqWorkload = overrides?.workload ?? workload;

      setIsLoading(true);
      setApiError(null);
      setTriggeredBanner(null);

      try {
        const res = await fetch("/api/check-usage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: reqMode,
            apiKey: reqApiKey,
            projectName: reqProject,
            strictProjectLookup: reqStrict,
            model: reqModel,
            rawHeaders: reqHeaders,
            workload: reqWorkload,
          }),
        });

        const data = await res.json();

        if (!res.ok) {
          const code = typeof data.code === "string" ? data.code : "REQUEST_FAILED";
          const message =
            typeof data.error === "string"
              ? data.error
              : "Could not inspect Anthropic usage limits.";
          const field =
            code === "INVALID_API_KEY"
              ? "apiKey"
              : code === "PROJECT_NOT_FOUND"
                ? "projectName"
                : code === "NO_RATE_LIMIT_HEADERS"
                  ? "rawHeaders"
                  : undefined;

          setApiError({ code, message, field });
          if (field) triggerShake(field);
          return;
        }

        const checked = data as UsageCheckResult;
        setResult(checked);
        setHistory((prev) => [checked, ...prev].slice(0, 20));
        setFiredReminderIds({});

        const initialSeconds = checked.limits.earliestResetInSeconds;
        setSecondsLeft(initialSeconds);
        setWindowResetReached(initialSeconds === 0);

        // Evaluate threshold-based reminders immediately
        const inputBucket =
          checked.limits.buckets.find((b) => b.name === "input_tokens") ??
          checked.limits.buckets.find((b) => b.name === "tokens");
        if (inputBucket) {
          const hit = reminders.find(
            (r) =>
              r.enabled &&
              r.triggerType === "threshold_pct" &&
              inputBucket.usedPct >= (r.thresholdPct ?? 80)
          );
          if (hit) {
            setTriggeredBanner(
              `Reminder triggered: ${hit.label} (${inputBucket.usedPct.toFixed(1)}% ITPM used on ${checked.projectName}).`
            );
          }
        }
      } catch {
        setApiError({
          code: "NETWORK_ERROR",
          message: "Failed to reach /api/check-usage. Verify the server is running and retry.",
        });
      } finally {
        setIsLoading(false);
      }
    },
    [mode, apiKey, projectName, strictProjectLookup, model, rawHeaders, workload, reminders, triggerShake]
  );

  useEffect(() => {
    if (didInitialRun.current) return;
    didInitialRun.current = true;
    void runUsageCheck();
  }, [runUsageCheck]);

  // Live 1-second countdown and automatic window reset transition
  useEffect(() => {
    if (!result || secondsLeft === null || windowResetReached) return;

    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev === null) return null;
        const next = Math.max(0, prev - 1);

        for (const rem of reminders) {
          if (
            rem.enabled &&
            rem.triggerType === "window_reset" &&
            next <= rem.leadSeconds &&
            !firedReminderIds[rem.id]
          ) {
            setFiredReminderIds((old) => ({ ...old, [rem.id]: true }));
            const note =
              next === 0
                ? `${rem.label}: Rate-limit window reset for ${result.projectName}.`
                : `${rem.label}: Rate-limit window resets in ${next}s for ${result.projectName}.`;
            setTriggeredBanner(note);
            if (
              browserAlertsEnabled &&
              typeof window !== "undefined" &&
              "Notification" in window &&
              Notification.permission === "granted"
            ) {
              new Notification("Claude Limit Optimizer", { body: note });
            }
          }
        }

        if (next === 0) {
          setWindowResetReached(true);
        }
        return next;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [result, secondsLeft, windowResetReached, reminders, firedReminderIds, browserAlertsEnabled]);

  const applyPreset = useCallback(
    (preset: StarterPreset) => {
      const freshHeaders = preset.buildHeaders(Date.now());
      setMode("headers");
      setActivePresetId(preset.id);
      setApiKey("");
      setProjectName(preset.projectName);
      setStrictProjectLookup(false);
      setModel(preset.model);
      setRawHeaders(freshHeaders);
      setWorkload(preset.workload);
      setReminders(preset.reminders);
      void runUsageCheck({
        mode: "headers",
        apiKey: "",
        projectName: preset.projectName,
        strictProjectLookup: false,
        model: preset.model,
        rawHeaders: freshHeaders,
        workload: preset.workload,
      });
    },
    [runUsageCheck]
  );

  const handleExportCsv = useCallback(() => {
    if (history.length === 0) return;
    const csv = buildUsageCsv(history, reminders);
    const slug = (result?.projectName ?? "claude").replace(/[^a-z0-9-_]/gi, "-");
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(csv, `claude-usage-${slug}-${stamp}.csv`, "text/csv;charset=utf-8");
  }, [history, reminders, result]);

  const handleExportJson = useCallback(() => {
    if (!result) return;
    const payload = JSON.stringify({ latest: result, history, reminders }, null, 2);
    const slug = result.projectName.replace(/[^a-z0-9-_]/gi, "-");
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      payload,
      `claude-usage-${slug}-${stamp}.json`,
      "application/json;charset=utf-8"
    );
  }, [result, history, reminders]);

  const handleDownloadIcs = useCallback(() => {
    if (!result) return;
    const ics = buildReminderIcs(result, reminders);
    const slug = result.projectName.replace(/[^a-z0-9-_]/gi, "-");
    triggerFileDownload(ics, `claude-reset-reminder-${slug}.ics`, "text/calendar;charset=utf-8");
  }, [result, reminders]);

  const handleCopyReport = useCallback(async () => {
    if (!result) return;
    const report = buildMarkdownReport(result);
    try {
      await navigator.clipboard.writeText(report);
      setCopiedReport(true);
      window.setTimeout(() => setCopiedReport(false), 1800);
    } catch {
      triggerFileDownload(report, `claude-audit-${result.projectName}.md`, "text/markdown");
    }
  }, [result]);

  const handleCopyCurl = useCallback(async () => {
    const cmd = buildWatchCommand(model, projectName || "my-project");
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCurl(true);
      window.setTimeout(() => setCopiedCurl(false), 1800);
    } catch {
      // Clipboard blocked in non-secure context
    }
  }, [model, projectName]);

  const handleRequestBrowserAlerts = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission === "granted") {
      setBrowserAlertsEnabled((prev) => !prev);
      return;
    }
    const perm = await Notification.requestPermission();
    setNotificationPermission(perm);
    setBrowserAlertsEnabled(perm === "granted");
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        void runUsageCheck();
        return;
      }

      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (inField) return;

      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === "1") {
        e.preventDefault();
        applyPreset(STARTER_PRESETS[0]!);
      } else if (e.key === "2") {
        e.preventDefault();
        applyPreset(STARTER_PRESETS[1]!);
      } else if (e.key === "3") {
        e.preventDefault();
        applyPreset(STARTER_PRESETS[2]!);
      } else if (e.key === "e") {
        e.preventDefault();
        handleExportCsv();
      } else if (e.key === "c") {
        e.preventDefault();
        void handleCopyReport();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [runUsageCheck, applyPreset, handleExportCsv, handleCopyReport]);

  const pastedSystemTokens = useMemo(
    () =>
      workload.systemPromptText.trim()
        ? estimateClaudeTokens(workload.systemPromptText)
        : null,
    [workload.systemPromptText]
  );

  const itpmLimit = useMemo(() => {
    if (!result) return null;
    const bucket =
      result.limits.buckets.find((b) => b.name === "input_tokens") ??
      result.limits.buckets.find((b) => b.name === "tokens");
    return bucket?.limit ?? null;
  }, [result]);

  const effectiveStatus = useMemo(() => {
    if (!result) return null;
    if (windowResetReached && result.limits.status === "rate_limited") {
      return {
        label: "Window Reset",
        tone: "border-ok-border bg-ok-soft text-ok",
        hint: "Rate-limit window elapsed. Capacity has reset and requests can resume.",
      };
    }
    if (result.limits.status === "rate_limited") {
      return {
        label: "Rate Limited (429)",
        tone: "border-danger-border bg-danger-soft text-danger",
        hint: result.autoResetHint,
      };
    }
    if (result.limits.status === "warning") {
      return {
        label: "High Burn",
        tone: "border-warn-border bg-warn-soft text-warn",
        hint: result.autoResetHint,
      };
    }
    return {
      label: "Healthy",
      tone: "border-ok-border bg-ok-soft text-ok",
      hint: result.autoResetHint,
    };
  }, [result, windowResetReached]);

  return (
    <div className="min-h-svh flex flex-col bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-border bg-surface">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <svg
              width="24"
              height="24"
              viewBox="0 0 32 32"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect width="32" height="32" rx="7" fill="#0F4C81" />
              <rect x="6" y="8" width="20" height="3.5" rx="1.75" fill="#F8F9FB" />
              <rect x="6" y="14.25" width="14" height="3.5" rx="1.75" fill="#F8F9FB" fillOpacity="0.82" />
              <rect x="6" y="20.5" width="9" height="3.5" rx="1.75" fill="#F8F9FB" fillOpacity="0.58" />
            </svg>
            <div className="flex items-baseline gap-2">
              <h1 className="text-[15px] font-semibold tracking-[-0.02em] text-ink">
                Claude Limit Optimizer
              </h1>
              <span className="hidden font-mono text-[12px] text-muted sm:inline">
                v1.0
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Starter presets"
              className="flex flex-wrap items-center gap-1.5"
            >
              {STARTER_PRESETS.map((preset) => {
                const active = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    title={preset.description}
                    className={`min-h-[40px] whitespace-nowrap rounded-[var(--radius-mid)] border px-3 text-[13px] font-medium transition-colors duration-150 ease-out ${
                      active
                        ? "border-accent-border bg-accent-soft text-accent"
                        : "border-border bg-surface text-ink-secondary hover:bg-well"
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Open keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-mid)] border border-border bg-surface text-muted transition-colors duration-150 ease-out hover:bg-well hover:text-ink"
            >
              <IconKeyboard size={18} stroke={1.5} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)]">
        {/* Left Control Rail */}
        <aside className="border-b border-border bg-surface p-4 sm:p-6 lg:border-r lg:border-b-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runUsageCheck();
            }}
            className="space-y-5"
          >
            <div>
              <div className="mb-1.5 text-[12px] font-semibold text-ink-secondary">
                Inspection Source
              </div>
              <div className="grid grid-cols-2 gap-1 rounded-[var(--radius-mid)] border border-border bg-well p-1">
                <button
                  type="button"
                  onClick={() => setMode("headers")}
                  className={`min-h-[38px] whitespace-nowrap rounded-[var(--radius-inner)] px-3 text-[13px] font-semibold transition-colors duration-150 ease-out ${
                    mode === "headers"
                      ? "bg-surface text-ink shadow-[var(--shadow-control)]"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  Header Audit
                </button>
                <button
                  type="button"
                  onClick={() => setMode("live")}
                  className={`min-h-[38px] whitespace-nowrap rounded-[var(--radius-inner)] px-3 text-[13px] font-semibold transition-colors duration-150 ease-out ${
                    mode === "live"
                      ? "bg-surface text-ink shadow-[var(--shadow-control)]"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  Live API Probe
                </button>
              </div>
            </div>

            <div className={shakeTarget === "apiKey" ? "animate-shake" : ""}>
              <div className="mb-1.5 flex items-baseline justify-between">
                <label htmlFor="api-key-input" className="text-[13px] font-semibold text-ink">
                  Anthropic API Key
                </label>
                <span className="text-[12px] text-muted">
                  {mode === "live" ? "Required" : "Optional in Header Audit"}
                </span>
              </div>
              <div className="relative">
                <input
                  id="api-key-input"
                  type={showApiKey ? "text" : "password"}
                  autoComplete="off"
                  spellCheck={false}
                  value={apiKey}
                  onChange={(e) => {
                    setApiKey(e.target.value);
                    if (apiError?.field === "apiKey") setApiError(null);
                  }}
                  placeholder="sk-ant-api03-..."
                  className={`min-h-[40px] w-full rounded-[var(--radius-mid)] border bg-canvas pr-11 pl-3 font-mono text-[13px] text-ink placeholder:text-subtle ${
                    apiError?.field === "apiKey" ? "border-danger" : "border-border"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((prev) => !prev)}
                  aria-label={showApiKey ? "Hide API key" : "Show API key"}
                  className="absolute inset-y-0 right-0 inline-flex w-10 items-center justify-center text-muted hover:text-ink"
                >
                  {showApiKey ? (
                    <IconEyeOff size={16} stroke={1.5} aria-hidden="true" />
                  ) : (
                    <IconEye size={16} stroke={1.5} aria-hidden="true" />
                  )}
                </button>
              </div>
              <p className="mt-1 text-[12px] text-muted">
                Sent directly to api.anthropic.com only in Live API Probe mode. Never stored or logged.
              </p>
            </div>

            <div className={shakeTarget === "projectName" ? "animate-shake" : ""}>
              <div className="mb-1.5 flex items-baseline justify-between">
                <label htmlFor="project-input" className="text-[13px] font-semibold text-ink">
                  Project Slug
                </label>
                <select
                  aria-label="Quick select registered project"
                  value={
                    REGISTERED_PROJECTS.some((p) => p.slug === projectName)
                      ? projectName
                      : ""
                  }
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const chosen = REGISTERED_PROJECTS.find((p) => p.slug === e.target.value);
                    setProjectName(e.target.value);
                    if (chosen) setModel(chosen.defaultModel);
                    if (apiError?.field === "projectName") setApiError(null);
                  }}
                  className="rounded-[var(--radius-inner)] border border-border bg-canvas px-2 py-0.5 text-[12px] text-ink-secondary"
                >
                  <option value="">Registered...</option>
                  {REGISTERED_PROJECTS.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.slug}
                    </option>
                  ))}
                </select>
              </div>
              <input
                id="project-input"
                type="text"
                value={projectName}
                onChange={(e) => {
                  setProjectName(e.target.value.toLowerCase());
                  setActivePresetId(null);
                  if (apiError?.field === "projectName") setApiError(null);
                }}
                placeholder="docs-indexer-prod"
                className={`min-h-[40px] w-full rounded-[var(--radius-mid)] border bg-canvas px-3 font-mono text-[13px] text-ink placeholder:text-subtle ${
                  apiError?.field === "projectName" ? "border-danger" : "border-border"
                }`}
              />
              <label className="mt-2 flex cursor-pointer items-center gap-2 text-[12px] text-muted">
                <input
                  type="checkbox"
                  checked={strictProjectLookup}
                  onChange={(e) => setStrictProjectLookup(e.target.checked)}
                  className="h-4 w-4 accent-accent"
                />
                <span>Verify slug exists in registered workspace catalog</span>
              </label>
            </div>

            <div>
              <label htmlFor="model-select" className="mb-1.5 block text-[13px] font-semibold text-ink">
                Claude Model
              </label>
              <select
                id="model-select"
                value={model}
                onChange={(e) => {
                  setModel(e.target.value as ClaudeModelId);
                  setActivePresetId(null);
                }}
                className="min-h-[40px] w-full rounded-[var(--radius-mid)] border border-border bg-canvas px-3 text-[13px] font-medium text-ink"
              >
                {MODEL_LIST.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} (${m.inputUsdPerMTok}/${m.outputUsdPerMTok} MTok)
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-mid)] bg-accent px-4 text-[14px] font-semibold text-accent-ink transition-colors duration-150 ease-out hover:bg-accent-hover disabled:cursor-wait disabled:opacity-70"
            >
              <IconRefresh
                size={17}
                stroke={1.5}
                className={isLoading ? "animate-spin" : ""}
                aria-hidden="true"
              />
              <span>{isLoading ? "Checking Usage..." : "Check Usage"}</span>
              <span className="ml-1 hidden rounded-[var(--radius-inner)] bg-accent-ink/15 px-1.5 py-0.5 font-mono text-[11px] font-normal sm:inline">
                Ctrl+Enter
              </span>
            </button>

            {mode === "headers" && (
              <div className={`space-y-2 border-t border-border pt-4 ${shakeTarget === "rawHeaders" ? "animate-shake" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="raw-headers" className="text-[13px] font-semibold text-ink">
                    Anthropic HTTP Headers
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleCopyCurl()}
                    className="inline-flex min-h-[32px] items-center gap-1 whitespace-nowrap rounded-[var(--radius-inner)] px-2 text-[12px] font-medium text-accent transition-colors duration-150 ease-out hover:bg-accent-soft"
                  >
                    {copiedCurl ? (
                      <IconCheck size={14} stroke={1.5} aria-hidden="true" />
                    ) : (
                      <IconTerminal2 size={14} stroke={1.5} aria-hidden="true" />
                    )}
                    <span>{copiedCurl ? "Copied curl" : "Copy curl probe"}</span>
                  </button>
                </div>
                <textarea
                  id="raw-headers"
                  rows={7}
                  spellCheck={false}
                  value={rawHeaders}
                  onChange={(e) => {
                    setRawHeaders(e.target.value);
                    setActivePresetId(null);
                    if (apiError?.field === "rawHeaders") setApiError(null);
                  }}
                  placeholder="Paste curl -i output with anthropic-ratelimit-* headers..."
                  className={`w-full rounded-[var(--radius-mid)] border bg-canvas p-2.5 font-mono text-[12px] leading-relaxed text-ink placeholder:text-subtle ${
                    apiError?.field === "rawHeaders" ? "border-danger" : "border-border"
                  }`}
                />
              </div>
            )}

            <div className="space-y-3 border-t border-border pt-4">
              <div className="flex items-baseline justify-between">
                <h2 className="text-[13px] font-semibold text-ink">Session Workload Model</h2>
                <span className="font-mono text-[12px] text-muted tabular-nums">
                  {pastedSystemTokens !== null
                    ? `${pastedSystemTokens.toLocaleString()} est. sys`
                    : `${workload.systemPromptTokens.toLocaleString()} sys tok`}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="turns-input" className="mb-1 block text-[12px] font-medium text-muted">
                    Turns in Thread
                  </label>
                  <input
                    id="turns-input"
                    type="number"
                    min={1}
                    max={60}
                    value={workload.turnsInSession}
                    onChange={(e) =>
                      setWorkload((w) => ({
                        ...w,
                        turnsInSession: Math.max(1, Math.min(60, Number(e.target.value) || 1)),
                      }))
                    }
                    className="min-h-[40px] w-full rounded-[var(--radius-inner)] border border-border bg-canvas px-2.5 font-mono text-[13px] text-ink tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="research-share" className="mb-1 block text-[12px] font-medium text-muted">
                    Research Share (%)
                  </label>
                  <input
                    id="research-share"
                    type="number"
                    min={0}
                    max={100}
                    value={workload.researchTurnSharePct}
                    onChange={(e) =>
                      setWorkload((w) => ({
                        ...w,
                        researchTurnSharePct: Math.max(
                          0,
                          Math.min(100, Number(e.target.value) || 0)
                        ),
                      }))
                    }
                    className="min-h-[40px] w-full rounded-[var(--radius-inner)] border border-border bg-canvas px-2.5 font-mono text-[13px] text-ink tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="sys-tokens" className="mb-1 block text-[12px] font-medium text-muted">
                    System Tokens
                  </label>
                  <input
                    id="sys-tokens"
                    type="number"
                    min={0}
                    max={200000}
                    step={100}
                    value={workload.systemPromptTokens}
                    disabled={pastedSystemTokens !== null}
                    onChange={(e) =>
                      setWorkload((w) => ({
                        ...w,
                        systemPromptTokens: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="min-h-[40px] w-full rounded-[var(--radius-inner)] border border-border bg-canvas px-2.5 font-mono text-[13px] text-ink tabular-nums disabled:opacity-55"
                  />
                </div>

                <div>
                  <label htmlFor="avg-user-tokens" className="mb-1 block text-[12px] font-medium text-muted">
                    Avg User Turn
                  </label>
                  <input
                    id="avg-user-tokens"
                    type="number"
                    min={10}
                    max={50000}
                    step={50}
                    value={workload.avgUserTurnTokens}
                    onChange={(e) =>
                      setWorkload((w) => ({
                        ...w,
                        avgUserTurnTokens: Math.max(10, Number(e.target.value) || 10),
                      }))
                    }
                    className="min-h-[40px] w-full rounded-[var(--radius-inner)] border border-border bg-canvas px-2.5 font-mono text-[13px] text-ink tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="sys-prompt-paste" className="mb-1 block text-[12px] font-medium text-muted">
                  Optional System Prompt Paste (auto-counts tokens)
                </label>
                <textarea
                  id="sys-prompt-paste"
                  rows={2}
                  value={workload.systemPromptText}
                  onChange={(e) =>
                    setWorkload((w) => ({ ...w, systemPromptText: e.target.value }))
                  }
                  placeholder="Paste system prompt or CLAUDE.md excerpt to override token count..."
                  className="w-full rounded-[var(--radius-inner)] border border-border bg-canvas p-2 font-mono text-[12px] text-ink placeholder:text-subtle"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-ink-secondary">
                <input
                  type="checkbox"
                  checked={workload.promptCachingEnabled}
                  onChange={(e) =>
                    setWorkload((w) => ({ ...w, promptCachingEnabled: e.target.checked }))
                  }
                  className="h-4 w-4 accent-accent"
                />
                <span>Model ephemeral prompt caching (cache_control)</span>
              </label>
            </div>
          </form>
        </aside>

        {/* Right Telemetry Ledger */}
        <div className="min-w-0 p-4 sm:p-6 lg:p-8">
          {triggeredBanner && (
            <div
              role="status"
              className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-mid)] border border-accent-border bg-accent-soft px-4 py-3 text-[13px] font-medium text-accent"
            >
              <span>{triggeredBanner}</span>
              <button
                type="button"
                onClick={() => setTriggeredBanner(null)}
                className="min-h-[32px] whitespace-nowrap rounded-[var(--radius-inner)] px-2 text-[12px] font-semibold hover:bg-surface/60"
              >
                Dismiss
              </button>
            </div>
          )}

          {apiError && (
            <div
              role="alert"
              className="mb-6 rounded-[var(--radius-mid)] border border-danger-border bg-danger-soft p-4"
            >
              <div className="flex items-start gap-2.5">
                <IconAlertCircle
                  size={18}
                  stroke={1.5}
                  className="mt-0.5 shrink-0 text-danger"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-semibold text-danger">
                      Usage check blocked
                    </span>
                    <span className="rounded-[var(--radius-inner)] border border-danger-border bg-surface px-1.5 py-0.5 font-mono text-[11px] font-medium text-danger">
                      {apiError.code}
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] text-ink">{apiError.message}</p>
                </div>
              </div>
            </div>
          )}

          {isLoading && !result ? (
            <div className="space-y-6" aria-busy="true" aria-label="Loading usage diagnostics">
              <div className="h-14 w-full rounded-[var(--radius-mid)] bg-well" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="h-32 rounded-[var(--radius-mid)] bg-well" />
                <div className="h-32 rounded-[var(--radius-mid)] bg-well" />
              </div>
              <div className="h-48 w-full rounded-[var(--radius-mid)] bg-well" />
            </div>
          ) : !result ? (
            <div className="rounded-[var(--radius-outer)] border border-border bg-surface p-8">
              <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
                No usage snapshot loaded
              </h2>
              <p className="mt-2 max-w-xl text-[14px] text-muted">
                Enter your Anthropic API key in Live API Probe mode, paste curl response headers in Header Audit mode, or load a starter preset in the top bar and click Check Usage.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => applyPreset(STARTER_PRESETS[0]!)}
                  className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-[var(--radius-mid)] bg-accent px-4 text-[13px] font-semibold text-accent-ink hover:bg-accent-hover"
                >
                  Load Basic Usage Check
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset(STARTER_PRESETS[2]!)}
                  className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-[var(--radius-mid)] border border-border bg-surface px-4 text-[13px] font-medium text-ink hover:bg-well"
                >
                  Inspect HTTP 429 Reset Flow
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-8">
              {/* Ledger Summary Header & Export Bar */}
              <section className="space-y-4 border-b border-border pb-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-mono text-[20px] font-semibold tracking-[-0.02em] text-ink">
                        {result.projectName}
                      </h2>
                      {effectiveStatus && (
                        <span
                          className={`inline-flex items-center rounded-[var(--radius-inner)] border px-2 py-0.5 text-[12px] font-semibold ${effectiveStatus.tone}`}
                        >
                          {effectiveStatus.label}
                        </span>
                      )}
                      <span className="rounded-[var(--radius-inner)] border border-border bg-well px-2 py-0.5 font-mono text-[12px] text-ink-secondary">
                        {result.limits.inferredTier}
                      </span>
                      <span className="rounded-[var(--radius-inner)] border border-border bg-surface px-2 py-0.5 font-mono text-[12px] text-muted">
                        HTTP {result.limits.httpStatus}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[13px] text-muted">
                      {result.modelLabel} ({result.model}) - {effectiveStatus?.hint}
                    </p>
                  </div>

                  {secondsLeft !== null && (
                    <div className="flex items-center gap-2 rounded-[var(--radius-mid)] border border-border bg-surface px-3.5 py-2">
                      <IconClock size={16} stroke={1.5} className="text-muted" aria-hidden="true" />
                      <div className="font-mono text-[13px] tabular-nums">
                        {windowResetReached ? (
                          <span className="font-semibold text-ok">Window reset ready</span>
                        ) : (
                          <span>
                            Resets in{" "}
                            <strong className="font-semibold text-ink">
                              {formatCountdown(secondsLeft)}
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-mid)] border border-border bg-surface px-3 text-[13px] font-medium text-ink transition-colors duration-150 ease-out hover:bg-well"
                  >
                    <IconDownload size={16} stroke={1.5} aria-hidden="true" />
                    <span>Export CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-mid)] border border-border bg-surface px-3 text-[13px] font-medium text-ink transition-colors duration-150 ease-out hover:bg-well"
                  >
                    <IconFileExport size={16} stroke={1.5} aria-hidden="true" />
                    <span>Export JSON</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyReport()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-mid)] border border-border bg-surface px-3 text-[13px] font-medium text-ink transition-colors duration-150 ease-out hover:bg-well"
                  >
                    {copiedReport ? (
                      <IconCheck size={16} stroke={1.5} className="text-ok" aria-hidden="true" />
                    ) : (
                      <IconCopy size={16} stroke={1.5} aria-hidden="true" />
                    )}
                    <span>{copiedReport ? "Copied" : "Copy Report"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setResult(null);
                      setApiError(null);
                      setTriggeredBanner(null);
                      setSecondsLeft(null);
                      setWindowResetReached(false);
                    }}
                    className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-mid)] px-3 text-[13px] font-medium text-muted transition-colors duration-150 ease-out hover:bg-well hover:text-ink"
                  >
                    <IconTrash size={16} stroke={1.5} aria-hidden="true" />
                    <span>Clear Ledger</span>
                  </button>
                </div>
              </section>

              {/* Primary Quota Headroom Meters */}
              <section aria-labelledby="quota-heading" className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 id="quota-heading" className="text-[15px] font-semibold text-ink">
                    Current Window Quota
                  </h2>
                  <span className="font-mono text-[12px] text-muted tabular-nums">
                    Checked {result.checkedAt.slice(11, 19)} UTC
                    {result.limits.requestId ? ` | ${result.limits.requestId}` : ""}
                  </span>
                </div>
                <QuotaMeters
                  buckets={result.limits.buckets}
                  windowResetReached={windowResetReached}
                />
              </section>

              {/* Multi-Turn Context Burn Analysis */}
              <div className="border-t border-border pt-6">
                <WorkloadBurnPanel workload={result.workload} itpmLimit={itpmLimit} />
              </div>

              {/* Reset Reminders & ICS Export */}
              <div className="border-t border-border pt-6">
                <RemindersPanel
                  reminders={reminders}
                  onToggleReminder={(id) =>
                    setReminders((prev) =>
                      prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))
                    )
                  }
                  onAddReminder={(item) => setReminders((prev) => [...prev, item])}
                  onRemoveReminder={(id) =>
                    setReminders((prev) => prev.filter((r) => r.id !== id))
                  }
                  onDownloadIcs={handleDownloadIcs}
                  browserAlertsEnabled={browserAlertsEnabled}
                  notificationPermission={notificationPermission}
                  onRequestBrowserAlerts={() => void handleRequestBrowserAlerts()}
                />
              </div>

              {/* Session Check History */}
              {history.length > 0 && (
                <section aria-labelledby="history-heading" className="border-t border-border pt-6">
                  <div className="mb-3 flex items-baseline justify-between">
                    <h2 id="history-heading" className="text-[15px] font-semibold text-ink">
                      Usage Check History
                    </h2>
                    <span className="font-mono text-[12px] text-muted tabular-nums">
                      {history.length} {history.length === 1 ? "snapshot" : "snapshots"} ready for CSV export
                    </span>
                  </div>
                  <div className="overflow-x-auto rounded-[var(--radius-mid)] border border-border bg-surface">
                    <table className="w-full border-collapse text-left text-[13px]">
                      <thead>
                        <tr className="border-b border-border bg-well text-[12px] font-semibold text-muted">
                          <th className="px-3 py-2">Time (UTC)</th>
                          <th className="px-3 py-2">Project</th>
                          <th className="px-3 py-2">Model</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2 text-right">ITPM Left</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border font-mono text-[12px] tabular-nums">
                        {history.map((item, idx) => {
                          const inp =
                            item.limits.buckets.find((b) => b.name === "input_tokens") ??
                            item.limits.buckets.find((b) => b.name === "tokens");
                          return (
                            <tr key={`${item.checkedAt}-${idx}`} className="hover:bg-canvas">
                              <td className="whitespace-nowrap px-3 py-2 text-muted">
                                {item.checkedAt.slice(11, 19)}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 font-medium text-ink">
                                {item.projectName}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-ink-secondary">
                                {item.modelLabel}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2">
                                <span
                                  className={
                                    item.limits.status === "rate_limited"
                                      ? "font-semibold text-danger"
                                      : item.limits.status === "warning"
                                        ? "font-semibold text-warn"
                                        : "text-ok"
                                  }
                                >
                                  {item.limits.status} ({item.limits.httpStatus})
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-right text-ink">
                                {inp
                                  ? `${inp.remaining.toLocaleString()} / ${inp.limit.toLocaleString()}`
                                  : "n/a"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </main>

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
