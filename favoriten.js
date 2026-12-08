/* Gespeicherte Rezepte (Favoriten): Herz auf jeder Rezeptkarte und im Rezeptdetail, eigene Ansicht „Gespeichert“.
   Baut auf den Sammlungen auf: Herz = Sammlung „Favoriten“ in rk-colls (keine zweite Liste). rk-colls steht in
   SHARED von pwa-sync.js, wird also mit dem anderen iPhone geteilt.
   Nutzt globale Helfer aus index.html: $, esc, R, colls, saveColls, collNames, buildDims, render, card, openR, showTab.
   Muss vor layout.js geladen werden (neuer Reiter landet so automatisch unter „Mehr“). */
(() => {
const d = document, FAV = "Favoriten";
const favs = () => (colls[FAV] ||= []);
const isFav = id => favs().includes(id);
const HEART = (on, s = 22) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true" focusable="false"><path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.3 0 5.6 3.1 4.4 6.6-1.7 4.8-9.2 9.4-9.2 9.4z" fill="${on ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;

const css = `
.fav-wrap { position: relative; display: flex; flex-direction: column; min-width: 0 }
.fav-wrap > .card { flex: 1 }
.fav-wrap .badges { right: 60px }
.fav-btn { position: absolute; top: 6px; right: 6px; z-index: 2; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center;
  border: 1px solid var(--line); background: color-mix(in srgb, var(--surface) 92%, transparent); color: var(--ink); cursor: pointer; padding: 0 }
.fav-btn[aria-pressed=true], .fav-dbtn[aria-pressed=true] { color: var(--fav) }
.fav-btn:focus-visible, .fav-dbtn:focus-visible, .fav-top:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px }
.fav-dbtn { display: inline-flex; align-items: center; gap: 6px; min-height: 44px }
.fav-top { all: unset; box-sizing: border-box; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; cursor: pointer;
  color: var(--fav); border: 1px solid var(--line); background: var(--surface); position: relative }
.fav-top[aria-current=page] { color: var(--fav); border-color: var(--fav) }
.fav-top .ab-badge { position: absolute; top: -4px; right: -6px }
.fav-top .ab-badge:empty { display: none }
#v-gespeichert .fav-intro { margin: 4px 0 14px; color: var(--muted) }
#v-gespeichert h2 { font-size: 1.15rem; margin: 8px 0 10px; display: flex; align-items: center; gap: 8px }
#v-gespeichert h2 svg { color: var(--fav) }
#v-gespeichert .fav-empty { border: 1px dashed var(--line); border-radius: var(--r); padding: 18px; text-align: center; color: var(--muted) }
#v-gespeichert .fav-empty .btn { margin-top: 10px; min-height: 44px }
#v-gespeichert details.fav-coll { border-top: 1px solid var(--line); margin-top: 18px; padding-top: 6px }
#v-gespeichert details.fav-coll > summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; gap: 8px; font: 600 1rem var(--body); list-style: none }
#v-gespeichert details.fav-coll > summary::-webkit-details-marker { display: none }
#v-gespeichert details.fav-coll > summary::before { content: "›"; font-size: 1.4rem; line-height: 1; transition: transform .15s; color: var(--muted) }
#v-gespeichert details.fav-coll[open] > summary::before { transform: rotate(90deg) }
#v-gespeichert details.fav-coll > summary small { color: var(--muted); font-weight: 500 }
.fav-undo { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; min-height: 24px; margin: 0 0 10px }
.fav-undo:empty { display: none }
.fav-undo .btn { min-height: 44px }
.fav-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap }
:root { --fav: #c2185b }
@media (prefers-color-scheme: dark) { :root:not([data-theme=light]) { --fav: #f48fb1 } }
:root[data-theme=dark] { --fav: #f48fb1 }
`;
const st = d.createElement("style"); st.textContent = css; d.head.appendChild(st);

/* Ansage für Screenreader */
const sr = d.createElement("div"); sr.className = "fav-sr"; sr.setAttribute("role", "status"); sr.setAttribute("aria-live", "polite"); d.body.appendChild(sr);
const say = t => { sr.textContent = ""; setTimeout(() => sr.textContent = t, 30); };

function setFav(id, on) {
  const list = favs(), has = list.includes(id);
  if (on === has) return;
  if (on) list.push(id); else colls[FAV] = list.filter(x => x !== id);
  saveColls();
  try { buildDims(); } catch (e) {}
  try { render(); } catch (e) {}   // Karten im Katalog neu zeichnen (Herz-Zustand)
  syncAll();
}
const title = id => { const r = R.find(x => x.id === id); return r ? r.t : "Rezept"; };

/* ---------- Herz auf jeder Karte (Katalog, Saison, Gespeichert) ---------- */
const baseCard = card;
const heartBtn = r => { const on = isFav(r.id);
  return `<button type="button" class="fav-btn" data-fav="${esc(r.id)}" aria-pressed="${on}" aria-label="Speichern: ${esc(r.t)}">${HEART(on)}</button>`; };
card = function (r) { return `<div class="fav-wrap">${baseCard(r)}${heartBtn(r)}</div>`; };

d.addEventListener("click", e => {
  const b = e.target.closest(".fav-btn"); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const id = b.dataset.fav, on = !isFav(id), inView = !!b.closest("#v-gespeichert"), where = b.closest("section");
  if (inView && !on) return unsave(id, b);
  setFav(id, on);
  say(on ? `„${title(id)}“ gespeichert.` : `„${title(id)}“ nicht mehr gespeichert.`);
  // Fokus bleibt auf dem Herz derselben Karte (render() hat die Karten neu gezeichnet)
  const again = d.querySelector(`.fav-btn[data-fav="${CSS.escape(id)}"]`);
  if (again && b !== again && where === again.closest("section")) again.focus();
}, true);

/* ---------- Herz im Rezeptdetail ---------- */
const baseOpen = openR;
openR = function (r) {
  baseOpen.apply(this, arguments);
  if (!r || !r.id || !d.getElementById("pickT")) return;
  const pick = d.getElementById("pickT");
  const b = d.createElement("button"); b.type = "button"; b.id = "favT"; b.className = "btn fav-dbtn"; b.dataset.id = r.id;
  pick.before(b); drawDetail();
  b.onclick = () => { const on = !isFav(r.id); setFav(r.id, on); say(on ? "Rezept gespeichert." : "Rezept nicht mehr gespeichert."); };
};
function drawDetail() {
  const b = d.getElementById("favT"); if (!b) return;
  const on = isFav(b.dataset.id);
  b.setAttribute("aria-pressed", on);
  b.innerHTML = `${HEART(on, 20)}<span>${on ? "Gespeichert" : "Speichern"}</span>`;
  // Sammlungs-Knopf „Favoriten“ im Detail gleichziehen
  const c = d.querySelector(`#collChips [data-coll="${FAV}"]`);
  if (c) { c.setAttribute("aria-pressed", on); c.textContent = (on ? "✓ " : "") + FAV; }
}
// Favoriten über die Sammlungs-Knöpfe im Detail geändert: Herz nachziehen
d.addEventListener("click", e => { if (e.target.closest("#collChips, #collNew")) setTimeout(() => { drawDetail(); syncTop(); }, 0); });
d.addEventListener("submit", e => { if (e.target.id === "collNew") setTimeout(() => { drawDetail(); syncTop(); }, 0); });

/* ---------- Ansicht „Gespeichert“ ---------- */
const tabs = d.querySelector(".tabs");
const tb = d.createElement("button"); tb.type = "button"; tb.dataset.tab = "gespeichert"; tb.setAttribute("aria-pressed", "false"); tb.textContent = "Gespeicherte Rezepte";
const after = tabs && tabs.querySelector('[data-tab="katalog"]');
if (after) after.after(tb); else if (tabs) tabs.appendChild(tb);
const sec = d.createElement("section"); sec.id = "v-gespeichert"; sec.hidden = true; sec.setAttribute("aria-labelledby", "favH");
const kat = d.getElementById("v-katalog"); if (kat) kat.after(sec); else d.querySelector(".wrap").appendChild(sec);
const openColls = new Set();
let lastUndo = null;

function drawView() {
  const ids = [...favs()].reverse().filter(id => R.some(r => r.id === id));   // zuletzt gespeichert zuerst
  const others = collNames().filter(n => n !== FAV && (colls[n] || []).length);
  const grid = list => `<div class="grid">${list.map(id => R.find(r => r.id === id)).filter(Boolean).map(card).join("")}</div>`;
  sec.innerHTML = `<h2 id="favH" tabindex="-1">${HEART(true, 20)}Favoriten <small class="note">${ids.length ? `${ids.length} ${ids.length === 1 ? "Rezept" : "Rezepte"}` : ""}</small></h2>
    <p class="fav-intro">Tippe bei einem Rezept auf das Herz, um es hier zu speichern. Gilt für beide iPhones, sobald „Gemeinsam speichern“ verbunden ist.</p>
    <div class="fav-undo" id="favUndo" aria-live="polite"></div>
    ${ids.length ? grid(ids) : `<div class="fav-empty"><p style="margin:0">Noch keine gespeicherten Rezepte.</p><button type="button" class="btn" id="favToKat">Rezepte entdecken</button></div>`}
    ${others.map(n => `<details class="fav-coll" data-n="${esc(n)}"${openColls.has(n) ? " open" : ""}><summary>${esc(n)} <small>${colls[n].length} ${colls[n].length === 1 ? "Rezept" : "Rezepte"}</small></summary>${grid([...colls[n]].reverse())}</details>`).join("")}`;
  if (lastUndo) showUndo(lastUndo);
}
function showUndo(u) {
  const box = d.getElementById("favUndo"); if (!box) return;
  box.innerHTML = `<span>„${esc(title(u.id))}“ entfernt.</span><button type="button" class="btn" id="favUndoB">Rückgängig</button>`;
}
function unsave(id, b) {
  // Fokus nach dem Entfernen: nächstes Herz in der Liste, sonst Überschrift
  const hearts = [...sec.querySelectorAll(":scope > .grid .fav-btn")];
  const i = hearts.indexOf(b), nextId = (hearts[i + 1] || hearts[i - 1] || {dataset: {}}).dataset.fav;
  const pos = favs().indexOf(id);
  setFav(id, false); lastUndo = {id, pos}; drawView();
  say(`„${title(id)}“ nicht mehr gespeichert. Rückgängig möglich.`);
  const n = nextId && sec.querySelector(`.fav-btn[data-fav="${CSS.escape(nextId)}"]`);
  (n || d.getElementById("favUndoB") || d.getElementById("favH")).focus();
}
sec.addEventListener("click", e => {
  const c = e.target.closest(".card"); if (c) { const r = R.find(x => x.id === c.dataset.id); if (r) openR(r); return; }
  if (e.target.closest("#favToKat")) { showTab("katalog"); return; }
  if (e.target.closest("#favUndoB") && lastUndo) {
    const {id, pos} = lastUndo; lastUndo = null;
    if (!isFav(id)) { favs().splice(Math.max(0, pos), 0, id); saveColls(); try { buildDims(); render(); } catch (e) {} }
    drawView(); syncTop(); say(`„${title(id)}“ wieder gespeichert.`);
    const h = sec.querySelector(`.fav-btn[data-fav="${CSS.escape(id)}"]`); (h || d.getElementById("favH")).focus();
  }
});
sec.addEventListener("toggle", e => { const x = e.target; if (x.matches && x.matches("details.fav-coll")) x.open ? openColls.add(x.dataset.n) : openColls.delete(x.dataset.n); }, true);

/* ---------- Herz oben in der Leiste: von überall direkt zu den gespeicherten Rezepten ---------- */
const top = d.createElement("button"); top.type = "button"; top.className = "fav-top"; top.id = "favTop";
top.innerHTML = `${HEART(true, 20)}<span class="ab-badge" id="favTopN"></span>`;
top.onclick = () => { if (tab === "gespeichert") { window.scrollTo({top: 0, behavior: "smooth"}); return; } tb.click(); };
function syncTop() {
  const n = favs().length;
  d.getElementById("favTopN") && (d.getElementById("favTopN").textContent = n || "");
  top.setAttribute("aria-label", `Gespeicherte Rezepte${n ? `, ${n}` : ""}`);
  tab === "gespeichert" ? top.setAttribute("aria-current", "page") : top.removeAttribute("aria-current");
}
const placeTop = () => { const acts = d.getElementById("abActs"); if (!acts) return false; acts.prepend(top); syncTop(); return true; };
if (!placeTop()) d.readyState === "loading" ? d.addEventListener("DOMContentLoaded", placeTop) : setTimeout(placeTop, 0);

function syncAll() {
  // Herzen in allen sichtbaren Listen (z. B. Saison) gleichziehen, ohne die Liste neu zu zeichnen
  d.querySelectorAll(".fav-btn[data-fav]").forEach(x => { const on = isFav(x.dataset.fav);
    if (x.getAttribute("aria-pressed") !== String(on)) { x.setAttribute("aria-pressed", on); x.innerHTML = HEART(on); } });
  syncTop(); drawDetail(); if (!sec.hidden) { const y = window.scrollY; drawView(); window.scrollTo(0, y); } }
d.addEventListener("tab-shown", e => { if (e.detail === "gespeichert") { lastUndo = null; drawView(); } syncTop(); });
const dlg = d.getElementById("dlg"); if (dlg) dlg.addEventListener("close", () => { if (!sec.hidden) syncAll(); });
// Rezepte werden nachgeladen: Ansicht und Zähler auffrischen, sobald sie da sind
const wait = setInterval(() => { if (R.length) { clearInterval(wait); syncTop(); if (!sec.hidden) drawView(); } }, 300);
syncTop();
window.FAV = {isFav, set: setFav, list: () => [...favs()]};
})();
