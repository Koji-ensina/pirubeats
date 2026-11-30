/**
 * O @colyseus/core carrega o @pm2/io (métricas), que manda objetos por process.send quando
 * existe um canal IPC. No pool "forks" do Vitest esse canal é do próprio Vitest e as mensagens
 * do pm2 derrubam o runner. Só para testes: descarta as mensagens do pm2 ({ type, data }).
 */
if (typeof process.send === "function") {
  const original = process.send.bind(process);
  process.send = ((message: unknown, ...rest: unknown[]) => {
    if (message && typeof message === "object" && !(message instanceof Uint8Array) && "type" in message) return true;
    return (original as (...args: unknown[]) => boolean)(message, ...rest);
  }) as typeof process.send;
}
export {};
