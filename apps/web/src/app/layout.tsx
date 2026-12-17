import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Noto_Sans } from "next/font/google";
import "./globals.css";

const notoSans = Noto_Sans({
  variable: "--font-noto-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ApplyWizz Snap — Scan. Print. Collect.",
  description:
    "ApplyWizz Snap: Scan QR, upload PDF or image, verify your @applywizz.ai email, track live queue ETA, and collect your print automatically.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${notoSans.variable} ${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-[100dvh] bg-[#F5F5F5] text-[#1E1E1E] font-sans overflow-x-hidden">
        {children}
      </body>
    </html>
  );
}
