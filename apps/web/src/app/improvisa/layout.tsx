import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./improvisa.css";

export const metadata: Metadata = {
  title: "Improvisa — apresentação surpresa",
  description: "Um apresenta slides que nunca viu, feitos pelos amigos. A plateia reage pelo celular, como num chat de live.",
};

export default function ImprovisaLayout({ children }: { children: ReactNode }) {
  return <div className="imp">{children}</div>;
}
