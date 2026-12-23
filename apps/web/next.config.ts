import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@cronobeat/shared", "@cronobeat/improvisa"],
  reactStrictMode: true,
  // O `next dev` gera um AGENTS.md automático na pasta do app; não queremos esse arquivo no repositório.
  agentRules: false,
  // O pacote shared importa "./types.js" apontando para types.ts (estilo NodeNext).
  // O Turbopack ainda não resolve isso; o webpack resolve com extensionAlias (por isso --webpack nos scripts).
  webpack(config) {
    config.resolve.extensionAlias = {
      ".js": [".ts", ".tsx", ".js"],
      ".mjs": [".mts", ".mjs"],
    };
    return config;
  },
};

export default config;
