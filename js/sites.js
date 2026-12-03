/*
 * sites.js — offline catalog of sites that support authenticator apps.
 * The built-in list lives in data/sites.js. The full list comes from
 * 2FA Directory (https://2fa.directory, MIT licence, by 2factorauth):
 * the GitHub Pages workflow bakes it in at deploy time, and the
 * "Update site list" button can refresh it on demand.
 */
(function (root) {
  "use strict";

  const CACHE = "dogrulayici_sites_v1";
  const API = "https://api.2fa.directory/v3/totp.json";
  let sites = [];

  function norm(s) {
    return String(s || "").toLocaleLowerCase("tr").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i");
  }

  /** Turn 2FA Directory JSON (v3 array or v4 object) into [{name, domain, doc, keywords}]. */
  function fromDirectory(json) {
    const out = [];
    const push = (name, o) => {
      if (!o) return;
      const domain = o.domain || o.url || "";
      const label = name || o.name || domain.split(".")[0];
      if (!label) return;
      out.push({ name: label.charAt(0).toUpperCase() + label.slice(1), domain, doc: o.documentation || o.recovery || "", keywords: o.keywords || [] });
    };
    if (Array.isArray(json)) for (const e of json) Array.isArray(e) ? push(e[0], e[1]) : push(e.name, e);
    else if (json && typeof json === "object") for (const [domain, o] of Object.entries(json)) push(o.name, Object.assign({ domain }, o));
    return out;
  }

  function fromBuiltIn(list) {
    return (list || []).map(([name, domain, type, doc]) => ({ name, domain, type: type || "totp", doc: doc || "", keywords: [] }));
  }

  function load() {
    const builtIn = fromBuiltIn(root.SITE_DATA);
    let extra = [];
    try { extra = JSON.parse(localStorage.getItem(CACHE) || "[]"); } catch { extra = []; }
    if (root.SITE_DATA_FULL) extra = extra.length ? extra : fromDirectory(root.SITE_DATA_FULL);
    // Merge: built-in entries win (they carry types like Steam), directory fills the rest.
    const seen = new Map();
    for (const s of builtIn) seen.set(norm(s.domain || s.name), s);
    for (const s of extra) {
      const k = norm(s.domain || s.name);
      if (seen.has(k)) { const b = seen.get(k); if (!b.doc && s.doc) b.doc = s.doc; }
      else seen.set(k, s);
    }
    sites = [...seen.values()].map(s => Object.assign(s, { _n: norm(s.name), _d: norm(s.domain), _k: s.keywords.map(norm) }));
    return sites.length;
  }

  function search(q, limit) {
    const n = norm(q).trim();
    if (!n) return [];
    const scored = [];
    for (const s of sites) {
      let score = 0;
      if (s._n === n) score = 100;
      else if (s._n.startsWith(n)) score = 80;
      else if (s._d.startsWith(n)) score = 70;
      else if (s._n.split(/[\s.\-]+/).some(w => w.startsWith(n))) score = 60;
      else if (s._k.some(k => k.startsWith(n))) score = 50;
      else if (s._n.includes(n) || s._d.includes(n)) score = 30;
      if (score) scored.push([score - s.name.length / 100, s]);
    }
    return scored.sort((a, b) => b[0] - a[0]).slice(0, limit || 8).map(x => x[1]);
  }

  function guideUrl(site) {
    if (site.doc) return site.doc;
    return "https://www.google.com/search?q=" + encodeURIComponent(site.name + " two-factor authentication authenticator app");
  }

  /** Download the full list from 2FA Directory and cache it. Returns the count. */
  async function update() {
    const res = await fetch(API, { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const list = fromDirectory(await res.json());
    if (!list.length) throw new Error("empty");
    localStorage.setItem(CACHE, JSON.stringify(list.map(({ name, domain, doc, keywords }) => ({ name, domain, doc, keywords }))));
    return load();
  }

  root.Sites = { load, search, guideUrl, update, count: () => sites.length, fromDirectory };
  if (typeof module !== "undefined" && module.exports) module.exports = root.Sites;
})(typeof self !== "undefined" ? self : globalThis);
