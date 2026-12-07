import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const OUTPUT_PATH = path.join("docs", "signage", "qr-culturas-vivas.svg");
const targetUrl = process.argv[2];
if (!targetUrl) {
  console.error("Usage: node scripts/generate-qr.mjs <URL>");
  process.exit(1);
}

try {
  const QRCode = (await import("qrcode")).default;
  const svg = await QRCode.toString(targetUrl, {
    type: "svg",
    margin: 2,
    errorCorrectionLevel: "M",
  });
  mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  writeFileSync(OUTPUT_PATH, svg, "utf8");
  console.log(`Vector QR code written to ${OUTPUT_PATH} for:`, targetUrl);
} catch (err) {
  console.error("Failed to generate QR code. Ensure 'qrcode' is installed: npm i -D qrcode");
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
