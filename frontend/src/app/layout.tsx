import type { Metadata } from "next";
import Script from "next/script";
import { Suspense } from "react";
import { Geist } from "next/font/google";
import { DEFAULT_FONT_SCALE, FontScaleInitializer } from "@/features/settings";
import { QueryProvider } from "@/shared/api/QueryProvider";
import { ConfirmProvider } from "@/shared/ui/ConfirmDialog";
import { getRuntimeContext } from "@/shared/api/runtimeContext";
import { resolveImagePreparationConcurrency } from "@/shared/config/imagePreparation";
import { resolveAppEnvironment } from "@/shared/config/appEnvironment";
import { PwaRuntime } from "@/shared/pwa";
import { RuntimeContextProvider } from "@/shared/runtime/RuntimeContext";
import { AppShell } from "@/widgets/app-shell/AppShell";
import { DemoEnvironmentBanner } from "@/widgets/demo-environment-banner/DemoEnvironmentBanner";
import "./globals.css";
import "@/shared/pwa/pwa.css";
import "leaflet/dist/leaflet.css";
import "@xyflow/react/dist/style.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "농장 관리",
  description: "농장 운영 관리 시스템",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const demoMode = process.env.DEMO_MODE === "true";
  const appEnvironment = resolveAppEnvironment(
    process.env.APP_ENV,
    process.env.NODE_ENV,
  );
  const imagePreparationConcurrency = resolveImagePreparationConcurrency(
    process.env.SALES_DOCUMENT_IMAGE_WORKERS,
  );
  const runtimeContext = await getRuntimeContext().catch(() => null);

  return (
    <html
      lang="ko"
      className={`${geistSans.variable} h-full antialiased`}
      style={
        {
          "--font-scale": String(DEFAULT_FONT_SCALE),
        } as React.CSSProperties
      }
    >
      <head>
        {process.env.NODE_ENV === "development" && (
          <Script
            src="//unpkg.com/react-grab/dist/index.global.js"
            crossOrigin="anonymous"
            strategy="beforeInteractive"
          />
        )}
      </head>
      <body className="min-h-full bg-background text-[#1f2a24]">
        <FontScaleInitializer />
        <PwaRuntime />
        <RuntimeContextProvider
          appEnvironment={appEnvironment}
          imagePreparationConcurrency={imagePreparationConcurrency}
          value={runtimeContext}
        >
          <QueryProvider>
            <div
              className={
                demoMode
                  ? "flex h-[var(--app-viewport-height)] flex-col"
                  : undefined
              }
            >
              {demoMode ? <DemoEnvironmentBanner /> : null}
              <div className={demoMode ? "min-h-0 flex-1" : undefined}>
                <Suspense fallback={null}>
                  <ConfirmProvider>
                    <AppShell demoMode={demoMode}>{children}</AppShell>
                  </ConfirmProvider>
                </Suspense>
              </div>
            </div>
          </QueryProvider>
        </RuntimeContextProvider>
      </body>
    </html>
  );
}
