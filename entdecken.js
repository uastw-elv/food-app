/* Entdecken: Startseite der Rezepte und Ergänzungen im Rezeptdetail.
   1. Startseite (nur ohne Suche und Filter): „Rezept des Tages“, Themen-Reihen zum Querwischen mit „Alle“,
      Kachel „Was hast du im Kühlschrank?“. „Alle“ setzt den passenden Filter (sichtbar im Filter-Blatt).
   2. Rezeptdetail: Nährwert-Ringe (Anteil am Tagesziel aus dem Wochenplan), Kochutensilien aus den Schritten,
      Zeitangaben in den Schritten antippbar (öffnet den Kochmodus genau bei diesem Schritt mit Timer).
   Nutzt globale Helfer aus index.html: $, esc, R, L, sel, save, buildDims, render, shown, ratings, imgOf, openR,
   showTab, factorOf, colls. Muss vor layout.js geladen werden (dessen Aufklappen liest .nut b). */
(() => {
const d = document, g = id => d.getElementById(id);

const css = `
#entd { display: grid; grid-template-columns: minmax(0, 1fr); gap: 22px; margin: 4px 0 18px }
#entd > * { min-width: 0 }
#entd[hidden] { display: none }
.en-hero { all: unset; box-sizing: border-box; position: relative; display: block; border-radius: 20px; overflow: hidden; cursor: pointer;
  background: var(--accent-soft); height: clamp(240px, 68vw, 420px); width: 100% }
.en-hero img, .en-hero .en-ph { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover }
.en-hero .en-ph { display: grid; place-items: center; color: var(--accent); font: 700 5rem var(--display) }
.en-hero .en-cap { position: absolute; left: 0; right: 0; bottom: 0; padding: 56px 16px 16px; color: #fff;
  background: linear-gradient(to top, rgba(0,0,0,.82), rgba(0,0,0,.55) 55%, transparent) }
.en-hero .en-kick { display: inline-block; font: 700 12px var(--body); letter-spacing: .08em; text-transform: uppercase;
  background: var(--accent); color: var(--accent-ink); border-radius: 99px; padding: 3px 10px }
.en-hero .en-ht { display: block; font: 700 1.55rem/1.15 var(--display); margin: 8px 0 6px; color: #fff }
.en-hero .en-facts { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 14px }
.en-hero:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px }
.en-rh { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 8px }
.en-rh h2 { font: 700 1.2rem/1.2 var(--display); margin: 0 }
.en-all { all: unset; box-sizing: border-box; min-height: 44px; min-width: 44px; padding: 0 4px; display: inline-flex; align-items: center; gap: 4px;
  color: var(--accent); font: 700 14px var(--body); cursor: pointer; flex: none; text-decoration: underline; text-underline-offset: 3px }
.en-all:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 6px }
.en-scroll { list-style: none; margin: 0 -16px; padding: 2px 16px 8px; display: flex; gap: 12px; overflow-x: auto; scroll-snap-type: x mandatory;
  scroll-padding: 0 16px; -webkit-overflow-scrolling: touch; scrollbar-width: none }
.en-scroll::-webkit-scrollbar { display: none }
.en-scroll li { flex: 0 0 clamp(150px, 42vw, 200px); scroll-snap-align: start; display: flex }
.en-card { all: unset; box-sizing: border-box; cursor: pointer; display: flex; flex-direction: column; width: 100%; background: var(--surface);
  border: 1px solid var(--line); border-radius: 16px; overflow: hidden }
.en-card:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px }
.en-card img, .en-card .en-ph { aspect-ratio: 4 / 3; width: 100%; object-fit: cover; background: var(--accent-soft); display: block }
.en-card .en-ph { display: grid; place-items: center; color: var(--accent); font: 700 2.2rem var(--display) }
.en-card .en-b { padding: 8px 10px 10px; display: grid; gap: 4px; flex: 1; align-content: start }
.en-card .en-t { font: 600 14px/1.3 var(--body); margin: 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; color: var(--ink) }
.en-card .en-f { font-size: 12px; color: var(--muted); display: flex; gap: 8px; flex-wrap: wrap }
.en-fridge { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 14px; padding: 16px; border-radius: 18px;
  background: var(--surface); border: 1px solid var(--line) }
.en-fridge:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px }
.en-fridge .en-ic { width: 52px; height: 52px; border-radius: 50%; background: var(--accent-soft); color: var(--accent); display: grid; place-items: center; flex: none }
.en-fridge b { display: block; font: 700 1.1rem/1.25 var(--display); color: var(--ink) }
.en-fridge span { font-size: 14px; color: var(--muted) }
.en-fridge .en-go { margin-left: auto; color: var(--accent); flex: none }
.en-allh { font: 700 1.2rem/1.2 var(--display); margin: 4px 0 -8px }
/* Rezeptdetail */
.nut.en-rings { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px }
.nut.en-rings > div { background: none; padding: 0; display: grid; justify-items: center; gap: 2px }
.en-ring { position: relative; display: block; width: min(100%, 76px); aspect-ratio: 1 }
.en-ring svg { width: 100%; height: 100%; transform: rotate(-90deg) }
.en-ring .t { stroke: var(--line) } .en-ring .v { stroke: var(--rc, var(--accent)); stroke-linecap: round }
.nut.en-rings .en-ring > div { background: none; border-radius: 0; padding: 0; position: absolute; inset: 0; display: grid; place-content: center; text-align: center; line-height: 1.05 }
.nut.en-rings b { font-size: 1rem; display: block } .nut.en-rings .u { font-size: 12px; color: var(--ink); display: block }
.nut.en-rings .p { font-size: 12px; color: var(--muted); display: block }
.en-tools { display: flex; flex-wrap: wrap; gap: 8px 14px; list-style: none; margin: 8px 0 12px; padding: 0 }
.en-tools li { display: grid; justify-items: center; gap: 4px; width: 68px; text-align: center; font-size: 12px; color: var(--muted) }
.en-tools .en-ic { width: 46px; height: 46px; border-radius: 50%; background: var(--accent-soft); color: var(--accent); display: grid; place-items: center }
.en-tl { font: 600 12px var(--body); letter-spacing: .06em; text-transform: uppercase; color: var(--muted); margin: 8px 0 0 }
.en-time { all: unset; box-sizing: border-box; cursor: pointer; color: var(--accent); font-weight: 700; text-decoration: underline; text-underline-offset: 3px;
  display: inline-flex; align-items: center; gap: 2px; min-height: 24px; padding: 0 2px; border-radius: 6px }
.en-time:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px }
.en-time svg { flex: none }
`;
const st = d.createElement("style"); st.textContent = css; d.head.appendChild(st);

const ic = (p, s = 24) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${p}</svg>`;
const I = {
  fridge: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M5 10h14M9 5v2M9 13v3"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
  clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M10 2h4"/>',
  ofen: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M7 6.5h.01M10 6.5h.01"/><rect x="7" y="12" width="10" height="5" rx="1"/>',
  pfanne: '<path d="M2 11h14a7 6 0 0 1-14 0z"/><path d="M16 11.5l6-2.5"/>',
  topf: '<path d="M5 9h14v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z"/><path d="M3 9h2M19 9h2M9 6h6"/>',
  reibe: '<path d="M8 3h8l2 18H6z"/><path d="M10 8h.01M14 8h.01M10 12h.01M14 12h.01M10 16h.01M14 16h.01"/>',
  mixer: '<path d="M10 2h4v9h-4z"/><path d="M12 11v6M9 21h6l-1-4h-4z"/>',
  besen: '<path d="M12 13v9"/><path d="M12 13c-4-2-5-6-4-10M12 13c4-2 5-6 4-10M12 13c-1.5-3-1.5-7 0-10"/>',
  sieb: '<path d="M3 10h14a7 7 0 0 1-14 0z"/><path d="M17 11l5-2M7 13h.01M10 15h.01M13 13h.01"/>',
  blech: '<rect x="2" y="8" width="20" height="8" rx="1"/><path d="M5 12h14"/>',
  form: '<rect x="3" y="7" width="18" height="11" rx="2"/><path d="M7 7V5M17 7V5"/>',
  schuessel: '<path d="M3 11h18a9 7 0 0 1-18 0z"/><path d="M8 20h8"/>',
  holz: '<path d="M4 17L17 4M7 20L20 7"/><path d="M3 18l3 3M18 3l3 3"/>',
  wok: '<path d="M2 10h17a8.5 7 0 0 1-17 0z"/><path d="M19 11l3-2"/>',
  grill: '<path d="M4 10h16a8 6 0 0 1-16 0z"/><path d="M8 20l2-4M16 20l-2-4M9 4c0 2 2 2 2 4M14 4c0 2 2 2 2 4"/>',
  maschine: '<rect x="6" y="12" width="12" height="9" rx="2"/><path d="M8 12V7a4 4 0 0 1 8 0v5"/><circle cx="12" cy="16.5" r="1.5"/>',
  mikro: '<rect x="2" y="5" width="20" height="14" rx="2"/><rect x="5" y="8" width="10" height="8" rx="1"/><path d="M18 9v.01M18 13v.01"/>'
};
// Kochutensilien aus dem Text der Schritte (Reihenfolge = Anzeige)
const TOOLS = [
  ["Ofen", "ofen", /\b(back)?ofen|\bbacken\b|\bbackt\b|überbacken|grillfunktion|umluft|ober-? ?und unterhitze|\boven\b|\bbake\b/i],
  ["Backblech", "blech", /backblech|blech\b|baking (sheet|tray)/i],
  ["Auflaufform", "form", /auflaufform|gratinform|ofenform|casserole dish|baking dish/i],
  ["Backform", "form", /springform|kastenform|muffinform|tarteform|kuchenform|\bloaf pan|muffin tin/i],
  ["Pfanne", "pfanne", /pfanne|\bpan\b|skillet/i],
  ["Wok", "wok", /\bwok\b/i],
  ["Topf", "topf", /topf|kochtopf|\bpot\b|saucepan|bräter|salzwasser|kochende[mn]?[^.]{0,25}wasser|boiling water/i],
  ["Sieb", "sieb", /\bsieb|abgie(ß|ss)en|abseihen|\bdrain\b|colander/i],
  ["Schüssel", "schuessel", /schüssel|\bbowl\b/i],
  ["Schneebesen", "besen", /schneebesen|\bverquirl|aufschlagen|steif schlagen|\bwhisk/i],
  ["Reibe", "reibe", /reibe\b|\breiben\b|gerieben|raspel|\bgrate/i],
  ["Pürierstab", "mixer", /pürier|stabmixer|mixer|\bmixen\b|\bblend/i],
  ["Küchenmaschine", "maschine", /küchenmaschine|food processor|thermomix|knethaken/i],
  ["Nudelholz", "holz", /nudelholz|teigrolle|ausrollen|rolling pin|\broll out/i],
  ["Grill", "grill", /\bgrill(en|rost)?\b|\bgrill\b|barbecue/i],
  ["Mikrowelle", "mikro", /mikrowelle|microwave/i]
];
const toolsOf = r => {
  const txt = r.st.map(s => s[0] + " " + (s[1] || "")).join(" \n ");
  const out = [], seen = new Set();
  TOOLS.forEach(([lab, k, re]) => { if (re.test(txt) && !seen.has(lab)) { seen.add(lab); out.push([lab, k]); } });
  // Grill nur, wenn nicht bloß „Grillfunktion“ des Ofens gemeint ist
  if (seen.has("Grill") && /grillfunktion|grillstufe|unter dem grill/i.test(txt) && !/\bgrillrost|grillen\b/i.test(txt)) return out.filter(x => x[0] !== "Grill");
  return out;
};

/* ---------- Tageszufall: gleiche Auswahl den ganzen Tag, morgen eine neue ---------- */
const today = () => { const n = new Date(); return `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`; };
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const daySort = (list, key) => { const k = today() + "|" + key; return list.map(r => [hash(k + r.id), r]).sort((a, b) => a[0] - b[0]).map(x => x[1]); };
const ok = r => r.wk && r.st.length && r.ing.length >= 2 && r.status !== "pruefen" && !(ratings[r.id] && ratings[r.id].verdict === "aussortieren");
const has = tags => r => tags.every(t => r.tags.includes(t));
function pickN(list, key, n, skip) {
  const s = daySort(list.filter(r => !skip.has(r.id)), key);
  const withImg = s.filter(r => imgOf(r)), rest = s.filter(r => !imgOf(r));
  return withImg.concat(rest).slice(0, n);
}

function rows() {
  const m = new Date().getMonth(), dd = new Date().getDate();
  const out = [];
  const fav = (colls && colls.Favoriten) || [];
  if (fav.length) out.push({k: "fav", h: "Deine Favoriten", tags: ["sammlung:Favoriten"], f: r => fav.includes(r.id), keep: true});
  out.push({k: "saison", h: "Gerade in Saison", tags: ["saison:jetzt"]});
  if ((m === 10 && dd >= 15) || m === 11) out.push({k: "xmas", h: "Weihnachtszeit", tags: ["anlass:weihnachten"]});
  if (m >= 5 && m <= 7) out.push({k: "grill", h: "Ab auf den Grill", tags: ["anlass:grillen"]});
  out.push({k: "schnell", h: "Schnell: höchstens 30 Min.", tags: ["aufwand:schnell", "gang:hauptgericht"]});
  out.push({k: "prot", h: "Proteinreich", tags: ["naehrwert:proteinreich", "gang:hauptgericht"]});
  out.push({k: "veggie", h: "Vegetarische Hauptgerichte", tags: ["ernaehrungsform:vegetarisch", "gang:hauptgericht"]});
  out.push({k: "suppe", h: "Suppen & Eintöpfe", tags: ["gang:suppe"]});
  out.push({k: "guenstig", h: "Günstig unter 2,50 € je Portion", tags: ["kosten:guenstig", "gang:hauptgericht"]});
  out.push({k: "prep", h: "Zum Vorkochen (Meal Prep)", tags: ["aufwand:meal_prep"]});
  out.push({k: "suess", h: "Für Naschkatzen", tags: ["gang:dessert"]});
  return out;
}

/* ---------- Startseite ---------- */
let sec = null, sig = "";
const facts = r => [r.tm ? `${r.tm} Min.` : "", r.n ? `${r.n[0]} kcal` : "", r.n ? `${r.n[1]} g Protein` : ""].filter(Boolean);
const miniCard = r => { const im = imgOf(r);
  return `<li><button type="button" class="en-card" data-id="${esc(r.id)}">${im ? `<img src="${esc(im)}" alt="" loading="lazy">` : `<span class="en-ph" aria-hidden="true">${esc(r.t[0] || "?")}</span>`}
    <span class="en-b"><span class="en-t">${esc(r.t)}</span><span class="en-f">${facts(r).slice(0, 2).map(x => `<span>${esc(x)}</span>`).join("")}</span></span></button></li>`; };

function build() {
  if (!sec || !R.length) return;
  const pool = R.filter(ok), skip = new Set();
  // Rezept des Tages: Hauptgericht mit Bild, bevorzugt saisonal
  const main = pool.filter(r => r.tags.includes("gang:hauptgericht") && imgOf(r));
  const seas = main.filter(r => r.tags.includes("saison:jetzt"));
  const hero = daySort(seas.length ? seas : main.length ? main : pool, "hero")[0];
  if (hero) skip.add(hero.id);
  const rs = rows().map(x => { const f = x.f || has(x.tags), all = (x.keep ? R : pool).filter(f);
    const items = pickN(all, x.k, 12, x.keep ? new Set() : skip); if (!x.keep) items.forEach(r => skip.add(r.id));
    return {...x, n: all.length, items}; }).filter(x => x.items.length >= 3);
  const s = (hero ? hero.id + !!imgOf(hero) : "") + rs.map(x => x.k + x.items.map(r => r.id + (imgOf(r) ? 1 : 0)).join()).join("|");
  if (s === sig) { placeTeaser(); return; } sig = s;
  const kt = g("kbTeaser"); if (kt && sec.contains(kt)) g("grid").before(kt);   // Kühlschrank-Kachel vor dem Neuzeichnen retten
  const im = hero && imgOf(hero), isSeas = hero && hero.tags.includes("saison:jetzt");
  const rowHtml = x => `<section class="en-row" aria-labelledby="en-${x.k}"><div class="en-rh"><h2 id="en-${x.k}">${esc(x.h)}</h2>
      <button type="button" class="en-all" data-tags="${esc(x.tags.join("|"))}" aria-label="Alle ${x.n} Rezepte: ${esc(x.h)}">Alle ${x.n}</button></div>
      <ul class="en-scroll" role="list">${x.items.map(miniCard).join("")}</ul></section>`;
  sec.innerHTML = (hero ? `<button type="button" class="en-hero" data-id="${esc(hero.id)}" aria-label="Rezept des Tages: ${esc(hero.t)}, ${esc(facts(hero).join(", "))}">
      ${im ? `<img src="${esc(im)}" alt="">` : `<span class="en-ph" aria-hidden="true">${esc(hero.t[0] || "?")}</span>`}
      <span class="en-cap" aria-hidden="true"><span class="en-kick">Rezept des Tages${isSeas ? " · saisonal" : ""}</span><span class="en-ht">${esc(hero.t)}</span>
      <span class="en-facts">${facts(hero).map(x => `<span>${esc(x)}</span>`).join("")}</span></span></button>` : "")
    + rs.slice(0, 2).map(rowHtml).join("")
    + `<div id="enSlot">${d.querySelector('.tabs [data-tab="kuehl"]') ? `<button type="button" class="en-fridge" id="enFridge"><span class="en-ic">${ic(I.fridge, 28)}</span>
      <span><b>Was hast du im Kühlschrank?</b><span>Zutaten wählen, passende Rezepte finden</span></span><span class="en-go">${ic(I.chev)}</span></button>` : ""}</div>`
    + rs.slice(2).map(rowHtml).join("")
    + `<h2 class="en-allh">Alle Rezepte</h2>`;
  placeTeaser();
}
// Die Kühlschrank-Kachel aus kuehlschrank.js (#kbTeaser, mit Zutaten zum Antippen) ersetzt die einfache Kachel hier
function placeTeaser() {
  const kt = g("kbTeaser"), slot = g("enSlot"); if (!kt || !slot || kt.parentNode === slot) return;
  slot.replaceChildren(kt);
}
function sync() {
  if (!sec) return;
  const q = (g("q") && g("q").value.trim()) || "";
  const off = !!q || Object.keys(sel).length > 0 || (g("view") && g("view").value !== "aktiv");
  sec.hidden = off;
  if (!off) build();
}
function mount() {
  const grid = g("grid"); if (!grid || g("entd")) return;
  sec = d.createElement("section"); sec.id = "entd"; sec.setAttribute("aria-label", "Entdecken"); grid.before(sec);
  sec.onclick = e => {
    const c = e.target.closest("[data-id]"); if (c) { const r = R.find(x => x.id === c.dataset.id); if (r) openR(r); return; }
    const a = e.target.closest(".en-all"); if (a) {
      sel = {}; a.dataset.tags.split("|").forEach(t => sel[t] = 1); if (g("q")) g("q").value = "";
      save(); buildDims(); shown = 60; render(); window.scrollTo({top: 0}); const h = g("count"); if (h) { h.tabIndex = -1; h.focus({preventScroll: true}); }
      return; }
    if (e.target.closest("#enFridge")) { showTab("kuehl"); window.scrollTo({top: 0}); }
  };
  new MutationObserver(placeTeaser).observe(grid.parentNode, {childList: true});
  const base = render;
  render = function () { const x = base.apply(this, arguments); try { sync(); } catch (e) {} return x; };
  sync();
}

/* ---------- Rezeptdetail ---------- */
let cur = null;
if (typeof window.openR === "function") { const o = window.openR; window.openR = function (r) { cur = r; return o.apply(this, arguments); }; }
const load = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def } catch (e) { return def } };
function targets() {
  const S = load("wp-settings", null) || {}, kcal = +S.kcal > 800 ? +S.kcal : 2200, kg = +S.kg || 0;
  return {kcal, prot: kg ? kg * 1.2 : kcal * .15 / 4, carb: kcal * .5 / 4, fat: kcal * .3 / 9, own: +S.kcal > 800};
}
const fmt = x => String(Math.round(x));
function rings(box, r) {
  const nut = box.querySelector(".nut"); if (!nut || nut.classList.contains("en-rings")) return;
  const T = targets(), C = 2 * Math.PI * 15.5;
  const items = [["kcal", r.n[0], "", T.kcal, "#d2603a"], ["Protein", r.n[1], " g", T.prot, "var(--accent)"],
    ["Kohlenhydrate", r.n[2], " g", T.carb, "#5b8fd6"], ["Fett", r.n[3], " g", T.fat, "#9a6fd0"]];
  nut.classList.add("en-rings");
  nut.innerHTML = items.map(([lab, v, u, t, col]) => { const p = Math.round(v / t * 100), dash = Math.min(1, v / t) * C;
    return `<div role="group" aria-label="${lab}: ${fmt(v)}${u}${lab === "kcal" ? " kcal" : ""}, ${p} Prozent deines Tagesziels">
      <span class="en-ring" style="--rc:${col}" aria-hidden="true"><svg viewBox="0 0 36 36"><circle class="t" cx="18" cy="18" r="15.5" fill="none" stroke-width="3.2"/>
      <circle class="v" cx="18" cy="18" r="15.5" fill="none" stroke-width="3.2" stroke-dasharray="${dash.toFixed(1)} ${C.toFixed(1)}"/></svg>
      <div><b>${fmt(v)}${u}</b></div></span><span class="u" aria-hidden="true">${lab === "Kohlenhydrate" ? "Kohlenhydr." : lab}</span><span class="p" aria-hidden="true">${p} %</span></div>`; }).join("");
  const note = d.createElement("p"); note.className = "note"; note.style.margin = "6px 0 0";
  note.textContent = `Ringe: Anteil je Portion an deinem Tagesziel (${fmt(T.kcal)} kcal${T.own ? ", aus dem Wochenplan" : ", Richtwert; im Wochenplan änderbar"}).`;
  nut.after(note);
}
function tools(box, r) {
  if (box.querySelector(".en-tools")) return;
  const t = toolsOf(r); if (!t.length) return;
  const h = box.querySelector(":scope > h3"); if (!h) return;
  const lab = d.createElement("p"); lab.className = "en-tl"; lab.id = "enToolsL"; lab.textContent = "Du brauchst";
  const ul = d.createElement("ul"); ul.className = "en-tools"; ul.setAttribute("aria-labelledby", "enToolsL");
  ul.innerHTML = t.map(([l, k]) => `<li><span class="en-ic">${ic(I[k] || I.topf, 26)}</span>${esc(l)}</li>`).join("");
  h.after(lab, ul);
}
// gleiche Zeitangaben wie im Kochmodus (kochen.js)
const TRE = /(\d+(?:[.,]\d+)?|½)(?:\s*(?:–|-|bis|to)\s*(\d+(?:[.,]\d+)?))?\s*(Sekunden|Sek\.?|Minuten|Minute|Min\.?|Stunden|Stunde|Std\.?|seconds?|secs?|minutes?|mins?|hours?|hrs?)(?![a-zäöü])/gi;
function times(box, r) {
  if (typeof window.startCook !== "function") return;
  box.querySelectorAll("ol.steps > li").forEach((li, i) => {
    const walker = d.createTreeWalker(li, NodeFilter.SHOW_TEXT), nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(n => {
      const s = n.nodeValue; TRE.lastIndex = 0; if (!TRE.test(s)) return; TRE.lastIndex = 0;
      const frag = d.createDocumentFragment(); let last = 0, m;
      while ((m = TRE.exec(s))) {
        frag.appendChild(d.createTextNode(s.slice(last, m.index)));
        const b = d.createElement("button"); b.type = "button"; b.className = "en-time"; b.dataset.step = i;
        b.setAttribute("aria-label", `${m[0]}: Kochmodus bei Schritt ${i + 1} öffnen, Timer starten`);
        b.innerHTML = `${esc(m[0])}${ic(I.clock, 14)}`; frag.appendChild(b); last = m.index + m[0].length;
      }
      frag.appendChild(d.createTextNode(s.slice(last))); n.replaceWith(frag);
    });
  });
  box.onclick = e => { const b = e.target.closest(".en-time"); if (!b || !cur) return;
    const f = typeof factorOf === "function" ? factorOf(cur) : 1; window.startCook(cur, f, +b.dataset.step); };
}
function shape() {
  const body = g("dlgbody"), r = cur; if (!body || !r || !body.querySelector("#pickT")) return;
  const boxes = [...body.querySelectorAll(".box")];
  const nb = boxes.find(x => x.querySelector(".nut")); if (nb && r.n) rings(nb, r);
  const zb = boxes.find(x => /^Zubereitung/.test((x.querySelector("h3") || {}).textContent || ""));
  if (zb && r.st.length) { tools(zb, r); if (!zb.dataset.en) { zb.dataset.en = 1; times(zb, r); } }
}

function init() {
  mount();
  const body = g("dlgbody"); if (body) new MutationObserver(shape).observe(body, {childList: true});
  d.addEventListener("tab-shown", e => { if (e.detail === "katalog") sync(); });
  d.addEventListener("saison-ready", () => { sig = ""; sync(); });
}
init();
})();
