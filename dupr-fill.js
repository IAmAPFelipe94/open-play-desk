/* Open Play Desk: "Fill DUPR" bookmark.
   Runs on DUPR's club Add Matches page. Reads the desk's unsent matches from the Cloudflare Worker,
   fills up to 10 into DUPR's form, and marks them sent once DUPR says "Matches have been submitted".
   You press Submit Matches yourself. */
(async () => {
  if (window.__opdRunning) return;
  window.__opdRunning = true;
  const C = window.__OPD || {};
  const W = ms => new Promise(r => setTimeout(r, ms));
  const N = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const BATCH = 10;

  // ---------- status panel ----------
  let box = document.getElementById('opd-panel');
  if (!box) {
    box = document.createElement('div');
    box.id = 'opd-panel';
    box.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483647;width:340px;max-height:80vh;overflow:auto;background:#0a0a0a;color:#fff;font:14px/1.4 system-ui,-apple-system,sans-serif;border:2px solid #ffe100;border-radius:12px;padding:14px 16px;box-shadow:0 8px 30px rgba(0,0,0,.4)';
    document.body.appendChild(box);
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const show = (title, body, tone) => {
    box.style.borderColor = tone === 'bad' ? '#ff3b3b' : tone === 'ok' ? '#2ecc71' : '#ffe100';
    box.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b style="color:#ffe100">Open Play Desk → DUPR</b>'
      + '<button id="opd-x" style="background:none;border:0;color:#fff;font-size:18px;cursor:pointer" aria-label="Close">×</button></div>'
      + '<div style="font-weight:700;margin:8px 0 4px">' + esc(title) + '</div><div>' + body + '</div>';
    box.querySelector('#opd-x').onclick = () => box.remove();
  };
  const done = (t, b, tone) => { show(t, b, tone); window.__opdRunning = false; };

  try {
    if (!C.u || !C.k) return done('Bookmark is out of date', 'Make the bookmark again from the DUPR tab in Open Play Desk.', 'bad');
    // On the club page (where DUPR lands after a submit), open Matches → Add Matches ourselves.
    if (/\/clubs\/\d+\/?$/.test(location.pathname)) {
      show('Opening Add Matches…', '');
      const menuBtn = () => [...document.querySelectorAll('button')].find(e => e.textContent.trim() === 'Add Matches' && !e.closest('[role=menu]'));
      for (let t = 0; t < 20 && !menuBtn(); t++) {
        const tab = [...document.querySelectorAll('div,span,button,a,p')].find(e => e.textContent.trim() === 'Matches');
        if (tab) tab.click();
        await W(500);
      }
      if (menuBtn()) {
        menuBtn().click();
        await W(600);
        const item = [...document.querySelectorAll('[role=menu] button,[role=menuitem]')].find(e => e.textContent.trim() === 'Add Matches');
        if (item) item.click();
        for (let t = 0; t < 30 && !/\/match\/new/.test(location.pathname); t++) await W(300);
        await W(1500);
      }
    }
    if (!/\/clubs\/\d+\/match\/new/.test(location.pathname))
      return done('Open your club first', 'On DUPR go to Clubs → your club (or straight to Matches → Add Matches), then tap the bookmark again.', 'bad');

    const api = (method, path, body) => fetch(C.u + path, {
      method, headers: { 'x-desk-key': C.k, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    }).then(r => { if (!r.ok) throw new Error('database said ' + r.status); return r.json(); });

    show('Loading matches…', 'Reading your session from Open Play Desk.');
    const { queue, sent } = await api('GET', '/dupr' + (C.s ? '?sid=' + encodeURIComponent(C.s) : ''));
    if (!queue || !queue.matches || !queue.matches.length)
      return done('No matches to send', 'Record some results with scores in Open Play Desk first. The desk sends them here automatically.', 'bad');
    const left = queue.matches.filter(m => !sent.includes(m.id));
    if (!left.length) return done('All sent', 'All ' + queue.matches.length + ' matches from "' + esc(queue.event) + '" are already in DUPR.', 'ok');
    const day = left[0].d;
    const batch = left.filter(m => m.d === day).slice(0, BATCH);

    // ---------- DUPR form helpers ----------
    const setV = (i, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, v);
      i.dispatchEvent(new Event('input', { bubbles: true }));
      i.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const labels = () => [...document.querySelectorAll('span,div,h2,h3,p')].filter(e => /^Match \d+$/.test(e.textContent.trim()) && e.children.length === 0);
    const card = n => {
      let p = labels().find(e => e.textContent.trim() === 'Match ' + n);
      while (p && !(p.querySelectorAll && p.querySelectorAll('input[placeholder="Event Name"]').length === 1)) p = p.parentElement;
      return p;
    };
    const scores = c => [...c.querySelectorAll('input')].filter(i => i.type === 'text' && !i.placeholder && !/\//.test(i.value));
    const names = c => [...c.querySelectorAll('span')].map(s => s.textContent.replace(/\s+/g, ' ').trim())
      .filter(t => /[a-z]{3}/i.test(t) && !/^(Event|Location|Date|Team \d|Score|Game \d|Standard|Rally|Search Player)$|Add yourself|^Match \d/.test(t));

    if (labels().length !== 1 || (card(1) && names(card(1)).length))
      return done('Start from a fresh form', 'Reload this page so the form has a single empty match, then tap the bookmark again.', 'bad');

    async function pick(c, name) {
      const slot = [...c.querySelectorAll('span')].find(e => e.textContent.trim() === 'Search Player');
      if (!slot) return false;
      slot.closest('.cursor-pointer').click();
      await W(300);
      const inp = document.activeElement;
      if (!inp || inp.placeholder !== 'Search by player name') return false;
      setV(inp, name);
      for (let t = 0; t < 40; t++) {
        await W(200);
        const hit = [...document.querySelectorAll('.p-4.cursor-pointer')].find(e => [...e.querySelectorAll('span')].some(x => N(x.textContent) === N(name)));
        if (hit) { hit.click(); await W(300); return true; }
      }
      document.body.click();
      return false;
    }

    // ---------- match 1: event, location, date ----------
    show('Filling…', 'Event, location and date.');
    const c1 = card(1);
    setV(c1.querySelector('input[placeholder="Event Name"]'), queue.event || 'Open Play');
    const locIn = c1.querySelector('input[placeholder="Location"]');
    let locPicked = '';
    if (queue.loc) {
      locIn.focus();
      setV(locIn, queue.loc);
      for (let t = 0; t < 30 && !locPicked; t++) {
        await W(200);
        const opt = document.querySelector('li[role=option]');
        if (opt) { locPicked = opt.textContent.trim(); opt.click(); }
      }
      await W(500);
    }
    const [y, mo, d] = String(day).split('-');
    const dateIn = [...c1.querySelectorAll('input')].find(i => /^\d+\/\d+\/\d{4}$/.test(i.value));
    if (dateIn && y) {
      dateIn.focus();
      setV(dateIn, mo + '/' + d + '/' + y);
      dateIn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      dateIn.blur();
      await W(300);
    }

    // ---------- players and scores ----------
    for (let k = 0; k < batch.length; k++) {
      const m = batch[k];
      show('Filling…', 'Match ' + (k + 1) + ' of ' + batch.length + '.');
      let c = card(k + 1);
      if (!c) {
        const add = [...document.querySelectorAll('button,div')].find(e => e.textContent.trim() === 'Add Another Match' && e.children.length === 0);
        add.click();
        await W(700);
        c = card(k + 1);
      }
      for (const nm of m.a.concat(m.b)) {
        if (!(await pick(c, nm)))
          return done('Stopped at match ' + (k + 1), 'DUPR could not find <b>' + esc(nm) + '</b>. Check that this name matches the player\'s DUPR name exactly (Players tab in the desk) and that they are in your club. Reload this page and tap the bookmark again.', 'bad');
      }
      const sc = scores(c);
      setV(sc[0], String(m.sa));
      setV(sc[1], String(m.sb));
      await W(150);
    }

    // ---------- check what landed in the form ----------
    const bad = [];
    batch.forEach((m, k) => {
      const c = card(k + 1);
      const o = c ? names(c).map(N) : [];
      const sc = c ? scores(c).slice(0, 2).map(i => i.value) : [];
      const A = new Set(o.slice(0, 2)), B = new Set(o.slice(2, 4));
      if (!(o.length === 4 && m.a.every(x => A.has(N(x))) && m.b.every(x => B.has(N(x))) && sc[0] == m.sa && sc[1] == m.sb)) bad.push(k + 1);
    });
    const dates = [...new Set([...document.querySelectorAll('input')].filter(i => /^\d+\/\d+\/\d{4}$/.test(i.value)).map(i => i.value))];
    const rows = batch.map((m, k) => '<div style="opacity:.9;margin-top:4px">' + (k + 1) + '. ' + esc(m.a.join(' & ')) + ' <b>' + m.sa + '–' + m.sb + '</b> ' + esc(m.b.join(' & ')) + '</div>').join('');
    if (bad.length)
      return done('Check before submitting', 'These matches did not fill correctly: ' + bad.join(', ') + '. Fix them by hand or reload and try again.' + rows, 'bad');

    const after = left.length - batch.length;
    const what = batch.length + (batch.length === 1 ? ' match' : ' matches') + ' filled for ' + esc(dates.join(', ')) + (locPicked ? ' at ' + esc(locPicked) : '');
    const more = after ? '<div style="margin-top:6px">' + after + ' more left after this batch.</div>' : '';
    const metaOk = dates.length === 1 && (!queue.loc || locPicked);
    if (C.auto !== false && metaOk) {
      // Everything checked out: count down, then press Submit Matches and confirm, unless stopped.
      let stop = false;
      for (let s = 3; s > 0 && !stop; s--) {
        show('Submitting in ' + s + '…', what + '. Everything checked out.<div style="margin-top:8px"><button id="opd-stop" style="background:#ffe100;color:#000;border:0;border-radius:999px;padding:6px 14px;font-weight:700;cursor:pointer">Stop</button></div>' + more + rows);
        box.querySelector('#opd-stop').onclick = () => { stop = true; };
        await W(1000);
      }
      if (stop) {
        show('Stopped: check, then press Submit Matches', what + '. Nothing was submitted. Fix anything that looks wrong, then press <b>Submit Matches</b> yourself. This box still marks them as sent once DUPR confirms.' + more + rows);
      } else {
        show('Submitting…', what + '.' + rows);
        const sub = [...document.querySelectorAll('button')].find(e => e.textContent.trim() === 'Submit Matches');
        if (sub) {
          window.scrollTo(0, 0);
          sub.click();
          let confirm = null;
          for (let t = 0; t < 20 && !confirm; t++) { await W(250); confirm = [...document.querySelectorAll('button')].filter(e => e.textContent.trim() === (C.dry ? 'Cancel' : 'Submit')).pop(); }
          if (confirm) confirm.click();
          if (C.dry) return done('Dry run', 'Reached DUPR\'s Submit dialog and pressed Cancel. Nothing was submitted.', 'ok');
          if (!confirm) show('Press Submit in DUPR\'s box', 'DUPR\'s confirm box did not respond. Press <b>Submit</b> yourself.' + rows);
        } else {
          show('Press Submit Matches', what + '. I could not find the Submit Matches button, so press it yourself.' + more + rows);
        }
      }
    } else {
      show('Ready: press Submit Matches', what
        + '. Check them, then press <b>Submit Matches</b> at the top. This box marks them as sent once DUPR confirms.'
        + (metaOk ? '' : '<div style="margin-top:6px;color:#ffe100">Check the date and location on Match 1 before submitting.</div>') + more + rows);
    }

    // ---------- wait for DUPR's answer, then mark sent ----------
    const t0 = Date.now();
    while (Date.now() - t0 < 30 * 60 * 1000) {
      await W(1000);
      const txt = document.body.innerText;
      if (/Matches have been submitted/i.test(txt)) {
        await api('POST', '/dupr', { sid: queue.sid, ids: batch.map(m => m.id) });
        return done('Sent ' + batch.length + ' matches', after
          ? 'Marked as sent in Open Play Desk. ' + after + ' left: go back to Add Matches and tap the bookmark again.'
          : 'All matches from this session are now in DUPR.', 'ok');
      }
      if (/went wrong|Oops/i.test(txt) && !/Matches have been submitted/i.test(txt))
        return done('DUPR did not accept them', 'DUPR showed an error, so nothing was marked as sent. Wait a few minutes, reload this page and tap the bookmark again.', 'bad');
    }
    done('Timed out', 'Nothing was marked as sent. Tap the bookmark again on a fresh Add Matches page.', 'bad');
  } catch (e) {
    done('Something went wrong', esc(e.message || e) + '. Nothing was marked as sent.', 'bad');
  }
})();
