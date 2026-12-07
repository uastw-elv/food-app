/* Kochmodus: ein Schritt pro Seite in großer Schrift, Timer direkt aus dem Text, Bildschirm bleibt an.
   Aufruf aus dem Rezeptfenster: startCook(rezept, faktor). faktor rechnet die Zutatenmengen auf die gewählten Portionen um
   (scaleRaw kommt aus index.html). Eigener Vollbild-Dialog, damit das Rezeptfenster darunter offen bleibt. */
(() => {
  const css = `
#cook { border: 0; padding: 0; width: 100vw; max-width: 100vw; height: 100dvh; max-height: 100dvh; margin: 0; border-radius: 0;
  background: var(--bg); color: var(--ink); overscroll-behavior: contain }
#cook::backdrop { background: var(--bg) }
.ck { height: 100%; display: grid; grid-template-rows: auto auto 1fr auto auto; gap: 12px; max-width: 820px; margin: 0 auto;
  padding: max(14px, calc(env(safe-area-inset-top, 0px) + 8px)) max(16px, env(safe-area-inset-right, 0px)) max(16px, calc(env(safe-area-inset-bottom, 0px) + 10px)) max(16px, env(safe-area-inset-left, 0px)) }
.ck-head { display: flex; gap: 10px; align-items: start; justify-content: space-between }
.ck-head h2 { font-size: 1.15rem; line-height: 1.25 }
.ck-sub { font-size: 13px; color: var(--muted); margin-top: 2px }
.ck-bar { height: 6px; border-radius: 3px; background: var(--line); overflow: hidden }
.ck-bar span { display: block; height: 100%; background: var(--accent); transition: width .2s }
.ck-main { overflow-y: auto; min-height: 0; display: flex; flex-direction: column; gap: 14px; touch-action: pan-y }
.ck-label { font: 700 12px var(--body); text-transform: uppercase; letter-spacing: .07em; color: var(--accent) }
.ck-step { font: 500 clamp(1.35rem, 5.2vw, 2rem)/1.45 var(--body); margin: 0 }
.ck-step:focus { outline: none }
.ck-tbtns { display: flex; flex-wrap: wrap; gap: 8px }
.ck-tbtn { font: 600 16px var(--body); border-radius: 999px; padding: 10px 16px; border: 2px solid var(--accent); background: var(--accent-soft); color: var(--accent); cursor: pointer; min-height: 44px }
.ck details { background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 4px 14px }
.ck details summary { cursor: pointer; padding: 10px 0; font-weight: 600; min-height: 44px; display: list-item }
.ck details ul { margin: 0 0 10px; padding-left: 1.1em; display: grid; gap: 6px; font-size: 17px }
.ck-timers { display: grid; gap: 8px }
.ck-timer { display: flex; align-items: center; justify-content: space-between; gap: 10px; background: var(--surface); border: 1px solid var(--line);
  border-radius: 12px; padding: 8px 12px; font-size: 15px }
.ck-timer b { font: 700 1.5rem var(--body); font-variant-numeric: tabular-nums; color: var(--ink) }
.ck-timer.done { border-color: var(--warn); background: var(--warn-soft) } .ck-timer.done b { color: var(--warn) }
.ck-nav { display: grid; grid-template-columns: 1fr 1fr; gap: 10px }
.ck-nav .btn { min-height: 54px; font-size: 17px }
.ck-note { font-size: 12px; color: var(--muted); text-align: center; margin: 0 }
@media (prefers-reduced-motion: reduce) { .ck-bar span { transition: none } }`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  const dlg = document.createElement("dialog"); dlg.id = "cook"; dlg.setAttribute("aria-labelledby", "ckT");
  document.body.appendChild(dlg);

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  // Zeitangaben im Schritt: "10 Minuten", "20–25 Min.", "1 Std.", "1,5 Stunden", "30 Sekunden", englisch "15 minutes"
  const TRE = /(\d+(?:[.,]\d+)?|½)(?:\s*(?:–|-|bis|to)\s*(\d+(?:[.,]\d+)?))?\s*(Sekunden|Sek\.?|Minuten|Minute|Min\.?|Stunden|Stunde|Std\.?|seconds?|secs?|minutes?|mins?|hours?|hrs?)(?![a-zäöü])/gi;
  function timersIn(text) {
    const out = [], seen = new Set(); let m; TRE.lastIndex = 0;
    while ((m = TRE.exec(text))) {
      const n = m[1] === "½" ? .5 : parseFloat(m[1].replace(",", ".")), u = m[3].toLowerCase();
      const mul = /^(std|stu|h)/.test(u) ? 3600 : /^s/.test(u) ? 1 : 60, sec = Math.round(n * mul);
      if (!sec || sec > 12 * 3600 || seen.has(sec)) continue; seen.add(sec);
      out.push({sec, label: m[2] ? `${m[1]}–${m[2]} ${mul === 1 ? "Sek." : mul === 60 ? "Min." : "Std."}` : fmtDur(sec)});
    }
    return out;
  }
  const fmtDur = s => s >= 3600 ? `${String(+(s / 3600).toFixed(2)).replace(".", ",")} Std.` : s >= 60 ? `${String(+(s / 60).toFixed(1)).replace(".", ",")} Min.` : `${s} Sek.`;
  const clock = s => { s = Math.max(0, Math.ceil(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); };

  let R = null, f = 1, i = 0, timers = [], tick = null, lock = null, audio = null, x0 = null;
  async function wake() {
    try { if ("wakeLock" in navigator && document.visibilityState === "visible" && !lock) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); } }
    catch (e) { lock = null; }
  }
  document.addEventListener("visibilitychange", () => { if (dlg.open && document.visibilityState === "visible") { wake(); update(); } });

  function beep() {
    try { if (!audio) return; const t = audio.currentTime;
      [0, .35, .7].forEach(d => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
        g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(.4, t + d + .02); g.gain.exponentialRampToValueAtTime(.0001, t + d + .28); o.start(t + d); o.stop(t + d + .3); });
    } catch (e) {}
    try { navigator.vibrate && navigator.vibrate([300, 150, 300]); } catch (e) {}
  }
  function startTimer(sec, label) {
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume && audio.resume(); } catch (e) { audio = null; }
    timers.push({id: Date.now() + Math.random(), end: Date.now() + sec * 1000, label: `Schritt ${i + 1}: ${label}`, done: false});
    say(`Timer ${label} läuft.`); update();
  }
  function update() {
    const now = Date.now();
    timers.forEach(t => { if (!t.done && t.end <= now) { t.done = true; beep(); say(`${t.label} ist abgelaufen.`); } });
    const box = dlg.querySelector(".ck-timers"); if (!box) return;
    box.innerHTML = timers.map(t => `<div class="ck-timer${t.done ? " done" : ""}"><span>${esc(t.label)}<br><b>${t.done ? "Fertig!" : clock((t.end - now) / 1000)}</b></span>
      <button class="btn" type="button" data-stop="${t.id}" aria-label="${esc(t.label)} ${t.done ? "schließen" : "stoppen"}">${t.done ? "OK" : "Stopp"}</button></div>`).join("");
    if (timers.length && !tick) tick = setInterval(update, 500);
    if (!timers.length && tick) { clearInterval(tick); tick = null; }
  }
  const say = msg => { const l = dlg.querySelector("#ckLive"); if (l) { l.textContent = ""; setTimeout(() => { l.textContent = msg; }, 50); } };

  function draw(focus) {
    const steps = R.st, s = steps[i], last = i === steps.length - 1;
    const ts = timersIn(s[0]);
    dlg.querySelector(".ck-bar span").style.width = `${(i + 1) / steps.length * 100}%`;
    dlg.querySelector("#ckPos").textContent = `Schritt ${i + 1} von ${steps.length}`;
    dlg.querySelector(".ck-body").innerHTML = `${s[1] ? `<div class="ck-label">${esc(s[1])}</div>` : ""}
      <p class="ck-step" id="ckStep" tabindex="-1">${esc(s[0])}</p>
      ${ts.length ? `<div class="ck-tbtns">${ts.map(t => `<button class="ck-tbtn" type="button" data-sec="${t.sec}" data-lbl="${esc(t.label)}">⏱ Timer ${esc(t.label)}</button>`).join("")}</div>` : ""}`;
    const prev = dlg.querySelector("#ckPrev"), next = dlg.querySelector("#ckNext");
    prev.disabled = i === 0; next.textContent = last ? "Fertig" : "Weiter";
    if (focus) dlg.querySelector("#ckStep").focus();
  }
  // Laufende Timer gehen beim Schließen verloren: erst nachfragen (zweites Tippen schließt)
  let arm = null;
  function closeCook(btn) {
    const running = timers.some(t => !t.done);
    if (running && arm !== btn) { arm = btn; const old = btn.textContent; btn.textContent = "Timer laufen – nochmal tippen";
      say("Es laufen noch Timer. Zum Schließen nochmal tippen."); setTimeout(() => { if (arm === btn) { arm = null; btn.textContent = old; } }, 4000); return; }
    arm = null; dlg.close();
  }
  const go = d => { const n = i + d; if (n < 0) return; if (n >= R.st.length) { closeCook(dlg.querySelector("#ckNext")); return; } i = n; draw(true); };

  window.startCook = (r, factor, step) => {
    if (!r || !r.st || !r.st.length) return;
    R = r; f = factor || 1; i = Math.max(0, Math.min(r.st.length - 1, +step || 0));
    const ing = r.ing.filter(x => x[1] !== "o").map(x => `<li>${esc(typeof scaleRaw === "function" ? scaleRaw(x[0], f) : x[0])}</li>`).join("");
    const opt = r.ing.filter(x => x[1] === "o").map(x => `<li>${esc(typeof scaleRaw === "function" ? scaleRaw(x[0], f) : x[0])}</li>`).join("");
    const ppl = r.sv ? Math.round(r.sv * f) : 0;
    dlg.innerHTML = `<div class="ck">
      <div class="ck-head"><div><h2 id="ckT">${esc(r.t)}</h2><div class="ck-sub"><span id="ckPos"></span>${ppl ? ` · für ${ppl} ${ppl === 1 ? "Person" : "Personen"}` : ""}</div></div>
        <button class="btn" type="button" id="ckClose">Schließen</button></div>
      <div class="ck-bar" aria-hidden="true"><span></span></div>
      <div class="ck-main" id="ckMain">
        <div class="ck-body" aria-live="polite"></div>
        <div class="ck-timers" role="group" aria-label="Laufende Timer"></div>
        ${ing || opt ? `<details><summary>Zutaten${ppl ? ` für ${ppl} ${ppl === 1 ? "Person" : "Personen"}` : ""}</summary>${ing ? `<ul>${ing}</ul>` : ""}${opt ? `<p class="ck-note" style="text-align:left">Optional</p><ul>${opt}</ul>` : ""}</details>` : ""}
      </div>
      <div class="ck-nav"><button class="btn" type="button" id="ckPrev">Zurück</button><button class="btn primary" type="button" id="ckNext">Weiter</button></div>
      <p class="ck-note">${"wakeLock" in navigator ? "Der Bildschirm bleibt an, solange der Kochmodus offen ist. " : ""}Wischen oder Pfeiltasten wechseln den Schritt.</p>
      <div id="ckLive" class="sr" role="status" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)"></div></div>`;
    dlg.querySelector("#ckClose").onclick = e => closeCook(e.currentTarget);
    dlg.querySelector("#ckPrev").onclick = () => go(-1);
    dlg.querySelector("#ckNext").onclick = () => go(1);
    dlg.onclick = e => {
      const t = e.target.closest("[data-sec]"); if (t) startTimer(+t.dataset.sec, t.dataset.lbl);
      const s = e.target.closest("[data-stop]"); if (s) { timers = timers.filter(x => String(x.id) !== s.dataset.stop); update(); }
    };
    const main = dlg.querySelector("#ckMain");
    main.onpointerdown = e => { x0 = e.pointerType === "mouse" ? null : [e.clientX, e.clientY]; };
    main.onpointerup = e => { if (!x0) return; const dx = e.clientX - x0[0], dy = e.clientY - x0[1]; x0 = null;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5 && !e.target.closest("details, button")) go(dx < 0 ? 1 : -1); };
    draw(false); update();
    dlg.showModal(); dlg.querySelector("#ckStep").focus(); wake();
  };
  dlg.addEventListener("keydown", e => {
    if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
  });
  dlg.addEventListener("cancel", e => { if (timers.some(t => !t.done)) { e.preventDefault(); closeCook(dlg.querySelector("#ckClose")); } });
  dlg.addEventListener("close", () => {
    timers = []; if (tick) { clearInterval(tick); tick = null; }
    try { lock && lock.release(); } catch (e) {} lock = null;
  });
  window.__kochTimers = timersIn;   // für Tests
})();
