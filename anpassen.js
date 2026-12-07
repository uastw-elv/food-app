/* Zutaten anpassen: im Rezept Zutaten tauschen, weglassen, Menge ändern oder ergänzen – dauerhaft je Rezept.
   Dazu Regeln für alle Rezepte („Koriander immer weglassen“, „Ricotta immer durch Topfen ersetzen“).
   Die Änderungen werden direkt auf die Rezeptdaten (r.ing, r.n, r.st, r.tags) angewendet, damit Einkaufsliste,
   Wochenplan, Kochmodus, Kühlschrank und Kalorienzähler sie ohne eigene Anpassung übernehmen. Das Original bleibt
   in r._ing0/_n0/_st0/_tags0 erhalten.
   Speicher: rk-mods (je Rezept) und rk-zprefs (Regeln), beide im Haushalt geteilt (SHARED in pwa-sync.js).
   Nutzt globale Helfer aus index.html: R, $, esc, openR, render, buildDims, renderPicks, picks, scaleRaw, fmtQ, showTab.
   Nährwerte je 100 g kommen aus zutatenwerte.js (window.ZUTATEN_WERTE). */
(function () {
"use strict";
const d = document;
const W = {};                  // Name -> [Name, Kategorie, kcal, Eiweiß, Fett, KH, Ballaststoffe, €/kg, Allergene, Ernährung, Häufigkeit]
(window.ZUTATEN_WERTE || []).forEach(x => W[x[0]] = x);
const NAMES = Object.keys(W).sort((a, b) => (W[b][10] - W[a][10]) || a.localeCompare(b, "de"));
const ABSORB = {"Wasser": 0, "Pflanzenöl": .5};   // wie pipeline/nutrition.py
const short = n => String(n || "").replace(/\s*\(.*?\)\s*/g, " ").trim();

/* Typische Tauschpartner; sonst Zutaten derselben Kategorie (häufigste zuerst) */
const SWAP = {
  "Tofu": ["Räuchertofu", "Tempeh", "Hähnchenbrust", "Putenbrust", "Halloumi", "Kichererbsen"],
  "Räuchertofu": ["Tofu", "Tempeh", "Speck", "Halloumi"],
  "Hähnchenbrust": ["Putenbrust", "Tofu", "Räuchertofu", "Seitan", "Kichererbsen", "Garnelen"],
  "Huhn (ganz)": ["Hähnchenkeule", "Hähnchenbrust", "Putenbrust"],
  "Rinderhackfleisch": ["Faschiertes (gemischt)", "Veganes Hack (Soja)", "Linsen", "Putenbrust"],
  "Rindfleisch": ["Schweinefleisch", "Lammfleisch", "Seitan"],
  "Schweinefleisch": ["Hähnchenbrust", "Putenbrust", "Rindfleisch", "Tofu"],
  "Lammfleisch": ["Rindfleisch", "Schweinefleisch"],
  "Speck": ["Räuchertofu", "Schinken (gekocht)", "Rohschinken"],
  "Würstchen": ["Räuchertofu", "Schinken (gekocht)"],
  "Lachs": ["Fischfilet (weiß)", "Garnelen", "Räuchertofu"],
  "Fischfilet (weiß)": ["Lachs", "Garnelen", "Tofu"],
  "Garnelen": ["Fischfilet (weiß)", "Hähnchenbrust", "Tofu"],
  "Thunfisch (Dose)": ["Kichererbsen", "Hähnchenbrust"],
  "Quark (Topfen)": ["Skyr", "Hüttenkäse", "Ricotta", "Griechischer Joghurt", "Soja-Joghurt"],
  "Frischkäse": ["Quark (Topfen)", "Ricotta", "Hüttenkäse"],
  "Schlagsahne": ["Kochsahne (15 %)", "Hafer-Kochcreme", "Laktosefreie Schlagsahne", "Milch", "Kokosmilch"],
  "Saure Sahne": ["Joghurt", "Griechischer Joghurt", "Skyr", "Soja-Joghurt"],
  "Joghurt": ["Griechischer Joghurt", "Skyr", "Soja-Joghurt"],
  "Milch": ["Haferdrink", "Sojadrink", "Mandeldrink", "Laktosefreie Milch"],
  "Butter": ["Margarine", "Rapsöl", "Olivenöl", "Kokosfett"],
  "Käse (Hartkäse)": ["Parmesan", "Mozzarella", "Feta (Schafskäse)", "Hefeflocken"],
  "Parmesan": ["Käse (Hartkäse)", "Hefeflocken"],
  "Mozzarella": ["Feta (Schafskäse)", "Halloumi", "Käse (Hartkäse)"],
  "Feta (Schafskäse)": ["Halloumi", "Mozzarella", "Räuchertofu"],
  "Ei": ["Leinsamen", "Chiasamen", "Apfelmark", "Seidentofu"],
  "Nudeln": ["Vollkornnudeln", "Glutenfreie Nudeln", "Reis"],
  "Reis": ["Vollkornreis", "Quinoa", "Bulgur", "Hirse", "Couscous"],
  "Couscous": ["Bulgur", "Quinoa", "Hirse"],
  "Weizenmehl": ["Dinkelmehl", "Vollkornmehl"],
  "Zucker": ["Kokosblütenzucker", "Honig", "Ahornsirup", "Agavendicksaft", "Süßstoff (Erythrit/Xylit)"],
  "Honig": ["Ahornsirup", "Agavendicksaft"],
  "Kartoffel": ["Süßkartoffel"],
  "Süßkartoffel": ["Kartoffel", "Kürbis"],
  "Spinat": ["Mangold", "Grünkohl", "Rucola"],
  "Koriander": ["Petersilie", "Basilikum", "Minze"],
  "Petersilie": ["Koriander", "Schnittlauch"],
  "Kichererbsen": ["Weiße Bohnen", "Linsen", "Kidneybohnen (gekocht)"],
  "Weiße Bohnen": ["Kichererbsen", "Kidneybohnen (gekocht)", "Schwarze Bohnen (gekocht)"],
  "Linsen": ["Kichererbsen", "Weiße Bohnen"],
  "Pinienkerne": ["Sonnenblumenkerne", "Cashewkerne", "Mandeln", "Walnüsse"],
  "Mandeln": ["Cashewkerne", "Haselnüsse", "Sonnenblumenkerne"],
  "Weißwein": ["Gemüsebrühe", "Zitronensaft"],
  "Rotwein": ["Gemüsebrühe", "Fleischbrühe"],
  "Bier": ["Gemüsebrühe"],
  "Fleischbrühe": ["Gemüsebrühe"],
  "Kokosmilch": ["Hafer-Kochcreme", "Schlagsahne"],
  "Mayonnaise": ["Joghurt", "Griechischer Joghurt"]
};
const suggest = (name, cat) => {
  const own = (SWAP[name] || []).filter(n => W[n] && n !== name);
  const same = cat ? NAMES.filter(n => W[n][1] === cat && n !== name && !own.includes(n)).slice(0, 8 - Math.min(own.length, 6)) : [];
  return [...own, ...same].slice(0, 10);
};

/* ---------- Speicher ---------- */
const load = k => { try { return JSON.parse(localStorage.getItem(k) || "{}") || {} } catch (e) { return {} } };
let MODS = load("rk-mods"), PREF = load("rk-zprefs");
const saveMods = () => { try { localStorage.setItem("rk-mods", JSON.stringify(MODS)) } catch (e) {} };
const savePref = () => { try { localStorage.setItem("rk-zprefs", JSON.stringify(PREF)) } catch (e) {} };
const clean = rid => { const m = MODS[rid]; if (!m) return;
  for (const k in m.c || {}) { const c = m.c[k]; if (!c.o && !c.s && !c.k && (!c.q || c.q === 1)) delete m.c[k]; }
  if ((!m.c || !Object.keys(m.c).length) && (!m.a || !m.a.length)) delete MODS[rid]; };

/* ---------- Anwenden ---------- */
const UNIT = /^\s*(k?g|mg|ml|cl|dl|l)\b\.?/i;
const UNIT2 = /^\s*(EL|TL|Prise[n]?|Msp\.?|Stange[n]?|Bund|Pkg\.?|Packung(en)?|Päckchen|Dose[n]?|Becher|Stück|Stk\.?|Zehe[n]?|Scheibe[n]?|Handvoll|Glas|Tasse[n]?|Blatt|Blätter|Zweig(e)?|Spritzer|Schuss|kleine[nr]?|große[nr]?|mittelgroße[nr]?)\b\.?/i;
function head(raw) {   // „200 g Tofu, natur“ -> „Tofu“
  let s = String(raw).replace(QRE, "").replace(UNIT, ""); for (let n = 0; n < 3; n++) s = s.replace(UNIT2, ""); s = s.trim();
  s = s.split(/[,(]/)[0].trim(); return s.length > 32 ? s.slice(0, 30) + "…" : s;
}
const disp = i => head(i[0]) || short(i[3]);
function swapRaw(i, q, to) {   // neue Zeile für eine getauschte Zutat
  const m = String(i[0]).match(QRE), rest = m ? i[0].slice(m[0].length) : "";
  const from = disp(i);
  let amt = "";
  if (m && UNIT.test(rest)) amt = scaleRaw(m[0], q) + rest.match(UNIT)[0].replace(/^\s*/, " ") + " ";
  else if (i[4]) { const g = i[4] * q; amt = `ca. ${g >= 100 ? Math.round(g / 10) * 10 : Math.round(g)} g `; }
  return `${amt}${short(to)} (statt ${from})`;
}
// Wirksame Änderung einer Zeile: eigene Änderung am Rezept vor Regel für alle Rezepte
function eff(i, c) {
  c = c || {}; const rule = !c.k && i[3] && PREF[i[3]] ? PREF[i[3]] : null;
  const o = c.o || (!c.s && rule && rule.o), s = c.s || (!c.o && rule && rule.s) || null;
  return {o: !!o, s: o ? null : s, q: c.q || 1, rule: !!(rule && !c.o && !c.s), c};
}
function lineMod(r, idx) { const m = MODS[r.id]; return m && m.c ? m.c[idx] : null; }

function apply(r) {
  if (!r || !Array.isArray(r.ing)) return;
  if (!r._ing0) { r._ing0 = r.ing; r._n0 = r.n; r._st0 = r.st; r._tags0 = r.tags; }
  const m = MODS[r.id] || {}, out = [], ch = [], fresh = [];
  if (m.c) for (const k of Object.keys(m.c)) {   // Rezeptdaten geändert? Änderung über den Zutatentext wiederfinden
    const c = m.c[k], i = r._ing0[k]; if (!c.w || (i && i[0] === c.w)) continue;
    delete m.c[k]; const j = r._ing0.findIndex(x => x[0] === c.w); if (j >= 0 && !m.c[j]) m.c[j] = c; }
  r._ing0.forEach((i, idx) => {
    const e = eff(i, m.c && m.c[idx]);
    if (e.o) { ch.push({t: "o", from: disp(i), rule: e.rule}); return; }
    if (e.s && W[e.s]) {
      const w = W[e.s]; out.push([swapRaw(i, e.q, e.s), i[1], i[2], e.s, i[4] ? Math.round(i[4] * e.q) : null, w[1]]);
      if (i[1] !== "o") fresh.push(e.s);
      ch.push({t: "s", from: disp(i), to: short(e.s), rule: e.rule}); return;
    }
    if (e.q !== 1) { out.push([scaleRaw(i[0], e.q), i[1], i[2], i[3], i[4] ? Math.round(i[4] * e.q) : null, i[5]]);
      ch.push({t: "q", from: disp(i), q: e.q}); return; }
    out.push(i);
  });
  (m.a || []).forEach(a => { if (!W[a.n]) return; const w = W[a.n];
    out.push([`${Math.round(a.g)} g ${short(a.n)} (ergänzt)`, "k", null, a.n, a.g, w[1]]); fresh.push(a.n); ch.push({t: "a", to: short(a.n)}); });
  if (!ch.length) { r.ing = r._ing0; r.n = r._n0; r.st = r._st0; r.tags = r._tags0; r._za = null; delete r._wpg; return; }
  r.ing = out; r._za = ch; delete r._wpg;
  // Nährwerte: Unterschied zwischen Original und angepasster Liste, je Portion (Rechnung wie pipeline/nutrition.py)
  const tot = list => list.reduce((t, i) => { if (i[1] === "o" || !i[4] || !i[3] || !W[i[3]]) return t;
    const w = W[i[3]], f = ABSORB[i[3]] ?? 1;
    for (let k = 0; k < 5; k++) t[k] += (w[2 + k] || 0) * i[4] * f / 100;
    t[5] += (w[7] || 0) * i[4] / 1000; return t; }, [0, 0, 0, 0, 0, 0]);
  if (r._n0 && r.sv) {
    const a = tot(r._ing0), b = tot(out), sv = r.sv, n0 = r._n0;
    // Reihenfolge in r.n: kcal, Eiweiß, KH, Fett, Ballaststoffe; in W: kcal, Eiweiß, Fett, KH, Ballaststoffe
    const dl = [b[0] - a[0], b[1] - a[1], b[3] - a[3], b[2] - a[2], b[4] - a[4]].map(x => x / sv);
    r.n = n0.slice(); for (let k = 0; k < 5; k++) r.n[k] = Math.max(0, Math.round(n0[k] + dl[k]));
    if (n0[6] != null) r.n[6] = Math.max(0, n0[6] + (b[5] - a[5]) / sv);
  }
  // Schritte: Namen getauschter Zutaten im Text ersetzen (wo es eindeutig geht)
  const reps = [];
  r._ing0.forEach((i, idx) => { const e = eff(i, m.c && m.c[idx]); if (!e.s || !W[e.s]) return;
    const toks = new Set([short(i[3] || ""), ...(String(i[3] || "").match(/\((.*?)\)/) || []).slice(1), head(i[0])].map(x => x.trim()).filter(x => x.length >= 3 && !/\s/.test(x)));
    toks.forEach(t => reps.push([t, short(e.s)])); });
  r.st = reps.length ? r._st0.map(s => { let t = s[0];
    reps.forEach(([a, b]) => { t = t.replace(new RegExp(`(^|[^\\p{L}])${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(n|en|s|e)?(?=[^\\p{L}]|$)`, "giu"), (x, p) => p + b); });
    return [t, ...s.slice(1)]; }) : r._st0;
  // Ernährungsform: neue Zutaten können vegan/vegetarisch/laktosefrei aufheben (nie hinzufügen)
  let tags = r._tags0;
  for (const n of fresh) { const w = W[n], diet = w[9] || "";
    if (!diet.includes("vegan")) tags = tags.filter(t => t !== "ernaehrungsform:vegan");
    if (!diet.includes("vegetarisch")) tags = tags.filter(t => t !== "ernaehrungsform:vegetarisch");
    if ((w[8] || "").includes("milch") && !diet.includes("laktosefrei")) tags = tags.filter(t => t !== "ernaehrungsform:laktosefrei"); }
  r.tags = tags;
  r._s = (r.t + " " + r.ing.map(i => i[0]).join(" ")).toLowerCase();
}
const ruleHits = () => Object.keys(PREF).length;
function applyAll() {
  if (typeof R === "undefined" || !R.length) return;
  const any = ruleHits();
  for (const r of R) if (any || MODS[r.id] || r._za) apply(r);
}
window.ZA = {apply, applyAll, mods: () => MODS, prefs: () => PREF};

/* Vor dem ersten Aufbau der Filter und Karten anwenden (index.html ruft buildDims() direkt nach dem Laden) */
if (typeof buildDims === "function") { const b = buildDims; buildDims = function () { applyAll(); return b.apply(this, arguments); }; }
if (typeof mergeImp === "function") { const mi = mergeImp; mergeImp = function () { const x = mi.apply(this, arguments); applyAll(); return x; }; }

/* ---------- Stil ---------- */
const css = d.createElement("style");
css.textContent = `
.za-sr { position: absolute !important; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap }
.za-bar { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; margin: 8px 0 4px }
.za-open { display: inline-flex; align-items: center; gap: 8px; min-height: 44px }
.za-sum { margin: 0; font-size: 13px; color: var(--muted); flex: 1 1 200px }
.za-sum b { color: var(--ink); font-weight: 600 }
.za-intro { margin: 6px 0 10px; color: var(--muted); font-size: 14px }
.za-kpi { display: flex; flex-wrap: wrap; gap: 6px 14px; padding: 10px 12px; border-radius: 12px; background: var(--accent-soft); margin: 0 0 8px; font-size: 14px }
.za-kpi b { font-weight: 700 } .za-kpi s { color: var(--muted) }
.za-list { list-style: none; margin: 0; padding: 0 }
.za-list > li { border-top: 1px solid var(--line) }
.za-role { font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); margin: 14px 0 4px; font-weight: 700 }
.za-row { all: unset; box-sizing: border-box; width: 100%; display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 6px 2px; cursor: pointer; color: var(--ink) }
.za-row:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 10px }
.za-row .tx { flex: 1; display: grid; gap: 2px; min-width: 0 }
.za-row .tx small { color: var(--muted); font-size: 13px }
.za-row .tx .off { text-decoration: line-through; color: var(--muted) }
.za-row .tag { font-size: 12px; font-weight: 600; border-radius: 999px; padding: 2px 8px; background: var(--accent-soft); color: var(--accent); white-space: nowrap }
.za-row .tag.warn { background: var(--warn-soft); color: var(--warn) }
.za-row::after { content: ""; width: 9px; height: 9px; border-right: 2px solid var(--muted); border-bottom: 2px solid var(--muted); transform: rotate(45deg); margin: -4px 6px 0 4px; flex: none }
.za-row[aria-expanded=true]::after { transform: rotate(-135deg); margin-top: 4px }
.za-ed { padding: 4px 0 14px; display: grid; gap: 12px }
.za-ed .lb { font-weight: 600; font-size: 14px; display: block; margin-bottom: 6px }
.za-step { display: flex; align-items: center; gap: 12px }
.za-step button { width: 44px; height: 44px; border-radius: 50%; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 1.3rem; cursor: pointer }
.za-step button:disabled { opacity: .4; cursor: default }
.za-step output { min-width: 4.5em; text-align: center; font-weight: 700 }
.za-chips { display: flex; flex-wrap: wrap; gap: 8px }
.za-chips .chip { min-height: 40px; padding: 6px 12px; font-size: 14px }
.za-search { width: 100%; min-height: 44px; font: inherit; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px }
.za-acts { display: flex; flex-wrap: wrap; gap: 8px } .za-acts .btn { min-height: 44px }
.za-check { display: flex; gap: 10px; align-items: center; font-size: 14px } .za-check input { width: 22px; height: 22px; flex: none }
.za-add { display: grid; gap: 8px; margin-top: 10px }
.za-add .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap }
.za-add input[type=number] { width: 7em; min-height: 44px; font: inherit; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px }
.za-msg { min-height: 1.4em; margin: 6px 0 0; font-size: 14px; color: var(--accent); font-weight: 600 }
.za-rules { list-style: none; margin: 0; padding: 0 }
.za-rules li { display: flex; align-items: center; gap: 10px; min-height: 52px; border-top: 1px solid var(--line) }
.za-rules li span { flex: 1 } .za-rules .btn { min-height: 44px }
#v-zutaten .za-card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r); padding: 14px 16px; margin: 0 0 14px }
#v-zutaten h2 { margin: 0 0 6px } #v-zutaten h3 { font-size: 1.05rem; margin: 0 0 8px }
#v-zutaten .za-recipes { list-style: none; margin: 0; padding: 0 }
#v-zutaten .za-recipes li { border-top: 1px solid var(--line) }
#v-zutaten .za-recipes button { all: unset; box-sizing: border-box; width: 100%; min-height: 52px; padding: 8px 2px; display: grid; gap: 2px; cursor: pointer }
#v-zutaten .za-recipes button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 10px }
#v-zutaten .za-recipes small { color: var(--muted) }
`;
d.head.appendChild(css);

const PEN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
const qTxt = q => q === 1 ? "Originalmenge" : String(q).replace(".", ",") + " ×";
const QS = [.25, .5, .75, 1, 1.25, 1.5, 2, 3];
const sumText = ch => ch.map(c => c.t === "o" ? `ohne ${c.from}` : c.t === "s" ? `${c.from} → ${c.to}` : c.t === "q" ? `${c.from} ${qTxt(c.q)}` : `+ ${c.to}`).join(" · ");

/* ---------- Im Rezept: Knopf + Zusammenfassung ---------- */
function decorate(r) {
  const ib = $("ingBox"); if (!ib || !r) return;
  const bar = d.createElement("div"); bar.className = "za-bar";
  const ch = r._za || [];
  bar.innerHTML = `<button type="button" class="btn za-open" id="zaOpen">${PEN}${ch.length ? "Anpassungen ändern" : "Zutaten anpassen"}</button>
    ${ch.length ? `<p class="za-sum"><b>Von euch angepasst:</b> ${esc(sumText(ch))}</p>` : ""}`;
  ib.before(bar);
  $("zaOpen").onclick = () => openEditor(r);
  if (!ch.length) return;
  // Nährwerte- und Zubereitungs-Box kennzeichnen
  const nut = $("dlgbody").querySelector(".nut"); const nn = nut && nut.parentElement.querySelector("p.note");
  if (nn) nn.textContent += " Mit euren Zutaten-Änderungen neu gerechnet.";
  const steps = [...$("dlgbody").querySelectorAll(".box > h3")].find(h => /^Zubereitung/.test(h.textContent));
  if (steps && ch.some(c => c.t !== "q")) { const p = d.createElement("p"); p.className = "note"; p.style.margin = "6px 0 0";
    p.textContent = `Angepasst: ${sumText(ch.filter(c => c.t !== "q"))}. Wo der Text die Original-Zutat noch nennt, gilt deine Änderung.`; steps.after(p); }
}
if (typeof openR === "function" && !openR.__za) {
  const prev = openR;
  const w = function (r) { if (r) apply(r); const x = prev.apply(this, arguments); try { decorate(r) } catch (e) {} return x; };
  w.__za = true; openR = w;
}
function refreshDetail(r) {
  const dl = $("dlg"); if (!dl || !dl.open) return;
  const top = dl.scrollTop, inner = $("dlgbody").scrollTop;
  dl.close(); openR(r);
  requestAnimationFrame(() => { dl.scrollTop = top; $("dlgbody").scrollTop = inner; const b = $("zaOpen");
    if (b) { b.scrollIntoView({block: "center"}); b.focus({preventScroll: true}); } });
}
function changed(r) {
  apply(r); try { buildDims(); render(); } catch (e) {}
  if (typeof picks !== "undefined" && picks.includes(r.id) && typeof renderPicks === "function") renderPicks();
  d.dispatchEvent(new CustomEvent("zutaten-angepasst", {detail: r.id}));
  if (!view.hidden) drawView();
}

/* ---------- Blatt „Zutaten anpassen“ ---------- */
const sh = d.createElement("dialog"); sh.id = "zaS"; sh.className = "ab-sheet"; sh.setAttribute("aria-labelledby", "zaSH");
sh.innerHTML = `<div class="ab-sh"><div class="ab-shhead"><h2 id="zaSH">Zutaten anpassen</h2><button class="btn primary" type="button" data-x>Fertig</button></div>
  <div class="ab-shbody" id="zaSB"></div></div>`;
d.body.appendChild(sh);
let E = null;   // {r, open: Index der aufgeklappten Zeile, add: Suchtext, addSel, msg}
sh.querySelector("[data-x]").onclick = () => sh.close();
sh.addEventListener("click", e => { if (e.target === sh) sh.close(); });
sh.addEventListener("close", () => { if (E && E.dirty) refreshDetail(E.r); else { const b = $("zaOpen"); if (b) b.focus(); } E = null; });

function openEditor(r) {
  E = {r, open: null, q: "", aq: "", asel: null, ag: 100, msg: "", dirty: false};
  drawEd(); sh.showModal();
  setTimeout(() => { const f = sh.querySelector(".za-row"); if (f) f.focus(); }, 30);
}
const mod = idx => { const m = MODS[E.r.id] ||= {c: {}, a: []}; m.c ||= {}; m.a ||= []; return m.c[idx] ||= {w: E.r._ing0[idx][0]}; };
function say(t) { E.msg = t; const m = $("zaMsg"); if (m) { m.textContent = ""; setTimeout(() => { m.textContent = t; }, 40); } }

function drawEd(focusSel) {
  const r = E.r; apply(r);
  const n0 = r._n0, n = r.n, m = MODS[r.id] || {};
  const kpi = n0 ? `<div class="za-kpi" aria-live="polite"><span>Je Portion: <b>${n[0]} kcal</b>${n[0] !== n0[0] ? ` <s>${n0[0]}</s>` : ""}</span>
    <span><b>${n[1]} g</b> Eiweiß${n[1] !== n0[1] ? ` <s>${n0[1]}</s>` : ""}</span><span><b>${n[2]} g</b> KH</span><span><b>${n[3]} g</b> Fett</span></div>` : "";
  const roles = [["k", "Einkaufen"], ["v", "Aus dem Vorrat"], ["o", "Optional"]];
  let h = `<p class="za-intro">Tippe eine Zutat an, um sie zu tauschen, wegzulassen oder die Menge zu ändern. Gilt dauerhaft für dieses Rezept, auch in Einkaufsliste und Wochenplan.</p>${kpi}`;
  if (!r._ing0.length) h += `<p class="note">Dieses Rezept hat keine Zutatenliste.</p>`;
  for (const [role, lab] of roles) {
    const idxs = r._ing0.map((i, k) => k).filter(k => r._ing0[k][1] === role); if (!idxs.length) continue;
    h += `<h3 class="za-role">${lab}</h3><ul class="za-list">${idxs.map(k => rowHtml(k)).join("")}</ul>`;
  }
  // Ergänzte Zutaten
  if ((m.a || []).length) h += `<h3 class="za-role">Von euch ergänzt</h3><ul class="za-rules">${m.a.map((a, k) =>
    `<li><span>${Math.round(a.g)} g ${esc(short(a.n))}</span><button type="button" class="btn" data-adel="${k}" aria-label="${esc(short(a.n))} wieder entfernen">Entfernen</button></li>`).join("")}</ul>`;
  h += `<h3 class="za-role">Zutat ergänzen</h3><div class="za-add">
    <label for="zaAq" class="lb" style="font-weight:600;font-size:14px">Zutat suchen</label>
    <input id="zaAq" class="za-search" type="search" autocomplete="off" placeholder="z. B. Spinat, Feta, Kichererbsen" value="${esc(E.aq)}">
    <div class="za-chips" id="zaAres" role="group" aria-label="Gefundene Zutaten">${addResults()}</div>
    ${E.asel ? `<div class="row"><label for="zaAg">Menge für das ganze Rezept in Gramm</label><input id="zaAg" type="number" inputmode="numeric" min="1" max="5000" step="5" value="${E.ag}">
      <button type="button" class="btn primary" id="zaAok">${esc(short(E.asel))} ergänzen</button></div>` : ""}</div>`;
  if (MODS[r.id]) h += `<div class="za-acts" style="margin-top:16px"><button type="button" class="btn" id="zaReset">Alle Änderungen an diesem Rezept zurücksetzen</button></div>`;
  h += `<p class="za-msg" id="zaMsg" role="status">${esc(E.msg)}</p>`;
  $("zaSB").innerHTML = h;
  if (focusSel) { const f = sh.querySelector(focusSel); if (f) f.focus(); }
}
function addResults() {
  const q = E.aq.trim().toLowerCase(); if (!q) return "";
  const hit = NAMES.filter(n => n.toLowerCase().includes(q)).slice(0, 12);
  return hit.length ? hit.map(n => `<button type="button" class="chip" data-asel="${esc(n)}" aria-pressed="${E.asel === n}">${esc(n)}</button>`).join("")
    : `<p class="note" style="margin:0">Keine passende Zutat gefunden.</p>`;
}
function rowHtml(k) {
  const r = E.r, i = r._ing0[k], c = lineMod(r, k) || {}, e = eff(i, c), open = E.open === k;
  let tag = "", main = esc(i[0]), sub = "";
  if (e.o) { tag = `<span class="tag warn">${e.rule ? "Regel: weg" : "weggelassen"}</span>`; main = `<span class="off">${esc(i[0])}</span>`; }
  else if (e.s) { tag = `<span class="tag">${e.rule ? "Regel" : "getauscht"}</span>`; main = esc(swapRaw(i, e.q, e.s).replace(/ \(statt .*\)$/, "")); sub = `Original: ${esc(i[0])}`; }
  else if (e.q !== 1) { tag = `<span class="tag">${esc(qTxt(e.q))}</span>`; main = esc(scaleRaw(i[0], e.q)); sub = `Original: ${esc(i[0])}`; }
  let h = `<li><button type="button" class="za-row" data-row="${k}" aria-expanded="${open}" aria-controls="zaEd${k}">
    <span class="tx"><span>${main}</span>${sub ? `<small>${sub}</small>` : ""}</span>${tag}</button>`;
  if (open) h += edHtml(k, i, c, e);
  return h + "</li>";
}
function edHtml(k, i, c, e) {
  const name = disp(i);
  const qi = QS.indexOf(e.q) < 0 ? 3 : QS.indexOf(e.q);
  const q = E.q.trim().toLowerCase();
  const sug = q ? NAMES.filter(n => n.toLowerCase().includes(q) && n !== i[3]).slice(0, 12) : suggest(i[3], i[5]);
  const ruleOk = !!i[3];
  return `<div class="za-ed" id="zaEd${k}">
    <div><span class="lb" id="zaQL${k}">Menge</span><div class="za-step" role="group" aria-labelledby="zaQL${k}">
      <button type="button" data-q="-1" data-k="${k}" aria-label="Weniger von ${esc(name)}" ${qi <= 0 || e.o ? "disabled" : ""}>−</button>
      <output aria-live="polite">${esc(e.o ? "weggelassen" : qTxt(e.q))}</output>
      <button type="button" data-q="1" data-k="${k}" aria-label="Mehr von ${esc(name)}" ${qi >= QS.length - 1 || e.o ? "disabled" : ""}>+</button></div></div>
    <div><span class="lb" id="zaSL${k}">Tauschen gegen</span>
      <input class="za-search" type="search" id="zaQ${k}" data-sq="${k}" autocomplete="off" aria-labelledby="zaSL${k}" placeholder="Andere Zutat suchen" value="${esc(E.q)}">
      <div class="za-chips" role="group" aria-labelledby="zaSL${k}" style="margin-top:8px">${sug.map(n =>
        `<button type="button" class="chip" data-swap="${esc(n)}" data-k="${k}" aria-pressed="${e.s === n}">${esc(short(n))}</button>`).join("") || `<p class="note" style="margin:0">Keine passende Zutat gefunden.</p>`}</div>
      <p class="note" style="margin:6px 0 0">Die Menge bleibt gleich, Nährwerte und Einkaufsliste passen sich an.</p></div>
    <div class="za-acts">
      <button type="button" class="btn" data-omit="${k}">${e.o ? `${esc(name)} wieder verwenden` : `${esc(name)} weglassen`}</button>
      ${(c.o || c.s || (c.q && c.q !== 1) || c.k) ? `<button type="button" class="btn" data-undo="${k}">Original</button>` : ""}</div>
    ${ruleOk && (e.o || e.s) ? `<label class="za-check"><input type="checkbox" data-rule="${k}" ${PREF[i[3]] && !c.k && ((e.o && PREF[i[3]].o) || (e.s && PREF[i[3]].s === e.s)) ? "checked" : ""}>
      In allen Rezepten so machen (${e.o ? `${esc(short(i[3]))} immer weglassen` : `${esc(short(i[3]))} immer durch ${esc(short(e.s))} ersetzen`})</label>` : ""}
    ${e.rule ? `<p class="note" style="margin:0">Kommt aus deiner Regel für alle Rezepte. „Original“ macht hier eine Ausnahme.</p>` : ""}
  </div>`;
}

sh.addEventListener("input", e => {
  const t = e.target;
  if (t.dataset.sq != null) { E.q = t.value; const k = +t.dataset.sq; const li = t.closest("li");
    // nur die Vorschläge neu zeichnen, damit das Suchfeld den Fokus behält
    const tmp = d.createElement("div"); tmp.innerHTML = edHtml(k, E.r._ing0[k], lineMod(E.r, k) || {}, eff(E.r._ing0[k], lineMod(E.r, k)));
    li.querySelector(".za-ed .za-chips").replaceWith(tmp.querySelector(".za-chips")); return; }
  if (t.id === "zaAq") { E.aq = t.value; E.asel = null; $("zaAres").innerHTML = addResults(); const ok = $("zaAok"); if (ok) ok.closest(".row").remove(); return; }
  if (t.id === "zaAg") { E.ag = Math.max(1, Math.min(5000, +t.value || 0)); }
});
sh.addEventListener("click", e => {
  const b = e.target.closest("button, input[type=checkbox]"); if (!b || !E) return;
  const r = E.r, ds = b.dataset;
  if (ds.row != null) { const k = +ds.row; E.open = E.open === k ? null : k; E.q = ""; drawEd(`[data-row="${k}"]`); return; }
  if (ds.q != null) { const k = +ds.k, c = mod(k), qi = Math.max(0, QS.indexOf(c.q || 1));
    const ni = Math.min(QS.length - 1, Math.max(0, qi + +ds.q)); c.q = QS[ni]; clean(r.id); saveMods(); E.dirty = true;
    drawEd(`[data-k="${k}"][data-q="${ds.q}"]:not([disabled]), [data-row="${k}"]`); say(`Menge: ${qTxt(QS[ni])}.`); changed(r); return; }
  if (ds.swap) { const k = +ds.k, c = mod(k), i = r._ing0[k];
    if (c.s === ds.swap) { delete c.s; say(`${disp(i)} wieder im Original.`); }
    else { c.s = ds.swap; delete c.o; delete c.k; say(`${disp(i)} wird durch ${short(ds.swap)} ersetzt.`); }
    clean(r.id); saveMods(); E.dirty = true; E.q = ""; drawEd(`[data-swap="${CSS.escape(ds.swap)}"][data-k="${k}"]`); changed(r); return; }
  if (ds.omit != null) { const k = +ds.omit, c = mod(k), i = r._ing0[k], was = eff(i, c).o;
    if (was) { delete c.o; if (PREF[i[3]] && PREF[i[3]].o) c.k = 1; } else { c.o = 1; delete c.s; delete c.k; }
    clean(r.id); saveMods(); E.dirty = true; drawEd(`[data-omit="${k}"]`); say(was ? `${disp(i)} wieder dabei.` : `${disp(i)} weggelassen.`); changed(r); return; }
  if (ds.undo != null) { const k = +ds.undo, i = r._ing0[k], m = MODS[r.id];
    if (m && m.c) m.c[k] = i[3] && PREF[i[3]] ? {w: i[0], k: 1} : {w: i[0]};
    clean(r.id); saveMods(); E.dirty = true; drawEd(`[data-row="${k}"]`); say("Zurück auf das Original."); changed(r); return; }
  if (ds.rule != null) { const k = +ds.rule, i = r._ing0[k], e2 = eff(i, lineMod(r, k)), nm = short(i[3]);
    if (b.checked) { PREF[i[3]] = e2.o ? {o: 1} : {s: e2.s}; say(e2.o ? `${nm} wird in allen Rezepten weggelassen.` : `${nm} wird in allen Rezepten durch ${short(e2.s)} ersetzt.`); }
    else { delete PREF[i[3]]; say(`Regel für ${nm} gelöscht. Gilt nur noch hier.`); }
    savePref(); E.dirty = true; applyAll(); changed(r); drawEd(`[data-rule="${k}"]`); return; }
  if (ds.asel) { E.asel = ds.asel; drawEd("#zaAg"); return; }
  if (b.id === "zaAok") { const g = Math.max(1, Math.min(5000, +($("zaAg").value) || 100)); const m = MODS[r.id] ||= {c: {}, a: []}; (m.a ||= []).push({n: E.asel, g});
    const nm = short(E.asel); E.asel = null; E.aq = ""; saveMods(); E.dirty = true; drawEd("#zaAq"); say(`${nm} ergänzt.`); changed(r); return; }
  if (ds.adel != null) { const m = MODS[r.id]; if (m && m.a) { const a = m.a.splice(+ds.adel, 1)[0]; clean(r.id); saveMods(); E.dirty = true; drawEd("#zaAq"); say(`${short(a.n)} entfernt.`); changed(r); } return; }
  if (b.id === "zaReset") {
    if (!E.arm) { E.arm = true; b.textContent = "Wirklich alles zurücksetzen?"; setTimeout(() => { if (E) { E.arm = false; const x = $("zaReset"); if (x) x.textContent = "Alle Änderungen an diesem Rezept zurücksetzen"; } }, 3000); return; }
    E.arm = false; delete MODS[r.id]; saveMods(); E.dirty = true; E.open = null; drawEd(".za-row"); say("Rezept ist wieder im Original."); changed(r); return; }
});
sh.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "zaAg") { e.preventDefault(); const ok = $("zaAok"); if (ok) ok.click(); } });

