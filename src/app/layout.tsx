import type { Metadata, Viewport } from "next";
import { Sora, Inter } from "next/font/google";
import "./globals.css";
import { ServiceWorkerRegister } from "./service-worker-register";
import { EventoHeaderMark } from "@/components/brand/logo";
import { MainNav } from "@/components/main-nav";
import { MobileTabBar } from "@/components/mobile-tab-bar";
import { OrganizerProvider } from "@/components/organizer/organizer-context";
import { organizerAuthConfigured } from "@/lib/auth/session";

// Geometric/technical for headings, highly legible for body, tables and forms.
const display = Sora({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

const body = Inter({
  variable: "--font-sans-body",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "EVENTO",
  description: "Jogue. Compita. Conquiste. — Organize e acompanhe torneios em tempo real.",
  manifest: "/manifest.json",
  applicationName: "EVENTO",
  appleWebApp: { capable: true, title: "EVENTO", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#060910",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const configured = organizerAuthConfigured();
  return (
    <html
      lang="pt-BR"
      className={`${display.variable} ${body.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-background-primary">
        <OrganizerProvider initialOrganizer={false} configured={configured}>
        <ServiceWorkerRegister />
        <header className="sticky top-0 z-30 border-b border-border-default bg-background-secondary/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl flex-col items-stretch gap-1 px-4 py-2 sm:h-16 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6 sm:py-0">
            <EventoHeaderMark />
            <MainNav />
          </div>
          {/* Brand gradient hairline under the header. */}
          <div
            className="h-px w-full"
            style={{ background: "var(--gradient-brand)" }}
            aria-hidden="true"
          />
        </header>
        {/* pb no mobile abre espaço para a barra de abas fixa não cobrir o conteúdo. */}
        <div className="flex-1 pb-24 md:pb-0">{children}</div>
        <MobileTabBar />
        </OrganizerProvider>
      </body>
    </html>
  );
}
