import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Claude Limit Optimizer - Anthropic Rate-Limit and Context Burn Ledger";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#F8F9FB",
          color: "#111827",
          padding: "64px 72px",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "10px",
              backgroundColor: "#0F4C81",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              padding: "9px",
              gap: "5px",
            }}
          >
            <div style={{ width: "26px", height: "4px", borderRadius: "2px", backgroundColor: "#FFFFFF" }} />
            <div style={{ width: "18px", height: "4px", borderRadius: "2px", backgroundColor: "#DCE8F4" }} />
            <div style={{ width: "12px", height: "4px", borderRadius: "2px", backgroundColor: "#9EC0DF" }} />
          </div>
          <span style={{ fontSize: "24px", fontWeight: 600, color: "#0F4C81" }}>
            Claude Limit Optimizer
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "920px" }}>
          <div style={{ fontSize: "56px", fontWeight: 700, lineHeight: 1.1, letterSpacing: "-0.03em" }}>
            Anthropic Rate-Limit & Multi-Turn Context Burn Ledger
          </div>
          <div style={{ fontSize: "26px", color: "#566070", lineHeight: 1.4 }}>
            Probe live API headers, isolate quadratic research token growth, schedule reset alarms, and export CSV reports.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "2px solid #DDE2E9",
            paddingTop: "24px",
            fontSize: "20px",
            color: "#566070",
          }}
        >
          <span>RPM / ITPM / OTPM Diagnostics</span>
          <span style={{ color: "#0F4C81", fontWeight: 600 }}>claude-limit-optimizer.vercel.app</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
