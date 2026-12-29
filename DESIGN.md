# Design Specification: Claude Limit Optimizer

## Visual Direction: Telemetry Ledger
A crisp, high-contrast engineering instrument for inspecting Anthropic API rate limits, analyzing quadratic multi-turn research token burn, scheduling limit reset reminders, and exporting structured usage reports.

## Palette (OKLCH Semantic Tokens)
Neutral tones carry subtle cool-slate chroma (0.004 to 0.012 on hue 242-248) so 88% of the screen stays quiet while the single blueprint blue accent commands attention on primary actions and focus rings.

| Role | Token | Value | Hex Approx |
| --- | --- | --- | --- |
| Page Canvas | `--color-canvas` | `oklch(98.2% 0.004 242)` | `#F8F9FB` |
| Elevated Surface | `--color-surface` | `oklch(100% 0 0)` | `#FFFFFF` |
| Recessed Well | `--color-well` | `oklch(95.6% 0.006 242)` | `#EFF2F6` |
| Primary Ink | `--color-ink` | `oklch(20.5% 0.014 248)` | `#111827` |
| Secondary Ink | `--color-muted` | `oklch(48% 0.012 248)` | `#566070` |
| Hairline Border | `--color-border` | `oklch(89.5% 0.008 242)` | `#DDE2E9` |
| Primary Accent | `--color-accent` | `oklch(42% 0.11 248)` | `#0F4C81` |
| Accent Hover | `--color-accent-hover` | `oklch(36% 0.11 248)` | `#0B3B66` |
| Healthy Status | `--color-ok` | `oklch(48% 0.12 155)` | `#1B7A4B` |
| Warning Status | `--color-warn` | `oklch(57% 0.14 72)` | `#A8640A` |
| Limit / Error Status | `--color-danger` | `oklch(49% 0.17 24)` | `#B82E24` |

## Typography
- **UI and Headings**: Plus Jakarta Sans (500, 600, 700). Display title at 24px/600 (`-0.025em` tracking), section labels at 14px/600, body at 14px/500 with 55-70ch line length.
- **Technical Metadata and Telemetry**: JetBrains Mono (400, 500, 600) with `font-variant-numeric: tabular-nums` on every token counter, RPM/ITPM/OTPM quota readout, reset countdown timer, and raw HTTP header block.

## Layout Concept
Left-aligned, two-column workbench visible immediately above the fold inside a `min-h-svh` shell. A slim header holds the product title, three one-click presets, and the keyboard shortcuts trigger (`?`). The left control rail handles API key, project selection, model tier, and optional raw headers or research session workload. The right ledger displays the single focal point: live quota headroom gauges, quadratic multi-turn burn analysis, reset reminder controls, and CSV/JSON/ICS exports separated by 1px hairline rules on a strict 4/8px spacing scale (4, 8, 12, 16, 24, 32px).

## Memorable Focal Element
The Quota Headroom and Multi-Turn Context Burn Ledger: proportional meter bars paired with tabular monospace readouts showing remaining RPM, ITPM, OTPM, live reset countdown, and the exact conversation turn where unoptimized research history trips Anthropic's rate limit.

## Iconography and Motion
- Icons: `@tabler/icons-react` strictly with `stroke={1.5}` and uniform sizing (`16px` or `18px`), used only on real controls and status indicators.
- Motion: 180ms `cubic-bezier(0.2, 0.8, 0.2, 1)` ease-out transitions bound strictly to user actions (copy confirmation, invalid-input shake, anchored modal/popover open/close, meter fill updates). Full `prefers-reduced-motion` support.
