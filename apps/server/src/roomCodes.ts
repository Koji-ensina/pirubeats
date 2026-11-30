import { randomInt } from "node:crypto";

/** Letras sem as ambíguas (I, L, O, U, V, 0, 1). */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTWXYZ";
export const CODE_LENGTH = 4;

export function normalizeCode(raw: string): string {
  return String(raw ?? "").trim().toUpperCase();
}

export function isValidCode(code: string): boolean {
  return new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`).test(code);
}

/** Registro dos códigos em uso neste processo. */
export class RoomCodeRegistry {
  private codes = new Set<string>();

  allocate(): string {
    for (let attempt = 0; attempt < 1000; attempt++) {
      let code = "";
      for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!this.codes.has(code)) {
        this.codes.add(code);
        return code;
      }
    }
    throw new Error("Sem códigos de sala livres.");
  }

  release(code: string): void {
    this.codes.delete(code);
  }

  has(code: string): boolean {
    return this.codes.has(code);
  }
}
