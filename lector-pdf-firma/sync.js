/* Sincronización con Google Drive (permiso drive.file: la app solo ve los archivos que ella misma crea). */
(function (G) {
  'use strict';
  const O = G.Office;
  const $ = id => document.getElementById(id);
  const FOLDER = 'Lector y oficina';
  const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
  const LS = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} } };
  let token = null, tokenExp = 0, tokenClient = null, folderId = null, busy = false, pickAccount = false;
  const fKey = () => 'kgd-folder:' + (LS.get('kgd-email') || '');
  folderId = LS.get(fKey());

  const say = (t, k) => { const e = $('gdState'); if (e) { e.textContent = t; e.className = 'note ' + (k || ''); } };
  const DEFAULT_CLIENT = '102078121311-o18snu4cck8qcqfvqvvh3ev3miasavik.apps.googleusercontent.com'; // proyecto «Lector oficina»
  const clientId = () => (LS.get('kgd-client') || DEFAULT_CLIENT).trim();
  const connected = () => token && Date.now() < tokenExp - 60000;

  function loadGis() {
    if (G.google && G.google.accounts && G.google.accounts.oauth2) return Promise.resolve();
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar el acceso de Google (¿sin conexión?).')); document.head.appendChild(s); });
  }
  async function auth(interactive) {
    if (connected()) return token;
    if (!clientId()) throw new Error('Falta el identificador de cliente de Google (ver «Configurar»).');
    if (!navigator.onLine) throw new Error('Sin conexión.');
    await loadGis();
    return new Promise((res, rej) => {
      tokenClient = G.google.accounts.oauth2.initTokenClient({
        client_id: clientId(), scope: 'https://www.googleapis.com/auth/drive.file',
        callback: async r => {
          if (r.error) return rej(new Error(r.error === 'access_denied' ? 'Google denegó el acceso. Si la cuenta no está en «Usuarios de prueba» del proyecto, añádela; si lo está, vuelve a intentarlo y marca la casilla de acceso a Drive.' : (r.error_description || r.error)));
          token = r.access_token; tokenExp = Date.now() + (r.expires_in || 3600) * 1000; LS.set('kgd-ok', '1'); pickAccount = false;
          try { const u = (await (await api(API + '/about?fields=user(emailAddress)')).json()).user; const em = u && u.emailAddress || '';
                if (em !== LS.get('kgd-email')) { LS.set('kgd-email', em); folderId = LS.get(fKey()); } } catch (e) {}
          showAccount(); res(token);
        },
        error_callback: e => rej(new Error(e.type === 'popup_closed' ? 'Ventana de Google cerrada.' : e.type === 'popup_failed_to_open' ? 'El navegador bloqueó la ventana de Google: pulsa «Conectar».' : (e.message || e.type)))
      });
      const em = LS.get('kgd-email');
      const opt = { prompt: pickAccount ? 'select_account' : (interactive && !LS.get('kgd-ok') ? 'select_account consent' : '') };
      if (em && !pickAccount) opt.login_hint = em;
      tokenClient.requestAccessToken(opt);
    });
  }
  async function api(url, opts = {}) {
    const r = await fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + token, ...(opts.headers || {}) } });
    if (r.status === 401) { token = null; throw new Error('La sesión de Google ha caducado: pulsa «Sincronizar ahora».'); }
    if (!r.ok) { let m = 'HTTP ' + r.status; try { const j = await r.json(); m = (j.error && j.error.message) || m; } catch (e) {} throw new Error(m); }
    return r;
  }
  async function folder() {
    if (folderId) { try { const r = await api(API + '/files/' + folderId + '?fields=id,trashed'); const j = await r.json(); if (!j.trashed) return folderId; } catch (e) {} }
    const q = encodeURIComponent(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const j = await (await api(API + '/files?q=' + q + '&fields=files(id)&spaces=drive')).json();
    folderId = j.files && j.files[0] ? j.files[0].id : (await (await api(API + '/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder' }) })).json()).id;
    LS.set(fKey(), folderId); return folderId;
  }
  function multipart(meta, blob) {
    const b = 'kgd' + Math.random().toString(36).slice(2);
    return { body: new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${blob.type || 'application/octet-stream'}\r\n\r\n`, blob, `\r\n--${b}--`]), type: 'multipart/related; boundary=' + b };
  }
  async function upload(meta, blob, fileId) {
    const m = multipart(meta, blob);
    const url = fileId ? `${UP}/files/${fileId}?uploadType=multipart&fields=id` : `${UP}/files?uploadType=multipart&fields=id`;
    return (await api(url, { method: fileId ? 'PATCH' : 'POST', headers: { 'Content-Type': m.type }, body: m.body })).json();
  }
  const fileName = d => O.safeName(d.title || 'Sin título') + ' · ' + d.id + '.kdoc.json';
  const deleted = () => { try { return JSON.parse(LS.get('kgd-deleted') || '[]'); } catch (e) { return []; } };

  async function sync(interactive) {
    if (busy) return; busy = true;
    try {
      say('Conectando con Google Drive…');
      await auth(interactive);
      const fid = await folder();
      say('Comparando documentos…');
      const q = encodeURIComponent(`'${fid}' in parents and trashed=false`);
      let remote = [], page = '';
      do { const j = await (await api(`${API}/files?q=${q}&pageSize=1000&fields=nextPageToken,files(id,name,appProperties)${page ? '&pageToken=' + page : ''}`)).json(); remote = remote.concat(j.files || []); page = j.nextPageToken; } while (page);
      const R = {}; for (const f of remote) if (f.appProperties && f.appProperties.kid) R[f.appProperties.kid] = f;
      const local = await O.Store.list(); const L = {}; for (const d of local) L[d.id] = d;
      let up = 0, down = 0, del = 0;
      // borrados en este dispositivo → papelera de Drive
      const dels = deleted();
      for (const id of dels) if (R[id]) { await api(`${API}/files/${R[id].id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) }); delete R[id]; del++; }
      LS.set('kgd-deleted', '[]');
      for (const d of local) {
        const r = R[d.id]; const ru = r ? +r.appProperties.updated || 0 : -1;
        if (!r || d.updated > ru) {
          const meta = { name: fileName(d), mimeType: 'application/json', appProperties: { kid: d.id, updated: String(d.updated), type: d.type } };
          if (!r) meta.parents = [fid];
          await upload(meta, new Blob([JSON.stringify(d)], { type: 'application/json' }), r && r.id); up++;
          say('Subiendo… ' + up);
        }
      }
      for (const [id, r] of Object.entries(R)) {
        const lu = L[id] ? L[id].updated : -1;
        if ((+r.appProperties.updated || 0) > lu) {
          const doc = await (await api(`${API}/files/${r.id}?alt=media`)).json();
          if (doc && doc.id && doc.type) { await O.Store.put(doc, true); down++; say('Descargando… ' + down); }
        }
      }
      const t = new Date().toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
      LS.set('kgd-last', t);
      say(`Sincronizado ${t}: ${up} subido(s), ${down} descargado(s)${del ? ', ' + del + ' a la papelera' : ''}.`, 'ok');
      if (down || del) O.renderHome();
      return { up, down, del };
    } catch (e) { console.error(e); say('No se pudo sincronizar: ' + e.message, 'bad'); throw e; }
    finally { busy = false; }
  }

  /** Copia en formato Office/PDF en la carpeta de Drive (desde el editor). */
  async function saveCopy(blob, name) {
    await auth(true); const fid = await folder();
    const q = encodeURIComponent(`name='${name.replace(/'/g, "\\'")}' and '${fid}' in parents and trashed=false`);
    const j = await (await api(`${API}/files?q=${q}&fields=files(id)`)).json();
    const ex = j.files && j.files[0];
    await upload(ex ? { name } : { name, parents: [fid] }, blob, ex && ex.id);
  }

  // sincronización automática: al abrir la app y unos segundos después de cada cambio (si ya hay sesión)
  let timer = null;
  function schedule() { if (LS.get('kgd-auto') !== '1' || !clientId()) return; clearTimeout(timer); timer = setTimeout(() => { if (connected() && navigator.onLine) sync(false).catch(() => {}); }, 8000); }
  const put0 = O.Store.put;
  O.Store.put = (doc, keepTime) => { if (keepTime) return O.Store._raw(doc); const p = put0(doc); schedule(); return p; };
  const del0 = O.Store.del;
  O.Store.del = id => { const d = deleted(); d.push(id); LS.set('kgd-deleted', JSON.stringify(d)); schedule(); return del0(id); };
  G.addEventListener('online', schedule);

  function showAccount() { const e = $('gdAcct'); if (!e) return; const em = LS.get('kgd-email'); e.textContent = em ? 'Cuenta: ' + em : 'Sin cuenta conectada.'; const b = $('gdSwitch'); if (b) b.hidden = !(em || LS.get('kgd-ok')); }
  function switchAccount() {
    if (token && G.google && G.google.accounts) { try { G.google.accounts.oauth2.revoke(token, () => {}); } catch (e) {} }
    token = null; tokenExp = 0; folderId = null; LS.set('kgd-email', null); LS.set('kgd-ok', null); LS.set('kgd-last', null);
    pickAccount = true; showAccount();
    return sync(true).catch(() => {});
  }
  function wire() {
    const box = $('gdBox'); if (!box) return;
    $('gdClient').value = clientId(); $('gdAuto').checked = LS.get('kgd-auto') === '1';
    const refresh = () => { const has = !!clientId(); $('gdSetup').open = !has; $('gdSync').disabled = !has; say(has ? (LS.get('kgd-last') ? 'Última sincronización: ' + LS.get('kgd-last') : 'Listo para conectar.') : 'Configura primero el identificador de Google.'); };
    $('gdSave').onclick = () => { const v = $('gdClient').value.replace(/\s+/g, ''); if (!v || v === DEFAULT_CLIENT) { LS.set('kgd-client', null); } else if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(v)) return say('El identificador debe terminar en .apps.googleusercontent.com (déjalo vacío para usar el de serie).', 'bad'); else LS.set('kgd-client', v); $('gdClient').value = clientId(); LS.set('kgd-ok', null); token = null; refresh(); say('Configuración guardada.', 'ok'); };
    $('gdSwitch').onclick = switchAccount; showAccount();
    $('gdSync').onclick = () => sync(true).catch(() => {});
    $('gdAuto').onchange = () => LS.set('kgd-auto', $('gdAuto').checked ? '1' : '0');
    $('gdOrigin').textContent = location.origin;
    refresh();
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', wire) : wire();
  O.Drive = { sync, saveCopy, connected };
})(window);
