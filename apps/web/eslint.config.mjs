import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default [
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Usamos efeitos para zerar estado local a cada rodada/fase e para ler localStorage depois da hidratação.
      "react-hooks/set-state-in-effect": "off",
    },
  },
  { ignores: [".next/**", "e2e/**"] },
];
