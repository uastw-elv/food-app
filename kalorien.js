/* Kalorienzähler – persönliches Ess-Tagebuch, getrennt pro iPhone (Person).
   Speicher: localStorage kz-log (Tage), kz-fav (Vorlagen), kz-set (Ziel). Diese Schlüssel stehen bewusst NICHT
   in der SHARED-Liste von pwa-sync.js, damit jede Person nur ihre eigenen Einträge sieht.
   Eintragen auf fünf Wegen: Rezept aus der App, Speise auswärts (Richtwerte), Brotzeit aus Einzelteilen,
   nur die Kalorienzahl, Sport (erhöht das Tagesziel).
   Nutzt globale Helfer aus index.html: R, esc, openR, showTab. Liest wp-settings und wp-plan (nur lesen).
   Schnittstelle für andere Module: window.KZ.add(eintrag), window.KZ.addRecipe(id, portionen),
   Ereignis document "rezept-gekocht" {detail: {id, f, date, s}} bietet das Eintragen an. */
(() => {
"use strict";
const d = document, g = id => d.getElementById(id);
const H = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const fmt = n => Math.round(n).toLocaleString("de-AT");
const fmtQ = q => String(+q.toFixed(2)).replace(".", ",");

/* ---------- Richtwerte ---------- */
// Speisen auswärts: übliche Portion in Gasthaus, Kantine, Imbiss. [Name, kcal, Eiweiß, Kohlenhydrate, Fett, Suchwörter]
const SPEISEN = [
  // Kantine & Gasthaus
  ["Kantine: Hauptspeise mit Fleisch und Beilage", 750, 35, 75, 30, "menü mittagsmenü kantine"],
  ["Kantine: vegetarische Hauptspeise", 650, 20, 80, 24, "menü mittagsmenü kantine veggie"],
  ["Kantine: Suppe und Hauptspeise", 950, 42, 95, 40, "menü mittagsmenü kantine"],
  ["Wiener Schnitzel mit Pommes", 1100, 45, 85, 60, "schnitzel schwein pute"],
  ["Wiener Schnitzel mit Erdäpfelsalat", 950, 42, 60, 55, "schnitzel kartoffelsalat"],
  ["Schnitzel mit Reis", 900, 42, 85, 40, "schnitzel"],
  ["Cordon bleu mit Pommes", 1250, 55, 85, 72, "cordon"],
  ["Backhendl mit Erdäpfelsalat", 950, 50, 55, 55, "huhn hendl"],
  ["Schweinsbraten mit Knödel und Kraut", 1100, 50, 80, 60, "braten knödel"],
  ["Tafelspitz mit Rösti und Cremespinat", 750, 55, 40, 38, "rind"],
  ["Rindsgulasch mit Semmel oder Knödel", 800, 40, 60, 40, "gulasch"],
  ["Zwiebelrostbraten mit Bratkartoffeln", 1050, 55, 55, 65, "rostbraten rind"],
  ["Käsespätzle", 950, 35, 90, 48, "kasnocken spätzle"],
  ["Spinatknödel mit Butter und Parmesan", 750, 25, 70, 40, "knödel"],
  ["Kaiserschmarrn mit Röster", 850, 20, 110, 35, "süß schmarrn"],
  ["Grillhendl (halbes)", 650, 60, 0, 45, "huhn hähnchen"],
  ["Hühnerbrust mit Gemüse und Reis", 650, 45, 70, 18, "huhn hähnchen"],
  ["Gebratener Lachs mit Gemüse und Erdäpfeln", 700, 42, 40, 38, "fisch"],
  ["Fish and Chips", 1000, 40, 90, 52, "fisch"],
  ["Bratwurst mit Sauerkraut und Brot", 750, 25, 45, 50, "wurst"],
  ["Käsekrainer mit Semmel und Senf", 650, 24, 30, 48, "würstel wurst"],
  ["Bosna oder Hot Dog", 450, 18, 35, 26, "würstel"],
  ["Leberkässemmel", 450, 16, 30, 30, "leberkäse semmel"],
  ["Ofenkartoffel mit Sauerrahm", 450, 10, 55, 20, "kartoffel"],
  // Suppen
  ["Frittatensuppe", 200, 8, 15, 10, "suppe"],
  ["Leberknödelsuppe", 250, 12, 18, 14, "suppe"],
  ["Gulaschsuppe", 350, 20, 20, 20, "suppe"],
  ["Gemüsesuppe", 150, 4, 20, 6, "suppe"],
  ["Cremesuppe", 250, 5, 20, 16, "suppe kürbis"],
  ["Linsen- oder Bohneneintopf", 450, 22, 55, 14, "eintopf suppe"],
  // Italienisch
  ["Pizza Margherita (ganze)", 850, 35, 110, 28, "pizza"],
  ["Pizza mit Belag, z. B. Salami oder Schinken (ganze)", 1000, 45, 110, 40, "pizza salami prosciutto"],
  ["Pizza mit Gemüse (ganze)", 850, 32, 115, 28, "pizza verdure"],
  ["Spaghetti Bolognese", 750, 35, 95, 24, "pasta nudeln"],
  ["Spaghetti Carbonara", 900, 32, 90, 45, "pasta nudeln"],
  ["Pasta mit Tomatensauce", 600, 18, 100, 14, "nudeln arrabbiata pomodoro"],
  ["Pasta mit Pesto", 750, 20, 90, 35, "nudeln"],
  ["Pasta mit Sahnesauce", 900, 25, 90, 48, "nudeln"],
  ["Lasagne", 750, 38, 55, 42, "pasta"],
  ["Gnocchi in Sauce", 700, 16, 85, 32, "gnocchi"],
  ["Risotto", 650, 16, 85, 24, "reis"],
  // Imbiss & Fast Food
  ["Burger mit Pommes", 1250, 45, 110, 65, "burger"],
  ["Burger ohne Beilage", 650, 35, 45, 35, "burger"],
  ["Fast-Food-Cheeseburger", 300, 15, 33, 12, "burger"],
  ["Pommes, mittlere Portion", 330, 4, 42, 16, "fritten"],
  ["Pommes, große Portion", 450, 5, 57, 22, "fritten"],
  ["Chicken Nuggets (6 Stück)", 270, 15, 16, 16, "huhn"],
  ["Döner Kebab", 700, 35, 65, 32, "kebap"],
  ["Dürüm", 800, 38, 75, 36, "kebab kebap"],
  ["Kebab-Box mit Pommes", 900, 40, 70, 50, "kebap"],
  ["Falafel im Fladenbrot", 650, 18, 80, 26, "falafel vegetarisch"],
  ["Belegtes Weckerl oder Sandwich", 450, 18, 50, 18, "sandwich baguette"],
  ["Wrap mit Huhn", 500, 28, 50, 20, "wrap"],
  ["Schinken-Käse-Toast", 350, 18, 30, 16, "toast"],
  ["Quiche (Stück)", 450, 14, 28, 32, "quiche"],
  // Asiatisch & international
  ["Sushi, 8 Maki", 350, 12, 65, 4, "sushi"],
  ["Sushi-Mix, 12 Stück", 550, 25, 90, 10, "sushi nigiri"],
  ["Gebratene Nudeln mit Huhn", 750, 30, 90, 28, "asia wok"],
  ["Gebratener Reis mit Gemüse", 650, 15, 95, 22, "asia wok"],
  ["Pad Thai", 800, 30, 95, 32, "thai nudeln"],
  ["Curry mit Reis (rot oder grün)", 800, 30, 85, 36, "thai curry kokos"],
  ["Butter Chicken mit Reis", 850, 40, 85, 38, "indisch curry"],
  ["Dal mit Reis", 600, 20, 95, 14, "indisch linsen"],
  ["Ramen", 650, 28, 75, 24, "suppe japanisch"],
  ["Pho", 450, 28, 55, 10, "suppe vietnamesisch"],
  ["Wok-Gemüse mit Tofu und Reis", 600, 22, 80, 18, "asia wok"],
  ["Poke Bowl", 650, 30, 75, 22, "bowl lachs"],
  ["Burrito", 900, 38, 100, 36, "mexikanisch"],
  ["Tacos (3 Stück)", 550, 25, 50, 26, "mexikanisch"],
  ["Chili con carne mit Reis", 700, 35, 80, 24, "chili"],
  // Salate
  ["Gemischter Salat als Beilage", 120, 2, 8, 9, "salat beilagensalat"],
  ["Caesar Salad mit Huhn", 550, 35, 20, 36, "salat"],
  ["Salat mit Putenstreifen", 450, 35, 15, 26, "salat"],
  ["Griechischer Salat", 400, 12, 12, 32, "salat feta"],
  ["Salat-Bowl mit Falafel oder Halloumi", 600, 20, 50, 34, "salat bowl"],
  // Bäckerei & Süßes
  ["Croissant", 230, 5, 26, 12, "kipferl bäckerei"],
  ["Schoko-Croissant", 300, 5, 33, 16, "bäckerei"],
  ["Butterbrezel", 350, 8, 45, 15, "brezel bäckerei"],
  ["Topfengolatsche", 350, 9, 40, 17, "bäckerei"],
  ["Krapfen", 350, 6, 45, 16, "bäckerei"],
  ["Apfelstrudel (Stück)", 350, 4, 45, 16, "strudel"],
  ["Torte (Stück)", 400, 6, 45, 22, "kuchen sacher"],
  ["Kuchen (Stück)", 350, 5, 45, 16, "kuchen"],
  ["Tiramisu", 450, 8, 40, 28, "dessert"],
  ["Eis (1 Kugel)", 120, 2, 15, 6, "eis"],
  ["Müsli mit Joghurt und Obst", 450, 15, 65, 14, "frühstück"],
  // Getränke
  ["Bier 0,5 l", 210, 2, 16, 0, "getränk alkohol krügerl"],
  ["Radler 0,5 l", 160, 1, 30, 0, "getränk alkohol"],
  ["Wein, 1/8 l", 90, 0, 3, 0, "getränk alkohol achtel"],
  ["Spritzer 0,25 l", 90, 0, 3, 0, "getränk alkohol g'spritzter"],
  ["Aperol Spritz", 150, 0, 15, 0, "getränk alkohol"],
  ["Cola oder Limo 0,5 l", 210, 0, 53, 0, "getränk softdrink"],
  ["Apfelsaft gespritzt 0,5 l", 120, 0, 28, 0, "getränk"],
  ["Orangensaft 0,25 l", 110, 2, 25, 0, "getränk"],
  ["Eistee 0,5 l", 150, 0, 37, 0, "getränk"],
  ["Cappuccino", 90, 5, 7, 4, "kaffee"],
  ["Melange", 100, 5, 7, 5, "kaffee"],
  ["Latte macchiato", 150, 8, 12, 8, "kaffee"],
  ["Heiße Schokolade", 250, 9, 30, 10, "kakao"],
  ["Smoothie 0,25 l", 140, 2, 30, 1, "getränk"],
];
// Brotzeit-Teile: [Name, Einheit, kcal, Eiweiß, Kohlenhydrate, Fett, Gruppe] je Einheit
const TEILE = [
  ["Semmel", "Stück (50 g)", 135, 4.5, 27, 1, "Brot"],
  ["Vollkornweckerl", "Stück (60 g)", 150, 6, 26, 2, "Brot"],
  ["Kornspitz", "Stück (65 g)", 180, 7, 28, 4, "Brot"],
  ["Laugenbrezel", "Stück (80 g)", 220, 6, 45, 2, "Brot"],
  ["Mischbrot", "Scheibe (50 g)", 115, 4, 22, 1, "Brot"],
  ["Vollkornbrot", "Scheibe (50 g)", 110, 4, 20, 1, "Brot"],
  ["Knäckebrot", "Scheibe (10 g)", 35, 1, 7, 0.2, "Brot"],
  ["Butter", "dünn (10 g)", 72, 0, 0, 8, "Aufstrich"],
  ["Frischkäse", "1 EL (20 g)", 60, 1.3, 1, 5.5, "Aufstrich"],
  ["Liptauer oder Topfenaufstrich", "1 EL (20 g)", 50, 2, 1, 4, "Aufstrich"],
  ["Hummus", "1 EL (20 g)", 50, 1.5, 3, 3.5, "Aufstrich"],
  ["Marmelade", "1 EL (20 g)", 55, 0, 14, 0, "Aufstrich"],
  ["Honig", "1 TL (10 g)", 30, 0, 8, 0, "Aufstrich"],
  ["Nuss-Nougat-Creme", "1 EL (15 g)", 80, 1, 9, 4.5, "Aufstrich"],
  ["Käse (Gouda, Emmentaler)", "Scheibe (25 g)", 92, 6.5, 0, 7.3, "Belag"],
  ["Mozzarella", "halbe Kugel (60 g)", 155, 11, 1, 12, "Belag"],
  ["Kochschinken", "Scheibe (20 g)", 25, 4, 0.5, 0.8, "Belag"],
  ["Rohschinken", "Scheibe (15 g)", 30, 4, 0, 1.3, "Belag"],
  ["Salami", "Scheibe (10 g)", 40, 2, 0, 3.5, "Belag"],
  ["Extrawurst oder Wurst", "Scheibe (20 g)", 50, 2.5, 0.5, 4.5, "Belag"],
  ["Speck", "Scheibe (20 g)", 100, 3, 0, 10, "Belag"],
  ["Leberkäse", "Scheibe (100 g)", 290, 12, 1, 27, "Belag"],
  ["Würstel (Frankfurter)", "Paar (100 g)", 290, 12, 1, 26, "Belag"],
  ["Ei, gekocht", "Stück", 85, 7.5, 0.4, 6, "Belag"],
  ["Thunfisch natur", "Dose (130 g)", 150, 33, 0, 1.5, "Belag"],
  ["Avocado", "halbe (100 g)", 160, 2, 8.5, 14.7, "Belag"],
  ["Gurkerl", "Stück (30 g)", 4, 0.2, 0.7, 0.1, "Gemüse & Obst"],
  ["Tomate", "Stück (120 g)", 22, 1, 4.7, 0.2, "Gemüse & Obst"],
  ["Paprika", "halber (75 g)", 20, 0.7, 4.5, 0.2, "Gemüse & Obst"],
  ["Gurke", "Stück (100 g)", 15, 0.7, 3.6, 0.1, "Gemüse & Obst"],
  ["Radieschen", "Handvoll (50 g)", 8, 0.3, 1.7, 0.1, "Gemüse & Obst"],
  ["Karotte", "Stück (80 g)", 33, 0.7, 7.7, 0.2, "Gemüse & Obst"],
  ["Apfel", "Stück", 95, 0.5, 25, 0.3, "Gemüse & Obst"],
  ["Banane", "Stück", 110, 1.3, 27, 0.4, "Gemüse & Obst"],
  ["Mandarine", "Stück", 35, 0.6, 9, 0.2, "Gemüse & Obst"],
  ["Weintrauben", "Handvoll (80 g)", 55, 0.6, 14.5, 0.1, "Gemüse & Obst"],
  ["Senf", "1 TL", 5, 0.3, 0.3, 0.3, "Extras"],
  ["Ketchup", "1 EL", 15, 0.2, 4, 0, "Extras"],
  ["Mayonnaise", "1 EL (15 g)", 100, 0.1, 0.1, 11, "Extras"],
  ["Kren", "1 TL", 5, 0.1, 1, 0.1, "Extras"],
  ["Olivenöl", "1 EL", 120, 0, 0, 13.5, "Extras"],
  ["Nüsse", "Handvoll (25 g)", 160, 4, 3, 15, "Snacks"],
  ["Joghurt natur", "Becher (180 g)", 115, 6, 8, 6.5, "Snacks"],
  ["Skyr oder Magertopfen", "Becher (150 g)", 95, 16, 6, 0.3, "Snacks"],
  ["Müsliriegel", "Stück (25 g)", 100, 1.5, 16, 3.5, "Snacks"],
  ["Schokolade", "2 Stück (10 g)", 55, 0.8, 5, 3.5, "Snacks"],
  ["Butterkeks", "Stück (5 g)", 23, 0.4, 3.7, 0.7, "Snacks"],
  ["Milch", "Glas (0,25 l)", 160, 8, 12, 9, "Snacks"],
];
const BZ_OFT = ["Semmel", "Mischbrot", "Butter", "Käse (Gouda, Emmentaler)", "Kochschinken", "Extrawurst oder Wurst", "Ei, gekocht", "Gurkerl", "Tomate", "Apfel"];
// Sport: kcal je Stunde, Richtwerte aus den Strava-Aktivitäten (wie im Wochenplan)
const SPORT = [["Radfahren", 500], ["Laufen", 650], ["Schwimmen", 500], ["Krafttraining", 550], ["Gehen oder Wandern", 300]];
const SLOTS = [["fr", "Frühstück"], ["mi", "Mittag"], ["sn", "Snacks"], ["ab", "Abend"]];
const SLOT = Object.fromEntries(SLOTS.concat([["sp", "Sport"]]));
const GOALS = {ausgewogen: [1, .16, 1.0], proteinreich: [1, .25, 1.8], kalorienarm: [.8, .25, 1.6], kalorienreich: [1.2, .16, 1.4]};
const MODES = [["rezept", "Rezept"], ["speise", "Speise"], ["brotzeit", "Brotzeit"], ["kcal", "Nur kcal"]];
const WD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

/* ---------- Speicher (nur dieses iPhone) ---------- */
const load = (k, def) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? def } catch (e) { return def } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} };
let LOG = load("kz-log", {}), FAV = load("kz-fav", []), SET = load("kz-set", {});
const keyOf = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
const dateOf = k => { const [y, m, x] = k.split("-").map(Number); return new Date(y, m - 1, x); };
const shift = (k, n) => { const t = dateOf(k); t.setDate(t.getDate() + n); return keyOf(t); };
const today = () => keyOf(new Date());
let day = today();
const entries = k => LOG[k] || [];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function store() { save("kz-log", LOG); render(); }

