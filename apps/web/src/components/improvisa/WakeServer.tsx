"use client";

import { useEffect } from "react";
import { wakeServer } from "@/lib/improvisa/connection";

/** No plano gratuito o servidor dorme; cutucamos assim que alguém abre o site para ele já estar de pé. */
export function WakeServer() {
  useEffect(() => wakeServer(), []);
  return null;
}
