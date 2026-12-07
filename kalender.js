/* Kalender – gemeinsamer Koch-Kalender der Rezept-App.
   Speichert NUR Gerichte, die wirklich als „gekocht“ abgehakt wurden (localStorage „wp-cal“, über pwa-sync gemeinsam).
   Geplante Gerichte kommen live aus dem Wochenplan (window.WP.plannedOn) und werden nicht gespeichert.
   Erweiterbar: andere Module (z. B. ein persönlicher Kalorienzähler mit eigenem, NICHT geteiltem Speicher)
   hängen sich mit KAL.addDayPart({id, title, render(isoDatum) -> HTML, summary?(isoDatum) -> kurzer Text}) in die Tagesansicht ein
   und rufen nach Änderungen KAL.refresh() auf. Beim Abhaken feuert das Event „rezept-gekocht“ {id, f, date, s}. Datum immer als "JJJJ-MM-TT" (lokale Zeit). */
(function (root) {
"use strict";
const doc = root.document, KEY = "wp-cal";
const pad = n => String(n).padStart(2, "0");
const iso = dt => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const dt = parse(s); dt.setDate(dt.getDate() + n); return iso(dt); };
const today = () => iso(new Date());
const DAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const MON = ["Jänner", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const SLOT = {fr: "Frühstück", mi: "Mittagessen", sn: "Snack", ab: "Abendessen", "": "Gekocht"};
const ORDER = ["fr", "mi", "sn", "ab", ""];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
const long = s => { const d = parse(s); return `${DAYS[d.getDay()]}, ${d.getDate()}. ${MON[d.getMonth()]}`; };

/* ---------- Daten ---------- */
function data() { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } }
function save(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} doc.dispatchEvent(new CustomEvent("kal-changed")); }
const list = date => (data()[date] || []).slice().sort((a, b) => ORDER.indexOf(a.s || "") - ORDER.indexOf(b.s || ""));
const isCooked = (date, id, s) => (data()[date] || []).some(e => e.id === id && (s === undefined || (e.s || "") === (s || "")));
function add(e) {   // e: {date, id, t, s}
  const c = data(), a = c[e.date] ||= [];
  if (a.some(x => x.id === e.id && (x.s || "") === (e.s || ""))) return;
  a.push({id: e.id, t: e.t, s: e.s || "", at: new Date().toISOString()}); save(c);
  // Für den persönlichen Kalorienzähler (kalorien.js): bietet an, die Portion ins eigene Tagebuch zu übernehmen
  doc.dispatchEvent(new CustomEvent("rezept-gekocht", {detail: {id: e.id, f: e.f || 1, date: e.date, s: e.s || ""}}));
}
function remove(date, id, s) {
  const c = data(); if (!c[date]) return;
  c[date] = c[date].filter(x => !(x.id === id && (s === undefined || (x.s || "") === (s || ""))));
  if (!c[date].length) delete c[date]; save(c);
}
function toggle(e) { if (isCooked(e.date, e.id, e.s)) { remove(e.date, e.id, e.s); return false; } add(e); return true; }
/* Gekocht in den letzten n Tagen: {rezeptId: TageHer} (für die Abwechslung im Wochenplan) */
function recent(n) {
  const out = {}, td = parse(today()), c = data();
  for (const date in c) { const ago = Math.round((td - parse(date)) / 864e5); if (ago < 0 || ago > n) continue;
    c[date].forEach(e => { if (!(e.id in out) || ago < out[e.id]) out[e.id] = ago; }); }
  return out;
}
const parts = [];
const addDayPart = p => { const i = parts.findIndex(x => x.id === p.id); i >= 0 ? parts.splice(i, 1, p) : parts.push(p); refresh(); };

