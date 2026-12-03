/* app.js — user interface of Raven 2FA Authenticator */
(function () {
  "use strict";

  const VERSION = "1.0.0";
  const SETTINGS_KEY = "dogrulayici_settings";
  const $ = id => document.getElementById(id);
  const t = (k, v) => I18N.t(k, v);

  let accounts = [];
  let settings = { lang: "", theme: "auto", lock: 2 };
  let picked = null;        // site chosen in the add flow (or null for manual)
  let editing = null;       // account being edited
  let stopCamera = null;
  let lastActivity = Date.now();
  let hiddenAt = 0;
  let pendingImport = null; // { raw, mode: "merge" | "create" }
  const ui = new WeakMap();  // account -> its row elements (kept out of the saved data)

  // ---------- helpers ----------
  function errText(e) {
    const m = (e && e.message) || String(e);
    return /^ERR_/.test(m) ? t(m) : m;
  }

  function toast(text) {
    const el = $("toast");
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove("show"), 1800);
  }

  function hue(str) {
    let h = 0;
    for (const c of String(str).toLowerCase()) h = (h * 31 + c.codePointAt(0)) % 360;
    return h;
  }

  function avatar(name) {
    const el = document.createElement("div");
    el.className = "avatar";
    el.style.setProperty("--h", hue(name));
    el.textContent = (String(name).trim()[0] || "?").toLocaleUpperCase();
    el.setAttribute("aria-hidden", "true");
    return el;
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function icon(path) {
    const ns = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(ns, "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("aria-hidden", "true");
    s.innerHTML = path; // static, trusted markup only
    return s;
  }

  function formatCode(code, type) {
    if (type === "steam") return code;
    if (code.length === 6) return code.slice(0, 3) + " " + code.slice(3);
    if (code.length === 8) return code.slice(0, 4) + " " + code.slice(4);
    return code;
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const ta = el("textarea"); ta.value = text; document.body.appendChild(ta);
      ta.select(); document.execCommand("copy"); ta.remove();
    }
    toast(t("copied"));
  }

  function saveSettings() { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }

  function applyTheme() { document.documentElement.dataset.theme = settings.theme || "auto"; }

  function setLang(lang) {
    settings.lang = lang;
    saveSettings();
    I18N.set(lang);
    $("langToggle").textContent = lang === "tr" ? "English" : "Türkçe";
    $("aboutText").textContent = t("about", { v: VERSION });
    updateSitesInfo();
    if (!$("lock").hidden) showLock();
    if (Vault.isOpen()) render();
  }

  function updateSitesInfo() {
    const n = Sites.count();
    $("sitesInfo").textContent = t("sitesInfo", { n });
    $("siteCount").textContent = t("siteCount", { n });
  }

  // ---------- lock screen ----------
  function showLock() {
    if (stopCamera) { stopCamera(); stopCamera = null; }
    document.querySelectorAll("dialog[open]").forEach(d => d.close());
    Vault.lock();
    accounts = [];
    $("list").textContent = "";
    $("home").hidden = true;
    $("lock").hidden = false;
    const first = !Vault.exists();
    $("pw2Wrap").hidden = !first;
    $("pw2").required = first;
    $("pw1").autocomplete = first ? "new-password" : "current-password";
    $("lockHint").textContent = first ? t("firstRunHint") : t("unlockHint");
    $("unlockBtn").textContent = first ? t("create") : t("unlock");
    $("lockErr").textContent = "";
    $("pw1").value = $("pw2").value = "";
    setTimeout(() => $("pw1").focus(), 50);
  }

  $("lockForm").addEventListener("submit", async e => {
    e.preventDefault();
    const pw = $("pw1").value;
    $("lockErr").textContent = "";
    if (!window.crypto || !crypto.subtle) { $("lockErr").textContent = t("ERR_NO_CRYPTO"); return; }
    $("unlockBtn").disabled = true;
    try {
      if (!Vault.exists()) {
        if (pw.length < 8) throw new Error("ERR_PW_SHORT");
        if (pw !== $("pw2").value) throw new Error("ERR_PW_MATCH");
        await Vault.create(pw);
        accounts = [];
      } else {
        try { accounts = await Vault.open(pw); }
        catch { throw new Error("ERR_PW_WRONG"); }
      }
      showHome();
    } catch (err) {
      $("lockErr").textContent = errText(err);
    } finally { $("unlockBtn").disabled = false; }
  });

  $("langToggle").addEventListener("click", () => setLang(settings.lang === "tr" ? "en" : "tr"));
  $("lockImport").addEventListener("click", () => {
    if (Vault.exists()) { toast(t("unlockFirst")); return; }
    $("backupFile").click();
  });

  // ---------- home ----------
  function showHome() {
    $("lock").hidden = true;
    $("home").hidden = false;
    lastActivity = Date.now();
    render();
  }

  function render() {
    const list = $("list");
    list.textContent = "";
    const q = $("filter").value.trim().toLocaleLowerCase();
    const shown = accounts.filter(a => !q || (a.issuer + " " + (a.user || "")).toLocaleLowerCase().includes(q));
    $("empty").hidden = accounts.length > 0;
    $("timer").hidden = accounts.length === 0;
    for (const a of shown) {
      const row = el("div", "acc");
      row.setAttribute("role", "listitem");
      const main = el("button", "acc-main");
      main.type = "button";
      main.setAttribute("aria-label", t("copyCodeFor", { name: a.issuer }));
      const text = el("div", "acc-text");
      text.append(el("div", "acc-name", a.issuer), el("div", "acc-user", a.user || ""));
      const codeBox = el("div", "acc-code");
      const code = el("div", "code", "••• •••");
      const next = el("div", "next", "");
      codeBox.append(code, next);
      main.append(avatar(a.issuer), text, codeBox);
      main.addEventListener("click", () => { if (main.dataset.code) copy(main.dataset.code); });
      row.append(main);

      if (a.type === "hotp") {
        const r = el("button", "icon-btn");
        r.type = "button";
        r.setAttribute("aria-label", t("nextHotp"));
        r.append(icon('<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>'));
        r.addEventListener("click", async () => { a.counter = (a.counter || 0) + 1; await Vault.save(accounts); tick(); });
        row.append(r);
      }
      const more = el("button", "icon-btn");
      more.type = "button";
      more.setAttribute("aria-label", t("editAccountFor", { name: a.issuer }));
      more.append(icon('<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>'));
      more.addEventListener("click", () => openEdit(a));
      row.append(more);

      ui.set(a, { main, code, next });
      list.append(row);
    }
    tick();
  }

  async function tick() {
    if (!Vault.isOpen()) return;
    const now = Date.now();
    const left30 = 30 - (Math.floor(now / 1000) % 30);
    const bar = $("bar");
    bar.style.transform = "scaleX(" + (left30 / 30) + ")";
    bar.classList.toggle("soon", left30 <= 5);
    $("timerText").textContent = t("newCodesIn", { s: left30 });
    for (const a of accounts) {
      const u = ui.get(a);
      if (!u || !u.code.isConnected) continue;
      try {
        const c = await OTP.generate(a, now);
        u.main.dataset.code = c;
        u.code.textContent = formatCode(c, a.type);
        if (a.type === "hotp") { u.next.textContent = "#" + (a.counter || 0); continue; }
        const left = OTP.secondsLeft(a, now);
        u.code.classList.toggle("soon", left <= 5);
        if (left <= 5) {
          const n = await OTP.generate(a, now + (a.period || 30) * 1000);
          u.next.textContent = t("next") + " " + formatCode(n, a.type);
        } else {
          u.next.textContent = (a.period || 30) !== 30 ? t("sec", { s: left }) : "";
        }
      } catch { u.code.textContent = t("invalid"); }
    }
    // auto-lock on inactivity
    const mins = Number(settings.lock) || 0;
    if (mins && now - lastActivity > mins * 60000) showLock();
  }

  setInterval(tick, 1000);
  ["pointerdown", "keydown", "touchstart"].forEach(ev => document.addEventListener(ev, () => { lastActivity = Date.now(); }, { passive: true }));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    const mins = Number(settings.lock) || 0;
    if (Vault.isOpen() && mins && hiddenAt && Date.now() - hiddenAt > mins * 60000) showLock();
    else tick();
  });

  $("searchBtn").addEventListener("click", () => {
    const bar = $("searchBar");
    bar.hidden = !bar.hidden;
    if (!bar.hidden) $("filter").focus(); else { $("filter").value = ""; render(); }
  });
  $("filter").addEventListener("input", render);
  $("lockBtn").addEventListener("click", showLock);
  $("addBtn").addEventListener("click", openAdd);
  $("addBtnTop").addEventListener("click", openAdd);
  $("settingsBtn").addEventListener("click", openSettings);

  document.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => b.closest("dialog").close()));
  document.querySelectorAll("dialog").forEach(d => d.addEventListener("click", e => { if (e.target === d) d.close(); }));

  // ---------- add account ----------
  function openAdd() {
    picked = null;
    $("siteQuery").value = "";
    showFind();
    $("addDlg").showModal();
    setTimeout(() => $("siteQuery").focus(), 50);
  }

  function showFind() {
    stopCam();
    $("stepFind").hidden = false;
    $("stepSetup").hidden = true;
    $("addBack").hidden = true;
    renderResults();
  }

  function renderResults() {
    const box = $("siteResults");
    box.textContent = "";
    const q = $("siteQuery").value;
    const items = q.trim() ? Sites.search(q, 8) : (self.SITE_DATA || []).slice(0, 6).map(([name, domain, type]) => ({ name, domain, type }));
    if (!q.trim()) box.append(el("p", "muted small", t("popular")));
    if (q.trim() && !items.length) box.append(el("p", "muted small", t("noResults")));
    for (const s of items) {
      const b = el("button", "result");
      b.type = "button";
      b.setAttribute("role", "option");
      const tx = el("div", "acc-text");
      tx.append(el("div", "", s.name), el("div", "acc-user", s.domain || ""));
      b.append(avatar(s.name), tx);
      b.addEventListener("click", () => pick(s));
      box.append(b);
    }
  }

  $("siteQuery").addEventListener("input", renderResults);
  $("siteQuery").addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); const first = $("siteResults").querySelector(".result"); if (first) first.click(); }
  });
  $("manualBtn").addEventListener("click", () => pick(null));
  $("scanAnyBtn").addEventListener("click", () => { pick(null); startCam(); });
  $("addBack").addEventListener("click", showFind);
  $("addDlg").addEventListener("close", stopCam);

  function pick(site) {
    picked = site;
    $("stepFind").hidden = true;
    $("stepSetup").hidden = false;
    $("addBack").hidden = false;
    $("addErr").textContent = "";
    $("secret").value = "";
    $("user").value = "";
    $("issuer").value = site ? site.name : "";
    $("type").value = site && site.type === "steam" ? "steam" : "totp";
    $("algo").value = "SHA1"; $("digits").value = "6"; $("period").value = "30";
    const pk = $("picked");
    pk.textContent = "";
    if (site) {
      const tx = el("div", "acc-text");
      tx.append(el("div", "acc-name", site.name), el("div", "acc-user", site.domain || ""));
      pk.append(avatar(site.name), tx);
      $("guideLink").hidden = false;
      $("guideLink").href = Sites.guideUrl(site);
      $("guideText").textContent = t("openGuide", { name: site.name });
    } else {
      pk.append(el("div", "acc-name", t("manualTitle")));
      $("guideLink").hidden = true;
    }
    setTimeout(() => (site ? $("secret") : $("issuer")).focus(), 50);
  }

  function fillFromUri(text) {
    const p = OTP.parseUri(text);
    $("secret").value = p.secret;
    if (!picked || !$("issuer").value) $("issuer").value = p.issuer;
    if (p.user) $("user").value = p.user;
    $("type").value = p.type;
    $("algo").value = p.algo;
    $("digits").value = String(p.digits || 6);
    $("period").value = String(p.period || 30);
    if (p.type === "hotp") $("addDlg").dataset.counter = p.counter || 0;
  }

  async function importMany(list) {
    const fresh = list.filter(a => !accounts.some(x => x.secret === a.secret));
    if (!fresh.length) { toast(t("nothingNew")); return; }
    if (!confirm(t("confirmImportMany", { n: fresh.length }))) return;
    for (const a of fresh) accounts.push(Object.assign({ id: Vault.newId() }, a));
    await Vault.save(accounts);
    $("addDlg").close();
    render();
    toast(t("imported", { n: fresh.length }));
  }

  async function handleQr(text) {
    $("addErr").textContent = "";
    if (!text) { $("addErr").textContent = t("ERR_QR_NOTFOUND"); return; }
    const migration = QR.parseMigration(text);
    if (migration) { await importMany(migration); return; }
    try {
      if (/^otpauth:/i.test(text)) { fillFromUri(text); toast(t("qrRead")); return; }
      OTP.base32Decode(text); $("secret").value = OTP.cleanSecret(text); toast(t("qrRead"));
    } catch { $("addErr").textContent = t("ERR_QR_NOT_OTP"); }
  }

  async function startCam() {
    $("addErr").textContent = "";
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $("addErr").textContent = t("ERR_CAMERA"); return; }
    if (!QR.supported()) { $("addErr").textContent = t("ERR_QR_UNSUPPORTED"); return; }
    $("camera").hidden = false;
    try {
      stopCamera = await QR.scanCamera($("video"), (text, err) => {
        stopCamera = null;
        $("camera").hidden = true;
        if (err) $("addErr").textContent = errText(err); else handleQr(text);
      });
    } catch {
      $("camera").hidden = true;
      $("addErr").textContent = t("ERR_CAMERA");
    }
  }

  function stopCam() {
    if (stopCamera) { stopCamera(); stopCamera = null; }
    $("camera").hidden = true;
  }

  $("camBtn").addEventListener("click", startCam);
  $("camStop").addEventListener("click", stopCam);
  $("imgBtn").addEventListener("click", () => {
    if (!QR.supported()) { $("addErr").textContent = t("ERR_QR_UNSUPPORTED"); return; }
    $("qrFile").click();
  });
  $("qrFile").addEventListener("change", async e => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    try { await handleQr(await QR.decodeFile(f)); }
    catch (err) { $("addErr").textContent = errText(err); }
  });
  // Pasting a whole otpauth:// link into the key field fills everything.
  $("secret").addEventListener("input", () => {
    const v = $("secret").value.trim();
    if (/^otpauth-migration:/i.test(v)) { const l = QR.parseMigration(v); if (l) importMany(l); return; }
    if (/^otpauth:/i.test(v)) { try { fillFromUri(v); } catch (err) { $("addErr").textContent = errText(err); } }
  });

  $("stepSetup").addEventListener("submit", async e => {
    e.preventDefault();
    $("addErr").textContent = "";
    try {
      const issuer = $("issuer").value.trim();
      if (!issuer) throw new Error("ERR_NAME");
      const secret = OTP.cleanSecret($("secret").value);
      if (OTP.base32Decode(secret).length < 10) throw new Error("ERR_SECRET_SHORT");
      if (accounts.some(a => a.secret === secret)) throw new Error("ERR_DUPLICATE");
      const type = $("type").value;
      const acc = {
        id: Vault.newId(), type, issuer, user: $("user").value.trim(), secret,
        algo: $("algo").value, digits: type === "steam" ? 5 : Number($("digits").value),
        period: Math.min(300, Math.max(5, Number($("period").value) || 30)),
      };
      if (type === "hotp") acc.counter = Number($("addDlg").dataset.counter || 0);
      await OTP.generate(acc); // make sure it works before saving
      accounts.push(acc);
      await Vault.save(accounts);
      $("addDlg").close();
      render();
      toast(t("added", { name: issuer }));
    } catch (err) { $("addErr").textContent = errText(err); }
  });

  // ---------- edit ----------
  function openEdit(a) {
    editing = a;
    $("editIssuer").value = a.issuer;
    $("editUser").value = a.user || "";
    $("editSecret").hidden = true;
    $("editSecret").textContent = "";
    $("revealBtn").hidden = false;
    $("editDlg").showModal();
  }

  $("revealBtn").addEventListener("click", () => {
    if (!confirm(t("confirmReveal"))) return;
    $("editSecret").textContent = editing.secret.replace(/(.{4})/g, "$1 ").trim();
    $("editSecret").hidden = false;
    $("revealBtn").hidden = true;
  });

  $("editForm").addEventListener("submit", async e => {
    e.preventDefault();
    const issuer = $("editIssuer").value.trim();
    if (!issuer) return;
    editing.issuer = issuer;
    editing.user = $("editUser").value.trim();
    await Vault.save(accounts);
    $("editDlg").close();
    render();
  });

  $("deleteBtn").addEventListener("click", async () => {
    if (!confirm(t("confirmDelete", { name: editing.issuer }))) return;
    accounts = accounts.filter(a => a !== editing);
    await Vault.save(accounts);
    $("editDlg").close();
    render();
    toast(t("deleted"));
  });

  // ---------- settings ----------
  function openSettings() {
    $("setLang").value = settings.lang;
    $("setTheme").value = settings.theme;
    $("setLock").value = String(settings.lock);
    $("pwErr").textContent = "";
    $("pwForm").reset();
    updateSitesInfo();
    $("settingsDlg").showModal();
  }

  $("setLang").addEventListener("change", e => setLang(e.target.value));
  $("setTheme").addEventListener("change", e => { settings.theme = e.target.value; saveSettings(); applyTheme(); });
  $("setLock").addEventListener("change", e => { settings.lock = Number(e.target.value); saveSettings(); });

  $("exportBtn").addEventListener("click", () => {
    const blob = new Blob([Vault.exportRaw()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "raven-2fa-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(t("backupSaved"));
  });

  $("importBtn").addEventListener("click", () => $("backupFile").click());

  $("backupFile").addEventListener("change", async e => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    const raw = await f.text();
    if (!Vault.isBackup(raw)) { toast(t("ERR_BACKUP_FORMAT")); return; }
    pendingImport = { raw, mode: Vault.isOpen() ? "merge" : "create" };
    $("promptTitle").textContent = t("importBackup");
    $("promptText").textContent = pendingImport.mode === "create" ? t("importCreateText") : t("importMergeText");
    $("promptErr").textContent = "";
    $("promptPw").value = "";
    $("promptDlg").showModal();
  });

  $("promptForm").addEventListener("submit", async e => {
    e.preventDefault();
    const pw = $("promptPw").value;
    let list;
    try { list = await Vault.readBackup(pw, pendingImport.raw); }
    catch { $("promptErr").textContent = t("ERR_PW_WRONG"); return; }
    if (pendingImport.mode === "create") {
      await Vault.create(pw);
      accounts = list;
      await Vault.save(accounts);
      $("promptDlg").close();
      showHome();
      toast(t("imported", { n: list.length }));
    } else {
      const fresh = list.filter(a => !accounts.some(x => x.secret === a.secret));
      accounts.push(...fresh);
      await Vault.save(accounts);
      $("promptDlg").close();
      render();
      toast(fresh.length ? t("imported", { n: fresh.length }) : t("nothingNew"));
    }
    pendingImport = null;
  });

  $("pwForm").addEventListener("submit", async e => {
    e.preventDefault();
    $("pwErr").textContent = "";
    const np = $("newPw").value;
    if (np.length < 8) { $("pwErr").textContent = t("ERR_PW_SHORT"); return; }
    if (np !== $("newPw2").value) { $("pwErr").textContent = t("ERR_PW_MATCH"); return; }
    try { await Vault.changePassword($("oldPw").value, np); }
    catch { $("pwErr").textContent = t("ERR_PW_WRONG"); return; }
    $("pwForm").reset();
    toast(t("pwChanged"));
  });

  $("updateSitesBtn").addEventListener("click", async () => {
    const b = $("updateSitesBtn");
    b.disabled = true;
    try { const n = await Sites.update(); updateSitesInfo(); toast(t("sitesUpdated", { n })); }
    catch { toast(t("updateFailed")); }
    finally { b.disabled = false; }
  });

  $("wipeBtn").addEventListener("click", () => {
    if (!confirm(t("confirmWipe1"))) return;
    if (!confirm(t("confirmWipe2"))) return;
    Vault.wipe();
    showLock();
  });

  // ---------- start ----------
  try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}")); } catch { /* defaults */ }
  if (!settings.lang) settings.lang = (navigator.language || "tr").toLowerCase().startsWith("tr") ? "tr" : "en";
  applyTheme();
  Sites.load();
  setLang(settings.lang);
  showLock();

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
