import type { Metadata, Viewport } from "next";
import "@fontsource-variable/overpass/wght.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Contour for Hevy",
  description: "A contour map of your strength: the most you've lifted at every rep count, coloured by when you got there.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f7f5" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1614" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Runs before the first paint. See useAccount for the other half. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem("contour-connected"))document.documentElement.dataset.returning=""}catch{}`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
