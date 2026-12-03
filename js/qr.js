/*
 * qr.js — QR reading (camera or image) and Google Authenticator import.
 * Uses the browser's built-in BarcodeDetector when present, otherwise the
 * optional vendor/jsQR.js library (downloaded automatically by the GitHub
 * Pages workflow; see vendor/README.md).
 */
(function (root) {
  "use strict";

  let detector = null;
  function nativeDetector() {
    if (detector) return detector;
    if ("BarcodeDetector" in root) {
      try { detector = new root.BarcodeDetector({ formats: ["qr_code"] }); } catch { detector = null; }
    }
    return detector;
  }

  function supported() { return !!(nativeDetector() || root.jsQR); }

  const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;

  /** Decode a QR code from an <img>, <video>, ImageBitmap or canvas. Returns text or null. */
  async function decode(source, w, h) {
    const d = nativeDetector();
    if (d) {
      try {
        const codes = await d.detect(source);
        if (codes.length) return codes[0].rawValue;
        if (!root.jsQR) return null;
      } catch { /* fall through to jsQR */ }
    }
    if (!root.jsQR) throw new Error("ERR_QR_UNSUPPORTED");
    const scale = Math.min(1, 1000 / Math.max(w, h));
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const r = root.jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
    return r ? r.data : null;
  }

  async function decodeFile(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return await decode(img, img.naturalWidth, img.naturalHeight);
    } finally { URL.revokeObjectURL(url); }
  }

  /** Start scanning with the camera into a <video>. Calls onResult(text) once. Returns stop(). */
  async function scanCamera(video, onResult) {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    video.srcObject = stream;
    video.setAttribute("playsinline", "");
    await video.play();
    let stopped = false, last = 0;
    const stop = () => { stopped = true; stream.getTracks().forEach(t => t.stop()); video.srcObject = null; };
    const loop = async t => {
      if (stopped) return;
      if (t - last > 250 && video.videoWidth) {
        last = t;
        try {
          const text = await decode(video, video.videoWidth, video.videoHeight);
          if (text && !stopped) { stop(); onResult(text); return; }
        } catch (e) { stop(); onResult(null, e); return; }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    return stop;
  }

  // ---- Google Authenticator "Export accounts" (otpauth-migration://) ----

  const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  function base32Encode(bytes) {
    let bits = 0, val = 0, out = "";
    for (const b of bytes) {
      val = (val << 8) | b; bits += 8;
      while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
    }
    if (bits > 0) out += B32[(val << (5 - bits)) & 31];
    return out;
  }

  function readProto(buf) {
    const fields = [];
    let i = 0;
    const varint = () => {
      let r = 0, shift = 0, b;
      do { b = buf[i++]; r += (b & 127) * 2 ** shift; shift += 7; } while (b & 128);
      return r;
    };
    while (i < buf.length) {
      const tag = varint(), no = Math.floor(tag / 8), wt = tag & 7;
      if (wt === 0) fields.push([no, varint()]);
      else if (wt === 2) { const len = varint(); fields.push([no, buf.subarray(i, i + len)]); i += len; }
      else if (wt === 1) i += 8;
      else if (wt === 5) i += 4;
      else break;
    }
    return fields;
  }

  function parseMigration(uri) {
    const m = String(uri).match(/^otpauth-migration:\/\/offline\?(.*)$/i);
    if (!m) return null;
    const data = new URLSearchParams(m[1]).get("data");
    if (!data) return null;
    const bin = Uint8Array.from(atob(decodeURIComponent(data).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
    const td = new TextDecoder();
    const out = [];
    for (const [no, val] of readProto(bin)) {
      if (no !== 1 || !(val instanceof Uint8Array)) continue;
      const a = { type: "totp", algo: "SHA1", digits: 6, period: 30, issuer: "", user: "", secret: "" };
      for (const [f, v] of readProto(val)) {
        if (f === 1) a.secret = base32Encode(v);
        else if (f === 2) a.user = td.decode(v);
        else if (f === 3) a.issuer = td.decode(v);
        else if (f === 4) a.algo = ({ 2: "SHA256", 3: "SHA512" })[v] || "SHA1";
        else if (f === 5) a.digits = v === 2 ? 8 : 6;
        else if (f === 6) a.type = v === 1 ? "hotp" : "totp";
        else if (f === 7) a.counter = v;
      }
      if (a.user.includes(":") && !a.issuer) { const k = a.user.indexOf(":"); a.issuer = a.user.slice(0, k); a.user = a.user.slice(k + 1); }
      if (!a.issuer) { a.issuer = a.user || "Hesap"; a.user = ""; }
      if (a.secret) out.push(a);
    }
    return out;
  }

  root.QR = { supported, decode, decodeFile, scanCamera, parseMigration, base32Encode };
  if (typeof module !== "undefined" && module.exports) module.exports = root.QR;
})(typeof self !== "undefined" ? self : globalThis);
