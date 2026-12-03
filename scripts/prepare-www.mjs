// Copies the web app into www/, the folder the Windows (Electron) and
// Android (Capacitor) builds package. Usage: node scripts/prepare-www.mjs
import { cp, rm, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const www = root + "www";
const items = ["index.html", "manifest.webmanifest", "sw.js", "css", "js", "data", "icons", "vendor"];

await rm(www, { recursive: true, force: true });
await mkdir(www);
for (const item of items) await cp(root + item, www + "/" + item, { recursive: true });
await rm(www + "/vendor/README.md", { force: true });
console.log("www/ ready");
