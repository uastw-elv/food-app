/* Mehr Filter & Sortierung im Filter-Blatt (Ideen aus einer Koch-App, eigene Umsetzung).
   Neu im Filter: Unverträglichkeiten, Kalorien und Protein je Portion, Zubereitungszeit, Küchengeräte, Saison.
   Neu beim Sortieren: Zufällig (täglich neu gemischt), Günstigste zuerst.
   Neu bei „Anzeigen“: Schon gekocht / Noch nie gekocht. Gekocht = im Kalender abgehakt (Ereignis „rezept-gekocht“)
   oder im Rezept mit „Gekocht“ markiert. Gespeichert in rk-gekocht {id: Datum}, wird mit dem anderen iPhone geteilt.
   Die abgeleiteten Merkmale werden aus Zutaten, Schritten, Zeit und Nährwerten berechnet (Schätzung, nicht geprüft)
   und als Tags mit eigenem Präfix an r.tags gehängt; im Rezeptfenster werden sie nicht als Pills gezeigt.
   Laden nach saison.js/anpassen.js, vor entdecken.js und layout.js. */
(function () {
"use strict";
const d = document, g = id => d.getElementById(id);
const FX = ["ohne:", "kcal:", "prot:", "zeit:", "geraet:"];
const isFx = t => FX.some(p => t.startsWith(p));

/* ---------- Merkmale ableiten ---------- */
const NUT = /\b(nuss|nüsse|haselnuss|walnuss|mandel|cashew|pistazie|pekan|macadamia|paranuss|pinienkern|nougat|marzipan|krokant|praline|nutella)|nuss|nüsse|mandel|cashew|pistazie/i;
const PEANUT = /erdnuss|peanut/i;
const PORK = /schwein|speck|schinken|bacon|salami|chorizo|pancetta|guanciale|prosciutto|mortadella|leberkäse|leberkas|wiener|frankfurter|würstel|bratwurst|kassler|ripperl|spare ?ribs|schmalz|grammeln|lardo|cabanossi|extrawurst|krakauer|mett\b|faschiertes gemischt|gemischtes hack|hackfleisch gemischt/i;
const NOT_PORK = /vegan|veggie|vegetar|tofu|soja|seitan|pflanzlich|hähnchen|hühner|puten|truthahn|rinder|lachs|fisch/i;
const SOY = /\bsoja|soy|tofu|tempeh|edamame|miso|tamari|shoyu|sojasauce|sojasoße|sojamilch|sojajoghurt|sojadrink/i;
const EGG = /\bei\b|\beier\b|eigelb|eiweiß|eiklar|dotter|\begg|mayonnaise|mayo\b/i;
const NOT_EGG = /eierschwammerl|eiernudel(?!n mit ei)|eiswürfel/i;
const GERAET = [
  ["ofen", "Ofen", /backofen|\bofen|\bbacken\b|überbacken|gratinier|im rohr|umluft|ober-? ?und unterhitze|°c|° c|grad\b/i],
  ["airfryer", "Heißluftfritteuse", /heißluftfritteuse|heissluftfritteuse|air ?fryer|airfryer/i],
  ["mixer", "Mixer & Pürierstab", /mixer|pürierstab|stabmixer|pürieren|püriert|blender|smoothie/i],
  ["kuechenmaschine", "Küchenmaschine", /küchenmaschine|thermomix|knethaken|food ?processor|zerkleinerer|multizerkleinerer/i],
  ["grill", "Grill", /\bgrill(?!pfanne)|grillen|barbecue|bbq/i],
  ["waffeleisen", "Waffeleisen", /waffeleisen/i],
  ["spiralschneider", "Spiralschneider", /spiralschneider|zoodles|zucchininudeln|gemüsenudeln/i],
  ["dampfgarer", "Dampfgarer", /dampfgarer|dämpfeinsatz|dampfeinsatz|bambuskorb/i],
  ["schnellkochtopf", "Schnellkochtopf", /schnellkochtopf|dampfdrucktopf|instant ?pot|slow ?cooker|schongarer/i]];
const LABELS = {
  "ohne:nuesse": "Nussfrei", "ohne:erdnuss": "Erdnussfrei", "ohne:schwein": "Ohne Schweinefleisch", "ohne:soja": "Sojafrei", "ohne:ei": "Ohne Ei",
  "kcal:400": "bis 400 kcal", "kcal:600": "bis 600 kcal", "kcal:800": "bis 800 kcal",
  "prot:20": "ab 20 g Protein", "prot:30": "ab 30 g Protein", "prot:40": "ab 40 g Protein",
  "zeit:15": "bis 15 Min.", "zeit:30": "bis 30 Min.", "zeit:45": "bis 45 Min."};
GERAET.forEach(([k, l]) => LABELS["geraet:" + k] = l);
const NEW_DIMS = [["ohne", "Unverträglichkeiten", "ernaehrungsform"], ["kcal", "Kalorien je Portion", "naehrwert"], ["prot", "Protein je Portion", "kcal"],
  ["zeit", "Zubereitungszeit", "prot"], ["saison", "Saison", "zeit"], ["geraet", "Küchengeräte", "kueche"]];

function derive(r) {
  const tags = (r.tags || []).filter(t => !isFx(t));
  // Zutaten, die man wirklich braucht (optionale Toppings zählen nicht: lassen sich weglassen)
  const need = (r.ing || []).filter(i => i[1] !== "o").map(i => String(i[0]) + " " + String(i[3] || "")).join(" | ");
  const allIng = (r.ing || []).map(i => String(i[0])).join(" | ");
  if (r.ing && r.ing.length) {
    if (!NUT.test(need.replace(/muskatnuss|kokosnuss|kokos|nussbutter von kokos/gi, ""))) tags.push("ohne:nuesse");
    if (!PEANUT.test(need)) tags.push("ohne:erdnuss");
    if (!need.split(" | ").some(x => PORK.test(x) && !NOT_PORK.test(x))) tags.push("ohne:schwein");
    if (!SOY.test(need)) tags.push("ohne:soja");
    if (!need.split(" | ").some(x => EGG.test(x) && !NOT_EGG.test(x))) tags.push("ohne:ei");
  }
  if (r.n) {
    const k = r.n[0], p = r.n[1];
    [400, 600, 800].forEach(x => k <= x && tags.push("kcal:" + x));
    [20, 30, 40].forEach(x => p >= x && tags.push("prot:" + x));
  }
  if (r.tm) [15, 30, 45].forEach(x => r.tm <= x && tags.push("zeit:" + x));
  const steps = (r.st || []).map(s => Array.isArray(s) ? s[0] : s).join(" ") + " " + allIng + " " + (r.t || "");
  GERAET.forEach(([k, , re]) => re.test(steps) && tags.push("geraet:" + k));
  r.tags = tags;
}
function deriveAll() { if (typeof R === "undefined") return; R.forEach(derive); Object.assign(L, LABELS); }

/* Neue Dimensionen in die Filter-Liste einreihen (DIMS ist ein Array im Hauptskript) */
for (const [k, lab, after] of NEW_DIMS) {
  if (DIMS.some(x => x[0] === k)) continue;
  const i = DIMS.findIndex(x => x[0] === after);
  DIMS.splice(i < 0 ? DIMS.length : i + 1, 0, [k, lab]);
}
const buildDims0 = buildDims;
buildDims = function () { deriveAll(); return buildDims0.apply(this, arguments); };
d.addEventListener("zutaten-angepasst", () => { deriveAll(); });

/* ---------- Sortieren: Zufällig, Günstigste zuerst ---------- */
const sortSel = g("sort");
if (sortSel && !sortSel.querySelector('option[value="rand"]')) {
  sortSel.insertAdjacentHTML("beforeend", `<option value="cost">Günstigste zuerst</option><option value="rand">Zufällig (täglich neu)</option>`);
}
const day = () => new Date().toISOString().slice(0, 10);
const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

/* ---------- Gekocht ---------- */
let cooked = {};
try { cooked = JSON.parse(localStorage.getItem("rk-gekocht") || "{}") || {} } catch (e) { cooked = {} }
const saveCooked = () => { try { localStorage.setItem("rk-gekocht", JSON.stringify(cooked)) } catch (e) {} };
window.addEventListener("storage", e => { if (e.key === "rk-gekocht") { try { cooked = JSON.parse(e.newValue || "{}") || {} } catch (x) {} } });
d.addEventListener("rk-shared-applied", () => { try { cooked = JSON.parse(localStorage.getItem("rk-gekocht") || "{}") || {} } catch (x) {} });
d.addEventListener("rezept-gekocht", e => { const x = e.detail || {}; if (x.id) { cooked[x.id] = x.date || day(); saveCooked(); } });
const viewSel = g("view");
if (viewSel && !viewSel.querySelector('option[value="gekocht"]')) {
  viewSel.insertAdjacentHTML("beforeend", `<option value="gekocht">Schon gekocht</option><option value="nie">Noch nie gekocht</option>`);
}

const filtered0 = filtered;
filtered = function () {
  const v = viewSel ? viewSel.value : "", s = sortSel ? sortSel.value : "";
  // „gekocht“-Ansichten: wie „Ohne aussortierte“, dann nach gekocht filtern
  let out;
  if (v === "gekocht" || v === "nie") { viewSel.value = "aktiv"; try { out = filtered0(); } finally { viewSel.value = v; }
    out = out.filter(r => v === "gekocht" ? cooked[r.id] : !cooked[r.id]);
    if (v === "gekocht" && !s) out.sort((a, b) => String(cooked[b.id]).localeCompare(String(cooked[a.id])));
  } else out = filtered0();
  if (s === "rand") { const k = day(); out = out.map(r => [hash(k + r.id), r]).sort((a, b) => a[0] - b[0]).map(x => x[1]); }
  if (s === "cost") out.sort((a, b) => ((a.n && a.n[6]) || 1e9) - ((b.n && b.n[6]) || 1e9));
  return out;
};

/* Rezeptfenster: abgeleitete Merkmale nicht als Pills zeigen; Knopf „Gekocht“ */
const openR0 = openR;
openR = function (r) {
  if (!r) return openR0.apply(this, arguments);
  const keep = r.tags; r.tags = keep.filter(t => !isFx(t));
  try { openR0.apply(this, arguments); } finally { r.tags = keep; }
  const body = g("dlgbody"); if (!body || body.querySelector("#ckT")) return;
  const box = d.createElement("p"); box.className = "note"; box.style.margin = "0";
  const b = d.createElement("button"); b.type = "button"; b.className = "btn"; b.id = "ckT";
  const upd = () => { b.textContent = cooked[r.id] ? `Gekocht ✓ (${cooked[r.id].split("-").reverse().join(".")})` : "Als gekocht markieren";
    b.setAttribute("aria-pressed", !!cooked[r.id]); };
  b.onclick = () => { if (cooked[r.id]) delete cooked[r.id]; else cooked[r.id] = day(); saveCooked(); upd(); };
  upd(); box.appendChild(b);
  const anchor = body.querySelector(".cols") || body.lastElementChild;
  anchor ? anchor.before(box) : body.appendChild(box);
};
})();
