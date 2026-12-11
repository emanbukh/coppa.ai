import type { Metadata } from "next";
import { Roboto, Roboto_Mono } from "next/font/google";
import "./globals.css";
import { MotionProvider, THEME_INIT_SCRIPT } from "@/components/app/theme";
import { getLocale } from "@/lib/i18n/server";
import { headers } from "next/headers";

const roboto = Roboto({ variable: "--font-roboto", subsets: ["latin"], weight: ["400", "500", "700"] });
const robotoMono = Roboto_Mono({ variable: "--font-roboto-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "coursefile.ai — AI Coursefile Generation", template: "%s · coursefile.ai" },
  description:
    "Multi-agent AI workspace for academicians and quality assurance teams: Table 4, lesson plans, CLO/PLO analysis, assessment plans and CQI.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang={locale} className={`${roboto.variable} ${robotoMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=block" rel="stylesheet" />
        {/* Static, constant script (no user input): applies the saved theme before first paint. */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col" style={{ fontVariantNumeric: "tabular-nums" }}>
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