/* ---------- Bereich „Meine Zutaten“ (unter „Mehr“) ---------- */
const tabs = d.querySelector(".tabs");
if (tabs && !tabs.querySelector('[data-tab="zutaten"]')) {
  const tb = d.createElement("button"); tb.type = "button"; tb.dataset.tab = "zutaten"; tb.setAttribute("aria-pressed", "false"); tb.textContent = "Meine Zutaten";
  tabs.appendChild(tb);
}
const view = d.createElement("section"); view.id = "v-zutaten"; view.hidden = true; view.setAttribute("aria-labelledby", "zaVH");
(d.querySelector(".wrap") || d.body).appendChild(view);
let V = {aq: "", sel: null, msg: ""};
function drawView() {
  const rules = Object.keys(PREF).sort((a, b) => a.localeCompare(b, "de"));
  const ids = Object.keys(MODS).filter(id => R.some(r => r.id === id));
  const affected = n => R.filter(r => (r._ing0 || r.ing).some(i => i[3] === n)).length;
  const q = V.aq.trim().toLowerCase();
  const hits = q ? NAMES.filter(n => n.toLowerCase().includes(q)).slice(0, 12) : [];
  view.innerHTML = `<h2 id="zaVH" tabindex="-1" class="za-sr">Meine Zutaten</h2>
    <p class="za-intro">Zutaten, die ihr nie mögt oder immer anders nehmt. Gilt für alle Rezepte, im ganzen Haushalt. Einzelne Rezepte passt du im Rezept unter „Zutaten anpassen“ an.</p>
    <div class="za-card"><h3>Regeln für alle Rezepte</h3>
      ${rules.length ? `<ul class="za-rules">${rules.map(n => `<li><span><b>${esc(short(n))}</b> ${PREF[n].o ? "immer weglassen" : `immer durch <b>${esc(short(PREF[n].s))}</b> ersetzen`}
        <br><small class="note">betrifft ${affected(n)} Rezepte</small></span><button type="button" class="btn" data-rdel="${esc(n)}" aria-label="Regel für ${esc(short(n))} löschen">Löschen</button></li>`).join("")}</ul>`
        : `<p class="note" style="margin:0">Noch keine Regeln.</p>`}
      <div class="za-add"><label for="zaVq" style="font-weight:600;font-size:14px;margin-top:10px">Neue Regel: Zutat suchen</label>
        <input id="zaVq" class="za-search" type="search" autocomplete="off" placeholder="z. B. Koriander, Sahne, Ricotta" value="${esc(V.aq)}">
        <div class="za-chips" id="zaVres" role="group" aria-label="Gefundene Zutaten">${hits.map(n => `<button type="button" class="chip" data-vsel="${esc(n)}" aria-pressed="${V.sel === n}">${esc(n)}</button>`).join("") || (q ? `<p class="note" style="margin:0">Keine passende Zutat gefunden.</p>` : "")}</div>
        ${V.sel ? `<p style="margin:4px 0 0"><b>${esc(short(V.sel))}</b> – was soll passieren?</p>
          <div class="za-chips" role="group" aria-label="Regel für ${esc(short(V.sel))}"><button type="button" class="chip" data-vomit="1">Immer weglassen</button>
          ${suggest(V.sel, W[V.sel] && W[V.sel][1]).map(n => `<button type="button" class="chip" data-vto="${esc(n)}">Durch ${esc(short(n))} ersetzen</button>`).join("")}</div>` : ""}
      </div></div>
    <div class="za-card"><h3>Angepasste Rezepte (${ids.length})</h3>
      ${ids.length ? `<ul class="za-recipes">${ids.map(id => { const r = R.find(x => x.id === id); apply(r);
        return `<li><button type="button" data-ropen="${esc(id)}"><b>${esc(r.t)}</b><small>${esc(sumText(r._za || []))}</small></button></li>`; }).join("")}</ul>`
        : `<p class="note" style="margin:0">Noch keine. Öffne ein Rezept und tippe bei den Zutaten auf „Zutaten anpassen“.</p>`}</div>
    <p class="za-msg" id="zaVmsg" role="status">${esc(V.msg)}</p>`;
}
view.addEventListener("input", e => { if (e.target.id !== "zaVq") return; V.aq = e.target.value; V.sel = null;
  const q = V.aq.trim().toLowerCase(), hits = q ? NAMES.filter(n => n.toLowerCase().includes(q)).slice(0, 12) : [];
  const res = $("zaVres");
  res.innerHTML = hits.map(n => `<button type="button" class="chip" data-vsel="${esc(n)}" aria-pressed="false">${esc(n)}</button>`).join("") || (q ? `<p class="note" style="margin:0">Keine passende Zutat gefunden.</p>` : "");
  while (res.nextElementSibling) res.nextElementSibling.remove(); });   // alte Auswahl ausblenden
