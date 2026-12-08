/* Wochenplan – eigenes Modul für die Rezept-App.
   Nutzt globale Helfer aus index.html: R, ratings, persons, setPersons, openR, esc, srcBadge, scaleRaw, catOf, CATS, amount.
   Optional aus saison.js: window.seasonScore(r) (0..1).
   Die Planungslogik (WP.engine) hängt nicht vom DOM ab und wird in tests/wochenplan_test.js geprüft. */
(function (root) {
"use strict";

/* ---------- Konstanten ---------- */
const DAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const SLOTS = [["fr", "Frühstück"], ["mi", "Mittagessen"], ["sn", "Snack"], ["ab", "Abendessen"]];
const SLOT = Object.fromEntries(SLOTS);
const SHARE = {fr: .25, mi: .35, sn: .10, ab: .30};
// kcal je Stunde: Richtwerte aus deinen Strava-Aktivitäten (Sep–Okt 2026); Schwimmen ohne eigene Daten geschätzt
const SPORTS = {radfahren: ["Radfahren", 500], laufen: ["Laufen", 650], schwimmen: ["Schwimmen", 500], krafttraining: ["Krafttraining", 550]};
const TIMES = {morgens: "morgens", mittags: "mittags", abends: "abends"};
// Ziele: Kalorienfaktor, Eiweiß-Energieanteil (ohne Gewicht) bzw. g je kg (mit Gewicht), Fett-Obergrenze
const GOALS = {
  ausgewogen: {l: "Ausgewogen", f: 1, p: .16, pkg: 1.0, fat: .32},
  proteinreich: {l: "Proteinreich", f: 1, p: .25, pkg: 1.8, fat: .32},
  kalorienarm: {l: "Kalorienarm", f: .8, p: .25, pkg: 1.6, fat: .30},
  kalorienreich: {l: "Kalorienreich", f: 1.2, p: .16, pkg: 1.4, fat: .35},
};
const DIETS = [["ernaehrungsform:vegetarisch", "Vegetarisch"], ["ernaehrungsform:vegan", "Vegan"],
  ["ernaehrungsform:laktosefrei", "Laktosefrei"], ["ernaehrungsform:glutenfrei", "Glutenfrei"]];
const MAINCAT = ["gefluegel", "rind", "schwein", "lamm", "wild", "fleisch", "fisch", "huelsenfruechte", "tofu_tempeh", "eier", "kaese",
  "nudeln", "reis", "kartoffel", "getreide", "eintopf", "auflauf", "salat", "gemuese"];
const RED = ["rind", "schwein", "lamm", "wild"];
const RATE = {"sehr gut": 0, "gut": .3, "bedingt": 1.2, "ungeeignet": 2.5};
const BF_YES = /porridge|oats|müsli|muesli|granola|pancake|pfannkuchen|rührei|omelett|shakshuka|frühstück|chia|french toast|toast|joghurt|skyr|smoothie|quark|waffel/i;
const BF_CORE = /porridge|oats|müsli|muesli|granola|pancake|pfannkuchen|waffel|french toast|bowl|chia/i;
const BF_NO = /marmelade|konfitüre|gelee|semmel|brötchen|brot selber|tortilla|wrap-teig|grundrezept|^brot\b|aufstrich|sirup|naan|zimtschnecke|donut|muffin|mousse|tiramisu|gugelhupf|kuchen/i;
const MAIN_ART = ["nudeln", "reis", "kartoffel", "huelsenfruechte", "tofu_tempeh", "auflauf", "eintopf", "braten", "gemuese", "getreide"];
// Mindestgröße einer Auswahl, bevor eine Vorgabe gelockert wird (sonst wiederholen sich Gerichte)
const MIN_POOL = {fr: 8, sn: 8, mi: 24, ab: 24};
const NOT_MEAL = /ideen\b|teig\b|grundrezept|\bsauce\b|soße selber|\bdip\b|dressing|marinade|gewürzmischung/i;

const DEFAULTS = {kcal: 2200, kg: "", goal: "ausgewogen", diet: [], guenstig: false, schnell: true, reste: false, useFilter: false,
  slots: {fr: true, mi: true, sn: false, ab: true}, sport: Array.from({length: 7}, () => ({s: "", min: 60, at: "abends"}))};

/* ---------- Planungslogik (rein, testbar) ---------- */
function engine(ctx) {
  // ctx: {R, ratings, seasonScore?, rnd?}
  const rnd = ctx.rnd || Math.random;
  const has = (r, t) => r.tags.includes(t);
  const rt = r => (ctx.ratings && ctx.ratings[r.id]) || null;
  // Hauptkomponente aus Tags, sonst aus den Kernzutaten (viele Rezepte sind nicht vollständig getaggt)
  const ingCat = r => {
    if (r._wpc !== undefined) return r._wpc;
    let c = null;
    for (const i of r.ing) {
      if (i[1] !== "k" || !i[3]) continue;
      if (i[5] === "fisch") { c = "fisch"; break; }
      if (i[5] === "fleisch") c = /hähnchen|huhn|pute|ente/i.test(i[3]) ? "gefluegel" : /lamm/i.test(i[3]) ? "lamm" : /rind/i.test(i[3]) ? "rind" : "schwein";
    }
    return (r._wpc = c);
  };
  const mainCat = r => { const ic = ingCat(r); if (ic === "fisch") return ic;
    for (const c of MAINCAT) if (has(r, "gerichtart:" + c)) return c; return ic; };
  const isRed = r => !has(r, "ernaehrungsform:vegetarisch") && (RED.some(c => has(r, "gerichtart:" + c)) || ["rind", "schwein", "lamm"].includes(ingCat(r)));

  function eligible(r, S) {
    if (!r.wk || !r.n || r.status === "pruefen" || r.ing.length < 2 || !r.st.length) return false;
    if (has(r, "gang:getraenk") || has(r, "gang:grundrezept") || has(r, "gang:sauce") || NOT_MEAL.test(r.t)) return false;
    const x = rt(r); if (x && x.verdict === "aussortieren") return false;
    // Plausibilität: mehr als 1,3 kg Zutaten je Portion deutet auf falsche Mengen/Portionsangabe hin
    if (r._wpg === undefined) r._wpg = r.ing.reduce((a, i) => a + (i[4] || 0), 0) / (r.sv || 1);
    if (r._wpg > 1300) return false;
    return S.diet.every(t => has(r, t));
  }
  function slotOk(r, slot) {
    const k = r.n[0];
    if (slot === "fr") return (has(r, "gang:fruehstueck") || BF_YES.test(r.t)) && !BF_NO.test(r.t) &&
      !((has(r, "gang:gebaeck") || has(r, "gang:dessert")) && !BF_CORE.test(r.t)) && !has(r, "gang:sauce") && k >= 150 && k <= 900;
    if (slot === "sn") return (has(r, "gang:snack") || has(r, "gang:rad_snack")) && k >= 80 && k <= 650;
    const untagged = !r.tags.some(t => t.startsWith("gang:")) && !has(r, "geschmack:suess") && k >= 250 && r.n[1] >= 12 &&
      (ingCat(r) || MAIN_ART.some(c => has(r, "gerichtart:" + c)));
    return (has(r, "gang:hauptgericht") || has(r, "gang:suppe") || has(r, "gerichtart:eintopf") || has(r, "gerichtart:auflauf") ||
      (has(r, "gerichtart:salat") && k >= 250) || untagged) && !has(r, "gang:dessert") && !has(r, "gang:gebaeck") && !has(r, "gang:fruehstueck") && k >= 200 && k <= 1400;
  }
  function pools(S) {
    const P = {fr: [], mi: [], sn: [], ab: []};
    for (const r of ctx.R) {
      if (!eligible(r, S)) continue;
      for (const s of ["fr", "mi", "sn"]) if (slotOk(r, s)) P[s].push(r);
    }
    P.ab = P.mi;
    return P;
  }

  /* Harte Vorgaben je Platz; reicht die Auswahl nicht, wird die unwichtigste zuerst gelockert (Reihenfolge = Priorität) */
  const dens = r => r._wpg > 80 ? r.n[0] / r._wpg : 1.2;
  function rules(S, slot, d) {
    const L = [], main = slot === "mi" || slot === "ab";
    if (S.useFilter && ctx.allow) L.push(["filter", "dein Filter", r => ctx.allow(r)]);
    if (main && S.goal === "proteinreich") L.push(["goal", "proteinreich (mind. 20 % der Energie aus Eiweiß)", r => r.n[1] * 4 / r.n[0] >= .2]);
    if (main && S.goal === "kalorienarm") L.push(["goal", "kalorienarm (leichte Gerichte)", r => dens(r) <= 1.4 && r.n[3] * 9 / r.n[0] <= .4]);
    if (main && S.goal === "kalorienreich") L.push(["goal", "kalorienreich (sättigende Gerichte)", r => dens(r) >= 1.1]);
    if (S.guenstig && slot !== "sn") L.push(["guenstig", "kostengünstig (bis 2 € je Portion)", r => r.n[6] > 0 && r.n[6] <= 2]);
    if (S.schnell && d < 5 && slot !== "sn") L.push(["schnell", "unter der Woche schnell (bis 30 Min.)", r => !r.tm || r.tm <= 30]);
    return L;
  }
  const poolCache = new WeakMap();
  function poolFor(P, S, slot, d) {
    let C = poolCache.get(P); if (!C) poolCache.set(P, C = {});
    const key = slot + (d < 5 ? "w" : "e");
    if (C[key]) return C[key];
    const L = rules(S, slot, d), relaxed = [];
    let pool = P[slot].filter(r => L.every(x => x[2](r)));
    while (pool.length < MIN_POOL[slot] && L.length) {
      relaxed.push(L.pop()[1]);   // letzte = am wenigsten wichtig
      const p2 = P[slot].filter(r => L.every(x => x[2](r)));
      pool = p2;
    }
    return (C[key] = {pool, relaxed});
  }
  // Zuletzt geplant oder gekocht: kräftiger Malus, damit neue Vorschläge wirklich neu sind
  const recentPen = (r, slot) => { const p = ctx.recent && ctx.recent[r.id]; return p ? (slot === "fr" || slot === "sn" ? p * .6 : p) : 0; };

  /* Tagesziele: kcal, Eiweiß (g), Rolle der Mahlzeiten rund ums Training */
  function dayTarget(S, d) {
    const g = GOALS[S.goal] || GOALS.ausgewogen, sp = S.sport[d] || {};
    const sk = sp.s && SPORTS[sp.s] ? Math.round(SPORTS[sp.s][1] * (sp.min || 60) / 60) : 0;
    const kcal = Math.round(S.kcal * g.f + sk);
    const kg = +S.kg || 0;
    const kraft = sp.s === "krafttraining";
    const prot = kg ? kg * (g.pkg + (kraft ? .2 : 0)) : kcal * (g.p + (kraft ? .03 : 0)) / 4;
    const roles = {}; // slot -> {sport, timing}
    let snackRole = null;
    if (sp.s) {
      if (sp.at === "morgens") { roles.fr = "nachher"; }
      else if (sp.at === "mittags") { roles.fr = "vorher"; roles.mi = "nachher"; }
      else { roles.mi = "vorher"; roles.ab = "nachher"; }
      if (sp.s === "radfahren" && sp.min >= 90) snackRole = "unterwegs";
      else if ((sp.min || 0) >= 60 && sp.at !== "morgens") snackRole = "vorher";
    }
    return {kcal, prot: Math.round(prot), sportKcal: sk, sport: sp.s || "", min: sp.min, at: sp.at, roles, snackRole, fat: g.fat};
  }
  function slotsOf(S, T) {
    return SLOTS.map(s => s[0]).filter(s => S.slots[s] || (s === "sn" && T.snackRole));
  }

  /* Bewertung eines Kandidaten für einen Platz (kleiner = besser) */
  function score(r, slot, need, S, T, st, d) {
    const n = r.n, kcal = n[0];
    const raw = need.kcal / kcal;
    let s = 2 * Math.abs(Math.log(raw));
    if (raw > 2 || raw < .5) s += 2 + Math.abs(Math.log(raw));
    const f = Math.min(2, Math.max(.5, raw));
    // Eiweiß
    const pd = need.prot > 0 ? Math.max(0, need.prot - n[1] * f) / need.prot : 0;
    s += pd * (S.goal === "proteinreich" ? 5 : 2.5);
    // Fett-Anteil
    const fp = n[3] * 9 / Math.max(kcal, 1);
    if (fp > T.fat + .08) s += (fp - T.fat - .08) * 6;
    // Ballaststoffe
    s -= Math.min(n[4] * f, 10) / 10 * .4;
    // Kosten
    const cost = (n[6] || 2) * f;
    s += S.guenstig ? cost / 1.5 : cost / 8;
    // Zeit unter der Woche
    if (S.schnell && d < 5 && slot !== "sn") s += r.tm ? (r.tm > 30 ? Math.min(3, (r.tm - 30) / 15 + 1) : 0) : .5;
    // Datenqualität
    s += (1 - n[5]) * 1.2;
    // Abwechslung
    const mc = mainCat(r);
    if (mc && slot !== "fr" && slot !== "sn") {
      s += (st.cat[mc] || 0) * .45 + (st.dayCat[d] && st.dayCat[d][mc] ? 1.2 : 0);
      if (isRed(r) && st.red >= 2) s += 1.5;
      if (mc === "fisch" && !st.cat.fisch && d >= 1) s -= 1.2 + d * .3;
      if (mc === "huelsenfruechte" && (st.cat.huelsenfruechte || 0) < 2) s -= .4;
    }
    for (const t of r.tags) if (t.startsWith("kueche:") && t !== "kueche:international") s += (st.cuisine[t] || 0) * .12;
    if (slot === "fr" && st.used.has(r.id)) s += 1.2;
    // Sport
    const role = slot === "sn" ? T.snackRole : T.roles[slot];
    if (role && T.sport) {
      if (role === "unterwegs") s += has(r, "gang:rad_snack") ? -.8 : .6;
      const h = r.sp.find(x => x[0] === T.sport && x[1] === (role === "unterwegs" ? "vorher" : role));
      s += h ? RATE[h[2]] ?? 1 : .8;
    }
    // Bewertungen
    const x = rt(r);
    if (x) { s -= ((x.stars || 3) - 3) * .35; if (x.verdict === "nochmal_kochen") s -= .6; if (x.verdict === "ueberarbeiten") s += .3; }
    // Saison
    if (ctx.seasonScore) { try { s -= .6 * (+ctx.seasonScore(r) || 0) } catch (e) {} }
    s += recentPen(r, slot);
    return s + rnd() * .9;
  }
  function pick(cands) {
    cands.sort((a, b) => a[1] - b[1]);
    const top = cands.slice(0, 12), s0 = top[0][1];
    const w = top.map(c => Math.exp(-(c[1] - s0) / .6)), sum = w.reduce((a, b) => a + b, 0);
    let x = rnd() * sum;
    for (let i = 0; i < top.length; i++) { x -= w[i]; if (x <= 0) return top[i][0]; }
    return top[0][0];
  }
  const q4 = f => Math.min(2, Math.max(.5, Math.round(f * 4) / 4));

  function newState() { return {used: new Set(), cat: {}, dayCat: {}, cuisine: {}, red: 0}; }
  function account(st, r, d, slot) {
    st.used.add(r.id);
    const mc = mainCat(r);
    if (mc && slot !== "fr" && slot !== "sn") { st.cat[mc] = (st.cat[mc] || 0) + 1; (st.dayCat[d] ||= {})[mc] = 1; if (isRed(r)) st.red++; }
    for (const t of r.tags) if (t.startsWith("kueche:")) st.cuisine[t] = (st.cuisine[t] || 0) + 1;
  }

  /* Bedarf eines Platzes aus dem, was der Tag schon hat */
  function needFor(slot, day, T, slots, byId) {
    let k = 0, p = 0, rest = 0;
    for (const s of slots) {
      const m = day[s];
      if (m && s !== slot) { const r = byId[m.id]; k += r.n[0] * m.f; p += r.n[1] * m.f; }
      else rest += SHARE[s];
    }
    const share = SHARE[slot] / (rest || SHARE[slot]);
    return {kcal: Math.max(150, (T.kcal - k) * share), prot: Math.max(0, (T.prot - p) * share)};
  }
  function rescale(day, T, slots, byId) {
    let tot = 0;
    for (const s of slots) if (day[s]) tot += byId[day[s].id].n[0] * day[s].f;
    if (!tot) return;
    const k = T.kcal / tot;
    for (const s of slots) if (day[s]) day[s].f = q4(day[s].f * k);
  }

  function generate(S) {
    const P = pools(S), byId = {};
    ctx.R.forEach(r => byId[r.id] = r);
    const st = newState(), days = [], relaxed = {};
    for (let d = 0; d < 7; d++) {
      if (S.on && !S.on[d]) { days.push({}); continue; }   // Tag nicht planen (z. B. vorbei oder unterwegs)
      const T = dayTarget(S, d), slots = slotsOf(S, T), day = {};
      // Reste: Abendessen vom Vortag wird Mittagessen
      if (S.reste && d > 0 && slots.includes("mi") && days[d - 1] && days[d - 1].ab && !days[d - 1].ab.rest) {
        const prev = days[d - 1].ab; prev.double = true;
        day.mi = {id: prev.id, f: 1, rest: true};
      }
      for (const slot of ["ab", "mi", "fr", "sn"]) {   // großes zuerst, Frühstück/Snack gleichen aus
        if (!slots.includes(slot) || day[slot]) continue;
        const need = needFor(slot, day, T, slots, byId);
        const pf = poolFor(P, S, slot, d); pf.relaxed.forEach(x => { const a = relaxed[x] ||= []; if (!a.includes(slot)) a.push(slot); });
        const pool = pf.pool.filter(r => slot === "fr" ? (st.used.has(r.id) ? countUse(days, r.id) < 2 : true) : !st.used.has(r.id));
        if (!pool.length) continue;
        const r = pick(pool.map(r => [r, score(r, slot, need, S, T, st, d)]));
        day[slot] = {id: r.id, f: q4(need.kcal / r.n[0])};
        account(st, r, d, slot);
      }
      rescale(day, T, slots, byId);
      days.push(day);
    }
    return {days, at: new Date().toISOString(), v: 2, relaxed: Object.entries(relaxed).map(([l, s]) => ({l, s}))};
  }
  function countUse(days, id) { let n = 0; days.forEach(dd => Object.values(dd).forEach(m => { if (m.id === id) n++; })); return n; }

  /* Einen Platz neu würfeln */
  function swap(plan, S, d, slot) {
    const P = pools(S), byId = {};
    ctx.R.forEach(r => byId[r.id] = r);
    const st = newState();
    plan.days.forEach((dd, i) => Object.entries(dd).forEach(([s, m]) => { if ((i !== d || s !== slot) && byId[m.id] && !m.rest) account(st, byId[m.id], i, s); }));
    const T = dayTarget(S, d), slots = slotsOf(S, T), day = plan.days[d], old = day[slot];
    const need = needFor(slot, day, T, slots, byId);
    const pool = poolFor(P, S, slot, d).pool.filter(r => r.id !== (old && old.id) && (slot === "fr" || !st.used.has(r.id)));
    if (!pool.length) return false;
    const r = pick(pool.map(r => [r, score(r, slot, need, S, T, st, d)]));
    day[slot] = {id: r.id, f: q4(need.kcal / r.n[0])};
    // Reste-Kette mitziehen
    if (slot === "ab" && old && old.double && plan.days[d + 1] && plan.days[d + 1].mi && plan.days[d + 1].mi.rest) {
      day.ab.double = true; plan.days[d + 1].mi.id = r.id;
      const T2 = dayTarget(S, d + 1); rescale(plan.days[d + 1], T2, slotsOf(S, T2), byId);
    }
    if (slot === "mi" && old && old.rest && plan.days[d - 1] && plan.days[d - 1].ab) delete plan.days[d - 1].ab.double;
    rescale(day, T, slots, byId);
    return true;
  }

  /* Kennzahlen für Tag und Woche (auch für die Selbstprüfung) */
  function stats(plan, S) {
    const byId = {}; ctx.R.forEach(r => byId[r.id] = r);
    const days = plan.days.map((dd, d) => {
      const T = dayTarget(S, d); let k = 0, p = 0, c = 0, fa = 0, fi = 0, eur = 0;
      Object.values(dd).forEach(m => { const r = byId[m.id]; if (!r) return;
        k += r.n[0] * m.f; p += r.n[1] * m.f; c += r.n[2] * m.f; fa += r.n[3] * m.f; fi += r.n[4] * m.f; eur += (r.n[6] || 0) * m.f; });
      return {T, kcal: Math.round(k), prot: Math.round(p), carbs: Math.round(c), fat: Math.round(fa), fiber: Math.round(fi), eur};
    });
    const cats = {}, ids = new Set(); let red = 0;
    plan.days.forEach(dd => Object.entries(dd).forEach(([s, m]) => { const r = byId[m.id]; if (!r) return; ids.add(m.id);
      if (m.rest || s === "fr" || s === "sn") return; const mc = mainCat(r); if (mc) cats[mc] = (cats[mc] || 0) + 1; if (isRed(r)) red++; }));
    const act = days.filter((x, d) => Object.keys(plan.days[d] || {}).length), nd = act.length || 1;
    const sum = k => act.reduce((a, x) => a + x[k], 0);
    const kcalT = act.reduce((a, x) => a + x.T.kcal, 0) || 1, protT = act.reduce((a, x) => a + x.T.prot, 0);
    const e = sum("prot") * 4 + sum("carbs") * 4 + sum("fat") * 9 || 1;
    return {days, kcal: sum("kcal"), kcalT, prot: sum("prot"), protT, fiber: sum("fiber"), eur: sum("eur"),
      pPct: sum("prot") * 4 / e, cPct: sum("carbs") * 4 / e, fPct: sum("fat") * 9 / e, cats, red, distinct: ids.size, nd,
      act: act.map(x => days.indexOf(x))};
  }
  return {generate, swap, stats, dayTarget, slotsOf, pools, rules};
}

function checks(x, S) {
  const veg = S.diet.includes("ernaehrungsform:vegetarisch") || S.diet.includes("ernaehrungsform:vegan");
  const dev = x.kcal / x.kcalT - 1, out = [];
  const n = x.nd || 7, worst = Math.max(0, ...x.act.map(d => Math.abs(x.days[d].kcal / x.days[d].T.kcal - 1)));
  out.push([Math.abs(dev) <= .05 && worst <= .12, `Kalorien: Ø ${fmt(x.kcal / n)} von ${fmt(x.kcalT / n)} kcal am Tag` + (worst > .12 ? ` (ein Tag weicht ${Math.round(worst * 100)} % ab)` : "")]);
  out.push([x.prot >= x.protT * .9, `Eiweiß: Ø ${Math.round(x.prot / n)} g von ${Math.round(x.protT / n)} g am Tag`]);
  out.push([x.fiber / n >= 30, `Ballaststoffe: Ø ${Math.round(x.fiber / n)} g am Tag (Empfehlung mind. 30 g)`]);
  out.push([x.fPct <= (GOALS[S.goal] || GOALS.ausgewogen).fat + .05, `Energie aus Eiweiß/Kohlenhydraten/Fett: ${pct(x.pPct)} / ${pct(x.cPct)} / ${pct(x.fPct)}`]);
  const wk = n >= 5;   // Wochen-Empfehlungen nur bei (fast) ganzer Woche
  if (!veg && wk) out.push([(x.cats.fisch || 0) >= 1, `Fisch: ${x.cats.fisch || 0}× (Empfehlung 1–2× pro Woche)`]);
  if (!veg && wk) out.push([x.red <= 3, `Fleisch: ${x.red}× (Empfehlung höchstens 2–3× pro Woche)`]);
  if (wk) out.push([(x.cats.huelsenfruechte || 0) + (x.cats.tofu_tempeh || 0) >= 2, `Hülsenfrüchte & Tofu: ${(x.cats.huelsenfruechte || 0) + (x.cats.tofu_tempeh || 0)}× (Empfehlung mind. 2×)`]);
  out.push([true, `${x.distinct} verschiedene Gerichte`]);
  return out;
}
const fmt = n => Math.round(n).toLocaleString("de-AT");
const pct = n => Math.round(n * 100) + " %";
const fmtF = f => { const w = Math.floor(f), r = f - w, fr = {.25: "¼", .5: "½", .75: "¾"}[r] || "";
  return (w ? w : "") + fr || "0"; };

const WP = {engine, checks, DEFAULTS, DAYS, SLOTS, SPORTS, GOALS, DIETS, fmtF};
if (typeof module !== "undefined" && module.exports) { module.exports = WP; return; }
root.WP = WP;

/* ---------- Oberfläche ---------- */
const doc = root.document;
const css = `
#v-plan .wp-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px }
#v-plan details.panel > summary { cursor: pointer; font-weight: 700; font-family: var(--display); font-size: 1.1rem; list-style: none; display: flex; justify-content: space-between; gap: 8px; align-items: center; min-height: 44px }
#v-plan details.panel > summary::-webkit-details-marker { display: none }
#v-plan details.panel > summary::after { content: "▾"; color: var(--muted) } #v-plan details.panel[open] > summary::after { content: "▴" }
.wp-form { display: grid; gap: 14px }
.wp-row { display: grid; grid-template-columns: 9em minmax(0, 1fr); gap: 6px 12px; align-items: center }
.wp-row > .flabel { padding-top: 0 }
@media (max-width: 520px) { .wp-row { grid-template-columns: 1fr } }
.wp-form input[type=number] { font: inherit; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; width: 7.5em; min-height: 44px }
.wp-form select, .wp-sport select { min-height: 44px }
.wp-form .chip, .wp-sport .chip { min-height: 36px; padding: 6px 12px }
.wp-sport { display: grid; gap: 6px }
.wp-sport .sd { display: grid; grid-template-columns: 6.5em minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, 1fr); gap: 6px; align-items: center }
.wp-sport .sd select { width: 100%; padding: 8px 6px }
@media (max-width: 520px) { .wp-sport .sd { grid-template-columns: 1fr 1fr 1fr; } .wp-sport .sd b { grid-column: 1 / -1 } }
.wp-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center }
.wp-actions .btn { min-height: 44px }
.wp-checks { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: 14px }
.wp-checks li { display: grid; grid-template-columns: 1.4em 1fr; gap: 4px }
.wp-checks .ok { color: var(--accent); font-weight: 700 } .wp-checks .no { color: var(--warn); font-weight: 700 }
.wp-day { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r); padding: 12px 14px; display: grid; gap: 8px; min-width: 0 }
.wp-day h3 { font-size: 1.1rem; display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: baseline }
.wp-day .tot { font-size: 13px; color: var(--muted); font-variant-numeric: tabular-nums }
.wp-hint { font-size: 13px; background: var(--accent-soft); color: var(--ink); border-radius: 10px; padding: 8px 10px; margin: 0 }
.wp-meals { list-style: none; margin: 0; padding: 0; display: grid }
.wp-meal { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 10px; padding: 8px 0; border-top: 1px dashed var(--line); align-items: start }
.wp-meal .slot { font-size: 11px; text-transform: uppercase; letter-spacing: .07em; color: var(--muted); font-weight: 700 }
.wp-meal .ttl { all: unset; cursor: pointer; font-weight: 600; display: block; line-height: 1.3; overflow-wrap: anywhere }
.wp-meal .ttl:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 4px }
.wp-meal .ttl:hover { text-decoration: underline }
.wp-meal .facts { margin-top: 2px }
.wp-meal .pills { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px }
.wp-meal .iconbtn { min-height: 40px; min-width: 44px }
.wp-meal .btns { display: flex; flex-direction: column; gap: 6px }
.wp-meal.out .ttl, .wp-meal.out .facts { color: var(--muted); text-decoration: line-through }
.wp-note { display: block } .wp-note input { width: 100%; font: inherit; color: var(--ink); background: var(--bg); border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; min-height: 40px }
.wp-days { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr)); gap: 12px }
.tabs { overflow-x: auto }
.wp-seg { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 4px }
.wp-seg button { font: 600 15px var(--body); min-height: 44px; border: 0; border-radius: 9px; background: transparent; color: var(--ink); cursor: pointer }
.wp-seg button[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink) }
.wp-seg button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
.wp-week { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center }
.wp-week select { min-height: 44px; font: inherit }
.wp-title { font-size: 1.15rem; margin: 4px 0 0 }
#v-plan [hidden] { display: none !important }
#wpSum > summary, #wpShop > summary { align-items: center }
#wpShop > summary { cursor: pointer; font-weight: 700; font-family: var(--display); font-size: 1.1rem; list-style: none; display: flex; justify-content: space-between; gap: 8px; min-height: 44px }
#wpShop > summary::-webkit-details-marker { display: none }
#wpShop > summary::after { content: "▾"; color: var(--muted) } #wpShop[open] > summary::after { content: "▴" }
#wpShop > summary .sumt, #wpSum > summary .sumt { display: grid; gap: 2px } #wpShop > summary .note { font: 400 13px var(--body) }
#wpShop[open] > summary { margin-bottom: 8px }
#wpSum > summary .sumt { display: grid; gap: 2px } #wpSum > summary .sumt .note { font: 400 13px var(--body) }
.wp-ov { display: grid; gap: 10px; margin-top: 6px }
.wp-ov h3 { font-size: 1rem; margin: 6px 0 0 }
.wp-cost { width: 100%; border-collapse: collapse; font-size: 14px; font-variant-numeric: tabular-nums }
.wp-cost th, .wp-cost td { text-align: left; padding: 6px 4px; border-top: 1px solid var(--line); vertical-align: top }
.wp-cost th:nth-child(n+2), .wp-cost td:nth-child(n+2) { text-align: right; white-space: nowrap }
.wp-cost thead th { color: var(--muted); font-size: 12px; font-weight: 600; border-top: 0 }
.wp-cost tfoot td { font-weight: 700 }
.wp-cost .ttl { all: unset; cursor: pointer; overflow-wrap: anywhere } .wp-cost .ttl:focus-visible { outline: 2px solid var(--accent); border-radius: 4px }
.wp-day.today { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent) }
.wp-day .dt { font: 400 14px var(--body); color: var(--muted) }
.wp-meal { grid-template-columns: auto minmax(0, 1fr) auto }
.wp-ck { width: 44px; height: 44px; border-radius: 50%; border: 2px solid var(--line); background: var(--surface); color: transparent; font-size: 20px; line-height: 1; cursor: pointer; display: grid; place-items: center; padding: 0 }
.wp-ck[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--accent-ink) }
.wp-ck:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
.wp-ck-gap { width: 44px } .wp-ck-gap.none { width: 0 }
.wp-meal.cooked .ttl { color: var(--muted) }
.wp-notebox > summary { cursor: pointer; font-size: 13px; color: var(--muted); min-height: 32px; display: flex; align-items: center }
.wp-notebox[open] > summary { margin-bottom: 4px }
/* Wochenleiste oben */
.wp-seg button { min-height: 40px; font-size: 14px }
.wp-bar { display: grid; gap: 10px; padding: 12px }
.wp-bar-h { display: grid; grid-template-columns: 44px 1fr 44px; align-items: center; gap: 6px }
.wp-bar-h h2 { margin: 0; text-align: center; font-size: 1.15rem }
.wp-bar-h .btn { min-height: 44px; min-width: 44px; padding: 0; font-size: 20px; line-height: 1 }
.wp-tiles, .wp-pick { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 5px }
.wp-tile { display: grid; justify-items: center; gap: 1px; padding: 6px 0 5px; min-height: 58px; border-radius: 12px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font: 600 15px var(--body); cursor: pointer }
.wp-tile .wd { font-size: 11px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .04em }
.wp-tile .mk { display: flex; gap: 2px; min-height: 7px; align-items: center }
.wp-tile .mk i { width: 6px; height: 6px; border-radius: 50%; background: var(--accent) }
.wp-tile .mk i.p { background: transparent; border: 1.5px solid var(--muted) }
.wp-tile.today { border: 2px solid var(--accent) }
.wp-tile.past:not([aria-pressed]) .dn { color: var(--muted) }
.wp-tile[aria-current="true"] { background: var(--accent-soft) }
.wp-tile[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); border-color: var(--accent) }
.wp-tile[aria-pressed="true"] .wd { color: var(--accent-ink) }
.wp-tile:disabled { opacity: .45; cursor: default }
.wp-tile:focus-visible { outline: 2px solid var(--ink); outline-offset: 1px }
/* Mehr-Zeile, Verschieben, Ziehen */
.wp-more { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding-top: 4px }
.wp-more[hidden] { display: none }
.wp-more .iconbtn { min-height: 40px; min-width: 44px }
.wp-more .wp-hold { flex-basis: 100%; margin: 0; font-size: 12px }
.wp-mover { flex-basis: 100%; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; align-items: end }
.wp-mover label { display: grid; gap: 4px; font-size: 13px; font-weight: 600 } .wp-mover select { min-height: 44px; font: inherit }
.wp-mover .btn { grid-column: 1 / -1; min-height: 44px }
.wp-meal[data-drag] { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none }
.wp-meal.wp-dragging { opacity: .35 }
.wp-ghost { position: fixed; left: 0; top: 0; z-index: 1000; pointer-events: none; background: var(--surface); border: 2px solid var(--accent); border-radius: 12px;
  padding: 8px 10px; box-shadow: 0 10px 30px rgba(0,0,0,.25); list-style: none; opacity: .95 }
.wp-ghost .btns, .wp-ghost .wp-more, .wp-ghost .wp-ck, .wp-ghost .wp-ck-gap { display: none }
.wp-drop { outline: 3px dashed var(--accent); outline-offset: 2px; border-radius: 10px; background: var(--accent-soft) }
body.wp-dragmode { -webkit-user-select: none; user-select: none; overscroll-behavior: none }
.wp-bar-f { display: flex; justify-content: center; align-items: center; gap: 6px 12px; flex-wrap: wrap }
.wp-bar-s { margin: 0; text-align: center; font-size: 13px } .wp-bar-f .btn { min-height: 36px; padding: 4px 12px }
.wp-day.past:not(.today) > summary .dname, .wp-day.past:not(.today) > summary .dmeals { color: var(--muted) }
/* Plan starten */
.wp-start { display: grid; gap: 12px }
.wp-start-h { display: flex; justify-content: space-between; align-items: center; gap: 8px } .wp-start-h h2 { margin: 0; font-size: 1.15rem }
.wp-start .flabel { display: block; margin-bottom: 6px }
.wp-modes { display: grid; gap: 8px }
.wp-mode { text-align: left; display: grid; gap: 2px; padding: 12px 14px; min-height: 56px; border-radius: 14px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: 400 14px var(--body); cursor: pointer }
.wp-mode b { font-size: 16px } .wp-mode span { color: var(--muted) }
.wp-mode[aria-expanded="true"] { border: 2px solid var(--accent) }
.wp-mode:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
#wpHelp { display: grid; gap: 10px } .wp-go { min-height: 48px; width: 100% }
.wp-msg { margin: 0 } .wp-msg:empty { display: none }
/* Tage als aufklappbare Bereiche */
details.wp-day { padding: 0; display: block; scroll-margin-top: 96px } details.wp-day > summary { list-style: none; cursor: pointer; padding: 12px 14px; min-height: 44px; display: flex; gap: 8px; align-items: center }
details.wp-day > summary::-webkit-details-marker { display: none }
details.wp-day > summary::after { content: "▾"; color: var(--muted); margin-left: auto } details.wp-day[open] > summary::after { content: "▴" }
details.wp-day > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: var(--r) }
.wp-day .dh { display: grid; gap: 2px; min-width: 0 }
.wp-day .dname { font: 700 1.05rem var(--display); display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: baseline }
.wp-day .dsum { font-size: 13px; color: var(--muted); font-variant-numeric: tabular-nums }
.wp-day .dmeals { font-size: 13px; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.wp-day[open] .dmeals { display: none }
.wp-day.off .dname { color: var(--muted) }
.wp-dbody { display: grid; gap: 8px; padding: 0 14px 12px }
.wp-dbody .tot { margin: 0 }
.wp-meal.empty .note { display: block }
.wp-days { grid-template-columns: minmax(0, 1fr) }
#dlg .wp-addbox { margin: 4px 0 } #dlg .wp-addbox > summary { list-style: none; display: block; text-align: center; min-height: 44px; line-height: 24px }
#dlg .wp-addbox > summary::-webkit-details-marker { display: none }
#dlg .wp-addf { display: grid; gap: 8px; padding: 10px 2px } #dlg .wp-addf label { display: grid; gap: 4px; font-weight: 600 } #dlg .wp-addf select { min-height: 44px; font: inherit }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap }
`;

let S = load("wp-settings", null), wchecked = load("wp-checked", {}), notes = load("wp-notes", {});
S = Object.assign(JSON.parse(JSON.stringify(DEFAULTS)), S || {});
if (!Array.isArray(S.sport) || S.sport.length !== 7) S.sport = JSON.parse(JSON.stringify(DEFAULTS.sport));
function load(k, def) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? def } catch (e) { return def } }
function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} }
const g = id => doc.getElementById(id);
/* Datum: jeder Plan gehört zu einer echten Kalenderwoche (Montag = plan.start) */
const pad = n => String(n).padStart(2, "0");
const iso = dt => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const dt = parse(s); dt.setDate(dt.getDate() + n); return iso(dt); };
const monday = dt => { const x = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return iso(x); };
const today = () => iso(new Date());
const dm = s => { const dt = parse(s); return `${dt.getDate()}.${dt.getMonth() + 1}.`; };
/* Pläne je Woche: wp-plans = {"JJJJ-MM-TT" (Montag): plan}. wp-plan spiegelt den Plan der aktuellen Woche (für ältere Module). */
let plans = load("wp-plans", null);
if (!plans || typeof plans !== "object" || Array.isArray(plans)) {
  plans = {}; const p0 = load("wp-plan", null);
  if (p0 && Array.isArray(p0.days)) { p0.start ||= monday(p0.at ? new Date(p0.at) : new Date()); plans[p0.start] = p0; }
}
let wk = monday(new Date());               // angezeigte Woche (Montag)
let plan = plans[wk] || null;              // Plan der angezeigten Woche
const dateOf = d => addDays(wk, d);
function savePlans() {
  if (plan) plans[wk] = plan; else delete plans[wk];
  const keep = addDays(monday(new Date()), -7 * 8);   // 8 Wochen zurück reichen (Verlauf steht im Kalender)
  Object.keys(plans).forEach(k => { if (k < keep) delete plans[k]; });
  store("wp-plans", plans); store("wp-plan", plans[monday(new Date())] || null);
}
let moreOpen = "", moverOpen = "";
let view = "woche", sumOpen = false, shopOpen = false, startOpen = false, startMode = "", openDays = new Set([today()]), pickDays = null;
const KAL = () => root.KAL || null;
/* Filter aus der Rezeptsuche (Filter-Blatt) als Vorgabe: gleiche Logik wie dort, „Gang“ regelt der Wochenplan selbst */
function activeFilter() { try { return Object.keys(typeof sel !== "undefined" ? sel : {}).filter(t => !t.startsWith("gang:")); } catch (e) { return []; } }
function allowFn() {
  const ts = activeFilter(); if (!ts.length) return null;
  const byDim = {}; ts.forEach(t => (byDim[t.split(":")[0]] ||= []).push(t));
  const cl = typeof colls !== "undefined" ? colls : {};
  return r => Object.keys(byDim).every(dd => dd === "sammlung" ? byDim[dd].some(t => (cl[t.slice(9)] || []).includes(r.id))
    : dd === "ernaehrungsform" ? byDim[dd].every(t => r.tags.includes(t)) : byDim[dd].some(t => r.tags.includes(t)));
}
const filterLabel = () => activeFilter().map(t => t.startsWith("sammlung:") ? t.slice(9) : ((typeof L !== "undefined" && L[t]) || t.split(":")[1])).join(", ");
/* Zuletzt geplant (Pläne der Nachbarwochen und der bisherige Plan dieser Woche) und zuletzt gekocht (Kalender, 4 Wochen) bekommen einen Malus */
function recentMap() {
  const m = {}, add = (id, p) => { m[id] = Math.max(m[id] || 0, p); };
  Object.entries(plans).forEach(([k, p]) => { const dist = Math.abs(Math.round((parse(k) - parse(wk)) / (7 * 864e5)));
    const pen = [4, 4, 3, 2][dist] || 0; if (pen && p && p.days) p.days.forEach(dd => Object.values(dd).forEach(x => add(x.id, pen))); });
  const k = KAL(); if (k) Object.entries(k.recent(28)).forEach(([id, ago]) => add(id, ago <= 14 ? 3.5 : 1.5));
  return m;
}
const E = (withRecent) => engine({R: root.R || R, ratings: typeof ratings !== "undefined" ? ratings : {}, seasonScore: root.seasonScore,
  allow: S.useFilter ? allowFn() : null, recent: withRecent ? recentMap() : null});