/* ---------- Ziel ---------- */
function target(k) {
  const wp = load("wp-settings", {}) || {};
  const gl = GOALS[wp.goal] || GOALS.ausgewogen;
  const base = SET.ziel ? +SET.ziel : Math.round((+wp.kcal || 2200) * gl[0]);
  const sport = entries(k).filter(e => e.s === "sp").reduce((a, e) => a + e.k, 0);
  const kcal = base + sport, kg = +wp.kg || 0;
  return {base, sport, kcal, prot: Math.round(kg ? kg * gl[2] : kcal * gl[1] / 4), own: !!SET.ziel, wpKcal: +wp.kcal || 2200, goal: wp.goal || "ausgewogen"};
}
const sums = k => entries(k).filter(e => e.s !== "sp").reduce((a, e) => ({k: a.k + e.k, p: a.p + (e.p || 0), c: a.c + (e.c || 0), f: a.f + (e.f || 0)}), {k: 0, p: 0, c: 0, f: 0});

/* ---------- Oberfläche ---------- */
const css = `
#v-kalorien { max-width: 720px; margin: 0 auto }
.kz-day { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 4px 0 12px }
.kz-day h2 { font-size: 1.2rem; text-align: center; flex: 1 }
.kz-day .btn { min-width: 44px; min-height: 44px; display: inline-grid; place-items: center; padding: 0 12px }
.kz-sum { background: var(--surface); border: 1px solid var(--line); border-radius: 16px; padding: 14px 16px; display: grid; gap: 10px }
.kz-big { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap }
.kz-big b { font: 700 2rem/1 var(--display); font-variant-numeric: tabular-nums }
.kz-big span { color: var(--muted) }
.kz-left { font-weight: 700; color: var(--accent) } .kz-left.over { color: var(--bad) }
.kz-bar { height: 12px; border-radius: 6px; background: var(--line); overflow: hidden }
.kz-bar span { display: block; height: 100%; background: var(--accent); border-radius: 6px }
.kz-bar.over span { background: var(--bad) }
.kz-macro { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; font-size: 13px; color: var(--muted); font-variant-numeric: tabular-nums }
.kz-macro b { display: block; color: var(--ink); font-size: 15px }
.kz-add { width: 100%; min-height: 52px; font-size: 16px; margin: 12px 0 4px }
.kz-group { margin-top: 14px }
.kz-gh { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 44px; border-bottom: 1px solid var(--line) }
.kz-gh h3 { font-size: 1rem; margin: 0; flex: 1 } .kz-gh .tot { color: var(--muted); font-variant-numeric: tabular-nums; font-size: 14px }
.kz-plus { min-width: 44px; min-height: 44px; border-radius: 12px; border: 1px solid var(--line); background: var(--surface); color: var(--accent); font: 700 20px var(--body); cursor: pointer }
.kz-list { list-style: none; margin: 0; padding: 0 }
.kz-list button { all: unset; box-sizing: border-box; width: 100%; display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 6px 2px; cursor: pointer; border-bottom: 1px solid var(--line) }
.kz-list button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: 8px }
.kz-list .nm { flex: 1; min-width: 0 } .kz-list .nm b { font-weight: 600; display: block } .kz-list .nm small { color: var(--muted); font-size: 13px }
.kz-list .kc { font-variant-numeric: tabular-nums; font-weight: 600; white-space: nowrap }
.kz-empty { color: var(--muted); font-size: 14px; margin: 8px 0 }
.kz-hint { background: var(--accent-soft); border-radius: 12px; padding: 10px 12px; margin-top: 12px; display: flex; gap: 10px; align-items: center; justify-content: space-between; flex-wrap: wrap }
.kz-hint p { margin: 0; flex: 1 1 200px }
details.kz-more { margin-top: 18px; background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 0 14px }
details.kz-more > summary { min-height: 48px; display: flex; align-items: center; justify-content: space-between; cursor: pointer; font-weight: 600; list-style: none }
details.kz-more > summary::-webkit-details-marker { display: none }
details.kz-more > summary::after { content: ""; width: 9px; height: 9px; border-right: 2px solid var(--muted); border-bottom: 2px solid var(--muted); transform: rotate(45deg); margin: -4px 4px 0 8px }
details.kz-more[open] > summary::after { transform: rotate(-135deg); margin-top: 4px }
.kz-week { list-style: none; margin: 0 0 12px; padding: 0; display: grid; gap: 6px }
.kz-week li { display: grid; grid-template-columns: 3.6em 1fr 7.5em; gap: 8px; align-items: center; font-size: 14px; font-variant-numeric: tabular-nums }
.kz-week li.cur { font-weight: 700 }
.kz-week .kz-bar { height: 10px }
.kz-week .v { text-align: right; color: var(--muted) }
.kz-set { display: grid; gap: 10px; padding-bottom: 14px }
.kz-set label { font-weight: 600 }
.kz-set input { min-height: 44px; font: inherit; color: var(--ink); background: var(--bg); border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; width: 9em }
/* Eintragen-Blatt */
.kz-seg { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; background: var(--bg); border: 1px solid var(--line); border-radius: 12px; padding: 4px; margin: 8px 0 10px }
.kz-seg button { all: unset; box-sizing: border-box; text-align: center; min-height: 40px; border-radius: 9px; font: 600 14px var(--body); color: var(--muted); cursor: pointer; display: grid; place-items: center }
.kz-seg button[aria-pressed=true] { background: var(--surface); color: var(--ink); box-shadow: 0 1px 3px rgba(0,0,0,.15) }
.kz-seg button:focus-visible { outline: 2px solid var(--accent) }
.kz-f { display: grid; gap: 4px; margin: 10px 0 }
.kz-f > label, .kz-f > .lb { font-weight: 600; font-size: 14px }
.kz-f input[type=search], .kz-f input[type=text], .kz-f input[type=number] { min-height: 44px; font: inherit; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; width: 100%; box-sizing: border-box }
.kz-row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px }
.kz-res { list-style: none; margin: 4px 0 0; padding: 0; border-top: 1px solid var(--line) }
.kz-res button { all: unset; box-sizing: border-box; width: 100%; display: flex; gap: 10px; align-items: center; min-height: 48px; padding: 6px 2px; border-bottom: 1px solid var(--line); cursor: pointer }
.kz-res button[aria-pressed=true] { background: var(--accent-soft); border-radius: 8px; padding-left: 8px }
.kz-res button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px }
.kz-res .nm { flex: 1; min-width: 0 } .kz-res small { color: var(--muted); display: block; font-size: 13px } .kz-res .kc { color: var(--muted); white-space: nowrap; font-variant-numeric: tabular-nums }
.kz-step { display: inline-flex; align-items: center; gap: 4px }
.kz-step button { min-width: 44px; min-height: 44px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: 700 18px var(--body); cursor: pointer }
.kz-step output { min-width: 3.2em; text-align: center; font-weight: 700; font-variant-numeric: tabular-nums }
.kz-bz { list-style: none; margin: 6px 0 0; padding: 0 }
.kz-bz li { display: flex; align-items: center; gap: 8px; padding: 4px 0; border-bottom: 1px solid var(--line) }
.kz-bz li .nm { flex: 1; min-width: 0 } .kz-bz small { color: var(--muted); display: block; font-size: 13px }
.kz-total { font-weight: 700; font-variant-numeric: tabular-nums; margin: 10px 0 0 }
.kz-chips { display: flex; flex-wrap: wrap; gap: 6px }
.kz-chips .chip { min-height: 40px }
.kz-msg { color: var(--bad); font-size: 14px; min-height: 1.2em; margin: 4px 0 0 }
.kz-toast { position: fixed; left: 12px; right: 12px; bottom: calc(80px + env(safe-area-inset-bottom, 0px)); z-index: 60; max-width: 560px; margin: 0 auto;
  background: var(--surface); border: 1px solid var(--accent); border-radius: 14px; padding: 12px 14px; box-shadow: 0 6px 24px rgba(0,0,0,.18); display: grid; gap: 8px }
.kz-toast[hidden] { display: none }
.kz-toast .row-btns { display: flex; gap: 8px; flex-wrap: wrap } .kz-toast .btn { min-height: 44px }
.kz-dbtn { margin-top: 8px; min-height: 44px }
#kzOk:disabled { opacity: .45; cursor: default }
`;

