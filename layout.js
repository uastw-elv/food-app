/* Aufbau der Oberfläche: angeheftete Leiste oben (Titel, Suche, Filter, Abgleich) und unten (Hauptmenü),
   „Mehr“-Blatt, Filter als eigenes Blatt, Rezeptdetail mit aufklappbaren Bereichen.
   Ändert nur die Anordnung: alle Knöpfe und Felder aus index.html und den Modulen bleiben dieselben Elemente
   (gleiche ids, gleiche Handler). Die alte Reiterleiste .tabs bleibt unsichtbar im DOM, weil showTab()
   und die Module (Wochenplan, Kühlschrank, Saison) sie zum Umschalten nutzen.
   Nutzt globale Helfer aus index.html: $, esc, showTab, tab, sel, picks, filtered. */
(() => {
const d = document, g = id => d.getElementById(id);
const ICON = {
  katalog: '<path d="M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2z"/><path d="M8 7h6M8 11h6"/>',
  wischen: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>',
  plan: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  gespeichert: '<path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.3 0 5.6 3.1 4.4 6.6-1.7 4.8-9.2 9.4-9.2 9.4z"/>',
  liste: '<path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.6L21 8H6"/><circle cx="10" cy="20.5" r="1"/><circle cx="17" cy="20.5" r="1"/>',
  mehr: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  kuehl: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M5 10h14M9 5v2M9 13v3"/>',
  saison: '<path d="M12 21c-5 0-8-4-8-9 4 0 8 2 8 6 0-6 3-11 8-12 0 9-3 15-8 15z"/>',
  import: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 19h14"/>',
  sync: '<path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 7.9H7z"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
  kalorien: '<circle cx="12" cy="13" r="8"/><path d="M12 13l3-3M9 2h6"/>'
};
const svg = (k, s = 22) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ICON.mehr}</svg>`;
// Hauptmenü unten; alle übrigen Reiter (auch künftige) landen automatisch unter „Mehr“
const MAIN = [["katalog", "Rezepte"], ["wischen", "Ideen"], ["plan", "Wochenplan"], ["liste", "Einkauf"]];
const TITLE = {katalog: "Rezepte", wischen: "Ideen", plan: "Wochenplan", kuehl: "Kühlschrank", liste: "Einkauf", saison: "Saison", kalorien: "Kalorienzähler"};
const label = b => TITLE[b.dataset.tab] || b.textContent.replace(/\(\d+\)/, "").trim();

const css = `
.wrap > header h1, .wrap > header .tabs, #filters, .imp-row { display: none !important }
.wrap > header .sub { margin: 8px 0 }
body { padding-bottom: calc(76px + env(safe-area-inset-bottom, 0px)) }
.wrap { padding-top: 6px !important }
.ab-top { position: sticky; top: 0; z-index: 40; background: color-mix(in srgb, var(--bg) 92%, transparent);
  -webkit-backdrop-filter: saturate(1.6) blur(14px); backdrop-filter: saturate(1.6) blur(14px); border-bottom: 1px solid var(--line);
  padding: env(safe-area-inset-top, 0px) max(16px, env(safe-area-inset-right, 0px)) 8px max(16px, env(safe-area-inset-left, 0px)) }
.ab-in { max-width: 1180px; margin: 0 auto }
.ab-row { display: flex; align-items: center; gap: 8px; min-height: 48px }
.ab-row h1 { flex: 1; font-size: 1.45rem; line-height: 1.1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.ab-acts { display: flex; gap: 6px; align-items: center }
.ab-search { display: flex; gap: 8px; align-items: center }
.ab-search[hidden] { display: none }
.ab-search input[type=search] { flex: 1 1 auto; min-height: 44px; border-radius: 12px }
.ab-fbtn { position: relative; display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 14px; border-radius: 12px;
  border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: 600 14px var(--body); cursor: pointer; flex: none }
.ab-fbtn[data-n]:not([data-n="0"]) { border-color: var(--accent); color: var(--accent) }
.ab-badge { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 99px; background: var(--accent); color: var(--accent-ink);
  font: 700 12px/20px var(--body); text-align: center; font-variant-numeric: tabular-nums }
.ab-badge:empty { display: none }
/* Abgleich-Knopf: nur Symbol, Zustand als Farbe und Punkt, voller Text für Screenreader und im „Mehr“-Blatt */
.ab-acts .pwa-syncbtn { margin: 0 !important; width: 44px; height: 44px; padding: 0; justify-content: center; position: relative; border-radius: 50% }
.ab-acts .pwa-syncbtn > span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap }
.ab-acts .pwa-syncbtn::after { content: ""; position: absolute; right: 7px; bottom: 8px; width: 9px; height: 9px; border-radius: 50%;
  background: var(--muted); box-shadow: 0 0 0 2px var(--surface) }
.ab-acts .pwa-syncbtn[data-k=ok]::after, .ab-acts .pwa-syncbtn[data-k=idle]::after { background: var(--accent) }
.ab-acts .pwa-syncbtn[data-k=err]::after { background: var(--bad) } .ab-acts .pwa-syncbtn[data-k=wait]::after { background: var(--warn) }
.ab-acts .pwa-syncbtn[data-k=busy]::after { background: var(--accent); opacity: .5 }
/* Hauptmenü unten */
.ab-nav { position: fixed; left: 0; right: 0; bottom: 0; z-index: 45; background: color-mix(in srgb, var(--surface) 94%, transparent);
  -webkit-backdrop-filter: saturate(1.6) blur(14px); backdrop-filter: saturate(1.6) blur(14px); border-top: 1px solid var(--line);
  padding: 4px max(6px, env(safe-area-inset-right, 0px)) env(safe-area-inset-bottom, 0px) max(6px, env(safe-area-inset-left, 0px)) }
.ab-nav ul { list-style: none; margin: 0 auto; padding: 0; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); max-width: 640px }
.ab-nav button { all: unset; box-sizing: border-box; width: 100%; min-height: 54px; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 2px; color: var(--muted); font: 600 11px/1.1 var(--body); cursor: pointer; position: relative; border-radius: 12px; text-align: center }
.ab-nav button[aria-current=page] { color: var(--accent) }
.ab-nav button[aria-current=page] svg { stroke-width: 2.4 }
.ab-nav button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px }
.ab-nav .ab-badge { position: absolute; top: 3px; left: calc(50% + 6px); min-width: 18px; height: 18px; font-size: 11px; line-height: 18px; padding: 0 5px }
.pwa-update { bottom: calc(72px + env(safe-area-inset-bottom, 0px)) !important }
/* Blätter (Mehr, Filter): von unten, am Handy volle Breite */
dialog.ab-sheet { width: min(560px, 100vw); max-height: 88dvh; margin: auto auto 0; border-radius: 20px 20px 0 0; padding: 0; overflow: hidden }
@media (min-width: 601px) { dialog.ab-sheet { margin: auto; border-radius: 20px } }
@media (max-width: 600px) { dialog.ab-sheet { height: auto } }
.ab-sh { display: flex; flex-direction: column; max-height: 88dvh }
.ab-shhead { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 16px 10px; border-bottom: 1px solid var(--line) }
.ab-shhead h2 { font-size: 1.2rem }
.ab-shbody { overflow-y: auto; padding: 8px 16px 16px; overscroll-behavior: contain }
.ab-shfoot { display: flex; gap: 10px; padding: 12px 16px calc(12px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid var(--line); background: var(--surface) }
.ab-shfoot .btn { min-height: 48px; flex: 1 } .ab-shfoot .btn.primary { flex: 2 }
.ab-close { width: 44px; height: 44px; border-radius: 50%; border: 1px solid var(--line); background: var(--bg); color: var(--ink); display: grid; place-items: center; cursor: pointer; flex: none }
.ab-menu { list-style: none; margin: 0; padding: 0 }
.ab-menu li + li { border-top: 1px solid var(--line) }
.ab-menu button { all: unset; box-sizing: border-box; width: 100%; display: flex; align-items: center; gap: 14px; min-height: 58px; padding: 6px 2px; cursor: pointer; color: var(--ink) }
.ab-menu button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 10px }
.ab-menu .ic { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent); flex: none }
.ab-menu .tx { flex: 1; display: grid; gap: 1px } .ab-menu .tx b { font-weight: 600 } .ab-menu .tx small { color: var(--muted); font-size: 13px }
.ab-menu button[aria-current=page] .tx b { color: var(--accent) }
.ab-menu .go { color: var(--muted) }
.ab-mh { font-size: 12px; text-transform: uppercase; letter-spacing: .07em; color: var(--muted); margin: 14px 0 2px; font-family: var(--body) }
.ab-field { display: grid; gap: 4px; margin: 10px 0 }
.ab-field label { font-weight: 600; font-size: 14px }
.ab-field select { min-height: 44px; width: 100% }
details.ab-dim { border-top: 1px solid var(--line) }
details.ab-dim > summary { display: flex; justify-content: space-between; align-items: center; gap: 10px; min-height: 48px; cursor: pointer; font-weight: 600; list-style: none }
details.ab-dim > summary::-webkit-details-marker, details.ab-box > summary::-webkit-details-marker { display: none }
details.ab-dim > summary::after, details.ab-box > summary::after { content: ""; width: 9px; height: 9px; border-right: 2px solid var(--muted); border-bottom: 2px solid var(--muted);
  transform: rotate(45deg); margin: -4px 4px 0 8px; flex: none }
