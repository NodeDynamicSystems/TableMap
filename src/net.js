/* Table Map online play.
   The app talks to "capabilities" through window.claude.use(name). Inside the app those
   come from Firebase, and every game lives under games/{INVITE CODE}:
     db     -> games/{code}/live/*     the shared map (only the DM writes)
     room   -> games/{code}/events     moves, rolls, attacks, doors, effects
     user   -> whether this device is the DM of the game
     assets -> Storage games/{code}/uploads (DM's map pictures and portraits)
   One person hosts and becomes the DM. Everyone else joins with the invite code.
   With no Firebase config the app runs on this device only. */
(function () {
  var cfg = window.FIREBASE_CONFIG, FB = window.TMFB;
  var online = !!(cfg && cfg.apiKey && FB);
  var KEY = 'tm-game';
  var ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  function getGame() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
  function setGame(g) { try { if (g) { localStorage.setItem(KEY, JSON.stringify(g)); sessionStorage.setItem('tm-go', '1'); rememberGame(g); } else { localStorage.removeItem(KEY); sessionStorage.removeItem('tm-go'); } } catch (e) {} }
  function gamesGet() { try { return JSON.parse(localStorage.getItem('tm-games') || '[]'); } catch (e) { return []; } }
  function rememberGame(g) {
    var list = gamesGet().filter(function (x) { return !(x.code === g.code && x.role === g.role && !!x.offline === !!g.offline && (x.save || '') === (g.save || '')); });
    var sv = ''; try { sv = localStorage.getItem('tm-save') || ''; } catch (e) {}
    var saves = []; try { saves = JSON.parse(localStorage.getItem('tm-saves') || '[]'); } catch (e) {}
    var sn = (saves.find(function (v) { return v.id === sv; }) || {}).n || 'Main save';
    list.unshift({ code: g.code || '', role: g.role, name: g.name || '', offline: !!g.offline, save: g.role === 'dm' ? sv : '', sn: g.role === 'dm' ? sn : '', at: Date.now() });
    try { localStorage.setItem('tm-games', JSON.stringify(list.slice(0, 12))); } catch (e) {}
  }
  function reloadTo(h) { try { history.replaceState(null, '', location.pathname + location.search + h); } catch (e) { location.hash = h; } location.reload(); }
  var game = getGame(), hash = location.hash;
  var went = false; try { went = sessionStorage.getItem('tm-go') === '1'; } catch (e) {}
  if (!went && hash !== '#tv') game = null;
  window.TM_ME = { name: (game && game.name) || '', code: (game && game.code) || '' };

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});

  if (game) {
    var want = game.role === 'dm' ? (hash === '#tv' ? '#tv' : '') : game.role === 'codm' ? '#codm' : game.role === 'table' ? '#table' : '#play';
    if (hash !== want) { reloadTo(want); return; }
  }

  var impl = {}, base = null;
  function boot() {
    if (base) return base;
    base = (async function () {
      var app = FB.initializeApp(cfg), db = FB.getFirestore(app);
      // initializeAuth (not getAuth) so sign-in works inside the iOS app's web view.
      var auth = FB.initializeAuth(app, { persistence: [FB.indexedDBLocalPersistence, FB.browserLocalPersistence] });
      var user = await new Promise(function (res, rej) {
        var first = true;
        FB.onAuthStateChanged(auth, function (u) {
          if (u) { res(u); return; }
          if (first) { first = false; FB.signInAnonymously(auth).catch(rej); }
        });
      });
      return { app: app, auth: auth, db: db, user: user };
    })();
    return base;
  }

  async function start() {
    var b = await boot(), F = FB, db = b.db, user = b.user, code = game.code;
    var P = function (p) { return 'games/' + code + '/' + p; };
    var gsnap = await F.getDoc(F.doc(db, 'games', code));
    if (!gsnap.exists()) { setGame(null); alert('That game has ended or the code is wrong. Pick another game.'); reloadTo(''); return; }
    var isDM = gsnap.data().dm === user.uid;
    if (game.role === 'dm' && !isDM) { game.role = 'player'; setGame(game); reloadTo('#play'); return; }
    var isCo = false;
    if (!isDM && game.role === 'codm') { try { var ms = await F.getDoc(F.doc(db, P('members/' + user.uid))); isCo = ms.exists() && ms.data().role === 'codm'; } catch (e) {} }
    if (game.role === 'codm' && !isCo) { setGame(null); alert('Your co-DM access was removed. Ask your DM for a new co-DM code.'); reloadTo(''); return; }
    impl.user = {
      canEdit: async function () { return isDM || isCo; },
      isOwner: async function () { return isDM; },
      id: async function () { return user.uid; }
    };
    impl.db = {
      doc: function (path) {
        var ref = F.doc(db, P(path));
        return {
          set: function (data) { return F.setDoc(ref, data); },
          get: async function () { var s = await F.getDoc(ref); return { exists: s.exists(), data: function () { return s.data(); } }; },
          onSnapshot: function (next, err) { return F.onSnapshot(ref, function (s) { next({ exists: s.exists(), data: function () { return s.data(); } }); }, err || function () {}); }
        };
      }
    };
    var handlers = {}, seen = new Set(), evCol = F.collection(db, P('events'));
    var since = F.Timestamp.fromMillis(Date.now() - 10000);
    F.onSnapshot(F.query(evCol, F.where('at', '>', since), F.orderBy('at')), function (snap) {
      snap.docChanges().forEach(function (ch) {
        if (ch.type !== 'added' || seen.has(ch.doc.id)) return;
        seen.add(ch.doc.id);
        var d = ch.doc.data();
        var data = d.data && typeof d.data === 'object' ? Object.assign({}, d.data, { _uid: d.uid }) : d.data;
        (handlers[d.topic] || []).forEach(function (fn) { try { fn({ topic: d.topic, data: data }); } catch (e) {} });
      });
    }, function () {});
    impl.room = {
      emit: function (topic, data) { return F.addDoc(evCol, { topic: topic, data: data === undefined ? null : data, at: F.serverTimestamp(), uid: user.uid }); },
      on: function (topic, fn) { (handlers[topic] = handlers[topic] || []).push(fn); return function () { handlers[topic] = (handlers[topic] || []).filter(function (f) { return f !== fn; }); }; }
    };
    if (isDM && cfg.storageBucket && cfg.useStorage) {
      var storage = F.getStorage(b.app);
      impl.assets = {
        upload: async function (blob) {
          var ext = (blob.type.split('/')[1] || 'bin').replace(/[^a-z0-9]/g, '');
          var r = F.ref(storage, P('uploads/' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.' + ext));
          await F.uploadBytes(r, blob, { contentType: blob.type });
          return { id: r.fullPath, url: await F.getDownloadURL(r), sizeBytes: blob.size, contentType: blob.type };
        }
      };
    }
    var mapsCol = F.collection(db, P('maps'));
    impl.tmgame = {
      role: isDM ? 'dm' : isCo ? 'codm' : game.role, code: code, uid: user.uid,
      sendMap: function (name, j) { return F.setDoc(F.doc(mapsCol, 'm' + Date.now()), { n: String(name).slice(0, 60), j: j, by: game.name || 'Co-DM', at: F.serverTimestamp() }); },
      onMaps: function (cb) { if (!isDM && !isCo) return function () {}; return F.onSnapshot(mapsCol, function (snap) { var a = []; snap.forEach(function (d) { var v = d.data(); a.push({ id: d.id, n: v.n, by: v.by, j: v.j }); }); cb(a); }, function () {}); },
      dropMap: function (id) { return F.deleteDoc(F.doc(mapsCol, id)); },
      makeCoCode: async function () {
        if (!isDM) throw new Error('Only the DM');
        for (var i = 0; i < 6; i++) { var cc = ''; for (var k = 0; k < 8; k++) cc += ABC[Math.floor(Math.random() * ABC.length)]; var r = F.doc(db, 'cocodes', cc); if ((await F.getDoc(r)).exists()) continue; await F.setDoc(r, { game: code, at: F.serverTimestamp() }); return cc; }
        throw new Error('No code');
      },
      dropCoCode: function (cc) { return F.deleteDoc(F.doc(db, 'cocodes', cc)); },
      kick: async function (uid) { try { await F.deleteDoc(F.doc(db, P('members/' + uid))); } catch (e) {} },
      removeCoDMs: async function () { for (var m of (window.TM_MEMBERS || [])) if (m.role === 'codm') await F.deleteDoc(F.doc(db, P('members/' + m.uid))); }
    };
    if (isDM) F.onSnapshot(F.collection(db, P('members')), function (snap) {
      var list = [], all = []; snap.forEach(function (d) { var v = d.data(); all.push({ uid: d.id, name: v.name || 'Player', role: v.role }); list.push((v.name || 'Player') + (v.role === 'table' ? ' (table screen)' : v.role === 'codm' ? ' (co-DM)' : '')); });
      window.TM_MEMBERS = all; window.TM_TABLES = new Set(all.filter(function (m) { return m.role === 'table'; }).map(function (m) { return m.uid; }));
      window.TM_CODMS = new Set(all.filter(function (m) { return m.role === 'codm'; }).map(function (m) { return m.uid; }));
      members = list; drawBar(); try { dispatchEvent(new Event('tm-members')); } catch (e) {}
    }, function () {});
  }

  var ready = online && game && game.code ? start() : Promise.resolve();
  ready.catch(function (e) { console.error(e); });
  window.claude = { use: function (name) { return ready.then(function () { return impl[name] || null; }, function () { return null; }); } };

  /* ---------- lobby ---------- */
  var members = [];
  function el(html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function newCode() { var s = ''; for (var i = 0; i < 6; i++) s += ABC[Math.floor(Math.random() * ABC.length)]; return s; }
  function cleanCode(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); }

  function showLobby() {
    var css = el('<style>' +
      '#lobby{position:fixed;inset:0;z-index:100;background:radial-gradient(circle at 50% 20%,#2a2232,#0d0b10);color:#ece6dc;display:grid;place-items:center;padding:max(16px,env(safe-area-inset-top)) 16px max(16px,env(safe-area-inset-bottom));overflow:auto;font:17px/1.4 "Alegreya Sans",system-ui,sans-serif}' +
      '#lobby .lb{width:min(460px,100%);display:grid;gap:14px}' +
      '#lobby h1{font:700 34px Cinzel,Georgia,serif;margin:0;text-align:center;letter-spacing:.02em}' +
      '#lobby .sub{text-align:center;color:#b9afc4;margin:-6px 0 4px}' +
      '#lobby .card{background:rgba(255,255,255,.05);border:1px solid #3a3342;border-radius:16px;padding:16px;display:grid;gap:10px}' +
      '#lobby label{display:grid;gap:4px;font-weight:700}' +
      '#lobby input{min-height:50px;border-radius:12px;border:1px solid #4a4252;background:#141118;color:#fff;padding:0 14px;font:600 19px inherit;font-family:inherit}' +
      '#lobby #lcode{text-transform:uppercase;letter-spacing:.3em;text-align:center;font-size:24px}' +
      '#lobby button{min-height:54px;border-radius:12px;border:1px solid #4a4252;background:#27222d;color:#fff;font:700 18px inherit;font-family:inherit;cursor:pointer}' +
      '#lobby button.pri{background:#3fd0b6;color:#0b1d1a;border-color:transparent}' +
      '#lobby select{width:100%;min-height:44px;border-radius:10px;font:inherit;font-size:17px;background:#141118;color:#fff;border:1px solid #4a4252}#lobby label{display:block;margin-top:8px}' +
      '#lobby .row{display:grid;grid-template-columns:1fr 1fr;gap:8px}' +
      '#lobby small{color:#b9afc4}#lobby .err{color:#ff8a7a;min-height:1.2em;text-align:center}' +
      '#lobby .link{background:none;border:0;color:#b9afc4;text-decoration:underline;min-height:40px;font-weight:600}' +
      '</style>');
    var ui = el('<div id="lobby" role="dialog" aria-label="Start or join a game"><div class="lb">' +
      '<h1>Table Map</h1><p class="sub">Pick a game to play, or start a new one.</p>' +
      '<div class="card" id="lgames" hidden><b>Your games</b><div id="lglist" style="display:grid;gap:8px"></div></div>' +
      '<div class="card"><label>Your name<input id="lname" autocomplete="nickname" maxlength="30" placeholder="Vincent"></label></div>' +
      '<div class="card"><button class="pri" id="lhost">Host a game (I\'m the DM)</button><small>You run the map and get an invite code to share.</small>' +
      '<label>Save<select id="lsave"></select></label><label>New save name (optional)<input id="lsnew" maxlength="40" placeholder="Friday group"></label>' +
      '<label>Private world PIN (optional)<input id="lwpin" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="4 digits"></label><small>Each save keeps its own maps, heroes and world.</small></div>' +
      '<div class="card"><label>Invite code<input id="lcode" maxlength="8" inputmode="text" autocapitalize="characters" autocomplete="off" placeholder="ABC123"></label>' +
      '<div class="row"><button class="pri" id="ljoin">Join as a player</button><button id="ltable">Join as the table screen</button></div>' +
      '<small>Table screen: a shared iPad or TV on the table where anyone can move any hero. Got an 8-letter co-DM code? Type it here and tap Join as a player.</small></div>' +
      '<p class="err" id="lerr" role="status"></p>' +
      '<button class="link" id="loff">Play on this device only, no invite code</button>' +
      '</div></div>');
    document.head.appendChild(css); document.body.appendChild(ui);
    var $ = function (s) { return ui.querySelector(s); };
    try { $('#lname').value = localStorage.getItem('tm-name') || ''; } catch (e) {}
    var busy = false;
    var gl = gamesGet();
    if (gl.length) {
      $('#lgames').hidden = false;
      $('#lglist').innerHTML = gl.map(function (g, i) {
        var what = g.role === 'dm' ? 'DM · ' + esc(g.sn || 'Main save') + (g.offline ? ' · this device only' : ' · code ' + esc(g.code)) : (g.role === 'codm' ? 'Co-DM' : g.role === 'table' ? 'Table screen' : 'Player') + ' · code ' + esc(g.code);
        return '<div style="display:grid;grid-template-columns:1fr auto auto;gap:6px;align-items:center"><div><b>' + esc(g.role === 'dm' ? (g.sn || 'Main save') : (g.name || 'Player') + ' in ' + g.code) + '</b><br><small>' + what + '</small></div><button class="pri" data-g="' + i + '" style="min-height:44px;padding:0 14px">Play</button><button data-gx="' + i + '" aria-label="Forget this game" style="min-height:44px;padding:0 12px">✕</button></div>';
      }).join('');
      $('#lglist').addEventListener('click', function (e) {
        var b = e.target.closest('[data-g],[data-gx]'); if (!b) return;
        if (b.dataset.gx) { var l = gamesGet(); l.splice(+b.dataset.gx, 1); try { localStorage.setItem('tm-games', JSON.stringify(l)); } catch (er) {} b.parentNode.remove(); return; }
        var g = gl[+b.dataset.g]; if (!g) return;
        if (g.role === 'dm') { try { if (g.save) localStorage.setItem('tm-save', g.save); else localStorage.removeItem('tm-save'); } catch (er) {} }
        var gg = g.offline ? { role: 'dm', offline: true, name: g.name } : { code: g.code, role: g.role, name: g.name };
        setGame(gg); reloadTo(g.role === 'dm' ? '' : g.role === 'codm' ? '#codm' : g.role === 'table' ? '#table' : '#play');
      });
    }
    var saves = []; try { saves = JSON.parse(localStorage.getItem('tm-saves') || '[]'); } catch (e) {}
    if (!saves.some(function (v) { return v.id === ''; })) saves.unshift({ id: '', n: 'Main save' });
    var curSave = ''; try { curSave = localStorage.getItem('tm-save') || ''; } catch (e) {}
    $('#lsave').innerHTML = saves.map(function (v) { return '<option value="' + v.id + '"' + (v.id === curSave ? ' selected' : '') + '>' + String(v.n).replace(/[<>&"]/g, '') + '</option>'; }).join('');
    function pickSave() {
      var id = $('#lsave').value, nn = $('#lsnew').value.trim().slice(0, 40);
      if (nn) { id = 's' + Date.now().toString(36); saves.push({ id: id, n: nn }); try { localStorage.setItem('tm-saves', JSON.stringify(saves)); } catch (e) {} }
      try { if (id) localStorage.setItem('tm-save', id); else localStorage.removeItem('tm-save'); } catch (e) {}
      var pin = $('#lwpin').value.trim();
      if (/^\d{4}$/.test(pin)) try { localStorage.setItem(id ? 'tm-wpin@' + id : 'tm-wpin', pin); } catch (e) {}
    }
    function err(m) { $('#lerr').textContent = m || ''; }
    function name() { var n = $('#lname').value.trim().slice(0, 30); try { localStorage.setItem('tm-name', n); } catch (e) {} return n; }
    function lock(on, msg) { busy = on; ui.querySelectorAll('button').forEach(function (b) { b.disabled = on; }); err(msg || ''); }
    $('#lhost').addEventListener('click', async function () {
      if (busy) return; var n = name(); pickSave(); lock(true, 'Making your game…');
      try {
        var b = await boot();
        for (var i = 0; i < 6; i++) {
          var code = newCode(), ref = FB.doc(b.db, 'games', code);
          var s = await FB.getDoc(ref); if (s.exists()) continue;
          await FB.setDoc(ref, { dm: b.user.uid, name: n || 'Dungeon Master', at: FB.serverTimestamp() });
          setGame({ code: code, role: 'dm', name: n }); reloadTo(''); return;
        }
        lock(false, 'Could not make a code. Try again.');
      } catch (e) { lock(false, 'Could not reach the game server. Check your connection and try again.'); }
    });
    async function join(asTable) {
      if (busy) return; var code = cleanCode($('#lcode').value), n = name();
      if (code.length === 8) return joinCo(code, n);
      if (code.length !== 6) return err('Type the 6-letter code from your DM.');
      if (!n && !asTable) return err('Type your name first.');
      lock(true, 'Joining…');
      try {
        var b = await boot(), g = await FB.getDoc(FB.doc(b.db, 'games', code));
        if (!g.exists()) return lock(false, 'No game has that code. Check it with your DM.');
        var dm = g.data().dm === b.user.uid;
        if (!dm) await FB.setDoc(FB.doc(b.db, 'games', code, 'members', b.user.uid), { name: n || 'Table', role: asTable ? 'table' : 'player', at: FB.serverTimestamp() });
        setGame({ code: code, role: dm ? 'dm' : asTable ? 'table' : 'player', name: n });
        reloadTo(dm ? '' : asTable ? '#table' : '#play');
      } catch (e) { lock(false, 'Could not join. Check the code and your connection.'); }
    }
    async function joinCo(cc, n) {
      if (!n) return err('Type your name first.');
      lock(true, 'Joining as co-DM…');
      try {
        var b = await boot(), c = await FB.getDoc(FB.doc(b.db, 'cocodes', cc));
        if (!c.exists()) return lock(false, 'That co-DM code is not valid. Ask your DM for a new one.');
        var code = c.data().game;
        await FB.setDoc(FB.doc(b.db, 'games', code, 'members', b.user.uid), { name: n, role: 'codm', cc: cc, at: FB.serverTimestamp() });
        setGame({ code: code, role: 'codm', name: n }); reloadTo('#codm');
      } catch (e) { lock(false, 'Could not join as co-DM. Check the code and your connection.'); }
    }
    $('#ljoin').addEventListener('click', function () { join(false); });
    $('#ltable').addEventListener('click', function () { join(true); });
    $('#lcode').addEventListener('input', function (e) { e.target.value = cleanCode(e.target.value); });
    $('#loff').addEventListener('click', function () { pickSave(); setGame({ role: 'dm', offline: true }); reloadTo(''); });
  }

  /* ---------- in-game bar: invite code, players, leave ---------- */
  function home() { try { sessionStorage.removeItem('tm-go'); } catch (e) {} reloadTo(''); }
  function leave() {
    if (!confirm(game.role === 'dm' ? 'Leave this game? Your maps stay on this device. Players stay connected to the code until you host again.' : 'Leave this game?')) return;
    setGame(null); reloadTo('');
  }
  async function share() {
    var text = 'Join my D&D game in Table Map. Invite code: ' + game.code;
    try { if (navigator.share) { await navigator.share({ title: 'Table Map invite', text: text }); return; } } catch (e) { return; }
    try { await navigator.clipboard.writeText(game.code); alert('Copied the code ' + game.code); } catch (e) { alert('Invite code: ' + game.code); }
  }
  function drawBar() {
    if (!game || game.offline) return;
    if (game.role === 'dm' || game.role === 'codm') {
      var h = document.querySelector('header'); if (!h) return;
      var b = document.getElementById('tmcode');
      if (!b) { b = el('<button class="b" id="tmcode" type="button"></button>'); h.insertBefore(b, document.getElementById('helpbtn')); b.addEventListener('click', share); }
      b.textContent = (game.role === 'codm' ? 'Co-DM · game ' : 'Invite code ') + game.code;
      var st = document.getElementById('livestat');
      if (st) {
        if (game.role !== 'codm') st.textContent = 'Game ' + game.code + '. ' + (members.length ? members.length + ' joined: ' + members.join(', ') + '.' : 'Nobody has joined yet. Share the invite code.');
        var row = document.getElementById('tmrow');
        if (!row) { row = el('<div class="row" id="tmrow"><button class="b pri" type="button" id="tmshare">Share invite code</button><button class="b" type="button" id="tmleave">Leave game</button></div>'); st.parentNode.insertBefore(row, st.nextSibling); row.querySelector('#tmshare').addEventListener('click', share); row.querySelector('#tmleave').addEventListener('click', leave); }
        if (game.role === 'codm') { var sb = document.getElementById('tmshare'); if (sb) sb.hidden = true; }
      }
    } else {
      var pb = document.getElementById('pbar'); if (!pb || document.getElementById('tmleave')) return;
      var lb = el('<button type="button" id="tmleave">Leave game</button>'); pb.appendChild(lb); lb.addEventListener('click', leave);
      var tag = el('<button type="button" id="tmtag" aria-label="Game code">Game ' + esc(game.code) + '</button>'); pb.appendChild(tag); tag.addEventListener('click', share);
    }
  }
  function onReady() {
    if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) {
      // In the iOS app there is no second window: use the player view and AirPlay it to a TV.
      var tvb = document.getElementById('opentv'); if (tvb) tvb.style.display = 'none';
      var ph = document.getElementById('playhere'); if (ph) ph.textContent = 'Player view (AirPlay it to a TV)';
    }
    if (online && !game && hash !== '#tv') showLobby();
    if (game && hash !== '#tv' && !document.getElementById('tmhome')) {
      var hb = el('<button type="button" id="tmhome" aria-label="Home: switch game" style="position:fixed;left:8px;bottom:8px;z-index:70;min-height:40px;border-radius:999px;border:1px solid #4a4252;background:rgba(20,16,24,.85);color:#fff;padding:0 12px;font:600 14px sans-serif">🏠 Games</button>');
      document.body.appendChild(hb); hb.addEventListener('click', function () { if (confirm('Go back to the game list? This game stays saved.')) home(); });
    }
    drawBar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onReady); else onReady();
})();
