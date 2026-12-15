import type { Viewport } from "next";
import "./light.css";

export const viewport: Viewport = {
  themeColor: "#f5f8f6",
  colorScheme: "light",
};

export default function BarracaoLayout({ children }: { children: React.ReactNode }) {
  return <div className="barracao-light flex min-h-screen w-full flex-1 flex-col bg-background text-foreground">{children}</div>;
}