details.ab-dim[open] > summary::after, details.ab-box[open] > summary::after { transform: rotate(-135deg); margin-top: 4px }
details.ab-dim > summary > span:first-child { flex: 1 }
details.ab-dim > .chips { padding: 0 0 12px }
#dims > .dim { display: block; padding: 0; border: 0 }
details.ab-train { margin-top: 4px } details.ab-train > .wp-row { display: block; padding-bottom: 10px }
.meta-row:has(#count:empty) { display: none }
.ab-reset { all: unset; cursor: pointer; color: var(--accent); font-weight: 600; text-decoration: underline; text-underline-offset: 2px; min-height: 44px; display: inline-flex; align-items: center }
/* Rezeptdetail: Leiste oben, Kochen unten, Bereiche aufklappbar */
#dlg .ab-dtop { position: sticky; top: 0; z-index: 3; display: flex; justify-content: space-between; align-items: center; gap: 8px;
  margin: -18px -18px 0; padding: max(8px, env(safe-area-inset-top, 0px)) 12px 8px; background: color-mix(in srgb, var(--surface) 92%, transparent);
  -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); border-bottom: 1px solid var(--line) }
#dlg .ab-dtop .btn { min-height: 44px; display: inline-flex; align-items: center; gap: 4px }
#dlg .ab-dtop .ab-backbtn { border: 0; background: transparent; color: var(--accent); padding-left: 2px }
#dlg .ab-dbot { position: sticky; bottom: 0; z-index: 3; margin: 0 -18px -28px; padding: 10px 16px calc(10px + env(safe-area-inset-bottom, 0px));
  background: color-mix(in srgb, var(--surface) 92%, transparent); -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); border-top: 1px solid var(--line) }
