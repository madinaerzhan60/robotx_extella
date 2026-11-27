import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  // Let the phone open the dev server by the laptop's Wi-Fi IP (and through a tunnel).
  allowedDevOrigins: [
    "192.168.*.*",
    "10.*.*.*",
    "172.*.*.*",
    "*.trycloudflare.com",
  ],
};
export default config;
