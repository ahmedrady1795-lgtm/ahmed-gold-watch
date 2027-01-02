import type { Metadata } from "next";
import "./globals.css";
import "./workspace.css";
import "./m15-watch-strip.css";
import "./gold-sniper-radar.css";
import "./sniper-m15-mt5.css";
import "./m15-scenario-first.css";
import "./m1-candle-hunter.css";
import "./m15-chart-clean.css";
import "./smart-money-hunter.css";
import "./hunter-cockpit-layout.css";
import "./qannas-2026.css";
import "./qannas-scenario-2026.css";
import "./qannas-chart-focus.css";
import "./qannas-terminal-2027.css";
import "./market-instruments.css";
import "./chart-explorer.css";

export const metadata: Metadata = {
  title: "القناص | Qannas Trading Terminal",
  description: "شاشة القناص للذهب والبيتكوين: شموع سعر حقيقية، سيناريوهات مراقبة مؤهلة، تكلفة السكالب، والأخبار الاقتصادية في سطر واحد.",
  manifest: "/manifest.webmanifest",
  icons: {icon:"/favicon.svg",shortcut:"/favicon.svg"},
};

export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="ar" dir="rtl"><body className="antialiased">{children}</body></html>;
}
