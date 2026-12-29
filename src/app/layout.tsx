import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "@/styles/theme.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-jakarta",
  display: "swap",
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains",
  display: "swap",
});

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://claude-limit-optimizer.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: "Claude Limit Optimizer - Anthropic Rate-Limit & Context Burn Ledger",
  description:
    "Inspect live Anthropic API rate-limit headers, quantify quadratic multi-turn research token burn, schedule limit reset reminders, and export CSV usage diagnostics.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: "/",
    title: "Claude Limit Optimizer",
    description:
      "Inspect Anthropic API rate limits, model multi-turn context burn, schedule reset reminders, and export usage data.",
    siteName: "Claude Limit Optimizer",
  },
  twitter: {
    card: "summary_large_image",
    title: "Claude Limit Optimizer",
    description:
      "Inspect Anthropic API rate limits, model multi-turn context burn, schedule reset reminders, and export usage data.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F8F9FB",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${plusJakartaSans.variable} ${jetBrainsMono.variable}`}>
      <body className="min-h-svh bg-canvas text-ink antialiased">{children}</body>
    </html>
  );
}
