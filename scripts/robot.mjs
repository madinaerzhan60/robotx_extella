#!/usr/bin/env node
/**
 * npm run robot  →  starts the site + an https tunnel and prints a QR code.
 * Point the phone camera at the QR code — the robot face opens. Ctrl+C stops everything.
 */
import { spawn } from "node:child_process";

const PORT = 3000;
const children = [];
const run = (cmd, args, opts = {}) => {
  const child = spawn(cmd, args, {
    stdio: ["ignore", "pipe", "pipe"],
    ...opts,
  });
  children.push(child);
  return child;
};
const stopAll = () => {
  for (const child of children) child.kill("SIGINT");
  process.exit(0);
};
process.on("SIGINT", stopAll);
process.on("SIGTERM", stopAll);

console.log("🤖 Study Buddy: запускаю сайт…");
const site = run("npx", [
  "next",
  "dev",
  "--webpack",
  "--hostname",
  "0.0.0.0",
  "--port",
  String(PORT),
]);
let siteReady = false;
let tunnelStarted = false;

site.stdout.on("data", (chunk) => {
  const text = chunk.toString();
  if (/error/i.test(text)) process.stdout.write(text);
  if (!siteReady && /ready/i.test(text)) {
    siteReady = true;
    console.log("✅ Сайт готов: http://localhost:" + PORT + "/robot");
    startTunnel();
  }
});
site.stderr.on("data", (chunk) => process.stderr.write(chunk));
site.on("exit", (code) => {
  console.log("Сайт остановился (код " + code + ").");
  stopAll();
});

function startTunnel() {
  if (tunnelStarted) return;
  tunnelStarted = true;
  console.log("🌐 Открываю https-туннель для телефона…");
  const tunnel = run("npx", [
    "--yes",
    "cloudflared",
    "tunnel",
    "--url",
    `http://localhost:${PORT}`,
  ]);
  let shown = false;
  const onData = (chunk) => {
    const match = chunk
      .toString()
      .match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (!match || shown) return;
    shown = true;
    const url = match[0] + "/robot";
    // Wait a moment: a fresh tunnel needs a few seconds before it answers.
    setTimeout(() => {
      console.log(
        "\n📱 Наведи камеру телефона на QR-код (или открой ссылку):\n",
      );
      const qr = spawn("npx", ["--yes", "qrcode-terminal", url, "small"], {
        stdio: "inherit",
      });
      qr.on("exit", () => {
        console.log("\n   " + url + "\n");
        console.log(
          "Ссылка работает, пока это окно открыто. Остановить: Ctrl+C\n",
        );
      });
    }, 4000);
  };
  tunnel.stdout.on("data", onData);
  tunnel.stderr.on("data", onData);
  tunnel.on("exit", (code) =>
    console.log("Туннель закрылся (код " + code + ")."),
  );
}