#dlg .ab-dbot .btn { width: 100%; min-height: 50px; font-size: 16px }
@media (max-width: 600px) { #dlg .dlg { padding-top: 18px } #dlg .dlg > .dlg-head:first-child { flex-direction: row } }
#dlg details.ab-box > summary { display: flex; align-items: center; gap: 10px; min-height: 48px; cursor: pointer; list-style: none }
#dlg details.ab-box > summary h3 { margin: 0; font-size: 1.05rem; flex: 1 }
#dlg details.ab-box > summary .ab-hint { color: var(--muted); font-size: 13px; font-weight: 400; margin-left: auto; text-align: right }
#dlg .box, #dlg .ab-tags { border-top: 1px solid var(--line); padding-top: 2px }
#dlg .rate { background: transparent; padding: 2px 0 0; border-radius: 0; border-top: 1px solid var(--line) }
#dlg .cols { gap: 0 22px }
#dlg .ab-boxbody { padding-bottom: 10px; display: grid; gap: 10px }
#dlg .ab-tags .ab-boxbody { display: flex; flex-wrap: wrap; gap: 6px }
#dlg .pill { white-space: nowrap }
.pill:not(.warn):not(.bad) { color: color-mix(in srgb, var(--accent) 78%, var(--ink)) }   /* Kontrast ≥ 4,5:1 auf hellgrün */
@media (max-width: 600px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px } .card h3 { font-size: .95rem }
  .card .body { padding: 8px 10px 10px } .facts { gap: 2px 8px } }