const byId = () => { const m = {}; R.forEach(r => m[r.id] = r); return m; };

function mount() {
  let sec = g("v-plan");
  if (!sec) { sec = doc.createElement("section"); sec.id = "v-plan"; sec.hidden = true; doc.querySelector(".wrap").appendChild(sec); }
  if (!doc.querySelector('.tabs [data-tab="plan"]')) {
    const b = doc.createElement("button"); b.type = "button"; b.dataset.tab = "plan"; b.setAttribute("aria-pressed", "false"); b.textContent = "Wochenplan";
    const tabs = doc.querySelector(".tabs"); tabs.insertBefore(b, tabs.querySelector('[data-tab="liste"]'));
  }
  const st = doc.createElement("style"); st.textContent = css; doc.head.appendChild(st);
  sec.innerHTML = `
  <div class="wp-grid">
  <div class="wp-seg" role="group" aria-label="Ansicht"><button type="button" data-view="woche" aria-pressed="true">Woche</button><button type="button" data-view="kal" aria-pressed="false">Monat</button></div>
  <div class="wp-grid" id="wpWeekV">
    <section class="panel wp-bar" aria-labelledby="wpTitle">
      <div class="wp-bar-h"><button type="button" class="btn" data-wk="-1" aria-label="Vorige Woche">‹</button>
        <h2 id="wpTitle" aria-live="polite"></h2>
        <button type="button" class="btn" data-wk="1" aria-label="Nächste Woche">›</button></div>
      <div class="wp-tiles" id="wpTiles"></div>
      <div class="wp-bar-f"><p class="wp-bar-s note" id="wpBarS"></p><button type="button" class="btn" id="wpToday" hidden>Zu heute</button></div>
    </section>
    <section class="panel wp-start" id="wpStart" aria-labelledby="wpStartH" hidden>
      <div class="wp-start-h"><h2 id="wpStartH">Plan starten</h2><button type="button" class="btn" id="wpStartX" hidden>Abbrechen</button></div>
      <div><span class="flabel" id="wpPickL">Welche Tage?</span><div class="wp-pick" role="group" aria-labelledby="wpPickL" id="wpPick"></div></div>
      <div class="wp-modes" role="group" aria-label="Wie planen?">
        <button type="button" class="wp-mode" data-mode="help"><b>Hilf mir planen</b><span>Sag, worauf du Lust hast: Ziel, Ernährung, Zeit, Training. Dann planen wir.</span></button>
        <button type="button" class="wp-mode" data-mode="surprise"><b>Überraschen lassen</b><span>Sofort ein Plan nach deinen gespeicherten Vorgaben.</span></button>
        <button type="button" class="wp-mode" data-mode="self"><b>Selbst planen</b><span>Leere Tage: Gerichte im Rezept über „Zum Wochenplan“ eintragen oder je Mahlzeit einen Vorschlag holen.</span></button>
      </div>
      <div id="wpHelp" hidden>
        <details class="panel" id="wpSet" open><summary>Vorgaben <span class="note" id="wpSetSum" style="font:400 13px var(--body)"></span></summary>
        <form class="wp-form" id="wpForm" onsubmit="return false">
          <div class="wp-row"><span class="flabel" id="wpGoalL">Ziel</span><div class="chips" role="group" aria-labelledby="wpGoalL" id="wpGoal"></div></div>
          <div class="wp-row"><span class="flabel" id="wpDietL">Ernährung</span><div class="chips" role="group" aria-labelledby="wpDietL" id="wpDiet"></div></div>
          <div class="wp-row"><span class="flabel" id="wpOptL">Wünsche</span><div><div class="chips" role="group" aria-labelledby="wpOptL" id="wpOpt"></div><p class="note" id="wpFiltNote" style="margin:6px 0 0"></p></div></div>
          <div class="wp-row"><span class="flabel" id="wpSlotL">Mahlzeiten</span><div class="chips" role="group" aria-labelledby="wpSlotL" id="wpSlots"></div></div>
          <div class="wp-row"><label class="flabel" for="wpKcal">Grundbedarf</label><div><input type="number" id="wpKcal" min="1200" max="5000" step="50" inputmode="numeric"> <span class="note">kcal am Tag ohne Sport</span></div></div>
          <div class="wp-row"><label class="flabel" for="wpKg">Gewicht</label><div><input type="number" id="wpKg" min="35" max="200" step="1" inputmode="numeric" placeholder="optional"> <span class="note">kg, für das Eiweißziel</span></div></div>
          <div class="wp-row" style="align-items:start"><span class="flabel" style="padding-top:10px">Training</span><div class="wp-sport" id="wpSport"></div></div>
          <p class="note" style="margin:0">Sport-Kalorien je Stunde aus deinen Strava-Aktivitäten: Rad ca. 500, Laufen ca. 650, Kraft ca. 550 kcal (Schwimmen geschätzt 500).</p>
        </form></details>
        <button class="btn primary wp-go" type="button" id="wpGo">Plan erstellen</button>
      </div>
    </section>
    <div class="wp-actions" id="wpAct">
      <button class="btn" type="button" id="wpNew">Neu planen</button>
      <div class="persons" role="group" aria-labelledby="wpPersL" style="margin:0"><span id="wpPersL">Für</span>
        <button class="round small" type="button" id="wpPMinus" aria-label="Eine Person weniger">−</button><output id="wpPN" aria-live="polite"></output>
        <button class="round small" type="button" id="wpPPlus" aria-label="Eine Person mehr">+</button><span id="wpPTxt"></span></div>
    </div>
    <p class="note wp-msg" id="wpMsg" aria-live="polite"></p>
    <details class="panel" id="wpSum" hidden></details>
    <div class="wp-days" id="wpDays"></div>
    <details class="panel shop" id="wpShop" hidden></details>
  </div>
  <div id="wpCalV" hidden></div>
  </div>`;
  buildForm(); initDrag();
  sec.querySelector(".wp-seg").onclick = e => { const b = e.target.closest("[data-view]"); if (b) setView(b.dataset.view); };
  g("wpSum").addEventListener("toggle", () => { sumOpen = g("wpSum").open; });
  // Wochenleiste: blättern, Tag antippen = Tag aufklappen
  sec.querySelector(".wp-bar").onclick = e => {
    const w = e.target.closest("[data-wk]"), t = e.target.closest("[data-tile]");
    if (w) { goWeek(addDays(wk, 7 * +w.dataset.wk)); const b = sec.querySelector(`[data-wk="${w.dataset.wk}"]`); if (b) b.focus(); }
    if (t) showDay(t.dataset.tile, true);
    if (e.target.closest("#wpToday")) focusToday(true);
  };
  // Plan starten
  g("wpPick").onclick = e => { const b = e.target.closest("[data-pick]"); if (!b || b.disabled) return; const d = +b.dataset.pick;
    pickDays[d] = !pickDays[d]; b.setAttribute("aria-pressed", pickDays[d]); updPick(); };
  sec.querySelector(".wp-modes").onclick = e => { const b = e.target.closest("[data-mode]"); if (!b) return;
    if (!pickDays.some(Boolean)) { g("wpMsg").textContent = "Bitte zuerst mindestens einen Tag wählen."; return; }
    if (b.dataset.mode === "help") { startMode = startMode === "help" ? "" : "help"; renderStart(); if (startMode) g("wpSet").querySelector("summary").focus(); return; }
    if (b.dataset.mode === "surprise") create(true);
    if (b.dataset.mode === "self") create(false);
  };
  g("wpGo").onclick = () => create(true);
  g("wpNew").onclick = () => { startOpen = true; startMode = ""; pickDays = null; render(); g("wpStartH").setAttribute("tabindex", "-1"); g("wpStartH").focus(); };
  g("wpStartX").onclick = () => { startOpen = false; render(); g("wpNew").focus(); };
  g("wpPMinus").onclick = () => { setPersons(persons - 1); render(); };
  g("wpPPlus").onclick = () => { setPersons(persons + 1); render(); };
  g("wpDays").addEventListener("toggle", e => { const x = e.target; if (!x.dataset || !x.dataset.date) return; x.open ? openDays.add(x.dataset.date) : openDays.delete(x.dataset.date); renderBar(); }, true);
  g("wpDays").onclick = e => {
    const o = e.target.closest("[data-open]"), s = e.target.closest("[data-swap]"), u = e.target.closest("[data-out]"), c = e.target.closest("[data-ck]"), x = e.target.closest("[data-del]"), on = e.target.closest("[data-dayon]");
    if (on) { const d = +on.dataset.dayon; plan.on = plan.on || Array(7).fill(true); plan.on[d] = true; plan.days[d] = plan.days[d] || {};
      const e2 = E(true); e2.slotsOf(S, e2.dayTarget(S, d)).forEach(sl => e2.swap(plan, S, d, sl)); savePlans(); render(); focusDay(d); g("wpMsg").textContent = `${DAYS[d]} geplant.`; return; }
    if (c) { const [d, slot] = c.dataset.ck.split("|"), m = plan.days[+d][slot], r = byId()[m.id], k = KAL(); if (!k || !r) return;
      const ok = k.toggle({date: dateOf(+d), id: r.id, s: slot, t: r.t, f: m.f}); render();
      const b = doc.querySelector(`[data-ck="${d}|${slot}"]`); if (b) b.focus();
      g("wpMsg").textContent = ok ? `${r.t}: als gekocht im Kalender eingetragen.` : `${r.t}: aus dem Kalender entfernt.`; return; }
    const mr = e.target.closest("[data-more]"), mvb = e.target.closest("[data-mover]"), mg = e.target.closest("[data-mvgo]");
    if (mr) { const k2 = mr.dataset.more; moreOpen = moreOpen === k2 ? "" : k2; moverOpen = ""; render(); const b = doc.querySelector(`[data-more="${k2}"]`); if (b) b.focus(); return; }
    if (mvb) { const k2 = mvb.dataset.mover; moverOpen = moverOpen === k2 ? "" : k2; render(); const f = doc.querySelector(moverOpen ? `.wp-mover select` : `[data-mover="${k2}"]`); if (f) f.focus(); return; }
    if (mg) { const li = mg.closest(".wp-meal"), [fd, fs] = mg.dataset.mvgo.split("|");
      moveMeal(+fd, fs, +li.querySelector('[data-mv="d"]').value, li.querySelector('[data-mv="s"]').value); return; }
    if (x) { const [d, slot] = x.dataset.del.split("|"); moreOpen = moverOpen = ""; delete plan.days[+d][slot]; savePlans(); render(); focusDay(+d);
      g("wpMsg").textContent = `${SLOT[slot]} am ${DAYS[d]} entfernt.`; return; }
    if (u) { const [d, slot] = u.dataset.out.split("|"), m = plan.days[+d][slot]; if (!m) return; m.out = !m.out; savePlans(); render();
      const b = doc.querySelector(`[data-out="${d}|${slot}"]`); if (b) b.focus();
      g("wpMsg").textContent = m.out ? `${SLOT[slot]} am ${DAYS[d]}: auswärts, kommt nicht auf die Einkaufsliste.` : `${SLOT[slot]} am ${DAYS[d]} wird wieder gekocht.`; return; }
    if (o) openR(R.find(r => r.id === o.dataset.open));
    if (s) { const [d, slot] = s.dataset.swap.split("|"), had = !!plan.days[+d][slot]; if (E(true).swap(plan, S, +d, slot)) { savePlans(); render();
      const b = doc.querySelector(`[data-swap="${d}|${slot}"]`); if (b) b.focus(); g("wpMsg").textContent = `${SLOT[slot]} am ${DAYS[d]} ${had ? "getauscht" : "eingeplant"}.`; } }
  };
  g("wpSum").onclick = e => { const o = e.target.closest("[data-open]"); if (o) openR(R.find(r => r.id === o.dataset.open)); };
  g("wpShop").onchange = e => { const k = e.target.dataset.k; if (!k) return; e.target.checked ? wchecked[k] = 1 : delete wchecked[k];
    e.target.closest("li").classList.toggle("done", e.target.checked); store("wp-checked", wchecked);
    const all = [...g("wpShop").querySelectorAll(':scope > h3 + ul input[data-k^="k|"]')], left = all.filter(x => !x.checked).length;
    g("wpShopN").textContent = left ? `${left} von ${all.length} noch zu kaufen` : "alles erledigt ✓"; };
  g("wpShop").addEventListener("toggle", () => { shopOpen = g("wpShop").open; });
  g("wpDays").oninput = e => { const d = e.target.dataset.note; if (d === undefined) return;
    const v = e.target.value.slice(0, 200); if (v.trim()) notes[d] = v; else delete notes[d]; store("wp-notes", notes); };
  g("wpShop").onclick = e => { if (e.target.id === "wpCopy") copyList(); if (e.target.id === "wpUncheck") { wchecked = {}; store("wp-checked", wchecked); render(); } };
}
/* Notizen hängen am Datum (früher am Wochentag) */
function focusDay(d) { const s = g("wpday" + d); if (s) { s.open = true; s.querySelector("summary").focus(); } }
/* Gericht verschieben: auf einen anderen Platz (ist er belegt, tauschen beide) */
function moveMeal(fd, fs, td2, ts) {
  if (!plan || (fd === td2 && fs === ts)) { moreOpen = moverOpen = ""; render(); return; }
  const a = plan.days[fd][fs], b = plan.days[td2][ts], M = byId(); if (!a) return;
  // Reste-Verknüpfung (abends doppelt -> nächster Mittag) passt nach dem Verschieben nicht mehr
  const unlink = (m, d, s) => { if (!m) return;
    if (m.rest && plan.days[d - 1] && plan.days[d - 1].ab) delete plan.days[d - 1].ab.double;
    if (m.double && plan.days[d + 1] && plan.days[d + 1].mi && plan.days[d + 1].mi.rest) delete plan.days[d + 1].mi.rest;
    delete m.rest; delete m.double; };
  unlink(a, fd, fs); unlink(b, td2, ts);
  plan.days[td2][ts] = a; if (b) plan.days[fd][fs] = b; else delete plan.days[fd][fs];
  if (plan.on) plan.on[td2] = true;
  moreOpen = moverOpen = ""; openDays.add(dateOf(td2)); savePlans(); render();
  const el = doc.querySelector(`[data-pos="${td2}|${ts}"] .ttl`); if (el) el.focus({preventScroll: true});
  g("wpMsg").textContent = `${M[a.id] ? M[a.id].t : "Gericht"}: verschoben auf ${DAYS[td2]}, ${SLOT[ts]}${b && M[b.id] ? `. ${M[b.id].t} ist dafür auf ${DAYS[fd]}, ${SLOT[fs]}` : ""}.`;
}
/* Lange halten und ziehen (Touch und Maus). Ziele: andere Plätze, Tageskopf, Kacheln der Wochenleiste */
function initDrag() {
  const days = g("wpDays"), bar = doc.querySelector(".wp-bar");
  let hold = null, drag = null, sx = 0, sy = 0, over = null, scrollT = null;
  const NOGO = "button:not(.ttl), a, input, select, label, summary, .wp-more";   // Titel darf man halten
  let eat = 0;   // Klick nach dem Ziehen nicht als „Rezept öffnen“ werten
  days.addEventListener("click", e => { if (Date.now() < eat) { e.preventDefault(); e.stopPropagation(); } }, true);
  const targetAt = (x, y) => { const el = doc.elementFromPoint(x, y); if (!el) return null;
    const pos = el.closest("[data-pos]"); if (pos && days.contains(pos)) return {el: pos, d: +pos.dataset.pos.split("|")[0], s: pos.dataset.pos.split("|")[1]};
    const tile = el.closest("[data-tile]"); if (tile && bar.contains(tile)) return {el: tile, d: Math.round((parse(tile.dataset.tile) - parse(wk)) / 864e5)};
    const day = el.closest("details.wp-day"); if (day) return {el: day.querySelector("summary"), d: +day.id.slice(5)};
    return null; };
  const mark = t => { if (over) over.classList.remove("wp-drop"); over = t ? t.el : null; if (over) over.classList.add("wp-drop"); };
  function start(li, x, y) {
    const [d, s] = li.dataset.pos.split("|");
    const r = li.getBoundingClientRect(), gh = li.cloneNode(true);
    gh.className = "wp-meal wp-ghost"; gh.removeAttribute("id"); gh.querySelectorAll("[id]").forEach(n => n.removeAttribute("id")); gh.setAttribute("aria-hidden", "true");
    gh.style.width = r.width + "px"; doc.body.appendChild(gh);
    drag = {li, d: +d, s, gh, dx: x - r.left, dy: y - r.top}; li.classList.add("wp-dragging"); doc.body.classList.add("wp-dragmode");
    try { navigator.vibrate && navigator.vibrate(15); } catch (e) {}
    moveTo(x, y);
    g("wpMsg").textContent = "Gericht wird verschoben. Auf einen Platz, einen Tag oder eine Kachel oben ziehen und loslassen.";
  }
  function moveTo(x, y) {
    drag.gh.style.transform = `translate(${x - drag.dx}px, ${y - drag.dy}px)`;
    mark(targetAt(x, y));
    clearInterval(scrollT); const edge = 90, H = root.innerHeight;
    if (y < edge + 60 || y > H - edge) scrollT = setInterval(() => root.scrollBy(0, y < edge + 60 ? -14 : 14), 16);
  }
  function end(x, y, cancel) {
    clearTimeout(hold); hold = null; clearInterval(scrollT);
    if (!drag) return;
    const t = cancel ? null : targetAt(x, y), dr = drag; mark(null); eat = Date.now() + 500;
    dr.gh.remove(); dr.li.classList.remove("wp-dragging"); doc.body.classList.remove("wp-dragmode"); drag = null;
    if (!t || t.d < 0 || t.d > 6) { g("wpMsg").textContent = "Verschieben abgebrochen."; return; }
    moveMeal(dr.d, dr.s, t.d, t.s || dr.s);
  }
  const down = (e, x, y) => { const li = e.target.closest("[data-drag]"); if (!li || e.target.closest(NOGO) || !days.contains(li)) return;
    sx = x; sy = y; clearTimeout(hold); hold = setTimeout(() => { hold = null; start(li, sx, sy); }, 450); };
  days.addEventListener("touchstart", e => { if (e.touches.length === 1) down(e, e.touches[0].clientX, e.touches[0].clientY); }, {passive: true});
  doc.addEventListener("touchmove", e => { const t = e.touches[0];
    if (drag) { e.preventDefault(); moveTo(t.clientX, t.clientY); }
    else if (hold && Math.hypot(t.clientX - sx, t.clientY - sy) > 8) { clearTimeout(hold); hold = null; } }, {passive: false});
  doc.addEventListener("touchend", e => { const t = e.changedTouches[0]; end(t.clientX, t.clientY); });
  doc.addEventListener("touchcancel", () => end(0, 0, true));
  days.addEventListener("contextmenu", e => { if (drag || e.target.closest("[data-drag]")) e.preventDefault(); });
  days.addEventListener("mousedown", e => { if (e.button === 0) down(e, e.clientX, e.clientY); });
  doc.addEventListener("mousemove", e => { if (drag) moveTo(e.clientX, e.clientY); else if (hold && Math.hypot(e.clientX - sx, e.clientY - sy) > 8) { clearTimeout(hold); hold = null; } });
  doc.addEventListener("mouseup", e => end(e.clientX, e.clientY));
  doc.addEventListener("keydown", e => { if (e.key === "Escape" && drag) end(0, 0, true); });
}
/* Fokus auf heute: aktuelle Woche, heutiger Tag offen und im Blick */
function focusToday(moveFocus) {
  const td = today(), cur = monday(new Date());
  if (view !== "woche") setView("woche");
  if (wk !== cur) goWeek(cur);
  openDays.add(td); render();
  const d = Math.round((parse(td) - parse(wk)) / 864e5), el = g("wpday" + d);
  if (!el || g("wpStart").hidden === false) return;
  el.open = true; el.scrollIntoView({block: "start", behavior: moveFocus ? "smooth" : "auto"});
  if (moveFocus) el.querySelector("summary").focus({preventScroll: true});
}
function goWeek(w) { wk = w; plan = plans[wk] || null; startOpen = false; startMode = ""; pickDays = null; render(); }
function showDay(date, focus) {
  const w = monday(parse(date)); if (w !== wk) goWeek(w);
  if (view !== "woche") setView("woche");
  const d = Math.round((parse(date) - parse(wk)) / 864e5), el = g("wpday" + d);
  if (!el) return;
  openDays.add(date); el.open = true; renderBar();
  el.scrollIntoView({block: "start", behavior: "smooth"});
  if (focus) el.querySelector("summary").focus({preventScroll: true});
}
function create(auto) {
  const on = pickDays.slice(), old = plan;
  let np;
  if (auto) { np = E(true).generate(Object.assign({}, S, {on})); }
  else np = {days: Array.from({length: 7}, () => ({})), v: 2, at: new Date().toISOString(), relaxed: [], self: true};
  np.start = wk; np.on = on;
  // Bereits gekochte Gerichte dieser Woche bleiben im Plan stehen
  const k = KAL();
  if (old && k) old.days.forEach((dd, d) => Object.entries(dd).forEach(([s, m]) => { if (!on[d] && k.isCooked(dateOf(d), m.id, s)) { np.days[d][s] = m; } }));
  plan = np; savePlans(); wchecked = {}; store("wp-checked", wchecked);
  startOpen = false; startMode = ""; pickDays = null;
  const first = on.findIndex(Boolean); openDays = new Set([first >= 0 ? dateOf(first) : today()]);
  render();
  const rl = (plan.relaxed || []).length;
  g("wpMsg").textContent = auto ? ("Neuer Plan erstellt" + (rl ? ". Nicht alle Vorgaben ließen sich ganz einhalten, siehe „Woche im Überblick“." : old ? ", mit anderen Gerichten als zuletzt." : "."))
    : "Leerer Plan angelegt. Hol dir je Mahlzeit einen Vorschlag oder trag Gerichte im Rezept über „Zum Wochenplan“ ein.";
  g("wpTitle").scrollIntoView({block: "start", behavior: "smooth"});
}
function chipsHtml(list, isOn, attr) { return list.map(([k, l]) => `<button type="button" class="chip" ${attr}="${k}" aria-pressed="${isOn(k)}">${l}</button>`).join(""); }
function buildForm() {
  const OPTS = [["guenstig", "Kostengünstig (bis 2 € je Portion)"], ["schnell", "Unter der Woche schnell (≤ 30 Min.)"], ["reste", "Reste einplanen (abends doppelt, mittags Rest)"], ["useFilter", "Nur Rezepte aus meinem Filter"]];
  const sync = () => {
    g("wpGoal").innerHTML = chipsHtml(Object.entries(GOALS).map(([k, v]) => [k, v.l]), k => S.goal === k, "data-goal");
    g("wpDiet").innerHTML = chipsHtml(DIETS, k => S.diet.includes(k), "data-diet");
    g("wpOpt").innerHTML = chipsHtml(OPTS, k => !!S[k], "data-opt");
    g("wpSlots").innerHTML = chipsHtml(SLOTS, k => !!S.slots[k], "data-slot");
    const sp = S.sport.filter(x => x.s).length, fl = filterLabel();
    g("wpFiltNote").textContent = S.useFilter ? (fl ? `Dein Filter: ${fl}.` : "Im Filter (Rezepte → Filter) ist gerade nichts gewählt, es gelten nur die Vorgaben hier.") : "";
    g("wpSetSum").textContent = `${GOALS[S.goal].l}${S.diet.length ? ", " + DIETS.filter(x => S.diet.includes(x[0])).map(x => x[1].toLowerCase()).join(", ") : ""}, ${sp ? sp + "× Training" : "kein Training"}`;
  };
  g("wpForm").onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.goal) { S.goal = b.dataset.goal; if (S.goal === "proteinreich" || S.goal === "kalorienreich") S.slots.sn = true; }
    if (b.dataset.diet) { const t = b.dataset.diet; S.diet = S.diet.includes(t) ? S.diet.filter(x => x !== t) : [...S.diet, t];
      if (t === "ernaehrungsform:vegan" && S.diet.includes(t) && !S.diet.includes("ernaehrungsform:vegetarisch")) S.diet.push("ernaehrungsform:vegetarisch"); }
    if (b.dataset.opt) S[b.dataset.opt] = !S[b.dataset.opt];
    if (b.dataset.slot) { S.slots[b.dataset.slot] = !S.slots[b.dataset.slot]; if (!["fr", "mi", "ab"].some(s => S.slots[s])) S.slots.ab = true; }
    store("wp-settings", S); sync(); const again = g("wpForm").querySelector(`[${Object.keys(b.dataset).map(k => "data-" + k)[0]}="${Object.values(b.dataset)[0]}"]`); if (again) again.focus();
  };
  g("wpKcal").value = S.kcal; g("wpKg").value = S.kg;
  g("wpKcal").onchange = () => { const v = +g("wpKcal").value; S.kcal = v >= 1200 && v <= 5000 ? v : DEFAULTS.kcal; g("wpKcal").value = S.kcal; store("wp-settings", S); };
  g("wpKg").onchange = () => { const v = +g("wpKg").value; S.kg = v >= 35 && v <= 200 ? v : ""; g("wpKg").value = S.kg; store("wp-settings", S); };
  const MIN = [30, 45, 60, 75, 90, 120, 180, 240];
  g("wpSport").innerHTML = DAYS.map((d, i) => `<div class="sd" role="group" aria-label="Training ${d}"><b>${d}</b>
    <select data-sp="${i}" aria-label="Sport am ${d}"><option value="">Ruhetag</option>${Object.entries(SPORTS).map(([k, v]) => `<option value="${k}" ${S.sport[i].s === k ? "selected" : ""}>${v[0]}</option>`).join("")}</select>
    <select data-min="${i}" aria-label="Dauer am ${d}" ${S.sport[i].s ? "" : "disabled"}>${MIN.map(m => `<option value="${m}" ${S.sport[i].min === m ? "selected" : ""}>${m < 60 ? m + " Min." : (m / 60).toString().replace(".", ",") + " Std."}</option>`).join("")}</select>
    <select data-at="${i}" aria-label="Tageszeit am ${d}" ${S.sport[i].s ? "" : "disabled"}>${Object.keys(TIMES).map(t => `<option value="${t}" ${S.sport[i].at === t ? "selected" : ""}>${t}</option>`).join("")}</select></div>`).join("");
  g("wpSport").onchange = e => { const t = e.target, i = +(t.dataset.sp ?? t.dataset.min ?? t.dataset.at);
    if (t.dataset.sp !== undefined) { S.sport[i].s = t.value; g("wpSport").querySelectorAll(`[data-min="${i}"],[data-at="${i}"]`).forEach(x => x.disabled = !t.value); }
    if (t.dataset.min !== undefined) S.sport[i].min = +t.value;
    if (t.dataset.at !== undefined) S.sport[i].at = t.value;
    store("wp-settings", S); sync(); };
  sync();
}