function mount() {
  const st = d.createElement("style"); st.textContent = css; d.head.appendChild(st);
  let sec = g("v-kalorien");
  if (!sec) { sec = d.createElement("section"); sec.id = "v-kalorien"; sec.hidden = true; sec.setAttribute("aria-label", "Kalorienzähler"); d.querySelector(".wrap").appendChild(sec); }
  const tabs = d.querySelector(".tabs");
  if (tabs && !tabs.querySelector('[data-tab="kalorien"]')) {
    const b = d.createElement("button"); b.type = "button"; b.dataset.tab = "kalorien"; b.setAttribute("aria-pressed", "false"); b.textContent = "Kalorienzähler";
    tabs.appendChild(b);
  }
  // Blatt zum Eintragen (gleiches Aussehen wie Filter/Mehr aus layout.js)
  const dl = d.createElement("dialog"); dl.id = "kzS"; dl.className = "ab-sheet"; dl.setAttribute("aria-labelledby", "kzSH");
  dl.innerHTML = `<div class="ab-sh"><div class="ab-shhead"><h2 id="kzSH">Eintragen</h2><button class="btn" type="button" data-x>Abbrechen</button></div>
    <div class="ab-shbody" id="kzSB"></div>
    <div class="ab-shfoot"><button class="btn" type="button" id="kzDel" hidden>Löschen</button><button class="btn primary" type="button" id="kzOk">Eintragen</button></div></div>`;
  d.body.appendChild(dl);
  dl.querySelector("[data-x]").onclick = () => dl.close();
  dl.addEventListener("click", e => { if (e.target === dl) dl.close(); });
  const toast = d.createElement("div"); toast.className = "kz-toast"; toast.id = "kzToast"; toast.hidden = true; toast.setAttribute("role", "status");
  d.body.appendChild(toast);
}