/* ---------- Oberfläche ---------- */
const css = `
.kal { display: grid; gap: 14px }
.kal-head { display: grid; grid-template-columns: 44px 1fr 44px auto; gap: 6px; align-items: center }
.kal-head h2 { text-align: center; font-size: 1.15rem; margin: 0 }
.kal-head .btn { min-height: 44px; min-width: 44px; padding: 6px 10px; font-size: 18px; line-height: 1 } .kal-head [data-today] { font-size: 14px }
.kal-grid { width: 100%; border-collapse: separate; border-spacing: 3px; table-layout: fixed }
.kal-grid th { font: 600 12px var(--body); color: var(--muted); padding: 2px 0 }
.kal-grid td { padding: 0 }
.kal-grid button { width: 100%; min-height: 48px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); border-radius: 10px;
  display: grid; grid-template-rows: auto auto; place-items: center; gap: 1px; padding: 4px 0; font: 600 15px var(--body); cursor: pointer }
.kal-grid button.other { color: var(--muted); background: transparent; font-weight: 400 }
.kal-grid button.today { border: 2px solid var(--accent) }
.kal-grid button[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent) }
.kal-grid button:focus-visible { outline: 2px solid var(--ink); outline-offset: 1px }
.kal-grid .mk { display: flex; gap: 2px; min-height: 8px; align-items: center }
.kal-grid .mk i { width: 7px; height: 7px; border-radius: 50%; background: var(--accent) }
.kal-grid .mk i.p { background: transparent; border: 1.5px solid var(--muted) }
.kal-grid button[aria-pressed="true"] .mk i { background: var(--accent-ink) } .kal-grid button[aria-pressed="true"] .mk i.p { background: transparent; border-color: var(--accent-ink) }
.kal-legend { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 13px; color: var(--muted); margin: 0 }
.kal-legend i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--accent); margin-right: 5px; vertical-align: middle }
.kal-legend i.p { background: transparent; border: 1.5px solid var(--muted) }
.kal-day { display: grid; gap: 8px }
.kal-day h3 { margin: 0; font-size: 1.1rem }
.kal-day h4 { margin: 6px 0 0; font: 700 12px var(--body); text-transform: uppercase; letter-spacing: .07em; color: var(--muted) }
.kal-list { list-style: none; margin: 0; padding: 0; display: grid }
.kal-list li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; padding: 6px 0; border-top: 1px dashed var(--line) }
.kal-list .slot { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: .07em; color: var(--muted); font-weight: 700 }
.kal-list .ttl { all: unset; cursor: pointer; font-weight: 600; overflow-wrap: anywhere; line-height: 1.3 }
.kal-list .ttl:focus-visible { outline: 2px solid var(--accent); border-radius: 4px }
.kal-list .iconbtn { min-height: 40px; min-width: 44px }
.kal-list li.out .ttl { color: var(--muted); text-decoration: line-through }
.kal-hist { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; font-size: 14px }
.kal-hist b { display: block; font-size: 12px; color: var(--muted); margin-top: 6px }
#v-plan details.panel.kal-more > summary .note { font: 400 13px var(--body) }
#dlg .kal-cooked { width: 100%; min-height: 44px; margin: 4px 0 }
#dlg .kal-cooked[aria-pressed="true"] { background: var(--accent-soft); border-color: var(--accent); color: var(--ink) }
`;
let month = null, selDay = today(), host = null, histOpen = false;