function sportHint(T) {
  if (!T.sport) return "";
  const n = SPORTS[T.sport][0], when = T.at, r = T.roles, parts = [];
  parts.push(`<b>${n}</b> ${T.min >= 60 ? (T.min / 60).toString().replace(".", ",") + " Std." : T.min + " Min."} ${when}, ca. +${fmt(T.sportKcal)} kcal eingeplant.`);
  const v = Object.keys(r).find(s => r[s] === "vorher"), a = Object.keys(r).find(s => r[s] === "nachher");
  if (v) parts.push(`Vorher: ${SLOT[v]} 2–3 Std. vor dem Training, kohlenhydratbetont, wenig Fett und Ballaststoffe.`);
  else if (when === "morgens") parts.push("Vorher reicht eine Kleinigkeit (z. B. Banane).");
  if (a) parts.push(`Danach: ${SLOT[a]} ${T.sport === "krafttraining" ? "mit 20–40 g Eiweiß" : "zum Auffüllen der Kohlenhydrate plus 20–30 g Eiweiß"}.`);
  if (T.snackRole === "unterwegs") parts.push("Bei langen Ausfahrten: 30–60 g Kohlenhydrate pro Stunde unterwegs.");
  else if (T.snackRole) parts.push("Snack 1–2 Std. vor dem Training.");
  return `<p class="wp-hint">${parts.join(" ")}</p>`;
}