function slotNow() { const h = new Date().getHours(); return h < 10 ? "fr" : h < 15 ? "mi" : h < 17 ? "sn" : "ab"; }
function dayLabel(k) {
  const t = dateOf(k), rel = k === today() ? "Heute" : k === shift(today(), -1) ? "Gestern" : k === shift(today(), 1) ? "Morgen" : "";
  const dt = t.toLocaleDateString("de-AT", {weekday: "short", day: "numeric", month: "long"});
  return rel ? `${rel}, ${dt}` : dt;
}
function detail(e) {
  const T = {rezept: "Rezept", speise: "auswärts, Richtwert", brotzeit: "Brotzeit", kcal: "eigene Angabe", sport: "Sport"}[e.t] || "";
  return [T, e.q && e.q !== 1 ? `${fmtQ(e.q)} ${e.t === "rezept" ? "Portionen" : "×"}` : "", e.x || ""].filter(Boolean).join(" · ");
}

function render() {
  const sec = g("v-kalorien"); if (!sec || sec.hidden) return;
  LOG = load("kz-log", {}); FAV = load("kz-fav", []); SET = load("kz-set", {});
  const T = target(day), S = sums(day), left = T.kcal - S.k, pct = Math.min(100, S.k / T.kcal * 100);
  const E = entries(day), isToday = day === today();
  const groups = SLOTS.map(([s, l]) => {
    const list = E.filter(e => e.s === s), tot = list.reduce((a, e) => a + e.k, 0);
    return `<section class="kz-group" aria-labelledby="kzG${s}"><div class="kz-gh"><h3 id="kzG${s}">${l}</h3><span class="tot">${tot ? fmt(tot) + " kcal" : ""}</span>
      <button class="kz-plus" type="button" data-add="${s}" aria-label="${l} eintragen">+</button></div>
      ${list.length ? `<ul class="kz-list">${list.map(e => `<li><button type="button" data-edit="${e.id}"><span class="nm"><b>${H(e.n)}</b><small>${H(detail(e))}</small></span><span class="kc">${fmt(e.k)} kcal</span></button></li>`).join("")}</ul>` : ""}</section>`;
  }).join("");
  const sp = E.filter(e => e.s === "sp");
  // Hinweis aus dem Wochenplan: was ist für heute geplant und noch nicht eingetragen?
  let hint = "";
  if (isToday) {
    const plan = planToday().filter(p => !E.some(e => e.rid === p.r.id));
    if (plan.length) hint = `<div class="kz-hint"><p>Laut Wochenplan heute: ${plan.map(p => `<b>${H(p.r.t)}</b> (${SLOT[p.s]})`).join(", ")}</p>
      <button class="btn" type="button" data-plan>Aus dem Plan eintragen</button></div>`;
  }
  sec.innerHTML = `
    <div class="kz-day"><button class="btn" type="button" data-day="-1" aria-label="Vorheriger Tag">‹</button>
      <h2 id="kzDay" aria-live="polite">${H(dayLabel(day))}</h2>
      <button class="btn" type="button" data-day="1" aria-label="Nächster Tag" ${isToday ? "disabled" : ""}>›</button></div>
    ${isToday ? "" : `<p style="text-align:center;margin:-6px 0 10px"><button class="btn" type="button" data-today>Zu heute</button></p>`}
    <div class="kz-sum">
      <div class="kz-big"><div><b>${fmt(S.k)}</b> <span>von ${fmt(T.kcal)} kcal</span></div>
        <div class="kz-left ${left < 0 ? "over" : ""}">${left >= 0 ? `noch ${fmt(left)} kcal` : `${fmt(-left)} kcal drüber`}</div></div>
      <div class="kz-bar ${left < 0 ? "over" : ""}" role="img" aria-label="${Math.round(S.k / T.kcal * 100)} Prozent des Tagesziels"><span style="width:${pct}%"></span></div>
      <div class="kz-macro"><div><b>${fmt(S.p)} / ${fmt(T.prot)} g</b>Eiweiß</div><div><b>${fmt(S.c)} g</b>Kohlenhydrate</div><div><b>${fmt(S.f)} g</b>Fett</div></div>
      ${T.sport ? `<p class="note" style="margin:0">Ziel ${fmt(T.base)} kcal + ${fmt(T.sport)} kcal Sport</p>` : ""}
    </div>
    <button class="btn primary kz-add" type="button" data-add="">+ Essen eintragen</button>
    ${hint}
    ${groups}
    <section class="kz-group" aria-labelledby="kzGsp"><div class="kz-gh"><h3 id="kzGsp">Sport</h3><span class="tot">${T.sport ? "+" + fmt(T.sport) + " kcal" : ""}</span>
      <button class="kz-plus" type="button" data-add="sp" aria-label="Sport eintragen">+</button></div>
      ${sp.length ? `<ul class="kz-list">${sp.map(e => `<li><button type="button" data-edit="${e.id}"><span class="nm"><b>${H(e.n)}</b><small>${H(e.x || "")}</small></span><span class="kc">+${fmt(e.k)} kcal</span></button></li>`).join("")}</ul>`
        : `<p class="kz-empty">Sport erhöht dein Tagesziel um die verbrauchten Kalorien.</p>`}</section>
    <details class="kz-more" id="kzWeek"><summary>Woche im Überblick</summary>${weekHtml()}</details>
    <details class="kz-more" id="kzSet"><summary>Tagesziel und Speicherort</summary>${setHtml(T)}</details>`;
}