function render(el) {
  if (el) host = el; if (!host) return;
  if (!doc.getElementById("kalCss")) { const st = doc.createElement("style"); st.id = "kalCss"; st.textContent = css; doc.head.appendChild(st); }
  const td = today(), c = data(), WP = root.WP || {};
  if (!month) month = selDay.slice(0, 7);
  const [y, m] = month.split("-").map(Number), first = new Date(y, m - 1, 1);
  const start = addDays(iso(first), -((first.getDay() + 6) % 7));
  const wk = WP.weekOf ? WP.weekOf() : null;
  const planned = date => wk && date >= wk.start && date <= wk.end && WP.plannedOn ? WP.plannedOn(date).filter(p => !p.out) : [];
  let rows = "";
  for (let w = 0; w < 6; w++) {
    const ws = addDays(start, w * 7); if (w >= 4 && parse(ws).getMonth() !== m - 1) break;
    rows += "<tr>" + [0, 1, 2, 3, 4, 5, 6].map(i => {
      const date = addDays(ws, i), dt = parse(date), cooked = (c[date] || []).length;
      const pl = planned(date).filter(p => !(c[date] || []).some(e => e.id === p.id && (e.s || "") === p.s)).length;
      const extra = parts.map(p => p.summary ? p.summary(date) : "").filter(Boolean);
      const lab = `${long(date)}${date === td ? ", heute" : ""}${cooked ? `, ${cooked} gekocht` : ""}${pl ? `, ${pl} geplant` : ""}${extra.length ? ", " + extra.join(", ") : ""}`;
      return `<td><button type="button" data-day="${date}" class="${dt.getMonth() !== m - 1 ? "other" : ""}${date === td ? " today" : ""}" aria-pressed="${date === selDay}" aria-label="${esc(lab)}">
        <span>${dt.getDate()}</span><span class="mk" aria-hidden="true">${"<i></i>".repeat(Math.min(cooked, 3))}${"<i class='p'></i>".repeat(Math.min(pl, Math.max(0, 3 - Math.min(cooked, 3))))}</span></button></td>`;
    }).join("") + "</tr>";
  }
  // Tagesansicht
  const ck = list(selDay), pl = planned(selDay), canCook = selDay <= td;
  const li = (e, btn) => `<li class="${e.out ? "out" : ""}"><div><span class="slot">${esc(e.label || SLOT[e.s || ""])}</span>
    <button type="button" class="ttl" data-open="${esc(e.id)}">${esc(e.t)}</button></div>${btn}</li>`;
  const plOpen = pl.filter(p => !isCooked(selDay, p.id, p.s));
  const dayParts = parts.map(p => { try { const h = p.render(selDay); return h ? `<h4>${esc(p.title)}</h4>${h}` : ""; } catch (e) { return ""; } }).join("");
  const inWeek = wk && selDay >= wk.start && selDay <= wk.end;
  // Verlauf: nur gekochte Gerichte, neueste zuerst
  const dates = Object.keys(c).filter(d => d <= td).sort().reverse();
  const total = dates.reduce((a, d) => a + c[d].length, 0);
  const freq = {}; dates.forEach(d => c[d].forEach(e => { const f = freq[e.id] ||= {t: e.t, n: 0, id: e.id}; f.n++; }));
  const top = Object.values(freq).filter(f => f.n > 1).sort((a, b) => b.n - a.n).slice(0, 5);
  const thisMonth = dates.filter(d => d.startsWith(td.slice(0, 7))).reduce((a, d) => a + c[d].length, 0);
  host.innerHTML = `<div class="kal">
    <div class="panel"><div class="kal-head"><button type="button" class="btn" data-mon="-1" aria-label="Voriger Monat">‹</button>
      <h2 aria-live="polite">${MON[m - 1]} ${y}</h2><button type="button" class="btn" data-mon="1" aria-label="Nächster Monat">›</button>
      <button type="button" class="btn" data-today>Heute</button></div>
      <table class="kal-grid"><caption class="sr-only">${MON[m - 1]} ${y}: Tag wählen, um Details zu sehen</caption>
      <thead><tr>${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((d, i) => `<th scope="col" abbr="${DAYS[(i + 1) % 7]}">${d}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>
      <p class="kal-legend"><span><i aria-hidden="true"></i>gekocht</span><span><i class="p" aria-hidden="true"></i>geplant (Wochenplan)</span></p></div>
    <section class="panel kal-day" aria-labelledby="kalDayH"><h3 id="kalDayH">${long(selDay)}${selDay === td ? " · heute" : ""}</h3>
      <h4>Gekocht</h4>${ck.length ? `<ul class="kal-list">${ck.map(e => li(e, `<button type="button" class="iconbtn" data-un="${esc(e.id)}|${esc(e.s || "")}" aria-label="${esc(e.t)} nicht gekocht, aus dem Kalender entfernen">Entfernen</button>`)).join("")}</ul>`
        : `<p class="note" style="margin:0">${canCook ? "Noch nichts abgehakt." : "Liegt in der Zukunft."}</p>`}
      ${plOpen.length ? `<h4>Geplant</h4><ul class="kal-list">${plOpen.map(p => li(p, p.out || p.rest || !canCook ? "" : `<button type="button" class="iconbtn" data-ck="${esc(p.id)}|${p.s}" aria-label="${esc(p.label)}: ${esc(p.t)} als gekocht abhaken">Gekocht ✓</button>`)).join("")}</ul>` : ""}
      ${inWeek ? `<div><button type="button" class="btn" data-goweek>Im Wochenplan zeigen</button></div>` : ""}
      ${dayParts}
    </section>
    <details class="panel kal-more" id="kalHist"${histOpen ? " open" : ""}><summary>Verlauf <span class="note">${total} gekocht${thisMonth ? ` · ${thisMonth} in diesem Monat` : ""}</span></summary>
      ${total ? `<ul class="kal-hist">${dates.slice(0, 30).map(d => `<li><b>${long(d)}</b>${c[d].map(e => `<button type="button" class="ttl" style="all:unset;cursor:pointer;display:block" data-open="${esc(e.id)}">${esc(e.t)}</button>`).join("")}</li>`).join("")}</ul>
        ${top.length ? `<h3 style="font-size:1rem;margin:12px 0 4px">Am häufigsten gekocht</h3><ol style="margin:0;padding-left:1.4em">${top.map(f => `<li>${esc(f.t)} <span class="note">${f.n}×</span></li>`).join("")}</ol>` : ""}`
      : `<p class="note">Hier erscheinen nur Gerichte, die du im Wochenplan, hier im Kalender oder im Rezept als „gekocht“ abhakst.</p>`}
    </details></div>`;
}
function refresh() { if (host && !host.hidden && host.isConnected) render(); }

function onClick(e) {
  if (!host || !host.contains(e.target)) return;
  const b = e.target.closest("button"); if (!b) return;
  let focus = null;
  if (b.dataset.day) { selDay = b.dataset.day; if (selDay.slice(0, 7) !== month) month = selDay.slice(0, 7); focus = `[data-day="${selDay}"]`; }
  else if (b.dataset.mon) { const [y, m] = month.split("-").map(Number), dt = new Date(y, m - 1 + +b.dataset.mon, 1); month = iso(dt).slice(0, 7); focus = `[data-mon="${b.dataset.mon}"]`; }
  else if (b.hasAttribute("data-today")) { selDay = today(); month = selDay.slice(0, 7); focus = `[data-day="${selDay}"]`; }
  else if (b.dataset.open) { const r = (typeof R !== "undefined" ? R : []).find(x => x.id === b.dataset.open); if (r && root.openR) root.openR(r); return; }
  else if (b.dataset.un) { const [id, s] = b.dataset.un.split("|"); remove(selDay, id, s); focus = "#kalDayH"; }
  else if (b.dataset.ck) { const [id, s] = b.dataset.ck.split("|"), p = (root.WP.plannedOn(selDay) || []).find(x => x.id === id && x.s === s);
    if (p) add({date: selDay, id, s, t: p.t, f: p.f}); focus = "#kalDayH"; }
  else if (b.hasAttribute("data-goweek")) { root.WP && root.WP.showDay && root.WP.showDay(selDay); return; }
  else return;
  render();
  if (focus) { const f = host.querySelector(focus); if (f) { if (f.tagName === "H3") f.setAttribute("tabindex", "-1"); f.focus(); } }
}
doc.addEventListener("click", onClick);
doc.addEventListener("toggle", e => { if (e.target && e.target.id === "kalHist") histOpen = e.target.open; }, true);
doc.addEventListener("kal-changed", () => refresh());

/* Im Rezept: „Heute gekocht“ abhaken (trägt das Gericht in den Kalender ein, beim passenden Platz aus dem Wochenplan) */
let curR = null;
function wrapOpen() {
  if (typeof root.openR !== "function" || root.openR.__kal) return !!root.openR;
  const o = root.openR; root.openR = function (r) { curR = r; return o.apply(this, arguments); }; root.openR.__kal = true; return true;
}
function slotFor(r) {
  const p = root.WP && root.WP.plannedOn ? root.WP.plannedOn(today()).find(x => x.id === r.id) : null; if (p) return p.s;
  const h = new Date().getHours(); return h < 11 ? "fr" : h < 15 ? "mi" : h < 17 ? "sn" : "ab";
}
function cookedBtn() {
  const body = doc.getElementById("dlgbody"); if (!body || !curR || !doc.getElementById("pickT") || body.querySelector(".kal-cooked")) return;
  const r = curR, b = doc.createElement("button"); b.type = "button"; b.className = "btn kal-cooked";
  const sync = () => { const on = isCooked(today(), r.id); b.setAttribute("aria-pressed", on); b.textContent = on ? "Heute gekocht ✓ (im Kalender)" : "Heute gekocht? Im Kalender abhaken"; };
  b.onclick = () => { const on = isCooked(today(), r.id); if (on) remove(today(), r.id); else add({date: today(), id: r.id, t: r.t, s: slotFor(r)}); sync(); };
  sync();
  const bot = body.querySelector(":scope > .ab-dbot"); if (bot) body.insertBefore(b, bot); else body.appendChild(b);
}
function init() {
  if (!wrapOpen()) { let n = 0; const t = setInterval(() => { if (wrapOpen() || ++n > 40) clearInterval(t); }, 250); }
  const body = doc.getElementById("dlgbody");
  if (body) new MutationObserver(() => setTimeout(cookedBtn, 0)).observe(body, {childList: true});
}
if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", init); else init();

root.KAL = {data, list, isCooked, add, remove, toggle, recent, addDayPart, render, refresh, iso, today};
doc.dispatchEvent(new CustomEvent("kal-ready"));
})(window);