function setView(v) {
  view = v;
  doc.querySelectorAll("#v-plan .wp-seg [data-view]").forEach(b => b.setAttribute("aria-pressed", b.dataset.view === v));
  g("wpWeekV").hidden = v !== "woche"; g("wpCalV").hidden = v !== "kal";
  if (v === "kal") { const k = KAL(); if (k) k.render(g("wpCalV")); else g("wpCalV").innerHTML = `<p class="note">Kalender wird geladen …</p>`; }
  else render();
}
/* Für Kalender und Kalorienzähler: was ist an einem Datum geplant? (alle gespeicherten Wochen) */
WP.plannedOn = isoDate => {
  if (typeof R === "undefined" || !R.length) return [];
  const w = monday(parse(isoDate)), p = plans[w]; if (!p) return [];
  const d = Math.round((parse(isoDate) - parse(w)) / 864e5); if (!p.days[d]) return [];
  const M = byId(), T = E().dayTarget(S, d);
  return Object.entries(p.days[d]).sort((a, b) => SLOTS.findIndex(x => x[0] === a[0]) - SLOTS.findIndex(x => x[0] === b[0]))
    .filter(([, m]) => M[m.id]).map(([slot, m]) => ({id: m.id, s: slot, label: slotLabel(slot, T), t: M[m.id].t, out: !!m.out, rest: !!m.rest, f: m.f}));
};
WP.hasPlan = isoDate => !!plans[monday(parse(isoDate))];
WP.weekOf = () => plan ? {start: wk, end: addDays(wk, 6)} : null;
WP.showDay = isoDate => showDay(isoDate, true);
/* Aus dem Rezept: Gericht an einem Tag eintragen (legt bei Bedarf einen leeren Plan für die Woche an) */
WP.addTo = (id, isoDate, slot) => {
  const w = monday(parse(isoDate)), d = Math.round((parse(isoDate) - parse(w)) / 864e5);
  let p = plans[w];
  if (!p) { p = plans[w] = {days: Array.from({length: 7}, () => ({})), v: 2, at: new Date().toISOString(), start: w, relaxed: [], self: true, on: Array(7).fill(false)}; }
  if (p.on) p.on[d] = true;
  p.days[d][slot] = {id, f: 1};
  if (w === wk) plan = p;
  const keepWk = wk, keepPlan = plan; wk = w; plan = p; savePlans(); wk = keepWk; plan = plans[wk] || keepPlan;
  openDays.add(isoDate);
  if (!g("v-plan").hidden && view === "woche") render();
};
const slotLabel = (slot, T) => slot === "sn" && T.snackRole ? (T.snackRole === "unterwegs" ? "Snack für unterwegs" : "Snack vor dem Training") : SLOT[slot];
const eur = n => n.toFixed(2).replace(".", ",") + " €";
const MON = ["Jänner", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const DS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const dayOn = d => !plan || !plan.on || plan.on[d] || Object.keys(plan.days[d] || {}).length;

function weekTitle() {
  const ps = parse(wk), pe = parse(addDays(wk, 6));
  return `${ps.getDate()}.${ps.getMonth() !== pe.getMonth() ? " " + MON[ps.getMonth()] : ""}–${pe.getDate()}. ${MON[pe.getMonth()]}${pe.getFullYear() !== new Date().getFullYear() ? " " + pe.getFullYear() : ""}`;
}
/* Wochenleiste oben: sieben Datums-Kacheln mit Punkten (● gekocht, ○ geplant) */
function renderBar() {
  const td = today(), k = KAL(), cur = monday(new Date());
  g("wpTitle").textContent = weekTitle();
  let planned = 0, cooked = 0;
  g("wpTiles").innerHTML = DAYS.map((name, d) => {
    const date = dateOf(d), dt = parse(date), dd = plan && plan.days[d] || {};
    const meals = Object.entries(dd).filter(([, m]) => !m.out);
    const ck = k ? (k.list(date) || []).length : 0, open = meals.filter(([s, m]) => !(k && k.isCooked(date, m.id, s))).length;
    planned += meals.length; cooked += k ? meals.filter(([s, m]) => k.isCooked(date, m.id, s)).length : 0;
    const lab = `${name}, ${dt.getDate()}. ${MON[dt.getMonth()]}${date === td ? ", heute" : ""}${ck ? `, ${ck} gekocht` : ""}${open ? `, ${open} geplant` : ""}`;
    return `<button type="button" data-tile="${date}" class="wp-tile${date === td ? " today" : ""}${date < td ? " past" : ""}" aria-label="${lab}" aria-current="${openDays.has(date) ? "true" : "false"}">
      <span class="wd" aria-hidden="true">${DS[d]}</span><span class="dn" aria-hidden="true">${dt.getDate()}</span>
      <span class="mk" aria-hidden="true">${"<i></i>".repeat(Math.min(ck, 3))}${"<i class='p'></i>".repeat(Math.min(open, Math.max(0, 3 - Math.min(ck, 3))))}</span></button>`;
  }).join("");
  const rel = wk === cur ? "Diese Woche" : wk === addDays(cur, 7) ? "Nächste Woche" : wk === addDays(cur, -7) ? "Letzte Woche" : "";
  g("wpToday").hidden = wk === cur;
  g("wpBarS").textContent = [rel, !plan ? (wk < cur ? "kein Plan" : "noch kein Plan") : !planned ? "Plan noch leer" : wk > cur ? `${planned} Mahlzeiten geplant` : `${cooked} von ${planned} Mahlzeiten gekocht`].filter(Boolean).join(" · ");
}
function updPick() {
  const n = pickDays.filter(Boolean).length;
  g("wpGo").textContent = n === 7 ? "Plan erstellen (7 Tage)" : `Plan erstellen (${n} ${n === 1 ? "Tag" : "Tage"})`;
}
function renderStart() {
  const td = today();
  if (!pickDays) pickDays = DAYS.map((_, d) => dateOf(d) >= td);
  g("wpPick").innerHTML = DAYS.map((name, d) => { const date = dateOf(d), past = date < td;
    return `<button type="button" class="wp-tile" data-pick="${d}" aria-pressed="${!!pickDays[d]}" ${past ? "disabled" : ""} aria-label="${name}, ${dm(date)}${past ? ", vorbei" : ""}">
      <span class="wd" aria-hidden="true">${DS[d]}</span><span class="dn" aria-hidden="true">${parse(date).getDate()}</span></button>`; }).join("");
  g("wpHelp").hidden = startMode !== "help";
  g("wpStart").querySelector('[data-mode="help"]').setAttribute("aria-expanded", String(startMode === "help"));
  g("wpStartX").hidden = !plan;
  updPick();
}

function costRows(M, N) {
  const rows = {};
  plan.days.forEach((dd, d) => Object.values(dd).forEach(m => { const r = M[m.id]; if (!r || m.out) return;
    const x = rows[r.id] ||= {r, port: 0, days: []}; x.port += m.f * N; if (!x.days.includes(DS[d])) x.days.push(DS[d]); }));
  return Object.values(rows).map(x => ({...x, pp: x.r.n[6] || 0, sum: (x.r.n[6] || 0) * x.port})).sort((a, b) => b.sum - a.sum);
}

function render() {
  const N = persons;
  g("wpPN").textContent = N; g("wpPTxt").textContent = N === 1 ? "Person" : "Personen";
  g("wpPMinus").disabled = N <= 1; g("wpPPlus").disabled = N >= 20;
  if (view === "kal") { const k = KAL(); if (k) k.render(g("wpCalV")); return; }
  if (!R.length) { g("wpMsg").textContent = "Rezepte werden geladen …"; return; }
  const td = today(), past = addDays(wk, 6) < td, k = KAL();
  renderBar();
  const showStart = !past && (!plan || startOpen);
  g("wpStart").hidden = !showStart; if (showStart) renderStart();
  g("wpAct").hidden = !plan;
  g("wpNew").hidden = past;
  if (!plan) {
    g("wpSum").hidden = g("wpShop").hidden = true;
    if (past) {   // vergangene Woche ohne Plan: was wurde gekocht?
      g("wpDays").innerHTML = `<div class="panel" style="grid-column:1/-1"><h3 style="margin:0 0 6px">Gekocht in dieser Woche</h3>${k ? (() => {
        const rows = DAYS.map((n, d) => [n, k.list(dateOf(d))]).filter(x => x[1].length);
        return rows.length ? `<ul class="kal-hist">${rows.map(([n, l]) => `<li><b>${n}</b>${l.map(e => esc(e.t)).join(", ")}</li>`).join("")}</ul>` : `<p class="note" style="margin:0">Nichts abgehakt.</p>`; })() : ""}</div>`;
    } else g("wpDays").innerHTML = "";
    return;
  }
  const M = byId(), e = E();
  // Rezepte, die es nicht mehr gibt oder die aussortiert wurden, ersetzen
  let fixed = 0;
  plan.days.forEach((dd, d) => Object.entries(dd).forEach(([s, m]) => { const r = M[m.id], x = typeof ratings !== "undefined" && ratings[m.id];
    if (!r || !r.n || (x && x.verdict === "aussortieren")) { if (e.swap(plan, S, d, s)) fixed++; else delete dd[s]; } }));
  if (fixed) { savePlans(); g("wpMsg").textContent = `${fixed} aussortierte Gerichte ersetzt.`; }
  const x = e.stats(plan, S), ck = checks(x, S);
  // Woche im Überblick (eingeklappt): Ziele, gelockerte Vorgaben, Kosten pro Gericht
  const okN = ck.slice(0, -1).filter(c => c[0]).length, cr = costRows(M, N), tot = cr.reduce((a, c) => a + c.sum, 0);
  const rl = plan.relaxed || [], nd = x.nd || 1;
  const sum = g("wpSum"); sum.hidden = !x.act.length; sum.open = sumOpen;
  sum.innerHTML = `<summary><span class="sumt"><span>Woche im Überblick</span><span class="note">${okN} von ${ck.length - 1} Zielen · ca. ${eur(tot)} · ${x.distinct} Gerichte</span></span></summary>
    <div class="wp-ov">
    <h3>Ziele</h3>
    <ul class="wp-checks">${ck.map(([ok, t]) => `<li><span class="${ok ? "ok" : "no"}" aria-label="${ok ? "erfüllt" : "Hinweis"}">${ok ? "✓" : "!"}</span><span>${esc(t)}</span></li>`).join("")}</ul>
    ${nd < 5 ? `<p class="note" style="margin:0">Plan für ${nd} ${nd === 1 ? "Tag" : "Tage"}: Wochen-Empfehlungen (Fisch, Fleisch, Hülsenfrüchte) werden erst ab 5 Tagen geprüft.</p>` : ""}
    ${rl.length ? `<p class="wp-hint">Nicht genug passende Rezepte, darum dort gelockert: ${SLOTS.filter(([q]) => rl.some(z => z.s.includes(q))).map(([q, n]) => `<b>${n}</b>: ${rl.filter(z => z.s.includes(q)).map(z => esc(z.l)).join(", ")}`).join(". ")}.</p>` : ""}
    <h3>Kosten pro Gericht</h3>
    <p class="note" style="margin:0">Ca. ${eur(tot)} für ${N} ${N === 1 ? "Person" : "Personen"}, im Schnitt ${eur(tot / nd)} am Tag. Auswärts-Mahlzeiten sind nicht dabei.</p>
    <div style="overflow-x:auto"><table class="wp-cost"><caption class="sr-only">Kosten pro Gericht für ${N} ${N === 1 ? "Person" : "Personen"}</caption>
      <thead><tr><th scope="col">Gericht</th><th scope="col">Tage</th><th scope="col">je Portion</th><th scope="col">Summe</th></tr></thead>
      <tbody>${cr.map(c => `<tr><td><button type="button" class="ttl" data-open="${esc(c.r.id)}">${esc(c.r.t)}</button></td><td>${c.days.join(", ")}</td><td>${c.pp ? eur(c.pp) : "–"}</td><td>${c.pp ? eur(c.sum) : "–"}</td></tr>`).join("")}</tbody>
      <tfoot><tr><td>Woche gesamt</td><td></td><td></td><td>${eur(tot)}</td></tr></tfoot></table></div>
    <p class="note" style="margin:0">Richtpreise aus den Zutaten. Nährwerte aus den Zutaten berechnet, Portionen sind auf dein Tagesziel angepasst.</p></div>`;
  // Tage als aufklappbare Bereiche; Kopfzeile zeigt Datum, Gerichte und Stand
  g("wpDays").innerHTML = plan.days.map((dd, d) => {
    const T = x.days[d].T, s = x.days[d], date = dateOf(d), isToday = date === td, on = dayOn(d);
    const want = e.slotsOf(S, T), slots = want.concat(Object.keys(dd).filter(q => !want.includes(q)));
    const meals = slots.filter(q => dd[q]), done = k ? meals.filter(q => k.isCooked(date, dd[q].id, q)).length : 0;
    const names = meals.map(q => esc(M[dd[q].id] ? M[dd[q].id].t : "")).filter(Boolean);
    const head = `<summary><span class="dh"><span class="dname">${DAYS[d]} <span class="dt">${dm(date)}</span>${isToday ? ` <span class="pill">Heute</span>` : ""}${T.sport && on ? ` <span class="pill">${SPORTS[T.sport][0]}</span>` : ""}</span>
      <span class="dsum">${date < td ? "vorbei · " : ""}${on ? `${meals.length ? `${fmt(s.kcal)} kcal` : "noch leer"}${meals.length && date <= td && k ? ` · ${done}/${meals.length} gekocht` : ""}` : "nicht geplant"}</span>
      ${names.length ? `<span class="dmeals">${names.join(" · ")}</span>` : ""}</span></summary>`;
    const body = on ? `${sportHint(T)}
      <p class="tot">${fmt(s.kcal)} / ${fmt(T.kcal)} kcal · ${s.prot} g Eiweiß</p>
      <ul class="wp-meals">${slots.filter(q => dd[q] || want.includes(q)).map(q => dd[q] ? meal(dd[q], q, d, T, M, date <= td && k) : empty(q, d, T)).join("")}</ul>
      <details class="wp-notebox"${notes[date] ? " open" : ""}><summary>${notes[date] ? "Notiz" : "Notiz hinzufügen"}</summary>
        <label class="wp-note"><span class="sr-only">Notiz für ${DAYS[d]}</span>
        <input type="text" data-note="${date}" maxlength="200" placeholder="z. B. Gäste, Reste, Einkauf" value="${esc(notes[date] || "")}"></label></details>`
      : `<p class="note" style="margin:0">Dieser Tag ist nicht im Plan.</p>${date >= td ? `<button type="button" class="btn" data-dayon="${d}">${DAYS[d]} planen</button>` : ""}`;
    return `<details class="wp-day${isToday ? " today" : ""}${date < td ? " past" : ""}${on ? "" : " off"}" id="wpday${d}" data-date="${date}"${openDays.has(date) ? " open" : ""}>${head}<div class="wp-dbody">${body}</div></details>`;
  }).join("");
  renderShop(M);
}
function empty(slot, d, T) {
  const label = slotLabel(slot, T);
  return `<li class="wp-meal empty" data-pos="${d}|${slot}"><span class="wp-ck-gap none" aria-hidden="true"></span><div><span class="slot">${label}</span><span class="note">Noch frei</span></div>
    <div class="btns"><button type="button" class="iconbtn" data-swap="${d}|${slot}" aria-label="${label} am ${DAYS[d]}: Vorschlag holen">Vorschlag</button></div></li>`;
}
function meal(m, slot, d, T, M, canCook) {
  const r = M[m.id]; if (!r) return "";
  const role = slot === "sn" ? T.snackRole : T.roles[slot];
  const h = role && T.sport ? r.sp.find(x => x[0] === T.sport && x[1] === (role === "unterwegs" ? "vorher" : role)) : null;
  const label = slotLabel(slot, T);
  const done = !!(canCook && KAL().isCooked(dateOf(d), m.id, slot));
  const pills = [];
  if (m.out) pills.push(`<span class="pill warn">Auswärts, nicht auf der Einkaufsliste</span>`);
  if (m.rest) pills.push(`<span class="pill">Rest vom Vortag</span>`);
  if (m.double) pills.push(`<span class="pill">Doppelt kochen, Rest für morgen Mittag</span>`);
  if (h) pills.push(`<span class="pill ${RATE[h[2]] >= 1.2 ? "warn" : ""}" title="${esc(h[3])}">${role === "nachher" ? "Nach" : "Vor"} dem Training: ${esc(h[2])}</span>`);
  const ckb = canCook && !m.out ? `<button type="button" class="wp-ck" data-ck="${d}|${slot}" aria-pressed="${done}" aria-label="${label} am ${DAYS[d]} gekocht">✓</button>` : `<span class="wp-ck-gap${canCook ? "" : " none"}" aria-hidden="true"></span>`;
  const key = `${d}|${slot}`, mo = moreOpen === key, mv = moverOpen === key;
  return `<li class="wp-meal${m.out ? " out" : ""}${done ? " cooked" : ""}" data-pos="${key}" data-drag="1">${ckb}<div><span class="slot">${label}${done ? " · gekocht" : ""}</span>
    <button type="button" class="ttl" data-open="${esc(r.id)}">${srcBadge(r, 16)} ${esc(r.t)}</button>
    <div class="facts"><span>${fmtF(m.f)} ${m.f === 1 ? "Portion" : "Portionen"}</span><span>${fmt(r.n[0] * m.f)} kcal</span><span>${Math.round(r.n[1] * m.f)} g Eiweiß</span>${r.tm && !m.rest ? `<span>${r.tm} Min.</span>` : ""}</div>
    ${pills.length ? `<div class="pills">${pills.join("")}</div>` : ""}</div>
    <div class="btns"><button type="button" class="iconbtn" data-swap="${key}" aria-label="${label} am ${DAYS[d]} tauschen">Tauschen</button>
    <button type="button" class="iconbtn" data-more="${key}" aria-expanded="${mo}" aria-controls="wpm${d}${slot}" aria-label="Mehr zu ${label} am ${DAYS[d]}">Mehr</button></div>
    <div class="wp-more" id="wpm${d}${slot}" ${mo ? "" : "hidden"}>
      <button type="button" class="iconbtn" data-out="${key}" aria-pressed="${!!m.out}" aria-label="${label} am ${DAYS[d]}: auswärts essen">Auswärts</button>
      <button type="button" class="iconbtn" data-mover="${key}" aria-expanded="${mv}" aria-label="${label} am ${DAYS[d]} verschieben">Verschieben</button>
      <button type="button" class="iconbtn" data-del="${key}" aria-label="${label} am ${DAYS[d]} entfernen">Entfernen</button>
      ${mv ? `<div class="wp-mover" role="group" aria-label="${esc(r.t)} verschieben">
        <label>Tag <select data-mv="d">${DAYS.map((n, i) => `<option value="${i}" ${i === d ? "selected" : ""}>${n}, ${dm(dateOf(i))}</option>`).join("")}</select></label>
        <label>Mahlzeit <select data-mv="s">${SLOTS.map(([k2, l]) => `<option value="${k2}" ${k2 === slot ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <button type="button" class="btn primary" data-mvgo="${key}">Hierhin verschieben</button></div>` : ""}
      <p class="note wp-hold">Tipp: Gericht lange halten und auf einen anderen Platz, Tag oder eine Kachel oben ziehen.</p>
    </div></li>`;
}
/* Einkaufsliste: nur Kernzutaten, Vorrat und Optionales eingeklappt, je Posten das Gericht mit Tagen */
function shopItems(M) {
  const items = {}, cook = {};
  plan.days.forEach((dd, d) => Object.values(dd).forEach(m => { const r = M[m.id]; if (!r || m.out) return;
    const c = cook[r.id] ||= {r, port: 0, days: []}; c.port += m.f * persons; if (!m.rest && !c.days.includes(DS[d])) c.days.push(DS[d]); }));
  Object.values(cook).forEach(({r, port, days}) => {
    const f = r.sv ? port / r.sv : port, dish = `${r.t} (${days.join(", ")})`;
    r.ing.forEach(i => {
      const key = (i[1] === "o" ? "o|" : i[1] === "v" ? "v|" : "k|") + (i[3] || i[0].toLowerCase());
      const it = items[key] ||= {key, role: i[1], name: i[3] || scaleRaw(i[0], f), cat: i[3] ? catOf(i[5]) : "Sonstiges", g: 0, gAll: true, raws: [], dishes: []};
      if (i[4]) it.g += i[4] * f; else it.gAll = false;
      it.raws.push(scaleRaw(i[0], f)); if (!it.dishes.includes(dish)) it.dishes.push(dish);
    });
  });
  return Object.values(items);
}
function renderShop(M) {
  const items = shopItems(M);
  const li = it => `<li class="${wchecked[it.key] ? "done" : ""}"><input type="checkbox" data-k="${esc(it.key)}" ${wchecked[it.key] ? "checked" : ""} aria-label="${esc(it.name)} erledigt">
    <span class="what"><b>${esc(it.name)}</b> ${it.name !== amount(it) ? `<span class="note">${esc(amount(it))}</span>` : ""}<span class="for">für ${esc(it.dishes.join("; "))}</span></span></li>`;
  const kern = items.filter(i => i.role === "k"), opt = items.filter(i => i.role === "o"), vor = items.filter(i => i.role === "v");
  const groups = [...CATS.map(c => c[0]), "Sonstiges"].map(c => [c, kern.filter(i => i.cat === c).sort((a, b) => a.name.localeCompare(b.name, "de"))]).filter(x => x[1].length);
  const sh = g("wpShop"); sh.hidden = !items.length; sh.open = shopOpen;
  const left = kern.filter(i => !wchecked[i.key]).length, pr = weekPrice(M);
  sh.innerHTML = `<summary><span class="sumt"><span>Einkaufsliste</span><span class="note"><span>ca. ${eur(pr.sum)} · </span><span id="wpShopN">${left ? `${left} von ${kern.length} noch zu kaufen` : "alles erledigt ✓"}</span></span></span></summary>
    <div class="dlg-head"><span class="sr-only">Einkaufsliste für die Woche</span><div class="row-btns"><button class="btn" type="button" id="wpCopy">Teilen</button><button class="btn" type="button" id="wpUncheck">Haken entfernen</button></div></div>
    <p class="shop-price"><span>Geschätzter Wocheneinkauf</span><b>ca. ${eur(pr.sum)}</b><span class="note">${pr.n} Gerichte${pr.out ? `, ohne ${pr.out}× auswärts` : ""}${pr.miss ? `, ${pr.miss} ohne Preis` : ""}. Schätzung nach verbrauchter Menge, nicht nach Packungsgröße.</span></p>
    <p class="note" style="margin:0">Nur was du wirklich brauchst, für ${persons} ${persons === 1 ? "Person" : "Personen"}. Reste sind schon eingerechnet.</p><p class="note" id="wpCopyMsg" aria-live="polite" style="margin:0"></p>` +
    groups.map(([c, xs]) => `<h3>${c}</h3><ul>${xs.map(li).join("")}</ul>`).join("") +
    (vor.length ? `<details><summary class="note" style="cursor:pointer;margin-top:12px;min-height:32px">Im Vorrat prüfen (${vor.length})</summary><ul>${vor.map(li).join("")}</ul></details>` : "") +
    (opt.length ? `<details><summary class="note" style="cursor:pointer;margin-top:8px;min-height:32px">Optionale Empfehlungen (${opt.length})</summary><ul>${opt.map(li).join("")}</ul></details>` : "");
}
// Preis des Wocheneinkaufs: €/Portion × Portionen (Reste eingerechnet), Auswärts-Mahlzeiten zählen nicht
function weekPrice(M) {
  const cr = costRows(M, persons), miss = cr.filter(c => !c.pp).length;
  const out = plan ? plan.days.reduce((a, dd) => a + Object.values(dd).filter(m => m.out).length, 0) : 0;
  return {sum: cr.reduce((a, c) => a + c.sum, 0), n: cr.length, miss, out};
}
async function copyList() {
  const M = byId(), items = shopItems(M).filter(i => i.role === "k" && !wchecked[i.key]);
  const txt = `Einkaufsliste Wochenplan (${persons} P.), geschätzt ca. ${eur(weekPrice(M).sum)}\n\n` + [...CATS.map(c => c[0]), "Sonstiges"].map(c => { const xs = items.filter(i => i.cat === c);
    return xs.length ? c + "\n" + xs.map(i => `- ${i.name}${i.name !== amount(i) ? " (" + amount(i) + ")" : ""} – für ${i.dishes.join("; ")}`).join("\n") : ""; }).filter(Boolean).join("\n\n");
  if (navigator.share) { try { await navigator.share({title: "Einkaufsliste Wochenplan", text: txt}); g("wpCopyMsg").textContent = "Geteilt."; return; } catch (e) { if (e && e.name === "AbortError") return; } }
  try { await navigator.clipboard.writeText(txt); g("wpCopyMsg").textContent = "Kopiert. In Notizen oder Erinnerungen einfügen."; }
  catch (e) { g("wpCopyMsg").textContent = "Kopieren ging hier nicht. Liste bitte markieren und kopieren."; }
}

/* Im Rezept: „Zum Wochenplan“ – Tag und Mahlzeit wählen (Selbst planen) */
let curR = null;
function wrapOpen() {
  if (typeof root.openR !== "function" || root.openR.__wp) return !!root.openR;
  const o = root.openR; root.openR = function (r) { curR = r; return o.apply(this, arguments); }; root.openR.__wp = true; return true;
}
function addBox() {
  const body = g("dlgbody"); if (!body || !curR || !g("pickT") || body.querySelector(".wp-addbox")) return;
  const r = curR, td = today();
  const def = r.tags.includes("gang:fruehstueck") ? "fr" : r.tags.includes("gang:snack") ? "sn" : "ab";
  const box = doc.createElement("details"); box.className = "wp-addbox";
  box.innerHTML = `<summary class="btn">Zum Wochenplan</summary><div class="wp-addf">
    <label>Tag <select data-a="d">${Array.from({length: 14}, (_, i) => { const dt = addDays(td, i), x = parse(dt);
      return `<option value="${dt}">${i === 0 ? "Heute" : i === 1 ? "Morgen" : DAYS[(x.getDay() + 6) % 7]}, ${dm(dt)}</option>`; }).join("")}</select></label>
    <label>Mahlzeit <select data-a="s">${SLOTS.map(([k, l]) => `<option value="${k}" ${k === def ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <button type="button" class="btn primary" data-a="go">Eintragen</button><p class="note" aria-live="polite" style="margin:0"></p></div>`;
  box.querySelector('[data-a="go"]').onclick = () => {
    const dt = box.querySelector('[data-a="d"]').value, sl = box.querySelector('[data-a="s"]').value;
    WP.addTo(r.id, dt, sl);
    box.querySelector(".note").textContent = `Eingetragen: ${SLOT[sl]} ${dt === td ? "heute" : "am " + dm(dt)}`;
  };
  const bot = body.querySelector(":scope > .ab-dbot"), ck = body.querySelector(".kal-cooked");
  body.insertBefore(box, ck || bot || null);
}
/* Einhängen: Tab-Anzeige über die bestehende showTab-Logik */
function init() {
  // Alte Notizen (je Wochentag) auf die Daten der aktuellen Woche übertragen
  if (Object.keys(notes).some(k => /^\d$/.test(k))) { const m = monday(new Date()); Object.keys(notes).forEach(k => { if (/^\d$/.test(k)) { notes[addDays(m, +k)] ||= notes[k]; delete notes[k]; } }); store("wp-notes", notes); }
  if (!load("wp-plans", null) && Object.keys(plans).length) savePlans();
  mount();
  const show = () => { if (!g("v-plan").hidden) render(); };
  // Beim Öffnen des Wochenplans: heute im Blick (nach der Scroll-Wiederherstellung von layout.js)
  doc.addEventListener("tab-shown", e => { if (e.detail !== "plan") return; render();
    if (view === "woche" && plans[monday(new Date())] && !doc.querySelector("dialog[open]")) setTimeout(() => focusToday(false), 80); });
  doc.querySelector(".tabs").addEventListener("click", e => { const b = e.target.closest("[data-tab]"); if (b) setTimeout(show, 0); });
  doc.addEventListener("saison-ready", () => show());
  doc.addEventListener("kal-changed", () => { if (!g("v-plan").hidden && view === "woche") render(); });
  if (!wrapOpen()) { let n = 0; const t = setInterval(() => { if (wrapOpen() || ++n > 40) clearInterval(t); }, 250); }
  const body = g("dlgbody"); if (body) new MutationObserver(() => setTimeout(addBox, 0)).observe(body, {childList: true});
  let tries = 0; const wait = setInterval(() => { if ((typeof R !== "undefined" && R.length) || ++tries > 120) { clearInterval(wait); show(); } }, 250);
}
if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", init); else init();
})(typeof window !== "undefined" ? window : globalThis);