const vsay = t => { V.msg = t; const m = $("zaVmsg"); if (m) { m.textContent = ""; setTimeout(() => { m.textContent = t; }, 40); } };
const afterRule = () => { savePref(); applyAll(); try { buildDims(); render(); } catch (e) {} if (typeof renderPicks === "function") renderPicks(); };
view.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return; const ds = b.dataset;
  if (ds.vsel) { V.sel = ds.vsel; drawView(); const f = view.querySelector("[data-vomit]"); if (f) f.focus(); return; }
  if (ds.vomit || ds.vto) { const n = V.sel; PREF[n] = ds.vomit ? {o: 1} : {s: ds.vto}; V.sel = null; V.aq = ""; afterRule();
    V.msg = ""; drawView(); vsay(ds.vomit ? `${short(n)} wird jetzt überall weggelassen.` : `${short(n)} wird jetzt überall durch ${short(ds.vto)} ersetzt.`); $("zaVq").focus(); return; }
  if (ds.rdel) { const n = ds.rdel; delete PREF[n]; afterRule(); drawView(); vsay(`Regel für ${short(n)} gelöscht.`); const f = view.querySelector("[data-rdel]") || $("zaVq"); f.focus(); return; }
  if (ds.ropen) { const r = R.find(x => x.id === ds.ropen); if (r) openR(r); }
});
d.addEventListener("tab-shown", e => { if (e.detail === "zutaten") { V.msg = ""; drawView(); } });

// Falls die Rezepte schon geladen sind (Skript später eingebunden)
applyAll();
})();
