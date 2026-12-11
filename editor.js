(function () {
  'use strict';
  var doc = document.getElementById('doc');
  var root = document.documentElement;
  var statusEl = document.getElementById('status');
  var restoreBar = document.getElementById('restoreBar');
  var DRAFT_KEY = 'wysiwyg-draft:' + location.pathname;
  var GH_KEY = 'wysiwyg-github:' + location.pathname;
  var original = doc.innerHTML;
  var saveTimer = null;

  function hash(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return String(h);
  }
  function setStatus(msg) { statusEl.textContent = msg || ''; }
  function store(key, val) {
    try { val === null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }

  /* ── 편집 모드 ── */
  function setEditing(on) {
    root.classList.toggle('editing', on);
    if (on) { doc.setAttribute('contenteditable', 'true'); doc.focus(); setStatus('편집 중 — 글자를 눌러 바로 고치세요'); }
    else { doc.removeAttribute('contenteditable'); setStatus(''); }
  }
  document.getElementById('editFab').addEventListener('click', function () { setEditing(true); });

  doc.addEventListener('input', function () {
    setStatus('편집 중…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      store(DRAFT_KEY, { base: hash(original), html: doc.innerHTML });
      setStatus('임시 저장됨 (이 브라우저)');
    }, 600);
  });
  // 붙여넣기는 서식 없는 글자로 (워드·웹의 잡다한 서식 유입 방지)
  doc.addEventListener('paste', function (e) {
    if (!doc.isContentEditable) return;
    e.preventDefault();
    var text = (e.clipboardData || window.clipboardData).getData('text/plain');
    document.execCommand('insertText', false, text);
  });
  // 편집 중에는 링크를 눌러도 이동하지 않음
  doc.addEventListener('click', function (e) {
    if (doc.isContentEditable && e.target.closest('a')) e.preventDefault();
  });

  /* ── 이전 임시 저장본 복원 ── */
  var draft = load(DRAFT_KEY);
  if (draft && draft.base === hash(original) && draft.html !== original) restoreBar.classList.add('show');
  else if (draft) store(DRAFT_KEY, null);
  document.getElementById('restoreYes').addEventListener('click', function () {
    doc.innerHTML = draft.html; restoreBar.classList.remove('show'); setEditing(true);
  });
  document.getElementById('restoreNo').addEventListener('click', function () {
    store(DRAFT_KEY, null); restoreBar.classList.remove('show');
  });

  /* ── 도구 모음 ── */
  function currentCell() {
    var sel = window.getSelection();
    if (!sel.rangeCount) return null;
    var node = sel.anchorNode;
    if (node && node.nodeType === 3) node = node.parentNode;
    return node && doc.contains(node) ? node.closest('td,th') : null;
  }
  function changed() { doc.dispatchEvent(new Event('input', { bubbles: true })); }

  var actions = {
    mark: function () {
      var sel = window.getSelection();
      if (!sel.rangeCount || sel.isCollapsed) return setStatus('형광펜을 칠할 글자를 먼저 선택하세요');
      var node = sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentNode : sel.anchorNode;
      var m = node.closest('mark');
      if (m) { m.replaceWith.apply(m, m.childNodes); changed(); return; }
      var range = sel.getRangeAt(0);
      var el = document.createElement('mark');
      try { range.surroundContents(el); changed(); }
      catch (e) { setStatus('한 문단 안에서 선택해 주세요'); }
    },
    link: function () {
      var sel = window.getSelection();
      if (!sel.rangeCount) return;
      var node = sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentNode : sel.anchorNode;
      var a = node.closest('a');
      if (!a && sel.isCollapsed) return setStatus('링크를 걸 글자를 먼저 선택하세요');
      var url = prompt('링크 주소(URL)', a ? a.getAttribute('href') : 'https://');
      if (url === null) return;
      url = url.trim();
      if (!/^(https?:|mailto:|#|\/|\.)/i.test(url)) return setStatus('http(s):// 로 시작하는 주소를 넣어 주세요');
      if (a) { a.setAttribute('href', url); changed(); }
      else document.execCommand('createLink', false, url);
    },
    rowAdd: function () {
      var cell = currentCell();
      var tr = cell && cell.closest('tbody tr');
      if (!tr) return setStatus('표 본문의 칸에 커서를 두고 누르세요');
      var row = tr.cloneNode(true);
      Array.prototype.forEach.call(row.cells, function (c) { c.innerHTML = '<p><br></p>'; });
      tr.after(row); changed();
    },
    rowDel: function () {
      var cell = currentCell();
      var tr = cell && cell.closest('tbody tr');
      if (!tr) return setStatus('표 본문의 칸에 커서를 두고 누르세요');
      if (tr.parentNode.rows.length < 2) return setStatus('마지막 행은 지울 수 없습니다');
      if (confirm('이 행을 삭제할까요?')) { tr.remove(); changed(); }
    },
    download: function () {
      var blob = new Blob([serialize()], { type: 'text/html;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (location.pathname.split('/').pop() || 'index.html');
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      setStatus('HTML 파일을 내려받았습니다');
    },
    github: openGithubDialog,
    revert: function () {
      if (!confirm('편집한 내용을 모두 버리고 처음 상태로 되돌릴까요?')) return;
      doc.innerHTML = original; store(DRAFT_KEY, null); setStatus('처음 상태로 되돌렸습니다');
    },
    done: function () { setEditing(false); }
  };

  var toolbar = document.getElementById('toolbar');
  // 버튼을 눌러도 본문의 선택 영역이 풀리지 않도록
  toolbar.addEventListener('mousedown', function (e) { if (e.target.closest('button')) e.preventDefault(); });
  toolbar.addEventListener('click', function (e) {
    var btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.cmd) document.execCommand(btn.dataset.cmd, false, null);
    else if (actions[btn.dataset.act]) actions[btn.dataset.act]();
  });

  /* ── 저장용 HTML 만들기 (편집 상태 흔적 제거) ── */
  function serialize() {
    var clone = root.cloneNode(true);
    clone.classList.remove('editing');
    if (!clone.getAttribute('class')) clone.removeAttribute('class');
    clone.querySelector('#doc').removeAttribute('contenteditable');
    clone.querySelector('#status').textContent = '';
    clone.querySelector('#restoreBar').classList.remove('show');
    clone.querySelector('#ghDialog').removeAttribute('open');
    return '<!DOCTYPE html>\n' + clone.outerHTML + '\n';
  }

  /* ── GitHub에 게시 ── */
  var dlg = document.getElementById('ghDialog');
  var f = {
    owner: document.getElementById('ghOwner'), repo: document.getElementById('ghRepo'),
    branch: document.getElementById('ghBranch'), path: document.getElementById('ghPath'),
    token: document.getElementById('ghToken'), remember: document.getElementById('ghRemember')
  };
  function guessRepo() {
    var g = { owner: '', repo: '', branch: 'main', path: 'index.html' };
    var m = location.hostname.match(/^([^.]+)\.github\.io$/i);
    if (m) {
      var parts = location.pathname.split('/').filter(Boolean);
      g.owner = m[1];
      g.repo = parts.shift() || (m[1] + '.github.io');
      if (parts.length && /\.html?$/i.test(parts[parts.length - 1])) g.path = parts.join('/');
      else g.path = parts.concat('index.html').join('/');
    }
    return g;
  }
  function openGithubDialog() {
    var saved = load(GH_KEY) || {};
    var g = guessRepo();
    f.owner.value = saved.owner || g.owner;
    f.repo.value = saved.repo || g.repo;
    f.branch.value = saved.branch || g.branch;
    f.path.value = saved.path || g.path;
    f.token.value = saved.token || '';
    f.remember.checked = !!saved.token;
    dlg.showModal();
  }
  document.getElementById('ghCancel').addEventListener('click', function () { dlg.close(); });
  document.getElementById('ghForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var cfg = {
      owner: f.owner.value.trim(), repo: f.repo.value.trim(),
      branch: f.branch.value.trim(), path: f.path.value.trim().replace(/^\/+/, '')
    };
    var token = f.token.value.trim();
    var remember = f.remember.checked;
    dlg.close();
    f.token.value = '';
    store(GH_KEY, remember ? Object.assign({ token: token }, cfg) : cfg);
    publish(cfg, token);
  });

  function toBase64(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function publish(cfg, token) {
    var url = 'https://api.github.com/repos/' + encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo) +
      '/contents/' + cfg.path.split('/').map(encodeURIComponent).join('/');
    var headers = { 'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    var html = serialize();
    setStatus('GitHub에 게시하는 중…');
    fetch(url + '?ref=' + encodeURIComponent(cfg.branch), { headers: headers, cache: 'no-store' })
      .then(function (r) {
        if (r.status === 404) return null;           // 새 파일
        if (!r.ok) throw r;
        return r.json();
      })
      .then(function (cur) {
        var body = { message: '페이지에서 문서 편집', content: toBase64(html), branch: cfg.branch };
        if (cur && cur.sha) body.sha = cur.sha;
        return fetch(url, { method: 'PUT', headers: headers, body: JSON.stringify(body) });
      })
      .then(function (r) {
        if (!r.ok) throw r;
        original = doc.innerHTML;
        store(DRAFT_KEY, null);
        clearTimeout(saveTimer);
        setStatus('게시 완료 — 1~2분 뒤 사이트에 반영됩니다');
      })
      .catch(function (err) {
        var why = '네트워크 오류';
        if (err && err.status) {
          why = err.status === 401 ? '토큰이 올바르지 않습니다'
            : err.status === 403 || err.status === 404 ? '저장소 정보가 틀렸거나 토큰에 쓰기 권한이 없습니다'
            : err.status === 409 ? '그 사이 다른 사람이 수정했습니다. 새로고침 후 다시 시도하세요'
            : '오류 ' + err.status;
        }
        setStatus('게시 실패: ' + why);
        alert('GitHub 게시 실패: ' + why + '\n편집 내용은 이 브라우저에 임시 저장되어 있습니다.');
      });
  }
})();