function weekHtml() {
  const rows = [], vals = [];
  for (let i = 6; i >= 0; i--) {
    const k = shift(day, -i), T = target(k), S = sums(k), has = entries(k).length > 0;
    if (has) vals.push(S.k - T.kcal);
    const w = Math.min(100, S.k / T.kcal * 100), t = dateOf(k);
    rows.push(`<li class="${k === day ? "cur" : ""}"><span>${WD[t.getDay()]} ${t.getDate()}.</span>
      <span class="kz-bar ${S.k > T.kcal ? "over" : ""}" aria-hidden="true"><span style="width:${w}%"></span></span>
      <span class="v">${has ? `${fmt(S.k)} / ${fmt(T.kcal)}` : "nichts eingetragen"}</span></li>`);
  }
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  return `<ul class="kz-week" aria-label="Kalorien der letzten sieben Tage, gegessen von Ziel">${rows.join("")}</ul>
    <p class="note" style="margin:0 0 12px">${vals.length ? `An ${vals.length} ${vals.length === 1 ? "Tag" : "Tagen"} eingetragen, im Schnitt ${fmt(Math.abs(avg))} kcal ${avg > 0 ? "über" : "unter"} dem Ziel.` : "Diese Woche ist noch nichts eingetragen."}</p>`;
}
function setHtml(T) {
  const GL = {ausgewogen: "Ausgewogen", proteinreich: "Proteinreich", kalorienarm: "Kalorienarm", kalorienreich: "Kalorienreich"};
  return `<div class="kz-set">
    <p class="note" style="margin:0">${T.own ? "Du hast ein eigenes Tagesziel gesetzt." : `Das Tagesziel kommt aus den Wochenplan-Vorgaben: ${fmt(T.wpKcal)} kcal Grundbedarf, Ziel „${GL[T.goal] || T.goal}“.`}</p>
    <div><label for="kzZiel">Eigenes Tagesziel</label><br><input id="kzZiel" type="number" inputmode="numeric" min="1000" max="6000" step="50" placeholder="${fmt(T.base)}" value="${SET.ziel || ""}"> <span class="note">kcal, leer = aus dem Wochenplan</span></div>
    <p class="note" style="margin:0"><b>Nur auf diesem iPhone.</b> Der Kalorienzähler ist persönlich: jede Person zählt auf ihrem eigenen iPhone. Er wird nicht gemeinsam gespeichert, anders als Wochenplan und Einkauf.</p>
    ${FAV.length ? `<div><span class="lb" style="font-weight:600">Gemerkte Vorlagen</span><ul class="kz-list">${FAV.map((f, i) => `<li><button type="button" data-unfav="${i}"><span class="nm"><b>${H(f.n)}</b><small>Tippen zum Entfernen</small></span><span class="kc">${fmt(f.k)} kcal</span></button></li>`).join("")}</ul></div>` : ""}
  </div>`;
}

/* ---------- Wochenplan lesen ---------- */
function recipes() { try { return R } catch (e) { return [] } }
function byId(id) { return recipes().find(r => r.id === id); }
function planToday() {
  const iso = today(), out = [];
  // Kalender-Thread: Plan kann auch für eine andere Woche gelten, daher über das Datum fragen
  if (window.WP && typeof window.WP.plannedOn === "function") {
    try { for (const m of window.WP.plannedOn(iso) || []) { if (!m || m.out) continue; const r = byId(m.id); if (r && r.n) out.push({s: m.s, r, f: m.f || 1}); } } catch (e) {}
    return out;
  }
  const p = load("wp-plan", null); if (!p || !Array.isArray(p.days)) return [];
  let i = (new Date().getDay() + 6) % 7;
  if (p.start) { i = Math.round((dateOf(iso) - dateOf(p.start)) / 864e5); if (i < 0 || i > 6) return []; }
  for (const [s, m] of Object.entries(p.days[i] || {})) { if (!m || m.out) continue; const r = byId(m.id); if (r && r.n) out.push({s, r, f: m.f || 1}); }
  return out;
}

/* ---------- Einträge ---------- */
function recipeEntry(r, q, s) {
  const n = r.n || [0, 0, 0, 0];
  return {n: r.t, k: Math.round(n[0] * q), p: +(n[1] * q).toFixed(1), c: +(n[2] * q).toFixed(1), f: +(n[3] * q).toFixed(1),
    t: "rezept", rid: r.id, q, b: [n[0], n[1], n[2], n[3]], s};
}
function add(e, k) {
  k = k || day; e = Object.assign({id: uid(), s: slotNow()}, e);
  (LOG[k] = LOG[k] || []).push(e); store();
}
function remember(e) {
  const f = {n: e.n, k: e.k, p: e.p, c: e.c, f: e.f, t: e.t, x: e.x, rid: e.rid, q: e.q, b: e.b};
  if (!FAV.some(x => x.n === f.n && x.k === f.k)) { FAV.unshift(f); FAV = FAV.slice(0, 20); save("kz-fav", FAV); }
}
// Zuletzt gegessen: verschiedene Einträge der letzten 30 Tage, häufigste zuerst
function recent() {
  const seen = new Map();
  for (let i = 0; i < 30; i++) for (const e of entries(shift(today(), -i))) {
    if (e.s === "sp") continue; const key = e.n + "|" + e.k;
    const x = seen.get(key); if (x) x.c++; else seen.set(key, {e, c: 1, i});
  }
  return [...seen.values()].sort((a, b) => b.c - a.c || a.i - b.i).slice(0, 6).map(x => x.e);
}

/* ---------- Eintragen-Blatt ---------- */
let M = null;   // Zustand des Blatts
function openSheet(o) {
  M = Object.assign({mode: "speise", s: slotNow(), q: 1, sel: null, bz: [], name: "", k: "", p: "", qry: "", fav: false}, o || {});
  draw();
  const dl = g("kzS"); if (!dl.open) dl.showModal();
  setTimeout(() => { const f = dl.querySelector("[data-focus]"); if (f && !M.edit) f.focus(); }, 30);
}
function slotChips() {
  if (M.mode === "sport") return "";
  return `<div class="kz-f"><span class="lb" id="kzSlL">Mahlzeit</span><div class="kz-chips" role="group" aria-labelledby="kzSlL">
    ${SLOTS.map(([s, l]) => `<button class="chip" type="button" data-slot="${s}" aria-pressed="${M.s === s}">${l}</button>`).join("")}</div></div>`;
}
const stepper = (lab, id, val) => `<div class="kz-f"><span class="lb" id="${id}L">${lab}</span><div class="kz-step" role="group" aria-labelledby="${id}L">
  <button type="button" data-q="-1" aria-label="Weniger">−</button><output id="${id}" aria-live="polite">${val}</output><button type="button" data-q="1" aria-label="Mehr">+</button></div></div>`;
const QSTEPS = [.25, .5, .75, 1, 1.25, 1.5, 2, 2.5, 3, 4];
const qLabel = q => q === .5 ? "½" : q === .25 ? "¼" : q === .75 ? "¾" : fmtQ(q);

