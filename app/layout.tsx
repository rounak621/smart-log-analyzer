import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const jetbrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "Smart Log Analyzer & Anomaly Detector",
  description:
    "Deterministic multi-signal anomaly detection with Gemini AI root-cause analysis.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="font-sans bg-bg text-text-primary min-h-screen flex flex-col antialiased selection:bg-accent/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
