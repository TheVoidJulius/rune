import type { Metadata, Viewport } from "next";
import { Big_Shoulders, Hanken_Grotesk } from "next/font/google";
import "./globals.css";

// Signage face for anything you'd read from the stands: seat addresses,
// dates, prices, headlines. opsz lets big sizes tighten up.
const signage = Big_Shoulders({
  variable: "--font-signage",
  subsets: ["latin"],
  axes: ["opsz"],
});

const text = Hanken_Grotesk({
  variable: "--font-text",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Stadia: pick your exact seat",
  description: "Book cricket, football and concert tickets by choosing your exact seat in a 3D stadium and seeing the view from it first.",
};

export const viewport: Viewport = { themeColor: "#0a1022" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${signage.variable} ${text.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