function draw() {
  const b = g("kzSB"), ok = g("kzOk"), del = g("kzDel");
  g("kzSH").textContent = M.edit ? "Eintrag ändern" : M.mode === "sport" ? "Sport eintragen" : "Essen eintragen";
  del.hidden = !M.edit;
  let h = "";
  if (!M.edit && M.mode !== "sport") {
    h += `<div class="kz-seg" role="group" aria-label="Art des Eintrags">${MODES.map(([m, l]) => `<button type="button" data-mode="${m}" aria-pressed="${M.mode === m}">${l}</button>`).join("")}</div>`;
  }
  h += slotChips();
  if (M.mode === "rezept") h += drawRezept();
  else if (M.mode === "speise") h += drawSpeise();
  else if (M.mode === "brotzeit") h += drawBrotzeit();
  else if (M.mode === "sport") h += drawSport();
  else h += drawKcal();
  if (!M.edit && M.mode !== "sport" && M.mode !== "kcal") {
    const rc = recent().filter(e => M.mode === "rezept" ? e.t === "rezept" : M.mode === "brotzeit" ? e.t === "brotzeit" : e.t === "speise");
    const fv = FAV.filter(e => M.mode === "rezept" ? e.t === "rezept" : M.mode === "brotzeit" ? e.t === "brotzeit" : e.t === "speise" || e.t === "kcal");
    const list = [...fv, ...rc.filter(e => !fv.some(f => f.n === e.n && f.k === e.k))].slice(0, 6);
    if (list.length && !M.sel && !M.bz.length) h += `<div class="kz-f"><span class="lb">Schnell wieder eintragen</span><ul class="kz-res">${list.map((e, i) =>
      `<li><button type="button" data-again="${i}"><span class="nm">${H(e.n)}<small>${H(detail(e))}</small></span><span class="kc">${fmt(e.k)} kcal</span></button></li>`).join("")}</ul></div>`;
    M._again = list;
  }
  if (M.mode !== "sport") h += `<label class="kz-f" style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" id="kzFav" ${M.fav ? "checked" : ""} style="width:22px;height:22px"> Als Vorlage merken</label>`;
  h += `<p class="kz-msg" id="kzMsg" aria-live="assertive"></p>`;
  b.innerHTML = h;
  ok.textContent = M.edit ? "Speichern" : "Eintragen";
  const v = value();
  ok.disabled = !v;
  if (v && !M.edit) ok.textContent = `Eintragen · ${fmt(v.k)} kcal`;
}
function drawRezept() {
  let h = "";
  if (M.sel) {
    const r = byId(M.sel); if (!r) { M.sel = null; return drawRezept(); }
    h += `<div class="kz-f"><span class="lb">Rezept</span><div style="display:flex;gap:8px;align-items:center"><b style="flex:1">${H(r.t)}</b><button class="btn" type="button" data-unsel>Ändern</button></div>
      <small class="note">${fmt(r.n[0])} kcal je Portion${r.nest ? ", grob geschätzt" : ""}</small></div>`;
    h += stepper("Gegessene Portionen", "kzQ", qLabel(M.q));
    return h;
  }
  h += `<div class="kz-f"><label for="kzQry">Rezept suchen</label><input type="search" id="kzQry" data-focus value="${H(M.qry)}" placeholder="z. B. Linsencurry" autocomplete="off"></div>`;
  const q = M.qry.trim().toLowerCase();
  let res = [];
  if (q.length >= 2) res = recipes().filter(r => r.n && r.t.toLowerCase().includes(q)).slice(0, 25);
  else res = planToday().map(p => p.r);
  if (res.length) h += `${q.length < 2 ? `<p class="note" style="margin:6px 0 0">Heute im Wochenplan:</p>` : ""}<ul class="kz-res" aria-label="Treffer">${res.map(r =>
    `<li><button type="button" data-rid="${H(r.id)}"><span class="nm">${H(r.t)}</span><span class="kc">${fmt(r.n[0])} kcal</span></button></li>`).join("")}</ul>`;
  else if (q.length >= 2) h += `<p class="kz-empty">Kein Rezept gefunden. Auswärts gegessen? Dann unter „Speise“ suchen.</p>`;
  return h;
}
function drawSpeise() {
  let h = "";
  if (M.sel != null) {
    const s = SPEISEN[M.sel];
    h += `<div class="kz-f"><span class="lb">Speise</span><div style="display:flex;gap:8px;align-items:center"><b style="flex:1">${H(s[0])}</b><button class="btn" type="button" data-unsel>Ändern</button></div>
      <small class="note">Richtwert für eine übliche Portion: ${fmt(s[1])} kcal</small></div>
      <div class="kz-f"><span class="lb" id="kzPL">Portion</span><div class="kz-chips" role="group" aria-labelledby="kzPL">
      ${[[.5, "Halbe"], [.75, "Klein"], [1, "Normal"], [1.3, "Groß"]].map(([q, l]) => `<button class="chip" type="button" data-pq="${q}" aria-pressed="${M.q === q}">${l}</button>`).join("")}</div></div>`;
    return h;
  }
  h += `<div class="kz-f"><label for="kzQry">Was hast du gegessen?</label><input type="search" id="kzQry" data-focus value="${H(M.qry)}" placeholder="z. B. Schnitzel, Pizza, Kantine" autocomplete="off"></div>`;
  const q = M.qry.trim().toLowerCase();
  if (q.length >= 2) {
    const words = q.split(/\s+/);
    const res = SPEISEN.map((s, i) => [s, i]).filter(([s]) => words.every(w => (s[0] + " " + s[5]).toLowerCase().includes(w))).slice(0, 25);
    h += res.length ? `<ul class="kz-res" aria-label="Treffer">${res.map(([s, i]) => `<li><button type="button" data-sp="${i}"><span class="nm">${H(s[0])}</span><span class="kc">${fmt(s[1])} kcal</span></button></li>`).join("")}</ul>` : "";
    h += `<p class="note">Nicht dabei? <button class="btn" type="button" data-own>„${H(M.qry.trim())}“ mit eigener kcal-Zahl eintragen</button></p>`;
  } else {
    h += `<p class="note">Richtwerte für typische Portionen im Gasthaus, in der Kantine und beim Imbiss. Weniger gegessen? Danach einfach „Halbe“ oder „Klein“ wählen.</p>`;
  }
  return h;
}
function drawBrotzeit() {
  let h = `<div class="kz-f"><label for="kzName">Name</label><input type="text" id="kzName" value="${H(M.name)}" placeholder="Brotzeit" maxlength="60"></div>`;
  if (M.bz.length) {
    h += `<div class="kz-f"><span class="lb">Zusammengestellt</span><ul class="kz-bz">${M.bz.map(([i, c], j) => { const t = TEILE[i];
      return `<li><span class="nm">${H(t[0])}<small>${H(t[1])} · ${fmt(t[2] * c)} kcal</small></span>
        <span class="kz-step" role="group" aria-label="Menge ${H(t[0])}"><button type="button" data-bzq="${j}|-1" aria-label="${H(t[0])} weniger">−</button><output>${qLabel(c)}</output><button type="button" data-bzq="${j}|1" aria-label="${H(t[0])} mehr">+</button></span></li>`; }).join("")}</ul></div>`;
  }
  h += `<div class="kz-f"><label for="kzQry">Teil hinzufügen</label><input type="search" id="kzQry" ${M.bz.length ? "" : "data-focus"} value="${H(M.qry)}" placeholder="z. B. Semmel, Käse, Apfel" autocomplete="off"></div>`;
  const q = M.qry.trim().toLowerCase();
  const res = TEILE.map((t, i) => [t, i]).filter(([t]) => q.length ? (t[0] + " " + t[6]).toLowerCase().includes(q) : true);
  const grp = {}; res.forEach(([t, i]) => (grp[t[6]] = grp[t[6]] || []).push([t, i]));
  const lists = Object.entries(grp).map(([gname, list]) => `<p class="note" style="margin:10px 0 0;font-weight:600">${H(gname)}</p><ul class="kz-res">${list.map(([t, i]) =>
    `<li><button type="button" data-bz="${i}"><span class="nm">${H(t[0])}<small>${H(t[1])}</small></span><span class="kc">${fmt(t[2])} kcal</span></button></li>`).join("")}</ul>`).join("");
  if (q.length) h += res.length ? lists : `<p class="kz-empty">Nichts gefunden. Unter „Nur kcal“ kannst du jede Zahl selbst eintragen.</p>`;
  else {
    // ohne Suche: häufige Teile als Knöpfe, die ganze Liste eingeklappt
    h += `<div class="kz-f"><span class="lb" id="kzBzL">Häufig</span><div class="kz-chips" role="group" aria-labelledby="kzBzL">${BZ_OFT.map(n => { const i = TEILE.findIndex(t => t[0] === n);
      return `<button class="chip" type="button" data-bz="${i}">+ ${H(n.split(/ oder | \(/)[0])}</button>`; }).join("")}</div></div>
      <details class="kz-more" style="margin-top:8px"${M.bzAll ? " open" : ""} id="kzBzAll"><summary>Alle Teile (${TEILE.length})</summary>${lists}</details>`;
  }
  return h;
}
function drawKcal() {
  return `<div class="kz-f"><label for="kzName">Was war es?</label><input type="text" id="kzName" value="${H(M.name)}" placeholder="optional, z. B. Mittagsmenü" maxlength="60" ${M.edit ? "" : "data-focus"}></div>
    <div class="kz-row2"><div class="kz-f"><label for="kzK">Kalorien (kcal)</label><input type="number" id="kzK" inputmode="numeric" min="0" max="5000" value="${H(M.k)}" required></div>
    <div class="kz-f"><label for="kzP">Eiweiß (g)</label><input type="number" id="kzP" inputmode="decimal" min="0" max="300" value="${H(M.p)}" placeholder="optional"></div></div>
    ${M.edit && M.b ? stepper("Menge", "kzQ", qLabel(M.q)) : ""}
    ${M.edit ? "" : `<p class="note">Für Speisen mit Kalorienangabe auf Karte oder Verpackung, oder wenn du nur die Zahl weißt.</p>`}`;
}
function drawSport() {
  return `<div class="kz-f"><span class="lb" id="kzSpL">Sportart</span><div class="kz-chips" role="group" aria-labelledby="kzSpL">
    ${SPORT.map(([n], i) => `<button class="chip" type="button" data-sport="${i}" aria-pressed="${M.sp === i}">${n}</button>`).join("")}</div></div>
    <div class="kz-row2"><div class="kz-f"><label for="kzMin">Dauer (Minuten)</label><input type="number" id="kzMin" inputmode="numeric" min="5" max="600" step="5" value="${H(M.min || 60)}"></div>
    <div class="kz-f"><label for="kzK">oder kcal von der Uhr</label><input type="number" id="kzK" inputmode="numeric" min="0" max="5000" value="${H(M.k)}" placeholder="optional"></div></div>
    <p class="note">Richtwerte je Stunde aus deinen Strava-Aktivitäten: Rad 500, Laufen 650, Kraft 550 kcal. Eine Zahl von der Uhr hat Vorrang.</p>`;
}

// Aktueller Wert des Blatts als Eintrag (oder null, wenn noch etwas fehlt)
function value() {
  const s = M.s;
  if (M.mode === "rezept") { const r = M.sel && byId(M.sel); return r ? recipeEntry(r, M.q, s) : null; }
  if (M.mode === "speise") { if (M.sel == null) return null; const x = SPEISEN[M.sel], q = M.q;
    return {n: x[0], k: Math.round(x[1] * q), p: Math.round(x[2] * q), c: Math.round(x[3] * q), f: Math.round(x[4] * q), t: "speise", q, b: x.slice(1, 5), s}; }
  if (M.mode === "brotzeit") { if (!M.bz.length) return null;
    const t = M.bz.reduce((a, [i, c]) => { const x = TEILE[i]; return {k: a.k + x[2] * c, p: a.p + x[3] * c, c: a.c + x[4] * c, f: a.f + x[5] * c}; }, {k: 0, p: 0, c: 0, f: 0});
    return {n: M.name.trim() || "Brotzeit", k: Math.round(t.k), p: Math.round(t.p), c: Math.round(t.c), f: Math.round(t.f), t: "brotzeit",
      x: M.bz.map(([i, c]) => `${c !== 1 ? qLabel(c) + " " : ""}${TEILE[i][0]}`).join(", "), items: M.bz.map(x => x.slice()), s}; }
  if (M.mode === "sport") { const k = +M.k > 0 ? Math.round(+M.k) : M.sp != null ? Math.round(SPORT[M.sp][1] * (+M.min || 60) / 60) : 0;
    if (!k || M.sp == null && !(+M.k > 0)) return null;
    return {n: M.sp != null ? SPORT[M.sp][0] : "Sport", k, t: "sport", x: `${M.min || 60} Min.${+M.k > 0 ? ", kcal von der Uhr" : ", Richtwert"}`, s: "sp", min: +M.min || 60, sp: M.sp}; }
  // nur kcal (auch beim Ändern eines Eintrags)
  const k = Math.round(+M.k); if (!(k > 0) || k > 5000) return null;
  const e = {n: M.name.trim() || "Essen", k, p: +M.p > 0 ? +(+M.p).toFixed(1) : 0, t: M.t || "kcal", s};
  if (M.edit) Object.assign(e, {c: M.c, f: M.f, x: M.x, rid: M.rid, items: M.items, b: M.b, q: M.q});
  return e;
}

function wireSheet() {
  const dl = g("kzS"), b = g("kzSB");
  b.addEventListener("click", e => {
    const t = e.target.closest("button"); if (!t) return;
    const ds = t.dataset;
    if (ds.mode) { M.mode = ds.mode; M.sel = null; M.q = 1; M.qry = ""; draw(); focusFirst(); return; }
    if (ds.slot) M.s = ds.slot;
    else if (ds.rid) { M.sel = ds.rid; M.q = 1; }
    else if (ds.sp) { M.sel = +ds.sp; M.q = 1; }
    else if (ds.unsel !== undefined) { M.sel = null; M.q = 1; }
    else if (ds.pq) M.q = +ds.pq;
    else if (ds.q) { const i = QSTEPS.indexOf(M.q), n = Math.max(0, Math.min(QSTEPS.length - 1, (i < 0 ? 3 : i) + +ds.q)); M.q = QSTEPS[n];
      if (M.edit && M.b) { M.k = Math.round(M.b[0] * M.q); M.p = +(M.b[1] * M.q).toFixed(1); M.c = +(M.b[2] * M.q).toFixed(1); M.f = +(M.b[3] * M.q).toFixed(1); } }
    else if (ds.bz) { const i = +ds.bz, ex = M.bz.find(x => x[0] === i); if (ex) ex[1] += 1; else M.bz.push([i, 1]); M.qry = "";
      g("kzMsg") && (g("kzMsg").textContent = ""); announce(`${TEILE[i][0]} hinzugefügt`); }
    else if (ds.bzq) { const [j, dlt] = ds.bzq.split("|").map(Number), x = M.bz[j]; const steps = [.5, 1, 2, 3, 4, 5, 6];
      const i = steps.indexOf(x[1]); const n = i + dlt; if (n < 0) M.bz.splice(j, 1); else x[1] = steps[Math.min(steps.length - 1, n)]; }
    else if (ds.own !== undefined) { M.name = M.qry.trim(); M.mode = "kcal"; M.qry = ""; draw(); g("kzK").focus(); return; }
    else if (ds.sport) M.sp = +ds.sport;
    else if (ds.again) { const x = M._again[+ds.again]; dl.close(); add(Object.assign(JSON.parse(JSON.stringify(x)), {s: M.s}));
      toast(`„${x.n}“ eingetragen (${fmt(x.k)} kcal).`); return; }
    else return;
    const keep = ds.bz && !M.bzAll ? `[data-bz="${ds.bz}"]` : t.dataset.bzq ? `[data-bzq="${t.dataset.bzq}"]` : ds.slot ? `[data-slot="${ds.slot}"]` : ds.pq ? `[data-pq="${ds.pq}"]` : ds.q ? `[data-q="${ds.q}"]` : ds.sport ? `[data-sport="${ds.sport}"]` : null;
    draw();
    const f = keep && b.querySelector(keep); if (f) f.focus(); else focusFirst();
  });
  b.addEventListener("input", e => {
    const t = e.target;
    if (t.id === "kzQry") { M.qry = t.value; const pos = t.selectionStart; draw(); const q = g("kzQry"); q.focus(); try { q.setSelectionRange(pos, pos) } catch (x) {} return; }
    if (t.id === "kzName") M.name = t.value;
    if (t.id === "kzK") M.k = t.value;
    if (t.id === "kzP") M.p = t.value;
    if (t.id === "kzMin") M.min = t.value;
    if (t.id === "kzFav") M.fav = t.checked;
    const v = value(), ok = g("kzOk"); ok.disabled = !v; ok.textContent = M.edit ? "Speichern" : v ? `Eintragen · ${fmt(v.k)} kcal` : "Eintragen";
  });
  b.addEventListener("change", e => { if (e.target.id === "kzFav") M.fav = e.target.checked; });
  b.addEventListener("toggle", e => { if (e.target.id === "kzBzAll") M.bzAll = e.target.open; }, true);
  b.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "kzQry") e.preventDefault(); });
  g("kzOk").onclick = () => {
    const v = value();
    if (!v) { g("kzMsg").textContent = M.mode === "kcal" ? "Bitte eine Kalorienzahl zwischen 1 und 5000 eingeben." : "Bitte zuerst etwas auswählen."; return; }
    if (M.edit) { const list = LOG[M.day] || []; const i = list.findIndex(x => x.id === M.edit); if (i >= 0) list[i] = Object.assign({id: M.edit}, v); store(); }
    else { add(v); toast(`„${v.n}“ eingetragen (${fmt(v.k)} kcal).`); }
    if (M.fav) remember(v);
    dl.close();
  };
  g("kzDel").onclick = () => {
    const list = LOG[M.day] || []; const i = list.findIndex(x => x.id === M.edit); if (i < 0) return;
    const [gone] = list.splice(i, 1); if (!list.length) delete LOG[M.day]; store(); dl.close();
    toast(`„${gone.n}“ gelöscht.`, "Rückgängig", () => { (LOG[M.day] = LOG[M.day] || []).splice(i, 0, gone); store(); });
  };
  dl.addEventListener("close", () => { const back = M && M.from; if (back && d.contains(back)) back.focus(); });
}
function focusFirst() { const f = g("kzSB").querySelector("[data-focus]") || g("kzSB").querySelector("input,button"); if (f) f.focus(); }
function announce(t) { const m = g("kzMsg"); if (m) { m.style.color = "var(--muted)"; m.textContent = t; } }

