"use client";

import { useEffect } from "react";
import { IconX } from "@tabler/icons-react";

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: "Ctrl / Cmd + Enter", action: "Check Usage immediately" },
  { keys: "1", action: "Load Basic Usage Check preset" },
  { keys: "2", action: "Load Advanced Usage Monitoring preset" },
  { keys: "3", action: "Load Custom Limit Reset Reminders (429) preset" },
  { keys: "e", action: "Export usage history as CSV" },
  { keys: "c", action: "Copy Markdown audit report" },
  { keys: "?", action: "Toggle keyboard shortcuts reference" },
  { keys: "Esc", action: "Close this modal" },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink/35 px-4 pt-20"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
      onClick={onClose}
    >
      <div
        className="animate-popover w-full max-w-md rounded-[var(--radius-outer)] border border-border bg-surface p-5 shadow-[var(--shadow-overlay)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 id="shortcuts-title" className="text-[15px] font-semibold text-ink">
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts dialog"
            className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-inner)] text-muted transition-colors duration-150 ease-out hover:bg-well hover:text-ink"
          >
            <IconX size={18} stroke={1.5} aria-hidden="true" />
          </button>
        </div>

        <ul className="mt-3 divide-y divide-border">
          {SHORTCUTS.map((item) => (
            <li
              key={item.keys}
              className="flex items-center justify-between gap-4 py-2.5 text-[13px]"
            >
              <span className="text-ink-secondary">{item.action}</span>
              <kbd className="whitespace-nowrap rounded-[var(--radius-inner)] border border-border bg-well px-2 py-0.5 font-mono text-[12px] font-medium text-ink">
                {item.keys}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
