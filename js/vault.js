/*
 * vault.js — encrypted account storage.
 * Accounts are encrypted with AES-256-GCM. The key is derived from the
 * master password with PBKDF2-SHA256. Nothing leaves the device.
 */
(function (root) {
  "use strict";

  const STORE = "dogrulayici_vault_v2";
  const LEGACY_STORE = "dogrulayici_kasa_v1"; // first version of the app
  const ITERATIONS = 600000;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const subtle = () => (root.crypto || globalThis.crypto).subtle;
  const rand = n => (root.crypto || globalThis.crypto).getRandomValues(new Uint8Array(n));

  function b64(u8) { let s = ""; for (const b of u8) s += String.fromCharCode(b); return btoa(s); }
  function unb64(s) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }

  async function deriveKey(password, salt, iterations) {
    const base = await subtle().importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
    return subtle().deriveKey({ name: "PBKDF2", salt, iterations, hash: "SHA-256" },
      base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }

  let key = null, salt = null;

  async function seal(accounts) {
    const iv = rand(12);
    const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(accounts))));
    return JSON.stringify({ app: "raven-2fa", v: 2, kdf: { name: "PBKDF2-SHA256", iter: ITERATIONS, salt: b64(salt) }, iv: b64(iv), data: b64(ct) });
  }

  /** Accounts from version 1 of the app used {name, secret, algo:"SHA-1", ...}. */
  function migrate(list) {
    return list.map(a => a.issuer ? a : {
      id: a.id || newId(),
      type: "totp",
      issuer: a.name || "Hesap",
      user: "",
      secret: a.secret,
      algo: String(a.algo || "SHA1").replace("-", ""),
      digits: a.digits || 6,
      period: a.period || 30,
    });
  }

  /** Decrypt a vault/backup JSON string. Accepts v2 and the legacy v1 format. */
  async function decrypt(password, raw) {
    const v = JSON.parse(raw);
    let s, iter;
    if (v.v === 2 && v.kdf) { s = unb64(v.kdf.salt); iter = v.kdf.iter; }
    else if (v.salt) { s = unb64(v.salt); iter = 250000; }
    else throw new Error("ERR_BACKUP_FORMAT");
    const k = await deriveKey(password, s, iter);
    const pt = await subtle().decrypt({ name: "AES-GCM", iv: unb64(v.iv) }, k, unb64(v.data));
    return { accounts: migrate(JSON.parse(dec.decode(pt))), legacy: !(v.v === 2), key: k, salt: s, iter };
  }

  function isBackup(raw) {
    try { const v = JSON.parse(raw); return !!(v.iv && v.data && (v.salt || v.kdf)); } catch { return false; }
  }

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  const Vault = {
    exists() { return !!(localStorage.getItem(STORE) || localStorage.getItem(LEGACY_STORE)); },
    isOpen() { return !!key; },

    async create(password) {
      salt = rand(16);
      key = await deriveKey(password, salt, ITERATIONS);
      await this.save([]);
    },

    async open(password) {
      const raw = localStorage.getItem(STORE) || localStorage.getItem(LEGACY_STORE);
      const r = await decrypt(password, raw); // throws on wrong password
      if (r.legacy || r.iter !== ITERATIONS) {
        // Upgrade old vaults to the current format and iteration count.
        salt = rand(16);
        key = await deriveKey(password, salt, ITERATIONS);
        await this.save(r.accounts);
        localStorage.removeItem(LEGACY_STORE);
      } else { key = r.key; salt = r.salt; }
      return r.accounts;
    },

    async save(accounts) {
      if (!key) throw new Error("ERR_LOCKED");
      localStorage.setItem(STORE, await seal(accounts));
    },

    async changePassword(oldPw, newPw) {
      const accounts = await decrypt(oldPw, localStorage.getItem(STORE)).then(r => r.accounts);
      salt = rand(16);
      key = await deriveKey(newPw, salt, ITERATIONS);
      await this.save(accounts);
    },

    lock() { key = null; salt = null; },

    exportRaw() { return localStorage.getItem(STORE); },

    /** Read a backup file. Returns its accounts; the current vault is not touched. */
    async readBackup(password, raw) {
      if (!isBackup(raw)) throw new Error("ERR_BACKUP_FORMAT");
      return (await decrypt(password, raw)).accounts;
    },

    wipe() { localStorage.removeItem(STORE); localStorage.removeItem(LEGACY_STORE); this.lock(); },

    isBackup, newId,
  };

  root.Vault = Vault;
})(typeof self !== "undefined" ? self : globalThis);
