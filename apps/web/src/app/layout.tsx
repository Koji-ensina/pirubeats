import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { GameProvider } from "@/lib/GameProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cronobeat — encaixe a música no ano certo",
  description: "Jogo de festa para jogar com os amigos: ouça a música e encaixe na sua linha do tempo.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#0a0818",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <GameProvider>{children}</GameProvider>
      </body>
    </html>
  );
}
