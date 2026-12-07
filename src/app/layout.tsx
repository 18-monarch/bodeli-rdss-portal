import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Bodeli RDSS Portal",
  description: "Bodeli Division RDSS TS Register and cumulative reporting portal.",
  robots: { index: false, follow: false },
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
