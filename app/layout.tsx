import type { Metadata, Viewport } from "next";
import "@fontsource/geist/400.css";
import "@fontsource/geist/500.css";
import "@fontsource/geist/600.css";
import "@fontsource/geist/700.css";
import "@fontsource/geist-mono/400.css";
import "@fontsource/geist-mono/500.css";
import "./globals.css";
import BottomNav from "@/components/BottomNav";
import PWARegister from "@/components/PWARegister";
import BroadcastWatcher from "@/components/BroadcastWatcher";

export const metadata: Metadata = {
  title: "floodping — Lagos Flood Intelligence",
  description: "Your intelligent flood alert agent for Lagos — live, explainable flood intelligence built from weather data, hotspot research, and community reports.",
  applicationName: "floodping",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon.png",
    apple: "/icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#F8FAFC",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-bg text-ink font-sans">
        <div className="aurora-bg" aria-hidden="true">
          <span className="aurora-blob teal" />
          <span className="aurora-blob amber" />
          <span className="aurora-blob mint" />
        </div>
        <PWARegister />
        <BroadcastWatcher />
        <div className="flex-1 pb-20">{children}</div>
        <BottomNav />
      </body>
    </html>
  );
}