let tt = 0;
function toast(text, act, fn) {
  const t = g("kzToast"); clearTimeout(tt);
  t.innerHTML = `<span>${H(text)}</span>${act ? `<div class="row-btns"><button class="btn primary" type="button" data-a>${H(act)}</button><button class="btn" type="button" data-n>Nein, danke</button></div>` : ""}`;
  t.hidden = false;
  if (act) { t.querySelector("[data-a]").onclick = () => { t.hidden = true; fn(); }; t.querySelector("[data-n]").onclick = () => { t.hidden = true; }; }
  tt = setTimeout(() => { t.hidden = true; }, act ? 12000 : 3500);
}

function editEntry(id, from) {
  const e = entries(day).find(x => x.id === id); if (!e) return;
  if (e.s === "sp") { openSheet({mode: "sport", edit: id, day, sp: e.sp ?? null, min: e.min || 60, k: e.x && /Uhr/.test(e.x) ? e.k : "", from}); return; }
  openSheet({mode: "kcal", edit: id, day, s: e.s, name: e.n, k: e.k, p: e.p || "", c: e.c, f: e.f, x: e.x, rid: e.rid, items: e.items, b: e.b, q: e.q || 1, t: e.t, from});
}

function wireView() {
  const sec = g("v-kalorien");
  sec.addEventListener("click", e => {
    const t = e.target.closest("button"); if (!t) return;
    const ds = t.dataset;
    if (ds.day) { day = shift(day, +ds.day); if (day > today()) day = today(); render();
      const f = sec.querySelector(`[data-day="${ds.day}"]`); (f && !f.disabled ? f : sec.querySelector('[data-day="-1"]')).focus(); }
    else if (ds.today !== undefined) { day = today(); render(); sec.querySelector('[data-day="-1"]').focus(); }
    else if (ds.add !== undefined) openSheet(ds.add === "sp" ? {mode: "sport", sp: null, from: t} : {s: ds.add || slotNow(), from: t});
    else if (ds.edit) editEntry(ds.edit, t);
    else if (ds.plan !== undefined) { planToday().filter(p => !entries(day).some(x => x.rid === p.r.id)).forEach(p => add(recipeEntry(p.r, p.f, p.s)));
      toast("Wochenplan-Gerichte eingetragen. Tippe auf einen Eintrag, um die Menge zu ändern."); }
    else if (ds.unfav) { FAV.splice(+ds.unfav, 1); save("kz-fav", FAV); render(); const s = g("kzSet"); if (s) { s.open = true; s.querySelector("summary").focus(); } }
  });
  sec.addEventListener("change", e => {
    if (e.target.id === "kzZiel") { const v = Math.round(+e.target.value); SET.ziel = v >= 1000 && v <= 6000 ? v : null; if (!SET.ziel) delete SET.ziel; save("kz-set", SET);
      render(); const s = g("kzSet"); if (s) { s.open = true; g("kzZiel").focus(); } }
  });
  // offene Bereiche merken
  sec.addEventListener("toggle", e => { if (e.target.id) { const o = load("kz-open", {}); o[e.target.id] = e.target.open; save("kz-open", o); } }, true);
}
const _render = render;
render = function () { _render(); const o = load("kz-open", {}); for (const id in o) { const x = g(id); if (x) x.open = !!o[id]; } };

