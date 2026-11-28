import type { Metadata, Viewport } from "next";
import { Anton, Urbanist } from "next/font/google";
import "./globals.css";

// Display: ultra-condensed caps for matchups, seat addresses and prices.
const display = Anton({
  variable: "--font-display",
  subsets: ["latin"],
  weight: "400",
});

// Text: a round geometric sans, friendly at small sizes on a phone.
const text = Urbanist({
  variable: "--font-text",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Zen: pick your exact seat",
  description: "Book cricket, football and concert tickets by choosing your exact seat in a 3D stadium and seeing the view from it first.",
};

export const viewport: Viewport = { themeColor: "#0b1650" };

// Applies the saved theme before first paint, so a dark-theme visitor never sees a blue flash.
const THEME_SCRIPT = `try{var t=localStorage.getItem("zen.theme");if(t==="dark"){document.documentElement.dataset.theme="dark";var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content","#0b0c0f")}}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
