import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Mona_Sans, Schibsted_Grotesk } from "next/font/google";
import { Providers } from "@/components/wallet/Providers";
import { THEME_BOOT } from "@/lib/theme";
import "./globals.css";

const schibsted = Schibsted_Grotesk({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const mona = Mona_Sans({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const jetbrains = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "Faraday — Use BNB Chain without being seen",
  description:
    "Faraday sends your wallet's requests through a private network, so the services you use never see where you are or which wallets belong together.",
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#fafaf9",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${schibsted.variable} ${mona.variable} ${jetbrains.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
