"use client";

import { useState } from "react";
import type { ReminderItem } from "@/lib/schemas";
import {
  IconBell,
  IconBellOff,
  IconCalendarPlus,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";

interface RemindersPanelProps {
  reminders: ReminderItem[];
  onToggleReminder: (id: string) => void;
  onAddReminder: (item: ReminderItem) => void;
  onRemoveReminder: (id: string) => void;
  onDownloadIcs: () => void;
  browserAlertsEnabled: boolean;
  notificationPermission: NotificationPermission | "unsupported";
  onRequestBrowserAlerts: () => void;
}

export function RemindersPanel({
  reminders,
  onToggleReminder,
  onAddReminder,
  onRemoveReminder,
  onDownloadIcs,
  browserAlertsEnabled,
  notificationPermission,
  onRequestBrowserAlerts,
}: RemindersPanelProps) {
  const [label, setLabel] = useState("");
  const [triggerType, setTriggerType] = useState<ReminderItem["triggerType"]>("window_reset");
  const [thresholdPct, setThresholdPct] = useState(80);
  const [leadSeconds, setLeadSeconds] = useState(15);
  const [formError, setFormError] = useState<string | null>(null);

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = label.trim();
    if (cleaned.length < 2) {
      setFormError("Enter a short reminder label (at least 2 characters).");
      return;
    }
    setFormError(null);

    onAddReminder({
      id: `rem-${Date.now().toString(36)}`,
      label: cleaned,
      triggerType,
      thresholdPct: triggerType === "threshold_pct" ? thresholdPct : undefined,
      leadSeconds: triggerType === "threshold_pct" ? 0 : leadSeconds,
      enabled: true,
    });
    setLabel("");
  }

  return (
    <section aria-labelledby="reminders-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="reminders-heading" className="text-[15px] font-semibold text-ink">
            Limit Reset Reminders
          </h2>
          <p className="mt-0.5 text-[13px] text-muted">
            Trigger desktop alerts or export an .ics calendar alarm before your next quota reset.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRequestBrowserAlerts}
            disabled={notificationPermission === "unsupported"}
            className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-mid)] border border-border bg-surface px-3 text-[13px] font-medium text-ink transition-colors duration-150 ease-out hover:bg-well disabled:cursor-not-allowed disabled:opacity-50"
            title={
              notificationPermission === "unsupported"
                ? "Browser notifications are not available in this environment"
                : "Toggle browser notifications for active reminders"
            }
          >
            {browserAlertsEnabled ? (
              <IconBell size={16} stroke={1.5} aria-hidden="true" />
            ) : (
              <IconBellOff size={16} stroke={1.5} aria-hidden="true" />
            )}
            <span>
              {notificationPermission === "unsupported"
                ? "Alerts Unavailable"
                : browserAlertsEnabled
                  ? "Desktop Alerts On"
                  : "Enable Alerts"}
            </span>
          </button>

          <button
            type="button"
            onClick={onDownloadIcs}
            disabled={reminders.filter((r) => r.enabled).length === 0}
            className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-mid)] border border-border bg-surface px-3 text-[13px] font-medium text-ink transition-colors duration-150 ease-out hover:bg-well disabled:cursor-not-allowed disabled:opacity-50"
          >
            <IconCalendarPlus size={16} stroke={1.5} aria-hidden="true" />
            <span>Export .ics</span>
          </button>
        </div>
      </div>

      {reminders.length === 0 ? (
        <div className="rounded-[var(--radius-mid)] border border-border bg-well p-4 text-[13px] text-muted">
          No reminders configured. Add a reset or threshold reminder below.
        </div>
      ) : (
        <div className="divide-y divide-border rounded-[var(--radius-mid)] border border-border bg-surface">
          {reminders.map((rem) => (
            <div
              key={rem.id}
              className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
            >
              <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={rem.enabled}
                  onChange={() => onToggleReminder(rem.id)}
                  className="h-4 w-4 accent-accent"
                />
                <span
                  className={`text-[13px] font-medium ${
                    rem.enabled ? "text-ink" : "text-muted line-through"
                  }`}
                >
                  {rem.label}
                </span>
              </label>

              <div className="flex items-center gap-2">
                <span className="rounded-[var(--radius-inner)] bg-well px-2 py-1 font-mono text-[12px] text-ink-secondary tabular-nums">
                  {rem.triggerType === "threshold_pct"
                    ? `>= ${rem.thresholdPct ?? 80}% ITPM`
                    : rem.triggerType === "rolling_5h_window"
                      ? `5h reset (-${Math.round(rem.leadSeconds / 60)}m)`
                      : `Reset (-${rem.leadSeconds}s)`}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveReminder(rem.id)}
                  aria-label={`Remove reminder ${rem.label}`}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-inner)] text-muted transition-colors duration-150 ease-out hover:bg-well hover:text-danger"
                >
                  <IconTrash size={16} stroke={1.5} aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <form
        onSubmit={handleAdd}
        className="grid grid-cols-1 gap-2 rounded-[var(--radius-mid)] border border-border bg-well p-3 sm:grid-cols-[minmax(0,1fr)_165px_100px_auto]"
      >
        <input
          type="text"
          value={label}
          onChange={(e) => {
            setLabel(e.target.value);
            if (formError) setFormError(null);
          }}
          placeholder="Reminder label (e.g. Resume batch worker)"
          aria-label="New reminder label"
          className="min-h-[40px] rounded-[var(--radius-inner)] border border-border bg-surface px-3 text-[13px] text-ink placeholder:text-subtle"
        />

        <select
          value={triggerType}
          onChange={(e) => setTriggerType(e.target.value as ReminderItem["triggerType"])}
          aria-label="Reminder trigger type"
          className="min-h-[40px] rounded-[var(--radius-inner)] border border-border bg-surface px-2.5 text-[13px] text-ink"
        >
          <option value="window_reset">Minute Reset</option>
          <option value="threshold_pct">ITPM Threshold %</option>
          <option value="rolling_5h_window">5-Hour Window</option>
        </select>

        {triggerType === "threshold_pct" ? (
          <input
            type="number"
            min={10}
            max={100}
            value={thresholdPct}
            onChange={(e) => setThresholdPct(Number(e.target.value) || 80)}
            aria-label="Threshold percentage"
            className="min-h-[40px] rounded-[var(--radius-inner)] border border-border bg-surface px-2.5 font-mono text-[13px] text-ink tabular-nums"
          />
        ) : (
          <input
            type="number"
            min={0}
            max={3600}
            value={leadSeconds}
            onChange={(e) => setLeadSeconds(Number(e.target.value) || 0)}
            aria-label="Lead time in seconds"
            title="Lead time before reset (seconds)"
            className="min-h-[40px] rounded-[var(--radius-inner)] border border-border bg-surface px-2.5 font-mono text-[13px] text-ink tabular-nums"
          />
        )}

        <button
          type="submit"
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--radius-inner)] border border-border-strong bg-surface px-3 text-[13px] font-semibold text-ink transition-colors duration-150 ease-out hover:bg-well-hover"
        >
          <IconPlus size={16} stroke={1.5} aria-hidden="true" />
          <span>Add Reminder</span>
        </button>

        {formError && (
          <p className="col-span-full text-[12px] font-medium text-danger" role="alert">
            {formError}
          </p>
        )}
      </form>
    </section>
  );
}
