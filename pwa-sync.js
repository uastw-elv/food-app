/* Gemeinsamer Speicher für Bewertungen und Importe über ein privates GitHub-Repo.
   Jedes iPhone schreibt nur seine eigene Datei bewertungen/<geraet>.json und liest die der anderen.
   So gibt es keine Schreibkonflikte; je Dokument gewinnt der neueste Stand (siehe pwa.js, Abschnitt 1). */
(() => {
  "use strict";
  const S = window.__rkStore;
  if (!S) return; // läuft auf claude.ai, dort speichert der Katalog selbst
  const CFG = window.__PWA__ || {};
  const LS = {
    get: k => { try { return localStorage.getItem(k) } catch (e) { return null } },
    set: (k, v) => { try { localStorage.setItem(k, v) } catch (e) {} },
    del: k => { try { localStorage.removeItem(k) } catch (e) {} },
  };
  const DIR = "bewertungen";
  const conf = () => { try { return JSON.parse(LS.get("rk-gh") || "null") } catch (e) { return null } };
  const slug = s => (s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "iphone";
  const ownPath = g => `${DIR}/${slug(g.device)}.json`;
  const utf8b64 = str => { const u = new TextEncoder().encode(str); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function api(g, path, opt = {}) {
    const r = await fetch(`https://api.github.com/repos/${g.repo}${path}`, Object.assign({}, opt, {
      cache: "no-store",
      headers: Object.assign({ Authorization: "Bearer " + g.token, Accept: "application/vnd.github+json" }, opt.headers || {}),
    }));
    return r;
  }
  const why = (r, what) => r.status === 401 ? "Der GitHub-Schlüssel ist ungültig oder abgelaufen."
    : r.status === 403 ? `Der Schlüssel darf das Repo nicht ${what}. Beim Schlüssel „Contents: Read and write“ wählen.`
    : r.status === 404 ? "Repo nicht gefunden, oder der Schlüssel hat keinen Zugriff darauf."
    : `GitHub antwortet mit Fehler ${r.status}.`;

  /* ---------- Gemeinsame Haushaltsdaten ----------
     Diese localStorage-Schlüssel gelten für den ganzen Haushalt. Sie laufen über die Sammlung „geteilt“
     (ein Dokument je Schlüssel, neuester Stand gewinnt) und damit über denselben Abgleich wie die Bewertungen.
     Alles andere bleibt nur auf diesem iPhone: Kalorienziel, Gewicht und Trainingstage (wp-settings), Filter,
     Ansicht, Startseite. Persönliche Daten wie ein späterer Kalorienzähler kommen einfach NICHT in diese Liste. */
  const SHARED = { "rk-colls": "Sammlungen", "rk-picks": "Einkauf", "rk-checked": "Einkauf", "rk-persons": "Einkauf",
    "rk-perdish": "Einkauf", "wp-plan": "Wochenplan", "wp-plans": "Wochenplan", "wp-notes": "Wochenplan", "wp-checked": "Wochenplan", "kb-items": "Kühlschrank", "wp-cal": "Kalender",
    "rk-mods": "Zutaten", "rk-zprefs": "Zutaten", "rk-gekocht": "Gekocht" };
  const SHC = "geteilt";
  const proto = Storage.prototype, oSet = proto.setItem, oDel = proto.removeItem;
  const raw = k => { try { return localStorage.getItem(k) } catch (e) { return null } };
  let shared = null, applying = false, shownAt = Date.now(), tQ = null;
  const pend = new Set();
  const dbP = window.claude && window.claude.use ? window.claude.use("db") : Promise.resolve(null);
  const queue = k => { pend.add(k); clearTimeout(tQ); tQ = setTimeout(flush, 400); };
  async function flush() {
    const db = await dbP; if (!db || !shared) return;
    for (const k of [...pend]) { pend.delete(k); const v = raw(k), cur = shared[k] ? shared[k].v : undefined;
      if (cur === v || (cur == null && v == null && k in shared)) continue;
      db.collection(SHC).doc(k).set({ v }); }
  }
  proto.setItem = function (k, v) { oSet.call(this, k, v); if (this === localStorage && k in SHARED && !applying) queue(k); };
  proto.removeItem = function (k) { oDel.call(this, k); if (this === localStorage && k in SHARED && !applying) queue(k); };
  function announce(keys) {
    const what = [...new Set(keys.map(k => SHARED[k]))].join(", ");
    const busy = document.querySelector("dialog[open]") || (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName));
    if (Date.now() - shownAt < 5000 && !busy) { location.reload(); return; } // App gerade geöffnet: gleich neu laden
    let bar = document.querySelector(".pwa-shared");
    if (!bar) { bar = document.createElement("div"); bar.className = "pwa-update pwa-shared"; bar.setAttribute("role", "status");
      bar.innerHTML = `<span></span><button class="btn primary" type="button">Aktualisieren</button>`;
      bar.querySelector("button").onclick = () => location.reload(); document.body.appendChild(bar); }
    bar.querySelector("span").textContent = `Das andere iPhone hat etwas geändert: ${what}.`;
  }
  dbP.then(db => { if (!db) return; db.collection(SHC).onSnapshot(snap => {
    const first = !shared; shared = {}; snap.docs.forEach(d => shared[d.id] = d.data() || {});
    const changed = [];
    for (const k in SHARED) {
      if (!(k in shared)) { if (first && raw(k) != null) queue(k); continue; } // erster Start: bisherige Daten übernehmen
      const v = shared[k].v == null ? null : String(shared[k].v);
      if (raw(k) === v || pend.has(k)) continue;
      applying = true; try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch (e) {} applying = false;
      changed.push(k);
    }
    if (changed.length) announce(changed);
  }); }).catch(() => {});
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") shownAt = Date.now(); });

  /* ---------- Abgleich ---------- */
  let state = { kind: conf() ? "idle" : "off", msg: "", at: LS.get("rk-sync-at") };
  const setState = (kind, msg) => { state = { kind, msg: msg || "", at: kind === "ok" ? new Date().toISOString() : state.at };
    if (kind === "ok") LS.set("rk-sync-at", state.at); render(); };
  let running = null, again = false;

  async function pull(g) {
    const r = await api(g, `/contents/${DIR}?per_page=100`);
    if (r.status === 404) return; // Ordner gibt es noch nicht
    if (!r.ok) throw new Error(why(r, "lesen"));
    const list = await r.json(), mine = ownPath(g), remote = Object.assign({}, S.remote()), seen = new Set();
    for (const f of list) {
      if (f.type !== "file" || !f.name.endsWith(".json")) continue;
      if (f.path === mine) {
        if (LS.get("rk-sync-sha") !== f.sha) { // eigene Datei auf dem Server ist neuer (z. B. nach Neuinstallation)
          const x = await api(g, `/contents/${f.path}`, { headers: { Accept: "application/vnd.github.raw+json" } });
          if (x.ok) { const j = await x.json(); if (S.mergeOwn(j.data)) LS.set("rk-sync-dirty", "1"); LS.set("rk-sync-sha", f.sha); }
        }
        continue;
      }
      seen.add(f.path);
      if (remote[f.path] && remote[f.path].sha === f.sha) continue;
      const x = await api(g, `/contents/${f.path}`, { headers: { Accept: "application/vnd.github.raw+json" } });
      if (!x.ok) throw new Error(why(x, "lesen"));
      const j = await x.json();
      remote[f.path] = { sha: f.sha, device: j.device || f.name, data: j.data || {} };
    }
    for (const p in remote) if (!seen.has(p)) delete remote[p];
    S.setRemote(remote);
  }

  async function push(g) {
    if (!S.dirty()) return;
    const path = ownPath(g);
    const body = sha => JSON.stringify({ message: `Bewertungen von ${g.device}`, sha: sha || undefined,
      content: utf8b64(JSON.stringify({ device: g.device, updated: new Date().toISOString(), data: S.own() }, null, 1)) });
    let r = await api(g, `/contents/${path}`, { method: "PUT", body: body(LS.get("rk-sync-sha")) });
    if (r.status === 409 || r.status === 422) { // sha veraltet oder Datei existiert schon: aktuellen Stand holen, zusammenführen, nochmal
      const x = await api(g, `/contents/${path}`);
      if (x.ok) { const j = await x.json(); try { S.mergeOwn(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(j.content.replace(/\n/g, "")), c => c.charCodeAt(0)))).data) } catch (e) {} LS.set("rk-sync-sha", j.sha); }
      r = await api(g, `/contents/${path}`, { method: "PUT", body: body(LS.get("rk-sync-sha")) });
    }
    if (!r.ok) throw new Error(why(r, "schreiben"));
    const j = await r.json(); LS.set("rk-sync-sha", j.content.sha); S.clean();
  }

  async function sync() {
    const g = conf(); if (!g) { setState("off"); return; }
    if (running) { again = true; return running; }
    if (!navigator.onLine) { setState("wait", "Kein Internet. Änderungen werden später abgeglichen."); return; }
    setState("busy");
    running = (async () => {
      try { await pull(g); await push(g); setState("ok"); }
      catch (e) { setState(e instanceof TypeError ? "wait" : "err", e instanceof TypeError ? "Keine Verbindung zu GitHub. Später nochmal." : e.message); }
      finally { running = null; if (again) { again = false; setTimeout(sync, 500); } }
    })();
    return running;
  }
  let tPush = null;
  window.addEventListener("rk-db-change", () => { if (!conf()) return; render(); clearTimeout(tPush); tPush = setTimeout(sync, 1500); });
  window.addEventListener("online", () => sync());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sync(); });
  setInterval(() => { if (document.visibilityState === "visible") sync(); }, 180000);

  /* ---------- Verbindungslink fürs nächste iPhone ----------
     Enthält Repo + Schlüssel, verschlüsselt mit dem App-Schlüssel (aus dem App-Passwort, siehe pwa.js).
     Ohne das Passwort ist der Link wertlos. Der Teil nach # wird nie an einen Server geschickt. */
  const b64u = {
    enc: u => { let s = ""; for (const b of u) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); },
    dec: s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)),
  };
  const appKey = () => { const s = LS.get("rk-key"); if (!s) throw new Error("nokey");
    return crypto.subtle.importKey("raw", Uint8Array.from(atob(s), c => c.charCodeAt(0)), "AES-GCM", false, ["encrypt", "decrypt"]); };
  const CODE_RE = /verbinden=1\.([A-Za-z0-9_-]{40,})/;
  async function makeLink(g) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await appKey(), new TextEncoder().encode(JSON.stringify({ r: g.repo, t: g.token }))));
    const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
    return location.origin + location.pathname + "#verbinden=1." + b64u.enc(all);
  }
  async function readLink(text) { // null = kein Code im Text; wirft, wenn der Code nicht passt
    const m = CODE_RE.exec(text || ""); if (!m) return null;
    const u = b64u.dec(m[1]);
    const j = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.subarray(0, 12) }, await appKey(), u.subarray(12))));
    if (!j || !j.r || !j.t) throw new Error("bad");
    return { repo: j.r, token: j.t };
  }
  const standalone = () => navigator.standalone === true || (window.matchMedia && matchMedia("(display-mode: standalone)").matches);

  /* ---------- Oberfläche: Knopf im Kopf + Einstellungen ---------- */
  const LABEL = { off: "Nur auf diesem iPhone", idle: "Gemeinsam", busy: "Gleiche ab …", ok: "Gemeinsam", wait: "Wartet auf Internet", err: "Abgleich gestört" };
  const REPO = CFG.dataRepo || "uastw-elv/food-app-daten";
  const [OWNER, RNAME] = REPO.split("/");
  const NEW_REPO = `https://github.com/new?name=${encodeURIComponent(RNAME)}&visibility=private&description=${encodeURIComponent("Bewertungen und Importe der Rezept-App")}`;
  const NEW_KEY = `https://github.com/settings/personal-access-tokens/new?name=${encodeURIComponent("Rezept-App Abgleich")}`
    + `&description=${encodeURIComponent("Nur für " + RNAME + ": Bewertungen der Rezept-App abgleichen")}&target_name=${encodeURIComponent(OWNER)}&expires_in=none&contents=write`;
  let btn, dlg, found = null; // found = Repo + Schlüssel aus einem Verbindungslink
  function render() {
    if (!btn) return;
    const k = S.dirty() && state.kind === "ok" ? "busy" : state.kind;
    btn.dataset.k = k;
    btn.querySelector("span").textContent = LABEL[k];
    btn.setAttribute("aria-label", `Gemeinsam speichern: ${LABEL[k]}. Einstellungen öffnen`);
    if (!dlg || !dlg.open) return;
    const on = !!conf(), $ = id => dlg.querySelector("#" + id);
    $("syOn").hidden = !on; $("syOffBox").hidden = on;
    if (on) {
      const at = state.at ? new Date(state.at).toLocaleString("de-AT", { dateStyle: "short", timeStyle: "short" }) : null;
      const others = Object.values(S.remote()).map(r => r.device).filter(Boolean);
      $("syStatus").textContent = (state.msg || LABEL[state.kind]) + (at ? ` · Zuletzt abgeglichen: ${at}` : "");
      $("syStatus").className = "note" + (state.kind === "err" ? " sy-err" : "");
      $("syWho").textContent = `Dieses iPhone: ${conf().device}` + (others.length ? ` · Außerdem verbunden: ${others.join(", ")}` : " · Noch kein anderes iPhone verbunden.");
      $("syFix").hidden = state.kind !== "err";
    }
  }
  function openDlg() {
    const g = conf();
    const $ = id => dlg.querySelector("#" + id);
    dlg.querySelectorAll("[aria-invalid]").forEach(x => x.removeAttribute("aria-invalid"));
    $("syMsg").textContent = ""; $("syMsg").className = "note"; $("syCopy").hidden = true;
    $("syDev").value = g ? g.device : ($("syDev").value || "");
    $("syRepo").value = g ? g.repo : REPO;
    $("syTok").value = "";
    $("syTok").placeholder = g && g.token ? "Gespeichert. Nur für einen neuen Schlüssel ausfüllen." : "github_pat_…";
    $("syShareMsg").textContent = "";
    showFound();
    dlg.showModal(); render();
  }
  function showFound() {
    const $ = id => dlg.querySelector("#" + id);
    $("syCodeOk").hidden = !found;
    $("syCodeOk").textContent = found ? `✓ Verbindungslink erkannt (Daten-Repo ${found.repo}). Jetzt nur noch einen Namen für dieses iPhone eingeben und auf „Verbinden“ tippen.` : "";
    $("syManual").open = !found && $("syManual").open;
  }
  function build() {
    const head = document.querySelector(".wrap > header"); if (!head) return;
    btn = document.createElement("button");
    btn.type = "button"; btn.className = "pwa-syncbtn";
    btn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 7.9H7z"/></svg><span></span>`;
    btn.onclick = openDlg;
    head.prepend(btn);
    dlg = document.createElement("dialog");
    dlg.className = "pwa-sydlg"; dlg.setAttribute("aria-labelledby", "syH");
    dlg.innerHTML = `<form method="dialog" class="dlg" novalidate>
      <div class="dlg-head"><h2 id="syH">Gemeinsam speichern</h2><button class="btn" type="button" id="syClose">Schließen</button></div>
      <p style="margin:0">Damit habt ihr auf allen verbundenen iPhones dieselben Bewertungen, Rezept-Status, Importe, Sammlungen, denselben Wochenplan, dieselbe Einkaufsliste und denselben Kühlschrank. Einmal pro iPhone verbinden, danach gleicht die App alles von selbst ab.</p>
      <p class="note">Bleibt nur auf diesem iPhone: Kalorienziel, Gewicht, Trainingstage, Filter und Ansicht.</p>

      <div id="syOn" hidden>
        <p id="syStatus" class="note" role="status" aria-live="polite"></p>
        <p id="syWho" class="note"></p>
        <p id="syFix" class="note" hidden>Ist der Schlüssel abgelaufen oder gelöscht? Dann <a href="${NEW_KEY}" target="_blank" rel="noopener">neuen Schlüssel erstellen</a>, unten bei „Anderen Schlüssel eintragen“ einfügen und danach den Link fürs andere iPhone neu teilen.</p>
        <div class="row-btns"><button class="btn" type="button" id="syNow">Jetzt abgleichen</button></div>
        <h3 class="sy-h3">Weiteres iPhone verbinden</h3>
        <ol class="steps">
          <li>Tippe auf „Verbindungslink teilen“ und schick ihn per AirDrop oder Nachricht an das andere iPhone.</li>
          <li>Auf dem anderen iPhone den Link kopieren: in Nachrichten lange drücken, „Kopieren“. Öffnet er sich in Safari, dort auf „Link kopieren“ tippen.</li>
          <li>Dort die Rezept-App öffnen, oben rechts auf die Wolke tippen, „Link einfügen“ und „Verbinden“.</li>
        </ol>
        <p class="note">Der Link ist mit eurem App-Passwort verschlüsselt. Ohne das Passwort nützt er niemandem.</p>
        <div class="row-btns"><button class="btn primary" type="button" id="syShare">Verbindungslink teilen</button></div>
        <p id="syShareMsg" class="note" role="status" aria-live="polite"></p>
        <details class="sy-more"><summary>Anderen Schlüssel eintragen oder trennen</summary>
          <label for="syTok2">Neuer GitHub-Schlüssel</label>
          <input id="syTok2" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="github_pat_…">
          <div class="row-btns"><button class="btn" type="button" id="syTokSave">Schlüssel speichern</button>
            <button class="btn" type="button" id="syOff">Dieses iPhone trennen</button></div>
          <p id="syMoreMsg" class="note" role="status" aria-live="polite"></p>
        </details>
      </div>

      <div id="syOffBox">
        <h3 class="sy-h3">Ist schon ein anderes iPhone verbunden?</h3>
        <p style="margin:0">Dann dort auf die Wolke tippen und „Verbindungslink teilen“. Den Link hier einfügen:</p>
        <label for="syCode">Verbindungslink</label>
        <input id="syCode" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="https://…#verbinden=…" aria-describedby="syCodeOk">
        <div class="row-btns"><button class="btn" type="button" id="syPaste">Link einfügen</button></div>
        <p id="syCodeOk" class="note sy-ok" role="status" aria-live="polite" hidden></p>

        <label for="syDev">Name dieses iPhones</label>
        <input id="syDev" autocomplete="off" placeholder="z. B. Elvis" aria-describedby="syDevH" required>
        <p class="note" id="syDevH">Jedes iPhone braucht einen eigenen Namen, damit ihr seht, von wem eine Bewertung kommt.</p>

        <details class="sy-more" id="syManual"><summary>Erstes iPhone: ohne Link einrichten</summary>
          <p>Nur nötig, wenn noch gar kein iPhone verbunden ist. Dauert etwa 3 Minuten auf github.com:</p>
          <ol class="steps">
            <li><b>Daten-Repo anlegen</b> (falls es noch nicht existiert): <a href="${NEW_REPO}" target="_blank" rel="noopener">Privates Repo „${esc(RNAME)}“ anlegen</a>. Name und „Private“ sind schon eingetragen, unten auf „Create repository“ tippen.</li>
            <li><b>Schlüssel erstellen:</b> <a href="${NEW_KEY}" target="_blank" rel="noopener">Schlüssel-Seite öffnen</a>. Fast alles ist schon ausgefüllt. Nur bei „Repository access“ <b>„Only select repositories“</b> wählen und <b>${esc(RNAME)}</b> anhaken. Dann unten „Generate token“ und den Schlüssel kopieren.</li>
            <li>Den Schlüssel hier einfügen, oben einen Namen eingeben und „Verbinden“ tippen.</li>
          </ol>
          <p class="note">Der Schlüssel ist ein Zugangscode, der nur dieses eine private Repo lesen und beschreiben darf, sonst nichts. Du kannst ihn auf github.com jederzeit löschen.</p>
          <label for="syTok">GitHub-Schlüssel</label>
          <input id="syTok" type="password" autocomplete="off" autocapitalize="none" spellcheck="false">
          <label for="syRepo">Daten-Repo</label>
          <input id="syRepo" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="besitzer/repo" aria-describedby="syRepoH">
          <p class="note" id="syRepoH">Ist schon eingetragen, nur ändern, wenn dein Repo anders heißt.</p>
        </details>
        <p id="syMsg" class="note" role="status" aria-live="polite"></p>
        <div class="row-btns"><button class="btn primary" type="button" id="syGo">Verbinden</button>
          <button class="btn" type="button" id="syCopy" hidden>Link kopieren</button></div>
      </div></form>`;
    document.body.appendChild(dlg);
    const $ = id => dlg.querySelector("#" + id), st = $("syMsg");
    let nameOk = "";
    const fail = (msg, el) => { st.textContent = msg; st.className = "note sy-err"; if (el) { el.setAttribute("aria-invalid", "true"); el.focus(); } };
    $("syCopy").onclick = async () => {
      try { await navigator.clipboard.writeText(location.origin + location.pathname + "#verbinden=" + CODE_RE.exec($("syCode").value)[0].slice(10));
        st.textContent = "Link kopiert. Öffne jetzt die Rezept-App vom Home-Bildschirm, tippe auf die Wolke und dann auf „Link einfügen“."; }
      catch (e) { st.textContent = "Kopieren ging nicht. Tippe lange in das Feld „Verbindungslink“, wähle „Alles auswählen“ und „Kopieren“."; }
    };
    $("syClose").onclick = () => dlg.close();
    $("syNow").onclick = () => sync();

    /* Link einfügen / erkennen */
    const takeCode = async text => {
      $("syCode").removeAttribute("aria-invalid");
      if (!CODE_RE.test(text || "")) { found = null; showFound(); return false; }
      try { found = await readLink(text); showFound(); if (!$("syDev").value.trim()) $("syDev").focus(); return true; }
      catch (e) { found = null; showFound();
        fail(e.message === "nokey" ? "Bitte zuerst das App-Passwort eingeben." : "Dieser Link passt nicht zu dieser App. Wurde er mit demselben App-Passwort erstellt?", $("syCode")); return false; }
    };
    $("syCode").addEventListener("input", () => { st.textContent = ""; takeCode($("syCode").value); });
    $("syPaste").onclick = async () => {
      try { const t = await navigator.clipboard.readText(); $("syCode").value = t; if (!(await takeCode(t)) && !st.textContent) fail("In der Zwischenablage ist kein Verbindungslink. Bitte den Link zuerst kopieren.", $("syCode")); }
      catch (e) { fail("Einfügen ging nicht. Tippe lange in das Feld „Verbindungslink“ und wähle „Einsetzen“.", $("syCode")); }
    };

    /* Link teilen */
    $("syShare").onclick = async () => {
      const m = $("syShareMsg"); m.textContent = "";
      let link; try { link = await makeLink(conf()); } catch (e) { m.textContent = "Bitte zuerst das App-Passwort eingeben."; return; }
      const text = "Verbindungslink für die Rezept-App. Lange drücken, kopieren, dann in der App: Wolke oben rechts, „Link einfügen“.";
      if (navigator.share) { try { await navigator.share({ title: "Rezept-App verbinden", text, url: link }); m.textContent = "Geteilt. Jetzt auf dem anderen iPhone einfügen."; return; } catch (e) { if (e && e.name === "AbortError") return; } }
      try { await navigator.clipboard.writeText(link); m.textContent = "Link kopiert. Schick ihn an das andere iPhone, z. B. per Nachricht."; }
      catch (e) { m.textContent = "Teilen ging nicht. Bitte nochmal versuchen."; }
    };

    /* Schlüssel tauschen / trennen */
    $("syTokSave").onclick = async () => {
      const t = $("syTok2").value.trim(), m = $("syMoreMsg");
      if (!t) { m.textContent = "Bitte den neuen Schlüssel einfügen."; $("syTok2").setAttribute("aria-invalid", "true"); $("syTok2").focus(); return; }
      const g = Object.assign({}, conf(), { token: t });
      m.textContent = "Prüfe Zugang …";
      try { const r = await api(g, ""); if (!r.ok) { m.textContent = why(r, "lesen"); return; } }
      catch (e) { m.textContent = "Keine Verbindung zu GitHub. Bitte Internet prüfen."; return; }
      LS.set("rk-gh", JSON.stringify(g)); $("syTok2").value = ""; $("syTok2").removeAttribute("aria-invalid");
      m.textContent = "Gespeichert. Teile jetzt den Verbindungslink neu, damit das andere iPhone den neuen Schlüssel bekommt.";
      sync();
    };
    $("syOff").onclick = () => { LS.del("rk-gh"); LS.del("rk-sync-sha"); setState("off"); openDlg(); st.textContent = "Getrennt. Deine Bewertungen bleiben auf diesem iPhone."; };

    /* Verbinden */
    $("syGo").onclick = async () => {
      dlg.querySelectorAll("[aria-invalid]").forEach(x => x.removeAttribute("aria-invalid"));
      st.textContent = ""; st.className = "note";
      if (!found && $("syCode").value.trim()) { if (!(await takeCode($("syCode").value))) return; }
      const manualTok = $("syTok").value.trim();
      if (!found && !manualTok) {
        if (!$("syManual").open) { return fail("Bitte zuerst den Verbindungslink einfügen. Ist noch kein iPhone verbunden? Dann „Erstes iPhone: ohne Link einrichten“ öffnen.", $("syCode")); }
        $("syManual").open = true; return fail("Bitte den GitHub-Schlüssel einfügen.", $("syTok"));
      }
      const g = found && !manualTok ? { device: $("syDev").value.trim(), token: found.token, repo: found.repo }
        : { device: $("syDev").value.trim(), token: manualTok, repo: $("syRepo").value.trim().replace(/^https:\/\/github\.com\//, "").replace(/\/$/, "") };
      if (!g.device) return fail("Bitte gib diesem iPhone einen Namen.", $("syDev"));
      if (!/^[\w.-]+\/[\w.-]+$/.test(g.repo)) { $("syManual").open = true; return fail("Das Repo bitte als besitzer/name angeben.", $("syRepo")); }
      st.textContent = "Prüfe Zugang …"; $("syGo").disabled = true;
      try {
        const r = await api(g, "");
        if (!r.ok) return fail(r.status === 404 && !found ? `Das Repo ${g.repo} gibt es noch nicht, oder der Schlüssel darf es nicht sehen. Schritt 1 und 2 prüfen.` : why(r, "lesen"),
          found ? $("syCode") : r.status === 404 ? $("syRepo") : $("syTok"));
        const info = await r.json();
        if (!info.private) return fail("Das Repo ist öffentlich. Bewertungen gehören in ein privates Repo.", found ? $("syCode") : $("syRepo"));
        const old = conf() || {};
        if (!old.device && nameOk !== slug(g.device)) { // Name schon von einem anderen iPhone belegt?
          const l = await api(g, `/contents/${DIR}?per_page=100`);
          const names = l.ok ? (await l.json()).map(f => f.path) : [];
          if (names.includes(ownPath(g))) { nameOk = slug(g.device);
            return fail(`Den Namen „${g.device}“ nutzt schon ein iPhone. Ist es dieses iPhone (z. B. nach Neuinstallation), tippe nochmal auf „Verbinden“. Sonst bitte einen anderen Namen wählen.`, $("syDev")); }
        }
        if (slug(old.device) !== slug(g.device)) LS.del("rk-sync-sha");
        LS.set("rk-gh", JSON.stringify(g)); LS.set("rk-sync-dirty", "1");
        await sync();
        found = null; nameOk = ""; $("syCode").value = ""; $("syTok").value = "";
        render();
        const s = $("syStatus");
        if (state.kind === "ok") { s.textContent = "Verbunden. Ab jetzt gleicht die App alles von selbst ab."; $("syShare").focus(); }
      } catch (e) { fail("Keine Verbindung zu GitHub. Bitte Internet prüfen."); }
      finally { $("syGo").disabled = false; }
    };
    render();
  }

  /* Verbindungslink in der Adresse (z. B. per AirDrop in Safari geöffnet) */
  function fromHash() {
    const m = CODE_RE.exec(location.hash); if (!m) return;
    const link = location.origin + location.pathname + "#verbinden=1." + m[1];
    history.replaceState(null, "", location.pathname + location.search);
    if (conf()) return; // schon verbunden
    const go = () => {
      if (!LS.get("rk-key")) { setTimeout(go, 600); return; } // erst nach dem Passwort
      openDlg(); const inp = dlg.querySelector("#syCode"); inp.value = link; inp.dispatchEvent(new Event("input"));
      if (!standalone()) {
        const p = dlg.querySelector("#syMsg");
        p.className = "note sy-warn";
        p.textContent = "Du bist gerade in Safari. Die Rezept-App auf dem Home-Bildschirm hat einen eigenen Speicher. Tippe auf „Link kopieren“, öffne dann die App vom Home-Bildschirm und füge den Link dort ein. (Noch nicht installiert? Teilen-Knopf, „Zum Home-Bildschirm“.)";
        dlg.querySelector("#syCopy").hidden = false;
      }
    };
    go();
  }
  const start = () => { build(); fromHash(); if (conf()) sync(); };
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", start) : start();
})();
