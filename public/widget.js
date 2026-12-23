(function () {
  'use strict';
  if (window.__siteChatLoaded) return;
  window.__siteChatLoaded = true;

  var script = document.currentScript;
  var BASE = script.src.replace(/\/widget\.js.*$/, '');
  var cfg = {
    title: script.getAttribute('data-title') || 'Онлайн-консультант',
    greeting: script.getAttribute('data-greeting') || 'Здравствуйте! Чем могу помочь?',
    color: script.getAttribute('data-color') || '#255f6c',
    accent: script.getAttribute('data-accent') || '#60ab9e',
    button: script.getAttribute('data-button-color') || '#ff7a1a',
    hours: script.getAttribute('data-hours') || '8-18',
    days: script.getAttribute('data-days') || '1-5',
    position: script.getAttribute('data-position') === 'left' ? 'left' : 'right',
  };

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem('sitechat_' + key);
      localStorage.setItem('sitechat_' + key, value);
    } catch (e) {}
    return null;
  }

  var visitor = store('visitor');
  if (!visitor || !/^[A-Za-z0-9_-]{16,64}$/.test(visitor)) {
    var bytes = new Uint8Array(18);
    (window.crypto || window.msCrypto).getRandomValues(bytes);
    visitor = Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    store('visitor', visitor);
  }
  var lastId = 0;
  var seen = Number(store('seen') || 0);
  var started = store('started') === '1';
  var polling = false;
  var isOpen = false;

  var host = document.createElement('div');
  host.style.cssText = 'position:fixed;z-index:2147483000;bottom:0;' + cfg.position + ':0;';
  var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
  var side = cfg.position;

  // Цвет cfg.color с прозрачностью a (для стеклянных градиентов и теней).
  function tint(a) {
    var h = cfg.color.replace('#', '');
    if (h.length === 3) h = h.replace(/./g, '$&$&');
    var n = parseInt(h, 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  root.innerHTML =
    '<style>' +
    ':host,*{box-sizing:border-box}' +
    '.glass{background:rgba(255,255,255,.55);-webkit-backdrop-filter:blur(24px) saturate(180%);backdrop-filter:blur(24px) saturate(180%);border:1px solid rgba(255,255,255,.65);box-shadow:inset 0 1px 0 rgba(255,255,255,.8),0 12px 40px rgba(20,30,60,.18)}' +
    '.btn{position:fixed;bottom:20px;' + side + ':20px;width:62px;height:62px;border-radius:50%;cursor:pointer;color:#fff;display:flex;align-items:center;justify-content:center;transition:transform .2s;background:linear-gradient(145deg,#ffb15c,' + cfg.button + ');-webkit-backdrop-filter:blur(16px) saturate(180%);backdrop-filter:blur(16px) saturate(180%);border:1px solid rgba(255,255,255,.55);box-shadow:inset 0 1px 1px rgba(255,255,255,.7),inset 0 -6px 14px rgba(0,0,0,.12),0 10px 28px rgba(255,122,26,.5)}' +
    '.btn:hover{transform:scale(1.08)}' +
    '.btn::before,.btn::after{content:"";position:absolute;inset:-1px;border-radius:50%;border:2px solid ' + cfg.button + ';z-index:-1;animation:sc-pulse 2.6s ease-out infinite}' +
    '.btn::after{animation-delay:1.3s}' +
    '.btn.shake{animation:sc-shake .8s ease}' +
    // Непрочитанный ответ: кнопка «зовёт» красными кольцами, чаще покачивается.
    '.btn.alert::before,.btn.alert::after{border-color:#ff3b30;animation-duration:1.4s}' +
    '.btn.alert::after{animation-delay:.7s}' +
    '.badge.pop{animation:sc-badge .5s ease}' +
    '@keyframes sc-badge{0%{transform:scale(.3)}60%{transform:scale(1.35)}100%{transform:scale(1)}}' +
    '@keyframes sc-pulse{0%{transform:scale(1);opacity:.9}100%{transform:scale(1.8);opacity:0}}' +
    '@keyframes sc-shake{0%,100%{transform:rotate(0)}15%{transform:rotate(-14deg) scale(1.1)}30%{transform:rotate(12deg) scale(1.1)}45%{transform:rotate(-10deg)}60%{transform:rotate(8deg)}75%{transform:rotate(-4deg)}}' +
    '@keyframes sc-pop{0%{opacity:0;transform:translateY(16px) scale(.92)}70%{transform:translateY(-3px) scale(1.01)}100%{opacity:1;transform:none}}' +
    '@keyframes sc-dot{0%,100%{opacity:1}50%{opacity:.35}}' +
    '.btn svg{width:28px;height:28px;fill:currentColor;filter:drop-shadow(0 1px 2px rgba(0,0,0,.2))}' +
    '.badge{position:absolute;top:-3px;right:-3px;min-width:21px;height:21px;padding:0 6px;border-radius:11px;background:#ff3b30;color:#fff;border:2px solid rgba(255,255,255,.9);font:600 11px/17px -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;text-align:center;display:none}' +
    '.panel{position:fixed;bottom:96px;' + side + ':20px;width:370px;max-width:calc(100vw - 32px);height:540px;max-height:calc(100vh - 120px);border-radius:28px;display:none;flex-direction:column;overflow:hidden;font:14px/1.45 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;color:#1c1c1e;animation:sc-pop .35s ease}' +
    '.panel.open{display:flex}' +
    '.head{padding:16px 18px;display:flex;align-items:center;justify-content:space-between;font-weight:600;font-size:16px;border-bottom:1px solid rgba(255,255,255,.5);background:linear-gradient(180deg,rgba(255,255,255,.5),rgba(255,255,255,.15))}' +
    '.head .title::before{content:"";display:inline-block;width:9px;height:9px;border-radius:50%;background:#34c759;box-shadow:0 0 8px #34c759;margin-right:9px;vertical-align:1px;animation:sc-dot 1.6s infinite}' +
    '.close{width:30px;height:30px;border-radius:50%;border:1px solid rgba(255,255,255,.7);background:rgba(255,255,255,.5);color:#3a3a3c;font-size:20px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center}' +
    '.list{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:8px}' +
    '.msg{max-width:82%;padding:9px 14px;border-radius:20px;word-wrap:break-word;overflow-wrap:anywhere;white-space:normal}' +
    '.op{align-self:flex-start;background:rgba(255,255,255,.75);border:1px solid rgba(255,255,255,.8);box-shadow:0 2px 8px rgba(0,0,0,.05);border-bottom-left-radius:6px}' +
    '.me{align-self:flex-end;background:linear-gradient(145deg,' + cfg.accent + ',' + cfg.color + ');color:#fff;border-bottom-right-radius:6px;white-space:pre-wrap;box-shadow:0 4px 12px ' + tint(.3) + '}' +
    '.msg a{color:inherit;text-decoration:underline}' +
    '.msg img{display:block;max-width:100%;border-radius:14px;margin:2px 0;cursor:zoom-in}' +
    '.msg pre,.msg code{font-family:monospace;background:rgba(0,0,0,.06);border-radius:4px;padding:0 3px}' +
    '.msg blockquote{margin:0;padding-left:8px;border-left:3px solid rgba(0,0,0,.2)}' +
    '.file{display:inline-block;padding:7px 12px;background:rgba(255,255,255,.7);border:1px solid rgba(0,0,0,.06);border-radius:12px;text-decoration:none!important;margin:2px 0}' +
    '.typing{display:flex;gap:4px;align-items:center;padding:12px 14px}' +
    '.typing i{width:7px;height:7px;border-radius:50%;background:' + cfg.accent + ';animation:sc-dot 1.2s infinite}' +
    '.typing i:nth-child(2){animation-delay:.2s}.typing i:nth-child(3){animation-delay:.4s}' +
    '.err{align-self:center;color:#d70015;font-size:12px}' +
    '.form{display:flex;align-items:flex-end;gap:8px;margin:10px;padding:5px 5px 5px 14px;border-radius:24px;background:rgba(255,255,255,.7);border:1px solid rgba(255,255,255,.85);box-shadow:inset 0 1px 2px rgba(0,0,0,.04)}' +
    'textarea{flex:1;border:0;resize:none;padding:8px 0;font:inherit;outline:none;height:38px;max-height:120px;color:#1c1c1e;background:transparent}' +
    '.send{flex:none;width:36px;height:36px;border:0;border-radius:50%;background:linear-gradient(145deg,' + cfg.accent + ',' + cfg.color + ');color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px ' + tint(.35) + '}' +
    '.send svg{width:18px;height:18px;fill:currentColor;margin-left:2px}' +
    '.teaser{position:fixed;bottom:98px;' + side + ':20px;width:290px;max-width:calc(100vw - 40px);color:#1c1c1e;padding:16px 36px 16px 18px;border-radius:24px;border-bottom-' + side + '-radius:8px;font:15px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;cursor:pointer;display:none;animation:sc-pop .5s ease}' +
    '.teaser .who{display:flex;align-items:center;gap:8px;font-size:12px;color:#3a3a3c;margin-bottom:6px}' +
    '.teaser .who i{width:8px;height:8px;border-radius:50%;background:#34c759;box-shadow:0 0 8px #34c759;animation:sc-dot 1.5s infinite}' +
    '.teaser span{display:block;font-weight:600;font-size:17px}' +
    '.teaser u{display:inline-block;margin-top:12px;background:linear-gradient(145deg,#ffb15c,' + cfg.button + ');color:#fff;text-decoration:none;font-weight:600;font-size:13px;padding:8px 16px;border-radius:20px;box-shadow:0 4px 14px rgba(255,122,26,.45)}' +
    '.note{position:fixed;bottom:98px;' + side + ':20px;width:300px;max-width:calc(100vw - 40px);color:#1c1c1e;padding:14px 34px 14px 16px;border-radius:22px;border-bottom-' + side + '-radius:8px;font:14px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;cursor:pointer;display:none;animation:sc-pop .45s ease}' +
    '.note .who{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;color:' + cfg.color + ';margin-bottom:5px}' +
    '.note .who i{width:8px;height:8px;border-radius:50%;background:#ff3b30;box-shadow:0 0 8px #ff3b30;animation:sc-dot 1.2s infinite}' +
    '.note .txt{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}' +
    '.note u{display:inline-block;margin-top:8px;color:' + cfg.color + ';text-decoration:none;font-weight:600;font-size:13px}' +
    '.note b{position:absolute;top:8px;right:12px;font-weight:400;font-size:18px;color:#8e8e93;cursor:pointer}' +
    '.teaser b{position:absolute;top:8px;right:12px;font-weight:400;font-size:18px;color:#8e8e93;cursor:pointer}' +
    '@media (max-width:480px){.panel{' + side + ':0;bottom:0;width:100vw;max-width:100vw;height:100%;max-height:100%;border-radius:0}}' +
    '</style>' +
    '<button class="btn" type="button" aria-label="Открыть чат">' +
    '<svg viewBox="0 0 24 24"><path d="M12 3C6.5 3 2 6.6 2 11c0 2.4 1.3 4.6 3.4 6.1L4.5 21l4.2-2.3c1 .2 2.1.3 3.3.3 5.5 0 10-3.6 10-8s-4.5-8-10-8z"/></svg>' +
    '<span class="badge"></span></button>' +
    '<div class="teaser glass"><div class="who"><i></i>Консультант онлайн</div><span></span><u>Задать вопрос</u><b aria-label="Скрыть">&times;</b></div>' +
    '<div class="note glass" role="status" aria-live="polite"><div class="who"><i></i>Новое сообщение</div><div class="txt"></div><u>Открыть чат →</u><b aria-label="Скрыть">&times;</b></div>' +
    '<div class="panel glass" role="dialog" aria-label="' + cfg.title + '">' +
    '<div class="head"><span class="title"></span><button class="close" type="button" aria-label="Закрыть">&times;</button></div>' +
    '<div class="list"></div>' +
    '<form class="form"><textarea placeholder="Напишите сообщение…" rows="1"></textarea>' +
    '<button class="send" type="submit" aria-label="Отправить"><svg viewBox="0 0 24 24"><path d="M2 21l21-9L2 3v7l15 2-15 2z"/></svg></button></form>' +
    '</div>';

  var $ = function (s) { return root.querySelector(s); };
  var btn = $('.btn'), badge = $('.badge'), panel = $('.panel'), list = $('.list');
  var form = $('.form'), input = $('textarea');
  var teaser = $('.teaser'), note = $('.note'), noteText = $('.note .txt');
  $('.title').textContent = cfg.title;
  teaser.querySelector('span').textContent = cfg.greeting;

  function bubble(cls) {
    var el = document.createElement('div');
    el.className = 'msg ' + cls;
    list.appendChild(el);
    if (typingEl && typingEl.parentNode) list.appendChild(typingEl);
    list.scrollTop = list.scrollHeight;
    return el;
  }

  function fileUrl(f) {
    return BASE + '/api/file?visitor=' + visitor + '&id=' + encodeURIComponent(f.id);
  }

  var typingEl = null, typingTimer = null;
  function setTyping(on) {
    clearTimeout(typingTimer);
    if (on) {
      if (!typingEl) {
        typingEl = document.createElement('div');
        typingEl.className = 'msg op typing';
        typingEl.innerHTML = '<i></i><i></i><i></i>';
      }
      list.appendChild(typingEl);
      list.scrollTop = list.scrollHeight;
      typingTimer = setTimeout(function () { setTyping(false); }, 60000);
    } else if (typingEl && typingEl.parentNode) {
      typingEl.parentNode.removeChild(typingEl);
    }
  }

  var pending = []; // тексты, отправленные с этой страницы и ещё не пришедшие из poll

  function render(m) {
    if (m.id <= lastId) return;
    lastId = m.id;
    if (m.from === 'visitor') {
      // Сообщение уже показано при отправке: не дублируем.
      for (var i = 0; i < pending.length; i++) {
        if (pending[i] === m.text) {
          pending.splice(i, 1);
          return;
        }
      }
      bubble('me').textContent = m.text;
      return;
    }
    setTyping(false);
    var el = bubble('op');
    if (m.file) {
      if (m.file.kind === 'image') {
        var img = document.createElement('img');
        img.src = fileUrl(m.file);
        img.alt = '';
        img.onload = function () { list.scrollTop = list.scrollHeight; };
        img.onclick = function () { window.open(img.src, '_blank'); };
        el.appendChild(img);
      } else {
        var a = document.createElement('a');
        a.className = 'file';
        a.href = fileUrl(m.file);
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = '📎 ' + m.file.name;
        el.appendChild(a);
      }
    }
    if (m.html) {
      var t = document.createElement('div');
      t.innerHTML = m.html; // HTML уже экранирован на сервере
      el.appendChild(t);
    }
  }

  var pendingUnread = 0;
  // live = сообщения пришли сейчас (а не подгрузка истории при открытии страницы).
  function handle(msgs, typing, live) {
    var fresh = msgs.filter(function (m) { return m.from === 'op' && m.id > seen && m.id > lastId; });
    msgs.forEach(render);
    if (typing !== undefined) setTyping(typing);
    if (isOpen && !document.hidden) return markSeen();
    if (!fresh.length) return;
    if (!isOpen) {
      pendingUnread += fresh.length;
      showUnread(fresh[fresh.length - 1]);
    }
    var maxId = fresh[fresh.length - 1].id;
    if (live && Number(store('chimed') || 0) < maxId) {
      store('chimed', String(maxId)); // один звук на все открытые вкладки
      chime();
    }
    if (document.hidden) blinkTitle(true);
  }

  // Короткий текст ответа для всплывающего превью.
  function preview(m) {
    var t = m.text;
    if (!t && m.html) {
      var d = document.createElement('div');
      d.innerHTML = m.html; // HTML уже экранирован на сервере
      t = d.textContent;
    }
    t = (t || '').replace(/\s+/g, ' ').trim();
    if (!t && m.file) t = m.file.kind === 'image' ? '🖼 Фото' : '📎 ' + m.file.name;
    return t.length > 160 ? t.slice(0, 157) + '…' : t;
  }

  function showUnread(m) {
    badge.textContent = pendingUnread > 9 ? '9+' : pendingUnread;
    badge.style.display = 'block';
    badge.classList.remove('pop');
    void badge.offsetWidth;
    badge.classList.add('pop');
    btn.classList.add('alert');
    btn.setAttribute('aria-label', 'Открыть чат: новых сообщений ' + pendingUnread);
    teaser.style.display = 'none';
    noteText.textContent = preview(m);
    note.style.display = 'none';
    void note.offsetWidth;
    note.style.display = 'block';
    shake();
  }

  function markSeen() {
    if (lastId > seen) {
      seen = lastId;
      store('seen', String(seen));
    }
    pendingUnread = 0;
    badge.style.display = 'none';
    btn.classList.remove('alert');
    btn.setAttribute('aria-label', 'Открыть чат');
    note.style.display = 'none';
    blinkTitle(false);
  }

  // Мигающий заголовок вкладки, пока посетитель на другой вкладке.
  var baseTitle = '', titleTimer = null;
  function blinkTitle(on) {
    if (on && !titleTimer) {
      baseTitle = document.title;
      var flip = false;
      titleTimer = setInterval(function () {
        flip = !flip;
        document.title = flip ? '💬 Новое сообщение' : baseTitle;
      }, 1000);
    } else if (!on && titleTimer) {
      clearInterval(titleTimer);
      titleTimer = null;
      document.title = baseTitle;
    }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    blinkTitle(false);
    if (isOpen) markSeen();
  });

  // Негромкий двухтоновый сигнал. Браузер разрешает звук только после любого
  // действия посетителя на странице (клик, клавиша), поэтому готовим его заранее.
  var audio = null;
  function unlockAudio() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!audio && AC) audio = new AC();
      if (audio && audio.state === 'suspended') audio.resume();
    } catch (e) {}
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
    document.addEventListener(ev, unlockAudio, { capture: true, passive: true });
  });
  function chime() {
    if (!audio || audio.state !== 'running') return;
    try {
      var t = audio.currentTime;
      [[880, 0], [1320, 0.13]].forEach(function (n) {
        var o = audio.createOscillator(), g = audio.createGain();
        o.type = 'sine';
        o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, t + n[1]);
        g.gain.exponentialRampToValueAtTime(0.18, t + n[1] + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + n[1] + 0.35);
        o.connect(g);
        g.connect(audio.destination);
        o.start(t + n[1]);
        o.stop(t + n[1] + 0.4);
      });
    } catch (e) {}
  }

  // Прочитано в другой вкладке: снимаем значок и здесь.
  window.addEventListener('storage', function (e) {
    if (e.key !== 'sitechat_seen') return;
    seen = Number(e.newValue || 0);
    if (lastId <= seen) markSeen();
  });

  function request(method, path, body, cb) {
    var xhr = new XMLHttpRequest();
    xhr.open(method, BASE + path);
    xhr.timeout = 40000;
    if (body) xhr.setRequestHeader('Content-Type', 'text/plain;charset=UTF-8');
    xhr.onload = function () {
      var data = null;
      try { data = JSON.parse(xhr.responseText); } catch (e) {}
      cb(xhr.status >= 200 && xhr.status < 300 ? null : xhr.status || 'error', data);
    };
    xhr.onerror = xhr.ontimeout = function () { cb('network', null); };
    xhr.send(body ? JSON.stringify(body) : null);
  }

  function poll() {
    if (polling) return;
    polling = true;
    (function loop() {
      request('GET', '/api/poll?wait=1&visitor=' + visitor + '&after=' + lastId, null, function (err, data) {
        if (!err && data) handle(data.msgs, data.typing, true);
        setTimeout(loop, err ? 5000 : 300);
      });
    })();
  }

  function sendMessage(text) {
    var el = bubble('me');
    el.textContent = text;
    pending.push(text);
    request('POST', '/api/send', { visitor: visitor, text: text, page: location.href }, function (err, data) {
      var msg = data && data.msg;
      if (msg && msg.id > lastId) {
        var idx = pending.indexOf(text);
        if (idx >= 0) pending.splice(idx, 1);
      }
      if (msg && msg.id > lastId) lastId = msg.id;
      if (data && data.ai) setTyping(true);
      if (err) {
        var e = document.createElement('div');
        e.className = 'err';
        e.textContent = err === 429 ? 'Слишком много сообщений, подождите минуту' : 'Сообщение не доставлено, попробуйте ещё раз';
        list.appendChild(e);
        list.scrollTop = list.scrollHeight;
      }
      if (!started) {
        started = true;
        store('started', '1');
      }
      poll();
    });
  }

  function toggle(open) {
    isOpen = open;
    teaser.style.display = 'none';
    note.style.display = 'none';
    panel.classList.toggle('open', open);
    // Открытый чат остаётся открытым при переходе на другую страницу сайта.
    try { sessionStorage.setItem('sitechat_open', open ? '1' : ''); } catch (e) {}
    if (open) {
      markSeen();
      list.scrollTop = list.scrollHeight;
      setTimeout(function () { input.focus(); }, 50);
    }
  }

  teaser.onclick = function (e) {
    if (e.target.tagName === 'B') {
      teaser.style.display = 'none';
      store('teaser', '1');
      if (!pendingUnread) badge.style.display = 'none';
    } else toggle(true);
  };
  note.onclick = function (e) {
    if (e.target.tagName === 'B') note.style.display = 'none';
    else toggle(true);
  };
  btn.onclick = function () { toggle(!isOpen); };
  $('.close').onclick = function () { toggle(false); };
  form.onsubmit = function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text) return;
    input.value = '';
    sendMessage(text);
  };
  input.onkeydown = function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      form.onsubmit(e);
    }
  };

  bubble('op').textContent = cfg.greeting;

  // Время от времени кнопка покачивается, чтобы привлечь внимание.
  function shake() {
    btn.classList.remove('shake');
    void btn.offsetWidth;
    btn.classList.add('shake');
  }
  // Обычно раз в 10 секунд, а при непрочитанном ответе — каждые 4.
  var tick = 0;
  setInterval(function () {
    if (isOpen) return;
    tick++;
    if (pendingUnread ? tick % 2 === 0 : tick % 5 === 0) shake();
  }, 2000);

  // Чат виден только в рабочее время по Москве: data-hours="8-18", data-days="1-5" (пн–пт).
  function workingTime() {
    var m = /^(\d{1,2})-(\d{1,2})$/.exec(cfg.hours);
    if (!m) return true;
    var parts = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    var get = function (t) { return Number(parts.filter(function (p) { return p.type === t; })[0].value); };
    var now = get('hour') * 60 + get('minute');
    var dm = /^([1-7])-([1-7])$/.exec(cfg.days);
    if (dm) {
      var wd = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Moscow', weekday: 'short' }).format(new Date());
      var day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(wd) + 1;
      if (day < Number(dm[1]) || day > Number(dm[2])) return false;
    }
    return now >= Number(m[1]) * 60 && now < Number(m[2]) * 60;
  }
  function applyHours() {
    host.style.display = workingTime() ? '' : 'none';
  }
  applyHours();
  setInterval(applyHours, 60000);

  function mount() {
    document.body.appendChild(host);
    // Посетитель уже писал раньше: подгружаем историю и ждём ответов.
    // Приветствие всплывает рядом с кнопкой через несколько секунд (если его не закрывали).
    if (!started && store('teaser') !== '1') {
      setTimeout(function () {
        if (isOpen) return;
        teaser.style.display = 'block';
        badge.textContent = '1';
        badge.style.display = 'block';
      }, 4000);
    }
    if (started) {
      request('GET', '/api/poll?visitor=' + visitor + '&after=0', null, function (err, data) {
        if (!err && data) handle(data.msgs);
        poll();
      });
      var wasOpen = false;
      try { wasOpen = sessionStorage.getItem('sitechat_open') === '1'; } catch (e) {}
      // На телефоне чат занимает весь экран, поэтому там сам не открываем.
      if (wasOpen && window.innerWidth > 480) toggle(true);
    }
  }
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount);
})();
