// Sobe o jogo para testar nos celulares da mesma rede Wi-Fi.
// Uso: npm run celular   (no computador; os celulares precisam estar no mesmo Wi-Fi)
import { spawn, spawnSync } from "node:child_process";
import { networkInterfaces } from "node:os";

const ips = Object.values(networkInterfaces())
  .flat()
  .filter((i) => i && i.family === "IPv4" && !i.internal)
  .map((i) => i.address);

if (!process.argv.includes("--sem-build")) {
  console.log("Compilando o site (uns 30 s)…");
  const b = spawnSync("npm", ["run", "build", "-w", "@cronobeat/web"], { stdio: "inherit", shell: process.platform === "win32" });
  if (b.status !== 0) process.exit(b.status ?? 1);
}

const win = process.platform === "win32";
// Cada processo no próprio grupo, para o Ctrl+C derrubar também os netos (next-server, tsx).
const run = (args) => spawn("npm", args, { stdio: "inherit", shell: win, detached: !win });
const procs = [
  run(["run", "start", "-w", "@cronobeat/server"]),
  run(["exec", "-w", "@cronobeat/web", "--", "next", "start", "-H", "0.0.0.0", "-p", "3000"]),
];

setTimeout(() => {
  console.log("\n────────────────────────────────────────────");
  console.log(" Cronobeat no ar. No celular do DJ, abra:");
  for (const ip of ips) console.log(`   http://${ip}:3000`);
  if (ips.length === 0) console.log("   (não achei IP de rede: o computador está no Wi-Fi?)");
  console.log(" Os amigos entram pelo QR code que aparece na sala.");
  console.log(" Ctrl+C para parar.");
  console.log("────────────────────────────────────────────\n");
}, 4000);

const stop = () => {
  for (const p of procs) {
    try {
      if (win) spawnSync("taskkill", ["/pid", String(p.pid), "/T", "/F"]);
      else process.kill(-p.pid, "SIGTERM");
    } catch {}
  }
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
