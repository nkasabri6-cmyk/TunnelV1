import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { dirFor, routing, type Locale } from "@/i18n/routing";
import { SITE_URL } from "@/lib/supabase/env";
import { DemoBanner } from "@/components/demo/demo-banner";
import { DemoDock } from "@/components/demo/demo-dock";
import { getBrand } from "@/lib/brand";
import { RegisterSW } from "@/components/pwa/register-sw";
import { NativeBridge } from "@/components/pwa/native-bridge";
import { HydrationMark } from "@/components/site/hydration-mark";
import { getUser } from "@/lib/session";
import "@fontsource-variable/rubik/wght.css";
import "@fontsource/titan-one/latin-400.css";
import "@fontsource-variable/oswald/wght.css";
import "../globals.css";

// viewportFit=cover: content can use the full iPhone screen; safe-area insets are padded where it matters.
// interactiveWidget=resizes-content: the on-screen keyboard shrinks the layout instead of covering inputs.
// No maximumScale: users must always be able to zoom (accessibility); inputs are ≥16px so iOS doesn't auto-zoom.
export async function generateViewport(): Promise<Viewport> {
  const brand = await getBrand();
  return { themeColor: brand.version === "v2" ? "#351E28" : "#2F3AB5", width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  const brand = await getBrand();
  const icons = brand.version === "v2" ? { icon: "/brand/v2/favicon.svg", apple: "/brand/v2/apple-touch-icon.png" } : undefined;
  return {
    metadataBase: new URL(SITE_URL),
    ...(icons ? { icons } : {}),
    title: { default: t("title"), template: `%s · TUNNEL` },
    description: t("description"),
    alternates: { languages: { he: "/", ar: "/ar", en: "/en" } },
    openGraph: { title: t("title"), description: t("description"), siteName: "TUNNEL", locale },
  };
}

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const brand = await getBrand();
  return (
    <html lang={locale} dir={dirFor(locale as Locale)} data-brand={brand.version}>
      <body className="min-h-dvh">
        <RegisterSW />
        <NativeBridge signedIn={!!(await getUser())} />
        <NextIntlClientProvider>
          <DemoBanner />
          {children}
          <DemoDock />
        </NextIntlClientProvider>
        <HydrationMark />
      </body>
    </html>
  );
}
