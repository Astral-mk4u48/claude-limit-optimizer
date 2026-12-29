import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildMarkdownReport,
  buildReminderIcs,
  buildUsageCsv,
} from "@/lib/exporters";
import { reminderItemSchema } from "@/lib/schemas";
import type { UsageCheckResult } from "@/lib/analyzer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const exportRequestSchema = z.object({
  format: z.enum(["csv", "ics", "markdown"]),
  history: z.array(z.custom<UsageCheckResult>()).min(1, "At least one usage snapshot is required."),
  reminders: z.array(reminderItemSchema).default([]),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { code: "INVALID_JSON", error: "Export payload must be valid JSON." },
      { status: 400 }
    );
  }

  const parsed = exportRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        code: "VALIDATION_ERROR",
        error: parsed.error.issues[0]?.message ?? "Invalid export payload.",
      },
      { status: 400 }
    );
  }

  const { format, history, reminders } = parsed.data;
  const latest = history[0]!;
  const safeSlug = latest.projectName.replace(/[^a-z0-9-_]/gi, "-").slice(0, 48) || "claude";
  const stamp = new Date().toISOString().slice(0, 10);

  if (format === "csv") {
    const csv = buildUsageCsv(history, reminders);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="claude-usage-${safeSlug}-${stamp}.csv"`,
      },
    });
  }

  if (format === "ics") {
    const ics = buildReminderIcs(latest, reminders);
    return new NextResponse(ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="claude-reset-reminder-${safeSlug}.ics"`,
      },
    });
  }

  const md = buildMarkdownReport(latest);
  return new NextResponse(md, {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="claude-audit-${safeSlug}-${stamp}.md"`,
    },
  });
}