@media (max-width: 820px) { #v-liste .list-grid > .shop { order: -1 } }
@media (prefers-reduced-motion: no-preference) { .ab-nav button { transition: color .15s } }
`;
const st = d.createElement("style"); st.textContent = css; d.head.appendChild(st);

/* ---------- Leiste oben ---------- */
const top = d.createElement("div"); top.className = "ab-top";
top.innerHTML = `<div class="ab-in"><div class="ab-row"><h1 id="abTitle">Rezepte</h1><div class="ab-acts" id="abActs"></div></div>
  <div class="ab-search" id="abSearch"><button type="button" class="ab-fbtn" id="abFilter" aria-haspopup="dialog">${svg("filter", 18)}Filter <span class="ab-badge" id="abFN"></span></button></div></div>`;
d.body.prepend(top);
const q = g("q"); if (q) { g("abSearch").prepend(q); q.placeholder = "Gericht oder Zutat suchen"; q.setAttribute("enterkeyhint", "search"); }

/* ---------- Hauptmenü unten ---------- */
const nav = d.createElement("nav"); nav.className = "ab-nav"; nav.setAttribute("aria-label", "Hauptmenü");
nav.innerHTML = `<ul>${MAIN.map(([t, l]) => `<li><button type="button" data-go="${t}">${svg(t)}<span>${l}</span>${t === "liste" ? '<span class="ab-badge" id="abPickN"></span>' : ""}</button></li>`).join("")}
  <li><button type="button" id="abMore" aria-haspopup="dialog">${svg("mehr")}<span>Mehr</span></button></li></ul>`;
d.body.appendChild(nav);
const tabBtn = t => d.querySelector(`.tabs [data-tab="${t}"]`);
const scrollMem = {};
let cur = "katalog";
function go(t) {
  const b = tabBtn(t); if (!b) return;
  scrollMem[cur] = window.scrollY;
  if (t === cur) { window.scrollTo({top: 0, behavior: "smooth"}); return; }
  b.click();   // löst showTab() und die Modul-Handler aus
}
nav.onclick = e => { const b = e.target.closest("[data-go]"); if (b) go(b.dataset.go); };
function sync(t) {
  cur = t;
  const b = tabBtn(t);
  g("abTitle").textContent = b ? label(b) : "Rezepte";
  g("abSearch").hidden = t !== "katalog";
  const inMain = MAIN.some(m => m[0] === t);
  nav.querySelectorAll("[data-go]").forEach(x => x.dataset.go === t ? x.setAttribute("aria-current", "page") : x.removeAttribute("aria-current"));
  inMain ? g("abMore").removeAttribute("aria-current") : g("abMore").setAttribute("aria-current", "page");
  d.title = (b ? label(b) : "Rezepte") + " · Rezeptkatalog";
  requestAnimationFrame(() => window.scrollTo(0, scrollMem[t] || 0));
}
d.addEventListener("tab-shown", e => sync(e.detail));
// Zähler der Auswahl spiegeln
const pickN = g("pickN");
const syncPick = () => { const n = (pickN && pickN.textContent.match(/\d+/) || [""])[0]; g("abPickN").textContent = n;
  nav.querySelector('[data-go="liste"]').setAttribute("aria-label", "Einkauf" + (n ? `, ${n} Rezepte ausgewählt` : "")); };
if (pickN) new MutationObserver(syncPick).observe(pickN, {childList: true, characterData: true, subtree: true});
syncPick();

/* ---------- Blätter ---------- */
let opener = null;
function sheet(id, title) {
  const s = d.createElement("dialog"); s.className = "ab-sheet"; s.id = id; s.setAttribute("aria-labelledby", id + "H");
  s.innerHTML = `<div class="ab-sh"><div class="ab-shhead"><h2 id="${id}H">${title}</h2><button type="button" class="ab-close" aria-label="Schließen">${svg("x", 20)}</button></div>
    <div class="ab-shbody"></div></div>`;
  s.querySelector(".ab-close").onclick = () => s.close();
  s.addEventListener("click", e => { if (e.target === s) s.close(); });   // Tippen auf den Hintergrund schließt
  s.addEventListener("close", () => { if (opener && opener.isConnected) opener.focus(); opener = null; });
  d.body.appendChild(s); return s;
}
const openSheet = (s, from) => { opener = from || d.activeElement; s.showModal(); };

/* „Mehr“: weitere Bereiche, Importe, gemeinsames Speichern */
const more = sheet("abMoreS", "Mehr");
function fillMore() {
  const extra = [...d.querySelectorAll(".tabs [data-tab]")].filter(b => !MAIN.some(m => m[0] === b.dataset.tab));
  const HINT = {kuehl: "Was ist da? Passende Rezepte finden", saison: "Obst und Gemüse, das gerade wächst", kalorien: "Dein Tag, auch auswärts gegessen, nur für dich", gespeichert: "Deine Favoriten mit Herz"};
  const row = (attr, ic, t, small, cur) => `<li><button type="button" ${attr}${cur ? ' aria-current="page"' : ""}><span class="ic">${svg(ic)}</span><span class="tx"><b>${t}</b>${small ? `<small>${small}</small>` : ""}</span><span class="go">${svg("chev", 18)}</span></button></li>`;
  const imp = [["impOpen", "Rezept aus Instagram", "Link und Beschreibung einfügen"], ["kcOpen", "Rezept aus KptnCook", "Text aus deiner Sammlung einfügen"]].filter(x => g(x[0]));
  const sb = d.querySelector(".pwa-syncbtn");
  more.querySelector(".ab-shbody").innerHTML =
    `<ul class="ab-menu">${extra.map(b => row(`data-go="${esc(b.dataset.tab)}"`, b.dataset.tab, esc(label(b)), HINT[b.dataset.tab] || "", b.dataset.tab === cur)).join("")}</ul>` +
    (imp.length ? `<h3 class="ab-mh">Rezept hinzufügen</h3><ul class="ab-menu">${imp.map(x => row(`data-click="${x[0]}"`, "import", x[1], x[2])).join("")}</ul>` : "") +
    (sb ? `<h3 class="ab-mh">Speichern</h3><ul class="ab-menu">${row('data-click="sync"', "sync", "Gemeinsam speichern", esc(sb.querySelector("span").textContent) + (sb.dataset.k === "off" ? " · Bewertungen und Importe sind nur hier gespeichert" : ""))}</ul>` : "");
}
more.querySelector(".ab-shbody").onclick = e => {
  const b = e.target.closest("button"); if (!b) return;
  more.close();
  if (b.dataset.go) go(b.dataset.go);
  else if (b.dataset.click === "sync") { const sb = d.querySelector(".pwa-syncbtn"); sb && sb.click(); }
  else if (b.dataset.click) { const x = g(b.dataset.click); x && x.click(); }
};
g("abMore").onclick = () => { fillMore(); openSheet(more, g("abMore")); };

/* Filter & Sortierung: Felder aus dem Katalog hierher verschoben (Filter nur in diesem Menü) */
const fs = sheet("abFilterS", "Filter &amp; Sortierung");
const fb = fs.querySelector(".ab-shbody");
const field = (id, lab) => { const el = g(id); if (!el) return; const w = d.createElement("div"); w.className = "ab-field";
  w.innerHTML = `<label for="${id}">${lab}</label>`; w.appendChild(el); el.removeAttribute("aria-label"); fb.appendChild(w); };
field("sort", "Sortieren"); field("view", "Anzeigen");
const dims = g("dims"); if (dims) { const h = d.createElement("h3"); h.className = "ab-mh"; h.textContent = "Filter"; fb.append(h, dims); }
const foot = d.createElement("div"); foot.className = "ab-shfoot";
const reset = g("reset"); if (reset) { reset.textContent = "Zurücksetzen"; foot.appendChild(reset); }
const showBtn = d.createElement("button"); showBtn.type = "button"; showBtn.className = "btn primary"; showBtn.onclick = () => fs.close();
foot.appendChild(showBtn); fs.querySelector(".ab-sh").appendChild(foot);
const nSel = () => { try { return Object.keys(sel).length } catch (e) { return 0 } };
function syncFilter() {
  const n = nSel(); g("abFN").textContent = n || ""; g("abFilter").dataset.n = n;
  g("abFilter").setAttribute("aria-label", n ? `Filter, ${n} aktiv` : "Filter und Sortierung");
  let k = null; try { k = filtered().length } catch (e) {}
  showBtn.textContent = k === null ? "Fertig" : k ? `${k.toLocaleString("de-AT")} Rezepte anzeigen` : "Keine Treffer";
  if (reset) reset.disabled = !n;
  if (dims) dims.querySelectorAll("details.ab-dim").forEach(x => { const c = x.querySelectorAll('.chip[aria-pressed="true"]').length; x.querySelector(".ab-badge").textContent = c || ""; });
}
g("abFilter").onclick = () => { syncFilter(); openSheet(fs, g("abFilter")); };
fs.addEventListener("close", () => window.scrollTo(0, 0));
// Gruppen im Filter aufklappbar; offen bleibt, was gerade gewählt ist oder zuletzt offen war
const openDims = new Set();
function wrapDims() {
  if (!dims) return;
  dims.querySelectorAll(":scope > .dim").forEach(x => {
    if (x.querySelector("details.ab-dim")) return;
    const lab = x.querySelector(":scope > b"), chips = x.querySelector(":scope > .chips"); if (!lab || !chips) return;
    const t = lab.textContent, det = d.createElement("details"); det.className = "ab-dim";
    det.open = openDims.has(t) || !!chips.querySelector('[aria-pressed="true"]');
    det.innerHTML = `<summary><span>${esc(t)}</span><span class="ab-badge"></span></summary>`;
    det.appendChild(chips); lab.remove(); x.appendChild(det);
    det.addEventListener("toggle", () => det.open ? openDims.add(t) : openDims.delete(t));
  });
  syncFilter();
}
if (dims) new MutationObserver(wrapDims).observe(dims, {childList: true});
wrapDims();
fb.addEventListener("click", () => setTimeout(syncFilter, 0));
fb.addEventListener("change", () => setTimeout(syncFilter, 0));
if (reset) reset.addEventListener("click", () => setTimeout(syncFilter, 0));
// Trefferzahl im Katalog mit eigenem Zurücksetzen
const cnt = g("count");
if (cnt) {
  const rb = d.createElement("button"); rb.type = "button"; rb.className = "ab-reset"; rb.textContent = "Filter zurücksetzen";
  rb.onclick = () => { reset && reset.click(); };
  cnt.parentElement.appendChild(rb);
  new MutationObserver(() => { rb.hidden = !nSel(); syncFilter(); }).observe(cnt, {childList: true, characterData: true, subtree: true});
}

/* Abgleich-Knopf (pwa-sync.js) in die obere Leiste holen */
const grabSync = () => { const sb = d.querySelector(".wrap > header .pwa-syncbtn"); if (sb) { g("abActs").appendChild(sb); return true; } return false; };
if (!grabSync()) { const mo = new MutationObserver(() => { if (grabSync()) mo.disconnect(); }); const h = d.querySelector(".wrap > header"); if (h) mo.observe(h, {childList: true}); }

/* ---------- Rezeptdetail ---------- */
const OPEN = /^(Zutaten|Zubereitung)/;
function box(el, title, hint, open) {
  if (el.querySelector(":scope > details.ab-box")) return;
  const det = d.createElement("details"); det.className = "ab-box"; det.open = open;
  const sum = d.createElement("summary"); det.appendChild(sum);
  if (title.tagName) sum.appendChild(title); else sum.innerHTML = `<h3>${title}</h3>`;
  if (hint) { const s = d.createElement("span"); s.className = "ab-hint"; s.textContent = hint; sum.appendChild(s); }
  const body = d.createElement("div"); body.className = "ab-boxbody";
  while (el.firstChild) body.appendChild(el.firstChild);
  det.appendChild(body); el.appendChild(det);
}
function shapeDetail() {
  const body = g("dlgbody"); if (!body || body.querySelector(":scope > .ab-dtop")) return;
  const head = body.querySelector(":scope > .dlg-head"); if (!head) return;
  // Leiste oben: Schließen links, Auswahl rechts
  const bar = d.createElement("div"); bar.className = "ab-dtop";
  const close = [...head.querySelectorAll("button")].find(b => /^Schließen$/.test(b.textContent.trim()));
  if (close) { close.classList.add("ab-backbtn"); close.innerHTML = svg("back", 20) + "Zurück"; bar.appendChild(close); }
  const right = d.createElement("div"); right.className = "row-btns"; bar.appendChild(right);
  const fav = g("favT"); if (fav) right.appendChild(fav);   // Herz „Speichern“ (favoriten.js)
  const pick = g("pickT"); if (pick) right.appendChild(pick);
  body.prepend(bar);
  const btns = head.querySelector(":scope > .row-btns"); if (btns && !btns.children.length) btns.remove();
  // Kochen als großer Knopf unten
  const cook = g("cookT"); if (cook) { const bot = d.createElement("div"); bot.className = "ab-dbot"; cook.textContent = "Jetzt kochen"; bot.appendChild(cook); body.appendChild(bot); }
  if (!pick) return;   // nur echte Rezepte bekommen aufklappbare Bereiche (Saison-Infos bleiben offen)
  // Merkmale (Tags) zusammenklappen
  [...body.children].forEach(x => { if (x.tagName === "DIV" && !x.className && x.children.length && [...x.children].every(c => c.classList.contains("pill"))) {
    x.className = "ab-tags"; box(x, "Merkmale", `${x.children.length}`, false); } });
  body.querySelectorAll(".box, .rate").forEach(x => {
    const h = x.querySelector(":scope > h3"); if (!h) return;
    const t = h.textContent.trim(); let hint = "";
    const n = x.querySelectorAll(".nut b"); if (n.length >= 2) { hint = `${n[0].textContent} kcal · ${n[1].textContent} Protein`;
      // langer Titel „Je Portion (17 Stück (1 Kastenform …))“ wird kurz, die Portionsangabe steht darunter
      const p = d.createElement("p"); p.className = "note"; p.style.margin = "0"; p.textContent = t; h.after(p); h.textContent = "Nährwerte"; }
    if (/^Zutaten/.test(t)) { const c = x.querySelectorAll(".ing li").length; if (c) hint = `${c}`; }
    if (/^Zubereitung/.test(t)) { const c = x.querySelectorAll("ol.steps > li").length; if (c) hint = `${c} Schritte`; }
    if (/^Sammlungen/.test(t)) { const c = x.querySelectorAll('[aria-pressed="true"]').length; hint = c ? `in ${c}` : ""; }
    if (/^Bewerten/.test(t)) { const s = x.querySelectorAll(".starsbtn .on").length; hint = s ? "★".repeat(s) : ""; }
    box(x, h, hint, OPEN.test(t));
  });
}
const dlgbody = g("dlgbody");
if (dlgbody) new MutationObserver(shapeDetail).observe(dlgbody, {childList: true});

/* Wochenplan-Vorgaben: die sieben Trainingszeilen einklappen */
function foldTraining() {
  const sp = g("wpSport"), row = sp && sp.closest(".wp-row"); if (!row || row.dataset.ab) return; row.dataset.ab = "1";
  const det = d.createElement("details"); det.className = "ab-dim ab-train";
  det.innerHTML = `<summary><span>Training je Wochentag</span><span class="ab-badge"></span></summary>`;
  row.before(det); det.appendChild(row);
  const lab = row.querySelector(".flabel"); if (lab) lab.remove();
  const cnt = () => { const n = [...sp.querySelectorAll("select")].filter(x => x.selectedIndex > 0 && /ruhe/i.test(x.options[0].text)).length; det.querySelector(".ab-badge").textContent = n ? `${n}` : ""; };
  sp.addEventListener("change", cnt); cnt();
}
foldTraining();
d.addEventListener("tab-shown", e => { if (e.detail === "plan") foldTraining(); });

sync(typeof tab === "string" ? tab : "katalog");
})();