/* ---------- Rezeptdetail: „Gegessen“-Knopf ---------- */
let curR = null;
function hookDetail() {
  if (typeof window.openR === "function" && !window.openR.__kz) {
    const o = window.openR; const w = function (r) { curR = r; return o.apply(this, arguments); }; w.__kz = true; window.openR = w;
  }
  const body = g("dlgbody"); if (!body) return;
  new MutationObserver(() => {
    if (!curR || !curR.n || body.querySelector(".kz-dbtn")) return;
    const box = [...body.querySelectorAll(".box")].find(x => x.querySelector(".nut")); if (!box) return;
    const r = curR, btn = d.createElement("button"); btn.type = "button"; btn.className = "btn kz-dbtn"; btn.textContent = "Gegessen: in den Kalorienzähler";
    btn.onclick = () => openSheet({mode: "rezept", sel: r.id, q: 1, from: btn});
    (box.querySelector(".ab-boxbody") || box).appendChild(btn);
  }).observe(body, {childList: true});
}

/* ---------- Schnittstelle ---------- */
window.KZ = {
  add: (e, k) => add(e, k),
  addRecipe: (id, q, s) => { const r = byId(id); if (r && r.n) add(recipeEntry(r, q || 1, s || slotNow())); },
  open: () => { try { showTab("kalorien") } catch (e) {} },
};
d.addEventListener("rezept-gekocht", e => {
  const x = e.detail || {}, r = byId(x.id); if (!r || !r.n) return;
  toast(`„${r.t}“ gekocht. Eine Portion in deinen Kalorienzähler eintragen?`, "Eintragen", () => {
    const k = /^\d{4}-\d{2}-\d{2}$/.test(x.date || "") && x.date <= today() ? x.date : today();
    add(recipeEntry(r, 1, SLOT[x.s] && x.s !== "sp" ? x.s : slotNow()), k); toast(`Eingetragen (${fmt(r.n[0])} kcal). Menge im Kalorienzähler änderbar.`); });
});

function init() {
  mount(); wireSheet(); wireView(); hookDetail();
  d.addEventListener("tab-shown", e => { if (e.detail === "kalorien") { if (day > today()) day = today(); render(); } });
  window.addEventListener("storage", e => { if (e.key && e.key.startsWith("wp-")) render(); });
}
if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", init); else init();
})();
