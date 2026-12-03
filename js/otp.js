/*
 * otp.js — TOTP (RFC 6238) / HOTP (RFC 4226) and Steam Guard codes.
 * Pure Web Crypto, no dependencies. Works in browsers and in Node 18+.
 */
(function (root) {
  "use strict";

  const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const STEAM_CHARS = "23456789BCDFGHJKMNPQRTVWXY";
  const ALGOS = { SHA1: "SHA-1", SHA256: "SHA-256", SHA512: "SHA-512" };

  function cleanSecret(str) {
    return String(str || "").toUpperCase().replace(/[\s=-]/g, "");
  }

  function base32Decode(str) {
    const s = cleanSecret(str);
    if (!s) throw new Error("ERR_SECRET_EMPTY");
    let bits = 0, val = 0;
    const out = [];
    for (const c of s) {
      const i = B32.indexOf(c);
      if (i < 0) throw new Error("ERR_SECRET_CHAR");
      val = (val << 5) | i;
      bits += 5;
      if (bits >= 8) {
        bits -= 8;
        out.push((val >>> bits) & 255);
        val &= (1 << bits) - 1;
      }
    }
    return new Uint8Array(out);
  }

  function normAlgo(a) {
    const k = String(a || "SHA1").toUpperCase().replace(/[^A-Z0-9]/g, "");
    return ALGOS[k] ? k : "SHA1";
  }

  async function hmac(algo, keyBytes, counter) {
    const msg = new ArrayBuffer(8);
    const dv = new DataView(msg);
    dv.setUint32(0, Math.floor(counter / 2 ** 32));
    dv.setUint32(4, counter >>> 0);
    const subtle = (root.crypto || globalThis.crypto).subtle;
    const key = await subtle.importKey("raw", keyBytes, { name: "HMAC", hash: ALGOS[normAlgo(algo)] }, false, ["sign"]);
    return new Uint8Array(await subtle.sign("HMAC", key, msg));
  }

  function truncate(h) {
    const o = h[h.length - 1] & 15;
    return ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  }

  /** Generate a code for one account. acc: {secret, type, algo, digits, period, counter} */
  async function generate(acc, nowMs) {
    const type = acc.type || "totp";
    const period = acc.period || 30;
    const now = nowMs == null ? Date.now() : nowMs;
    const counter = type === "hotp" ? (acc.counter || 0) : Math.floor(now / 1000 / period);
    const algo = type === "steam" ? "SHA1" : acc.algo;
    const bin = truncate(await hmac(algo, base32Decode(acc.secret), counter));
    if (type === "steam") {
      let n = bin, code = "";
      for (let i = 0; i < 5; i++) { code += STEAM_CHARS[n % STEAM_CHARS.length]; n = Math.floor(n / STEAM_CHARS.length); }
      return code;
    }
    const digits = acc.digits || 6;
    return String(bin % 10 ** digits).padStart(digits, "0");
  }

  function secondsLeft(acc, nowMs) {
    const period = acc.period || 30;
    const now = nowMs == null ? Date.now() : nowMs;
    return period - (Math.floor(now / 1000) % period);
  }

  /** Parse an otpauth:// URI (totp, hotp, steam). */
  function parseUri(uri) {
    const m = String(uri).trim().match(/^otpauth:\/\/(totp|hotp|steam)\/([^?]*)\??(.*)$/i);
    if (!m) throw new Error("ERR_URI");
    let type = m[1].toLowerCase();
    const p = new URLSearchParams(m[3]);
    const label = decodeURIComponent(m[2] || "");
    const secret = cleanSecret(p.get("secret"));
    if (!secret) throw new Error("ERR_URI_SECRET");
    let issuer = p.get("issuer") || "";
    let user = label;
    if (label.includes(":")) {
      const i = label.indexOf(":");
      if (!issuer) issuer = label.slice(0, i).trim();
      user = label.slice(i + 1).trim();
    }
    if ((p.get("encoder") || "").toLowerCase() === "steam") type = "steam";
    return {
      type,
      issuer: issuer || user || "Hesap",
      user: issuer ? user : "",
      secret,
      algo: normAlgo(p.get("algorithm")),
      digits: type === "steam" ? 5 : parseInt(p.get("digits") || "6", 10),
      period: parseInt(p.get("period") || "30", 10),
      counter: parseInt(p.get("counter") || "0", 10),
    };
  }

  /** Build an otpauth:// URI back from an account (for export / QR transfer). */
  function buildUri(acc) {
    const type = acc.type === "steam" ? "totp" : (acc.type || "totp");
    const label = encodeURIComponent(acc.issuer) + (acc.user ? ":" + encodeURIComponent(acc.user) : "");
    const p = new URLSearchParams({ secret: acc.secret, issuer: acc.issuer });
    if (acc.algo && acc.algo !== "SHA1") p.set("algorithm", acc.algo);
    if (acc.digits && acc.digits !== 6 && acc.type !== "steam") p.set("digits", acc.digits);
    if (acc.period && acc.period !== 30) p.set("period", acc.period);
    if (acc.type === "hotp") p.set("counter", acc.counter || 0);
    if (acc.type === "steam") p.set("encoder", "steam");
    return "otpauth://" + type + "/" + label + "?" + p.toString();
  }

  const api = { base32Decode, cleanSecret, generate, secondsLeft, parseUri, buildUri, normAlgo };
  root.OTP = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : globalThis);
