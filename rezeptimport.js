/* Rezept-Import aus eingefügtem Text (z. B. KptnCook: „Teilen“ → als Text, oder Rezept kopieren).
   Läuft komplett auf dem Gerät, ohne Claude, ohne Login und ohne Netz:
   Text zerlegen (Titel, Portionen, Zeit, Zutaten, Schritte), Zutaten über web/zutaten.json erkennen,
   Gramm schätzen, Nährwerte/Kosten je Portion und Tags berechnen – nach denselben Regeln wie die
   Pipeline (pipeline/ingredient_line.py, build_db.py, nutrition.py, tagging.py, sport.py).
   Die Engine (RI.*) hängt nicht vom DOM ab und wird in tests/rezeptimport_test.js geprüft.
   Gespeichert wird wie beim Instagram-Import in der Sammlung "importe" (lokal + Abgleich über pwa-sync.js). */
(function (root) {
"use strict";

/* ---------- Zutatenzeile zerlegen (Port von pipeline/ingredient_line.py) ---------- */
const FRACTIONS = {"½": .5, "¼": .25, "¾": .75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": .125};
const WORD_NUM = {one: 1, two: 2, three: 3, half: .5, a: 1, ein: 1, eine: 1, einen: 1, einem: 1, zwei: 2, drei: 3, vier: 4, "fünf": 5,
  sechs: 6, acht: 8, zehn: 10, halbe: .5, halber: .5, halbes: .5, einige: 3, etwas: null, wenig: null};
const UNITS = {
  kg: [["kg", "kilo", "kilogramm"], 1000], g: [["g", "gr", "gr.", "gramm", "grm"], 1], l: [["l", "liter", "ltr"], null],
  ml: [["ml", "milliliter"], null], cl: [["cl"], null], dl: [["dl", "deziliter"], null],
  EL: [["el", "eßl", "essl", "esslöffel", "eßlöffel", "el.", "tbsp", "tbs", "tablespoon", "tablespoons"], null],
  TL: [["tl", "teelöffel", "kl", "kaffeelöffel", "tl.", "tsp", "teaspoon", "teaspoons"], null],
  Msp: [["msp", "messerspitze", "messerspitzen", "msp."], .5], Prise: [["prise", "prisen", "pinch"], .5],
  Bund: [["bund", "bd", "bd."], 50], Dose: [["dose", "dosen", "ds", "can", "cans", "tin"], 400], Becher: [["becher"], 200],
  Packung: [["pack", "packet", "packung", "pkg", "pkg.", "päckchen", "pck", "pck.", "pk", "packungen", "päckch."], null],
  Tasse: [["tasse", "tassen", "kaffeetasse", "cup", "cups"], null], oz: [["oz", "ounce", "ounces"], 28.35],
  lb: [["lb", "lbs", "pound", "pounds"], 453.6], Beutel: [["sachet", "sachets", "beutel", "tütchen"], 7],
  Zehe: [["zehe", "zehen", "clove", "cloves"], 4], Scheibe: [["scheibe", "scheiben", "schb", "schb."], 25], cm: [["cm", "zentimeter"], 5],
  "Stängel": [["stängel", "stg", "stg.", "stiel", "stiele"], 5], Stange: [["stange", "stangen"], null], Zweig: [["zweig", "zweige", "zweiglein"], 1],
  Blatt: [["blatt", "blätter", "bl", "bl."], 1.5], Handvoll: [["handvoll", "hand voll"], 30], Schuss: [["schuss", "spritzer", "schluck"], 10],
  Glas: [["glas", "gläser"], 250], "Würfel": [["würfel"], null], "Stück": [["stück", "stk", "stk.", "st.", "stck"], null],
  Kopf: [["kopf", "köpfe", "knolle", "knollen"], null], Tube: [["tube", "tuben"], null], Flasche: [["flasche", "flaschen"], null]};
const ML_PER_UNIT = {l: 1000, ml: 1, cl: 10, dl: 100, EL: 15, TL: 5, Tasse: 240};
const SYN = [];
for (const k in UNITS) for (const s of UNITS[k][0]) SYN.push([s, k]);
SYN.sort((a, b) => b[0].length - a[0].length);
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const SIZE_WORDS = /^(große?[nrs]?|kleine?[nrs]?|mittelgroße?[nrs]?|mittlere?[nrs]?|gehäufte?[nr]?|gestrichene?[nr]?|knapp|gut|reichlich|frische?[nrs]?)\s+/i;
const OPTIONAL = /(^|[^\p{L}])(nach belieben|optional|evtl\.?|eventuell|wer mag|nach geschmack|zum garnieren|zum bestreuen|zum servieren|zum bestäuben|nach bedarf|to serve|for garnish|to garnish|for serving|if wanted)(?![\p{L}])/iu;
const NUM = "(?:\\d+\\s*[½¼¾⅓⅔⅛]|\\d+(?:[.,]\\d+)?(?:\\s*/\\s*\\d+)?|[½¼¾⅓⅔⅛])";

function num(s) {
  s = String(s).trim().replace(",", ".");
  let m = s.match(/^(\d+)\s*([½¼¾⅓⅔⅛])$/); if (m) return +m[1] + FRACTIONS[m[2]];
  if (s in FRACTIONS) return FRACTIONS[s];
  if (s.includes("/")) { const [a, b] = s.split("/").map(Number); return b ? a / b : null; }
  const v = parseFloat(s); return Number.isFinite(v) ? v : null;
}
function parseLine(text) {
  const raw = String(text).trim();
  let s = raw.replace(/^\s*(ca\.?|circa|etwa|ungefähr|je|jeweils|insgesamt)\s+/i, "");
  s = s.replace(/\([^)]*\)/g, m => m.length > 3 ? " " : m).trim();
  let qty = null, qmax = null, m;
  if ((m = s.match(new RegExp(`^(${NUM})\\s*(?:-|–|bis)\\s*(${NUM})\\s*`)))) { qty = num(m[1]); qmax = num(m[2]); s = s.slice(m[0].length); }
  else if ((m = s.match(new RegExp(`^(${NUM})\\s*`)))) { qty = num(m[1]); s = s.slice(m[0].length); }
  else if ((m = s.match(/^([\p{L}\p{N}_]+)\s+/u)) && m[1].toLowerCase() in WORD_NUM) { qty = WORD_NUM[m[1].toLowerCase()]; s = s.slice(m[0].length); }
  let unit = null;
  s = s.replace(SIZE_WORDS, "");
  const low = s.toLowerCase();
  for (const [syn, nm] of SYN) {
    if (new RegExp(`^${reEsc(syn)}(?![a-zäöüß])`).test(low)) { unit = nm; s = s.slice(syn.length).replace(/^[ .]+/, ""); break; }
  }
  s = s.replace(SIZE_WORDS, "");
  if (unit) s = s.replace(/^([\p{L}\p{N}_]+\s+)?(von|vom|aus)\s+/u, "");
  const name = s.split(/,|;| – | - |\boder\b/)[0].replace(/^[ .:]+|[ .:]+$/g, "");
  return {raw, quantity: qty, quantity_max: qmax, unit, name, rest: s, optional: OPTIONAL.test(raw)};
}
const SMALL = /mini|cornichon|saure gurke|essiggurke|gewürzgurke|cocktail/i, LEAFY = /kohl|salat|mangold|wirsing/i;
const POULTRY_PART = /keule|haxe|schenkel|flügel|brust|filet|steak|kotelett|schnitzel|medaillon/i;
const CONTAINERS = ["Glas", "Becher", "Dose", "Packung", "Tasse", "Flasche", "Tube", "Beutel"];
function grams0(p, piece, dens, pack) {
  let q = p.quantity;
  if (p.quantity_max && q != null) q = (q + p.quantity_max) / 2;
  const u = p.unit;
  if (u == null) return q == null ? null : piece ? q * piece : null;
  if (q == null) q = 1;
  if (u in ML_PER_UNIT) return q * ML_PER_UNIT[u] * (dens || 1);
  if (u === "Packung") return q * (pack || 250);
  if (["Stück", "Kopf", "Stange", "Würfel", "Tube", "Flasche"].includes(u)) {
    if (piece) return q * piece;
    const d = {"Würfel": 42, Tube: 100, Flasche: 700}[u]; return d ? q * d : null;
  }
  const g = UNITS[u][1]; return g ? q * g : null;
}
function grams(p, piece, dens, pack) {
  const g = grams0(p, piece, dens, pack); if (g == null) return null;
  const q = p.quantity || 1, u = p.unit, raw = p.raw || "";
  if ((CONTAINERS.includes(u) && q >= 20) || (u === "l" && q >= 50) || (u === "kg" && q >= 50)) return u === "l" ? q * (dens || 1) : q;
  if (u === "Blatt" && LEAFY.test(raw)) return g * 20;
  if (piece && (u == null || u === "Stück")) {
    if (SMALL.test(raw) && piece > 100) return g * .2;
    if (piece > 800 && POULTRY_PART.test(raw)) return g * 220 / piece;
    if (/klein/i.test(raw)) return g * .6;
  }
  return g;
}

/* ---------- Zutaten erkennen (Port von build_db.match_ingredient) ---------- */
let Z = null;   // {f, i, a} aus zutaten.json
function setZutaten(z) {
  Z = z;
  if (z && z.i && z.f) z.rows = z.i.map(r => Object.fromEntries(z.f.map((k, n) => [k, r[n]])));
}
const norm = s => String(s || "").toLowerCase().replace(/è|é/g, "e").replace(/î/g, "i").replace(/â/g, "a").replace(/ç/g, "c")
  .replace(/[^a-zäöüß0-9 &\-]/g, " ").replace(/\s+/g, " ").trim();
function matchIng(name) {
  if (!Z) return null;
  const A = Z.a, s = norm(name);
  if (!s) return null;
  if (s in A) return Z.rows[A[s]];
  const w = s.split(" ");
  for (let n = w.length; n > 0; n--) for (let i = w.length - n; i >= 0; i--) { const c = w.slice(i, i + n).join(" "); if (c in A) return Z.rows[A[c]]; }
  for (const x of w.slice().reverse()) {
    for (let k = 1; k < x.length - 3; k++) { const t = x.slice(k); if (t.length >= 4 && t in A) return Z.rows[A[t]]; }
    if (x.endsWith("n") && x.slice(0, -1) in A) return Z.rows[A[x.slice(0, -1)]];
    if (x.endsWith("en") && x.slice(0, -2) in A) return Z.rows[A[x.slice(0, -2)]];
  }
  return null;
}
const TOOLS = /^(große?|kleine?|passende?r?)?\s*(schüssel|rührschüssel|salatschüssel|pfanne|topf|backblech|backpapier|mixer|teller|zahnstocher|grill|servierplatte|papierförmchen|frischhaltefolie|alufolie|auflaufform|springform|backform|küchengarn|schaschlikspieße?|holzspieße?|gefrierbeutel)(?![\p{L}])/iu;
const GARNISH = /garnier|dekor|verzier|zum servieren|zum bestreuen|nach belieben|optional|evtl|wer mag|beilage|dazu passt|nach wunsch|nach geschmack|for serving|to serve|garnish/i;
function role(p, ing, group) {
  if (p.optional || GARNISH.test(p.raw) || (group && GARNISH.test(group))) return "o";
  if (ing && (ing.is_pantry_staple || ing.category === "gewuerz")) return "v";
  if (ing && ing.category === "kraeuter" && (p.quantity == null || ["Prise", "TL", "Zweig", "Blatt"].includes(p.unit))) return "o";
  return "k";
}

/* ---------- Nährwerte (Port von pipeline/nutrition.py) ---------- */
const FIELDS = ["kcal", "protein_g", "fat_g", "sat_fat_g", "carbs_g", "sugar_g", "fiber_g", "salt_g"];
const ABSORB = {wasser: 0, pflanzenoel: .5};
function nutrition(lines, servings) {
  const tot = Object.fromEntries(FIELDS.map(k => [k, 0]));
  let known = 0, all = 0, cost = 0, unknown = 0;
  for (const {ing, g, optional} of lines) {
    if (optional) continue;
    if (g == null) { if (!ing || !ing.is_pantry_staple) unknown++; continue; }
    all += g;
    if (!ing || ing.kcal == null) continue;
    const f = ing.slug in ABSORB ? ABSORB[ing.slug] : 1;
    known += g;
    for (const k of FIELDS) tot[k] += (ing[k] || 0) * g * f / 100;
    if (ing.price_eur_per_kg) cost += ing.price_eur_per_kg * g / 1000;
  }
  if (!known || !servings) return null;
  const per = {}; for (const k of FIELDS) per[k] = Math.round(tot[k] / servings * 10) / 10;
  const e = per.protein_g * 4 + per.carbs_g * 4 + per.fat_g * 9 || 1;
  return Object.assign(per, {grams_per_serving: Math.round(all / servings), protein_energy_pct: per.protein_g * 400 / e,
    carb_energy_pct: per.carbs_g * 400 / e, fat_energy_pct: per.fat_g * 900 / e, cost_eur_per_serving: Math.round(cost / servings * 100) / 100,
    coverage: Math.round((all ? known / all : 0) * Math.pow(.8, unknown) * 100) / 100});
}

/* ---------- Tags (Port von tagging.py + qualitaet.py) ---------- */
const SPICY = new Set(["chili", "chilipulver", "currypaste"]);
function computedTags(nut, mins, nSteps, ings, gang, title, allMatched) {
  const t = new Set(), core = ings.filter(i => !i.is_pantry_staple), slugs = new Set(ings.map(i => i.slug));
  if (mins) t.add("aufwand:" + (mins <= 30 ? "schnell" : mins <= 60 ? "mittel" : "aufwendig"));
  if (core.length <= 8 && nSteps <= 6) t.add("aufwand:einfach");
  if (core.length <= 6) t.add("aufwand:wenige_zutaten");
  const sweet = ["dessert", "gebaeck"].includes(gang) || (nut && nut.sugar_g * 4 > .15 * Math.max(nut.kcal, 1) && gang !== "hauptgericht");
  t.add("geschmack:" + (sweet ? "suess" : "herzhaft"));
  if ([...slugs].some(s => SPICY.has(s)) || /scharf|chili|curry/i.test(title)) t.add("geschmack:scharf");
  if (ings.length && allMatched) {
    const flags = ings.map(i => new Set(String(i.diet_flags || "").split(","))), allerg = ings.map(i => i.allergens || "").join(",").split(",");
    if (flags.every(f => f.has("vegan"))) t.add("ernaehrungsform:vegan");
    if (flags.every(f => f.has("vegetarisch"))) t.add("ernaehrungsform:vegetarisch");
    if (!allerg.includes("gluten")) t.add("ernaehrungsform:glutenfrei");
    if (!allerg.includes("milch")) t.add("ernaehrungsform:laktosefrei");
  }
  if (nut && nut.coverage >= .6) {
    if (nut.protein_g >= 25 || nut.protein_energy_pct >= 25) t.add("naehrwert:proteinreich");
    const main = !["dessert", "gebaeck", "getraenk", "sauce", "beilage"].includes(gang);
    if (main && nut.kcal <= 450) t.add("naehrwert:kalorienarm");
    if (nut.kcal >= 750) t.add("naehrwert:kalorienreich");
    if (nut.carb_energy_pct >= 55) t.add("naehrwert:kohlenhydratreich");
    if (nut.carbs_g <= 20) t.add("naehrwert:low_carb");
    if (nut.fiber_g >= 8) t.add("naehrwert:ballaststoffreich");
    if (nut.fat_energy_pct <= 30) t.add("naehrwert:fettarm");
    if (nut.protein_energy_pct >= 15 && nut.protein_energy_pct <= 30 && nut.fat_energy_pct >= 20 && nut.fat_energy_pct <= 35
        && nut.carb_energy_pct >= 40 && nut.carb_energy_pct <= 60 && nut.fiber_g >= 5) t.add("naehrwert:ausgewogen");
    const c = nut.cost_eur_per_serving;
    if (c) t.add("kosten:" + (c <= 2.5 ? "guenstig" : c <= 5 ? "mittel" : "gehoben"));
  }
  return t;
}
const FISH = /lachs|forelle|kabeljau|seelachs|thunfisch|garnele|shrimp|scampi|zander|dorsch|hering|makrele|sardine|scholle|pangasius|tilapia|calamari|tintenfisch|muschel|fischfilet|saibling|karpfen|heilbutt|rotbarsch|seeteufel|fisch\b|matjes|krabben|dorade|wolfsbarsch|branzino|salmon|tuna|shrimp|prawn|cod\b/i;
const MEAT = /\b(hack|faschiert)|fleisch|\brind|schwein|kalb|lamm|speck|schinken|wurst|würst|salami|chorizo|sucuk|bacon|steak|kotelett|schnitzel|\bbraten|beiried|tafelspitz|\bleber|gulasch|lende|lungenbraten|ripperl|spare ?ribs|\bbeef|\bpork|\bham\b|sausage/i;
const POULTRY = /hähnchen|huhn|hühner|hendl|pute|truthahn|ente\b|enten|gans|gänse|geflügel|chicken|turkey/i;
const NOT_MEAT = /vegan|veggie|vegetar|soja|seitan|tofu|tempeh|pflanz|erbsenprotein|beyond|like meat|ersatz|jackfruit|fleischtomate|fleischbrühe|rindsuppe|hühnerbrühe|hühnersuppe|brühe|fond|suppe|blumenkohl|sellerie|kohlrabi|aubergine|pilz|champignon|kürbis|gemüse|rote bete|rote rübe/i;
/* Gang aus dem Titel (vereinfachte Fassung von qualitaet.title_cat/fix_gang); in der Vorschau änderbar */
const GANG_RULES = [
  [/suppe|soup|brühe|bouillon|consommé|ramen|pho\b|laksa|eintopf/i, "suppe"],
  [/smoothie|shake|\blassi|cocktail|spritz|limo|eistee|\btee\b|kaffee|latte|punsch|bowle|saft\b|drink/i, "getraenk"],
  [/sauce|soße|sosse|dressing|pesto|dip\b|hummus|aioli|chutney|marmelade|konfitüre|aufstrich/i, "sauce"],
  [/kuchen|torte|tarte\b|muffin|brownie|cookie|keks|plätzchen|brot\b|bread|loaf|brötchen|semmel|zopf|striezel|gugelhupf|strudel|schnecke|cake|scone|waffel|pie\b/i, "gebaeck"],
  [/dessert|pudding|mousse|tiramisu|eis\b|crème|creme brulee|panna cotta|kompott|milchreis|grießbrei|parfait/i, "dessert"],
  [/porridge|overnight|oats|müsli|muesli|granola|frühstück|pancake|chia/i, "fruehstueck"],
  [/salat\b|salad\b/i, "hauptgericht"],
  [/riegel|energy ?ball|bliss ball|snack|cracker|chips\b/i, "snack"]];
function guessGang(title) {
  const t = String(title || "").toLowerCase(), head = t.split(/\s(mit|in|im|auf|vom|von|aus|an|und|&|nach|für|zum|zur)\s|[,(:–]| - /)[0];
  let best = null;
  for (const [re, g] of GANG_RULES) { const m = head.match(new RegExp(re.source, "gi")); if (m) { const end = head.lastIndexOf(m[m.length - 1]) + m[m.length - 1].length; if (!best || end >= best[0]) best = [end, g]; } }
  return best ? best[1] : "hauptgericht";
}

/* ---------- Sport-Hinweise (Port von pipeline/sport.py) ---------- */
const clip = x => Math.max(0, Math.min(1, x));
const rating = s => s >= .75 ? "sehr gut" : s >= .55 ? "gut" : s >= .35 ? "bedingt" : "ungeeignet";
const f0 = x => Math.round(x);
function sportHints(n, gang, ings) {
  if (["getraenk", "sauce", "grundrezept"].includes(gang)) return [];
  const kh = n.carbs_g, p = n.protein_g, f = n.fat_g, fib = n.fiber_g, kcal = n.kcal;
  const spicy = ings.some(i => SPICY.has(i.slug)), out = [];
  for (const sport of ["radfahren", "laufen", "schwimmen", "krafttraining"]) {
    const [fl, bl] = {laufen: [12, 6], schwimmen: [15, 8], radfahren: [18, 8], krafttraining: [20, 10]}[sport];
    const prot = sport === "krafttraining" ? clip(p / 20) : clip(1 - Math.max(p - 35, 0) / 35);
    let s = Math.pow(clip(kh / 60), .8) * (.5 + .25 * clip(1 - Math.max(f - fl, 0) / fl) + .15 * clip(1 - Math.max(fib - bl, 0) / bl) + .1 * prot);
    if (spicy && sport === "laufen") s -= .15;
    if (kcal > 900) s -= .15;
    s = Math.round(clip(s) * 100) / 100;
    let why = [kh >= 50 ? `${f0(kh)} g Kohlenhydrate liefern Energie` : `nur ${f0(kh)} g Kohlenhydrate`];
    if (f > fl) why.push(`${f0(f)} g Fett belasten den Magen`);
    if (fib > bl) why.push(`${f0(fib)} g Ballaststoffe liegen schwer`);
    if (spicy && sport === "laufen") why.push("scharf gewürzt");
    out.push([sport, "vorher", s, rating(s), why.join("; ") + " (2–3 h vorher essen)."]);
    if (sport === "krafttraining") {
      s = Math.pow(clip(p / 30), 1.2) * (.6 + .3 * clip(kh / 50) + .1 * clip(1 - Math.max(f - 30, 0) / 30));
      why = [p >= 20 ? `${f0(p)} g Protein für den Muskelaufbau` : `nur ${f0(p)} g Protein`];
      if (kh >= 40) why.push(`${f0(kh)} g Kohlenhydrate füllen Glykogen auf`);
    } else {
      const ratio = p ? kh / p : 99;
      s = (.45 * clip(kh / 75) + .35 * clip(p / 25)) / .8 * (ratio >= 2 && ratio <= 5 ? 1 : .8);
      why = [`${f0(kh)} g Kohlenhydrate zum Auffüllen`, `${f0(p)} g Protein zur Regeneration`];
    }
    s = Math.round(clip(s) * 100) / 100;
    out.push([sport, "nachher", s, rating(s), why.join("; ") + "."]);
  }
  return out;
}

/* ---------- Eingefügten Text zerlegen ---------- */
const H_ING = /^(zutaten|ingredients|einkaufsliste|du brauchst|you need)\b/i;
const H_STEP = /^(zubereitung|anleitung|schritte|arbeitsschritte|so geht'?s|so wird'?s gemacht|instructions|directions|method|steps|preparation)\b/i;
const H_NUT = /^(nährwerte|naehrwerte|nährwertangaben|nutrition|nutrition facts)\b/i;
const H_NOTE = /^(notizen|notiz|tipps?|hinweise?|notes|tips)\b/i;
const NOISE = /^(geteilt (mit|über|von)|shared (with|via|from)|erstellt mit|created with|mr\.? ?cook|via mr\.? ?cook|download|lade .* herunter|get the app)/i;
const SERV = /(\d+(?:[.,]\d+)?)\s*(?:-\s*\d+\s*)?(portionen|portion|personen|person|servings?|serves|stück|stk)\b|(?:portionen|personen|servings?|serves|ergibt|menge|yield)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i;
const TIME_LINE = /(gesamt|total|zubereitungszeit|zeit|dauer|kochzeit|backzeit|arbeitszeit|vorbereitung|prep|cook|time)/i;
const QTY_ONLY = new RegExp(`^(ca\\.?\\s*)?${NUM}(\\s*(-|–|bis)\\s*${NUM})?\\s*(${SYN.map(x => reEsc(x[0])).join("|")})?\\.?$`, "i");
const isHeader = (l, re) => { const s = l.replace(/^[#*_\s]+|[*_:\s]+$/g, ""); return re.test(s) && s.length <= 40; };
function minutesIn(s) {
  let m = 0, hit = false;
  const h = s.match(/(\d+(?:[.,]\d+)?)\s*(std\.?|stunden?|h\b|hours?|hrs?)/i); if (h) { m += parseFloat(h[1].replace(",", ".")) * 60; hit = true; }
  const mi = s.match(/(\d+)\s*(min\.?|minuten|minutes|mins?)\b/i); if (mi) { m += +mi[1]; hit = true; }
  return hit ? Math.round(m) : null;
}
function parseNutrition(lines) {
  const out = {}, get = (re) => { for (const l of lines) { const m = l.match(re); if (m) return Math.round(parseFloat(m[1].replace(",", "."))); } return null; };
  out.kcal = get(/(?:kcal|kalorien|calories|energie)\D{0,12}(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s*kcal/i);
  if (out.kcal == null) { for (const l of lines) { const m = l.match(/(\d+(?:[.,]\d+)?)\s*kcal/i); if (m) { out.kcal = Math.round(parseFloat(m[1])); break; } } }
  out.protein = get(/(?:protein|eiweiß|eiweiss)\D{0,12}(\d+(?:[.,]\d+)?)/i);
  out.kh = get(/(?:kohlenhydrate|carbs|carbohydrates|kh)\D{0,12}(\d+(?:[.,]\d+)?)/i);
  out.fett = get(/(?:fett|fat)\D{0,12}(\d+(?:[.,]\d+)?)/i);
  return out.kcal ? out : null;
}
function parseText(text) {
  const out = {title: "", url: null, servings: null, minutes: null, desc: [], ing: [], steps: [], nut: null, notes: []};
  const urls = String(text || "").match(/https?:\/\/[^\s<>"']+/g) || [];
  out.url = urls.map(u => u.replace(/[).,;]+$/, ""))[0] || null;
  const lines = String(text || "").replace(/\r/g, "").replace(/https?:\/\/[^\s<>"']+/g, "").split("\n")
    .map(l => l.replace(/ /g, " ").replace(/\s+/g, " ").trim());
  let sec = "kopf", group = "", nutLines = [], times = [];
  const strip = l => l.replace(/^([•·▪◦▢☐□✓✔︎\-–—*+]|\d+[.)]\s|\(\d+\)|schritt \d+:?|step \d+:?)\s*/i, "").trim();
  for (const l0 of lines) {
    const l = l0.replace(/^#+\s*/, "");
    if (!l) continue;
    if (NOISE.test(l)) continue;
    if (isHeader(l, H_ING)) { sec = "ing"; group = ""; const sv = l.match(SERV); if (sv) out.servings = out.servings || parseFloat((sv[1] || sv[3]).replace(",", ".")); continue; }
    if (isHeader(l, H_STEP)) { sec = "st"; continue; }
    if (isHeader(l, H_NUT)) { sec = "nut"; continue; }
    if (isHeader(l, H_NOTE)) { sec = "note"; continue; }
    if (sec === "kopf") {
      if (!out.title) { out.title = l.replace(/^[*_]+|[*_]+$/g, "").trim(); continue; }
      const sv = l.match(SERV);
      if (sv && l.length <= 60) { out.servings = parseFloat((sv[1] || sv[3]).replace(",", ".")); continue; }
      const mn = minutesIn(l);
      if (mn != null && l.length <= 70 && TIME_LINE.test(l)) { times.push([l, mn]); continue; }
      if (mn != null && l.length <= 20) { times.push([l, mn]); continue; }
      if (/kcal|kalorien|calories/i.test(l) && l.length <= 80) { nutLines.push(l); continue; }
      out.desc.push(l);
    } else if (sec === "ing") {
      const s = strip(l);
      if (!s) continue;
      // Gruppen-Überschrift: "Für die Sauce:", "Teig", "Topping:" (ohne Mengenangabe)
      if (/:$/.test(s) && !/\d/.test(s) && s.length <= 40 || /^(für (den|die|das)|for the)\b/i.test(s) && !/\d/.test(s) && s.length <= 40) { group = s.replace(/:$/, ""); continue; }
      const sv = s.match(SERV); if (sv && /^(portionen|personen|servings|serves|für \d+)/i.test(s)) { out.servings = out.servings || parseFloat((sv[1] || sv[3]).replace(",", ".")); continue; }
      // Screenshot-Text (Live Text): Menge und Zutat stehen oft in getrennten Zeilen ("200 g" / "Linsen")
      const last = out.ing[out.ing.length - 1];
      if (last && QTY_ONLY.test(last[1]) && !QTY_ONLY.test(s)) { last[1] = last[1] + " " + s; continue; }
      out.ing.push([group, s]);
    } else if (sec === "st") {
      const s = strip(l);
      if (!s || /^((schritt|step) )?\d+[.)]?$/i.test(s)) continue;
      out.steps.push(s);
    } else if (sec === "nut") nutLines.push(l);
    else out.notes.push(l);
  }
  // Keine Überschriften gefunden: Zeilen mit Mengenangabe = Zutaten, längere Sätze = Schritte
  if (!out.ing.length && !out.steps.length && out.desc.length) {
    const rest = [];
    for (const l of out.desc) {
      const s = strip(l), p = parseLine(s);
      if ((p.quantity != null || p.unit) && s.length <= 80) out.ing.push(["", s]);
      else if (s.length > 25 && /[.!]$/.test(s) || out.ing.length) out.steps.push(s);
      else rest.push(l);
    }
    out.desc = rest;
  }
  if (times.length) {
    const tot = times.find(([l]) => /gesamt|total|insgesamt/i.test(l));
    out.minutes = tot ? tot[1] : times.reduce((a, [, m]) => a + m, 0);
  }
  out.nut = parseNutrition(nutLines);
  return out;
}

/* ---------- Rezept im Katalog-Format bauen ---------- */
const TARGET = {gebaeck: 90, dessert: 150, getraenk: 250, sauce: 60, suppe: 400, beilage: 200, vorspeise: 200};
function hash(s) { let h = 5381; for (const c of String(s)) h = (h * 33 + c.charCodeAt(0)) >>> 0; return h.toString(36); }
const slug = s => String(s || "").toLowerCase().replace(/ß/g, "ss").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue")
  .normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
/* src: {key, name, tag, prefix, lic}; opts: {title, gang, servings} überschreiben das Erkannte */
function build(parsed, src, opts) {
  opts = opts || {};
  const title = String(opts.title || parsed.title || "").trim().slice(0, 120);
  const gang = opts.gang || guessGang(title);
  const lines = [], ing = [];
  let matched = 0, counted = 0;
  for (const [group, raw] of parsed.ing.slice(0, 80)) {
    const p = parseLine(raw);
    if (TOOLS.test(p.name) && !["g", "kg", "ml", "l"].includes(p.unit)) continue;
    const z = matchIng(p.name) || matchIng(p.rest);
    let g = z ? grams(p, z.piece_grams, z.density_g_ml) : null;
    if (z && g == null && z.is_pantry_staple) g = 1;
    const r = role(p, z, group);
    counted++; if (z) matched++;
    lines.push({ing: z, g, optional: p.optional || r === "o"});
    ing.push([raw.slice(0, 200), r, group.slice(0, 60), z ? z.name_de : null, g ? Math.round(g) : null, z ? z.category : null]);
  }
  const allMatched = counted > 0 && matched === counted;
  let sv = opts.servings || parsed.servings || null, svt = sv ? `${String(sv).replace(".", ",")} Portionen` : "";
  if (!sv) {
    const mass = lines.reduce((a, l) => a + (l.g && !l.optional ? l.g : 0), 0);
    sv = mass ? Math.max(1, Math.round(mass / (TARGET[gang] || 400))) : null;
    if (sv) svt = `ca. ${sv} (geschätzt)`;
  }
  const nut = nutrition(lines, sv);
  const ings = lines.filter(l => l.ing).map(l => l.ing);
  const tags = computedTags(nut, parsed.minutes, parsed.steps.length, ings, gang, title, allMatched);
  tags.add("gang:" + gang);
  // Titel sagt vegan, keine tierische Zutat erkannt
  if (/vegan/i.test(title) && !ings.some(i => !String(i.diet_flags || "").includes("vegan")))
    ["ernaehrungsform:vegan", "ernaehrungsform:vegetarisch", "ernaehrungsform:laktosefrei"].forEach(t => tags.add(t));
  if (!tags.has("ernaehrungsform:vegan") && !tags.has("ernaehrungsform:vegetarisch")) {
    const core = ing.filter(i => i[1] === "k");
    if (core.some(i => i[5] === "fisch" || FISH.test(i[0]))) tags.add("gerichtart:fisch");
    if (core.some(i => POULTRY.test(i[0]) && !NOT_MEAT.test(i[0]))) tags.add("gerichtart:gefluegel");
    if (core.some(i => (i[5] === "fleisch" || MEAT.test(i[0])) && !NOT_MEAT.test(i[0]) && !POULTRY.test(i[0]))) tags.add("gerichtart:fleisch");
  }
  tags.add("quelle:" + src.key); tags.add("quelle:import");
  let n = null, nsrc = null;
  if (nut && nut.coverage >= .5) n = [Math.round(nut.kcal), Math.round(nut.protein_g), Math.round(nut.carbs_g), Math.round(nut.fat_g), Math.round(nut.fiber_g), nut.coverage, nut.cost_eur_per_serving || null];
  else if (parsed.nut) { n = [parsed.nut.kcal, parsed.nut.protein || 0, parsed.nut.kh || 0, parsed.nut.fett || 0, 0, null, null]; nsrc = src.name; }
  const sp = n && !nsrc && nut.coverage >= .7 ? sportHints(nut, gang, ings) : [];
  const url = parsed.url && /^https:\/\//.test(parsed.url) ? parsed.url : null;
  const id = src.prefix + (url ? hash(url) : slug(title) || hash(title));
  return {id, imp: 1, t: title, src: src.key, url, by: src.name, lic: src.lic,
    attr: `Aus deiner ${src.name}-Sammlung${url ? ": " + url : ""} · von dir importiert, in der App ausgewertet`,
    d: [...parsed.desc].join(" ").slice(0, 400), sv, svt, tm: parsed.minutes || null, df: null, n, nsrc,
    tags: [...tags].sort(), ing, st: parsed.steps.slice(0, 60).map(s => s.slice(0, 800)), sp,
    wk: !["getraenk", "sauce", "grundrezept"].includes(gang), im: null, imgc: null, created: new Date().toISOString(),
    _match: [matched, counted]};
}

/* Bild-Beschreibung für ChatGPT (gleicher Stil wie pipeline/ki_liste.py) */
const SKIP_ING = new Set(["salz", "pfeffer", "wasser", "öl", "olivenöl", "rapsöl", "sonnenblumenöl", "zucker", "mehl", "backpulver", "eis", "eiswürfel", "butter", "margarine", "pflanzenöl", "speiseöl", "neutrales öl", "gemüsebrühe", "brühe"]);
const STYLE = "Photorealistic food photograph of the finished, ready-to-eat dish, seen from a 45° angle, served on a plain light ceramic plate or bowl on a light wooden table, soft natural daylight, appetizing, shallow depth of field. No text, no labels, no logos, no people, no hands, no packaging. Square format 1:1.";
function imagePrompt(r) {
  const t = new Set(r.tags), core = [];
  for (const i of r.ing) { const nm = String(i[3] || "").trim(); if (i[1] === "k" && nm && !SKIP_ING.has(nm.toLowerCase()) && !core.includes(nm)) core.push(nm); }
  let p = `Dish: "${r.t}" (German/Austrian recipe title).`;
  if (core.length) p += " Main ingredients: " + core.slice(0, 5).join(", ") + ".";
  if (t.has("gang:getraenk")) p += " It is a drink: show it in a suitable glass.";
  else if (t.has("gang:suppe")) p += " Serve it in a bowl.";
  else if (t.has("gang:gebaeck")) p += " Show the baked good (a piece or slice in front, the rest behind).";
  if (t.has("ernaehrungsform:vegan")) p += " Fully vegan: no meat, fish, dairy or egg visible.";
  else if (t.has("ernaehrungsform:vegetarisch")) p += " Vegetarian: no meat or fish.";
  return p + " " + STYLE;
}

const RI = {parseLine, grams, matchIng, setZutaten, nutrition, computedTags, guessGang, sportHints, parseText, build, imagePrompt, norm};
if (typeof module !== "undefined" && module.exports) { module.exports = RI; return; }
root.RI = RI;

/* ---------- Oberfläche (nur im Browser) ---------- */
const doc = root.document;
const SOURCES = {kptncook: {key: "kptncook", name: "KptnCook", prefix: "kc-", lic: "Aus deiner KptnCook-Sammlung – nur private Nutzung"}};
fetch("zutaten.json").then(x => x.ok ? x.json() : null).then(z => z && setZutaten(z)).catch(() => {});
const G = n => doc.getElementById(n);
const GANGS = [["hauptgericht", "Hauptgericht"], ["suppe", "Suppe"], ["vorspeise", "Vorspeise"], ["beilage", "Beilage"], ["fruehstueck", "Frühstück"],
  ["snack", "Snack / Zwischendurch"], ["dessert", "Dessert"], ["gebaeck", "Gebäck & Kuchen"], ["sauce", "Sauce, Dip & Aufstrich"], ["getraenk", "Getränk"]];
let draft = null, parsedCur = null;

function openTextImport(key, prefill) {
  const src = SOURCES[key], p = prefill || {};
  G("dlgbody").innerHTML = `<div class="imp">
    <div class="dlg-head"><h2 id="tiH">Rezept aus ${esc(src.name)} hinzufügen</h2><div class="row-btns" style="flex:none"><button class="btn" type="button" id="tiClose">Schließen</button></div></div>
    <div class="hint note"><b>So geht's:</b> In ${esc(src.name)} das Rezept öffnen und Screenshots von Zutaten und Zubereitung machen. In „Fotos“ den Screenshot öffnen, auf den Text tippen und halten, „Alles auswählen“ und „Kopieren“. Hier einfügen (Titel als erste Zeile, vor die Zutaten „Zutaten“, vor die Schritte „Zubereitung“) und „Rezept auslesen“ tippen. Lässt sich der Text in ${esc(src.name)} direkt kopieren, geht das natürlich auch. Kein Login nötig, alles bleibt auf deinem iPhone.</div>
    <label for="tiTxt">Rezepttext</label>
    <textarea id="tiTxt" placeholder="Titel, Portionen, Zutaten, Zubereitung …">${esc(p.text || "")}</textarea>
    <div class="acts"><button class="btn primary" type="button" id="tiGo">Rezept auslesen</button></div>
    <div id="tiOut" aria-live="polite"></div></div>`;
  G("tiClose").onclick = () => G("dlg").close();
  G("tiGo").onclick = () => run(key);
  if (!G("dlg").open) G("dlg").showModal();
  G("tiTxt").focus();
}
function run(key) {
  const out = G("tiOut"), text = G("tiTxt").value.trim();
  if (text.length < 20) { out.innerHTML = `<p class="err">Bitte den Rezepttext einfügen.</p>`; G("tiTxt").focus(); return; }
  if (!Z) { out.innerHTML = `<p class="err">Die Zutatenliste lädt noch. Bitte gleich nochmal tippen.</p>`; return; }
  const parsed = parseText(text);
  if (!parsed.ing.length) {
    out.innerHTML = `<p class="warn">Ich habe keine Zutaten gefunden. ${/^\s*https?:\/\/\S+\s*$/.test(text) ? "Mit dem Link allein geht es nicht, die App liest keine fremden Seiten aus. Bitte den ganzen Rezepttext kopieren." : "Steht über der Liste „Zutaten“? Sonst bitte ergänzen und nochmal auslesen."}</p>`;
    return;
  }
  parsedCur = parsed; draft = build(parsed, SOURCES[key]); preview(key);
}
function preview(key) {
  const d = draft, out = G("tiOut"), sim = (typeof similar === "function" ? similar(d.t) : []).filter(r => r.id !== d.id);
  const own = typeof IMP !== "undefined" && IMP[d.id];
  const gang = (d.tags.find(t => t.startsWith("gang:")) || "gang:hauptgericht").slice(5);
  const g = rl => d.ing.filter(i => i[1] === rl).map(i => `<li>${esc(i[0])}${i[3] ? "" : ` <span class="note">(nicht erkannt)</span>`}</li>`).join("");
  const [m, c] = d._match;
  out.innerHTML = `<div class="box" style="margin-top:14px"><h3>Vorschau</h3>
    ${own ? `<p class="warn">Schon importiert. Speichern ersetzt den alten Import.</p>` : ""}
    <label for="tiT">Titel</label><input type="text" id="tiT" value="${esc(d.t)}" maxlength="120">
    ${sim.length ? `<p class="warn">Ähnlich im Katalog: ${sim.map(r => `<button type="button" class="linkbtn" data-open="${esc(r.id)}">${esc(r.t)}</button>`).join(", ")}</p>` : ""}
    <div class="ti-row"><div><label for="tiG">Gang</label><select id="tiG">${GANGS.map(([k, l]) => `<option value="${k}"${k === gang ? " selected" : ""}>${l}</option>`).join("")}</select></div>
      <div><label for="tiS">Portionen</label><input type="number" id="tiS" inputmode="numeric" min="1" max="50" value="${esc(d.sv || "")}"></div></div>
    ${d.d ? `<p>${esc(d.d)}</p>` : ""}
    <p class="note">${[d.svt, d.tm ? d.tm + " Min." : "", d.n ? `ca. ${d.n[0]} kcal und ${d.n[1]} g Protein je Portion` : "keine Nährwerte (zu wenige Zutaten erkannt)",
      `${m} von ${c} Zutaten erkannt`].filter(Boolean).map(esc).join(" · ")}</p>
    <div>${d.tags.filter(t => !t.startsWith("quelle:")).map(t => `<span class="pill">${esc(L[t] || t)}</span>`).join(" ")}</div>
    ${g("k") ? `<div class="role">Einkaufen</div><ul>${g("k")}</ul>` : ""}${g("o") ? `<div class="role">Optional</div><ul>${g("o")}</ul>` : ""}${g("v") ? `<div class="role">Aus dem Vorrat</div><ul>${g("v")}</ul>` : ""}
    ${d.st.length ? `<div class="role">Zubereitung</div><ol>${d.st.map(x => `<li>${esc(x)}</li>`).join("")}</ol>` : `<p class="warn">Keine Schritte gefunden. Steht über den Schritten „Zubereitung“?</p>`}
    <div class="acts"><button class="btn primary" type="button" id="tiSave">In den Katalog speichern</button></div>
    <p class="note" id="tiMsg" aria-live="polite"></p></div>`;
  out.onclick = e => { const b = e.target.closest("[data-open]"); if (b) { const r = R.find(x => x.id === b.dataset.open); if (r) openR(r); } };
  const redo = () => { draft = build(parsedCur, SOURCES[key], {title: G("tiT").value, gang: G("tiG").value, servings: +G("tiS").value || null}); preview(key); };
  G("tiG").onchange = redo; G("tiS").onchange = redo;
  G("tiSave").onclick = async () => {
    const t = G("tiT").value.trim(); if (!t) { G("tiMsg").textContent = "Bitte einen Titel eingeben."; G("tiT").focus(); return; }
    if (t !== draft.t) draft = build(parsedCur, SOURCES[key], {title: t, gang: G("tiG").value, servings: +G("tiS").value || null});
    const {_match, ...rest} = draft;
    // verschachtelte Listen als Text speichern (wie beim Instagram-Import)
    const d2 = {...rest, ing: rest.ing.map(i => JSON.stringify(i)), spj: JSON.stringify(rest.sp), sp: null};
    const dbx = await claude.use("db").catch(() => null);
    if (!dbx) { G("tiMsg").textContent = "Speichern geht hier gerade nicht."; return; }
    G("tiMsg").textContent = "Speichere …"; G("tiSave").disabled = true;
    try {
      if (IMP[d2.id] && IMP[d2.id].kib) d2.kib = IMP[d2.id].kib;   // eigenes Bild behalten
      await dbx.collection("importe").doc(d2.id).set(d2);
      IMP[d2.id] = d2; mergeImp();
      G("tiMsg").innerHTML = `Gespeichert. <button type="button" class="linkbtn" id="tiOpen">Rezept öffnen</button> · <button type="button" class="linkbtn" id="tiNext">Nächstes importieren</button>`;
      G("tiOpen").onclick = () => { const r = R.find(x => x.id === d2.id); if (r) openR(r); };
      G("tiNext").onclick = () => openTextImport(key);
    } catch (e) { G("tiMsg").textContent = "Speichern hat nicht geklappt. Bitte nochmal versuchen."; G("tiSave").disabled = false; }
  };
}

/* Eigenes Bild für importierte Rezepte: Beschreibung für ChatGPT kopieren, erzeugtes Bild hier auswählen */
function toJpeg(file) {
  return new Promise((res, rej) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      const W = 640, H = 480, s = Math.max(W / img.width, H / img.height), c = doc.createElement("canvas"); c.width = W; c.height = H;
      c.getContext("2d").drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
      URL.revokeObjectURL(u); res(c.toDataURL("image/jpeg", .72));
    };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error("bild")); };
    img.src = u;
  });
}
const openR1 = openR;
openR = function (r) {
  openR1(r);
  if (!r || !r.imp) return;
  const body = G("dlgbody"), box = doc.createElement("div"); box.className = "box";
  box.innerHTML = `<h3>Bild</h3>
    <p class="note" style="margin-top:0">${r.kib ? "Eigenes KI-Bild. Du kannst es ersetzen." : "Noch kein Bild. Beschreibung kopieren, in ChatGPT ein Bild erzeugen, speichern und hier auswählen."}</p>
    <div class="acts" style="display:flex;flex-wrap:wrap;gap:8px"><button class="btn" type="button" id="kiCopy">Bildbeschreibung kopieren</button>
    <label class="btn" for="kiFile" style="display:inline-flex;align-items:center">Bild auswählen</label><input type="file" id="kiFile" accept="image/*" class="sr-only"></div>
    <p class="note" id="kiMsg" aria-live="polite"></p>`;
  body.appendChild(box);
  G("kiCopy").onclick = async () => {
    try { await navigator.clipboard.writeText(imagePrompt(r)); G("kiMsg").textContent = "Kopiert. In ChatGPT einfügen."; }
    catch (e) { G("kiMsg").textContent = imagePrompt(r); }
  };
  G("kiFile").onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    G("kiMsg").textContent = "Speichere Bild …";
    try {
      const url = await toJpeg(f), dbx = await claude.use("db"), d = IMP[r.id]; if (!dbx || !d) throw 0;
      const d2 = {...d, kib: url}; await dbx.collection("importe").doc(r.id).set(d2); IMP[r.id] = d2; mergeImp();
      const nr = R.find(x => x.id === r.id); if (nr) openR(nr);
    } catch (err) { G("kiMsg").textContent = "Das Bild ließ sich nicht speichern. Bitte ein anderes wählen."; }
  };
};
const b = G("kcOpen"); if (b) b.onclick = () => openTextImport("kptncook");
root.openTextImport = openTextImport;
})(typeof window !== "undefined" ? window : globalThis);
