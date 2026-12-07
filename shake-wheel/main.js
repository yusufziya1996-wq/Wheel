const { app, BrowserWindow, Tray, Menu, screen, dialog, ipcMain, nativeImage, systemPreferences, net, Notification } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os'), { execFile } = require('child_process');
const { uIOhook } = require('uiohook-napi');

const H = os.homedir(), SIZE = 260;
const DEFAULTS = { sensitivity: 3, folders: [
  { id: '1', name: 'Pictures',  path: path.join(H, 'Pictures'),  emoji: '🖼️', color: '#4a90e2' },
  { id: '2', name: 'Movies',    path: path.join(H, 'Movies'),    emoji: '🎬', color: '#9b59d0' },
  { id: '3', name: 'Documents', path: path.join(H, 'Documents'), emoji: '💼', color: '#f5a623' },
  { id: '4', name: 'Downloads', path: path.join(H, 'Downloads'), emoji: '📥', color: '#34c759' },
  { id: '5', name: 'Desktop',   path: path.join(H, 'Desktop'),   emoji: '🖥️', color: '#ff6b6b' } ] };
const sf = () => path.join(app.getPath('userData'), 'settings.json');
let S = (() => { try { return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(sf(), 'utf8')) }; } catch { return DEFAULTS; } })();

let wheel, settingsWin, tray, down = false, hist = [], busy = false, visible = false, baseCC = null, hideT, safetyT;

// ---- file helpers ----
function uniq(dir, name) {
  name = path.basename(name || 'file'); const ext = path.extname(name), base = path.basename(name, ext);
  let p = path.join(dir, name), i = 2; while (fs.existsSync(p)) p = path.join(dir, `${base} ${i++}${ext}`); return p;
}
function move(src, dir) {
  if (path.dirname(src) === dir) return; const dest = uniq(dir, path.basename(src));
  try { fs.renameSync(src, dest); } catch (e) { if (e.code !== 'EXDEV') throw e; fs.cpSync(src, dest, { recursive: true }); fs.rmSync(src, { recursive: true }); }
}
const saveBuf = (dir, name, buf) => fs.writeFileSync(uniq(dir, name), buf);
async function download(u, dir) {
  let buf, type = '';
  if (u.startsWith('data:')) { const m = u.match(/^data:([^;,]+)?(;base64)?,(.*)$/s); type = m[1] || ''; buf = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3])); }
  else { const r = await net.fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status); type = r.headers.get('content-type') || ''; buf = Buffer.from(await r.arrayBuffer()); }
  let name = 'image'; try { name = decodeURIComponent(path.basename(new URL(u).pathname)) || name; } catch {}
  if (!path.extname(name)) name += { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp', 'video/mp4': '.mp4' }[type.split(';')[0]] || '';
  saveBuf(dir, name, buf);
}

// ---- is a real drag in progress? read the system drag pasteboard via JXA ----
const JXA = "ObjC.import('AppKit');var p=$.NSPasteboard.pasteboardWithName($.NSPasteboardNameDrag);JSON.stringify({cc:ObjC.unwrap(p.changeCount),n:ObjC.unwrap(p.types.count)})";
const pb = () => new Promise(res => execFile('osascript', ['-l', 'JavaScript', '-e', JXA], { timeout: 3000 }, (err, out) => { if (err) return res(null); try { res(JSON.parse(out.trim())); } catch { res(null); } }));

// ---- wheel window ----
function createWheel() {
  wheel = new BrowserWindow({ width: SIZE, height: SIZE, show: false, frame: false, transparent: true, hasShadow: false, resizable: false,
    focusable: false, skipTaskbar: true, alwaysOnTop: true, webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  wheel.setAlwaysOnTop(true, 'screen-saver');
  wheel.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  wheel.loadFile('wheel.html');
}
function showWheel() {
  const pt = screen.getCursorScreenPoint(), b = screen.getDisplayNearestPoint(pt).bounds;
  const x = Math.min(b.x + b.width - SIZE, Math.max(b.x, Math.round(pt.x - SIZE / 2)));
  const y = Math.min(b.y + b.height - SIZE, Math.max(b.y, Math.round(pt.y - SIZE / 2)));
  wheel.setBounds({ x, y, width: SIZE, height: SIZE });
  wheel.webContents.send('show', { folders: S.folders });
  wheel.showInactive(); visible = true;
  clearTimeout(safetyT); safetyT = setTimeout(hideWheel, 20000);
}
function hideWheel() { clearTimeout(safetyT); if (!wheel) return; wheel.hide(); visible = false; busy = false; wheel.webContents.send('hide'); }

async function verify() {
  const r = await pb();
  if (!down) { busy = false; return; }
  const noDrag = r && (r.n === 0 || (baseCC !== null && r.cc === baseCC));
  if (noDrag) { setTimeout(() => (busy = false), 1000); return; }   // fail-open if osascript failed (r === null)
  showWheel();
}
function startMouseWatch() {
  uIOhook.on('mousedown', e => { if (e.button !== 1) return; down = true; hist = []; baseCC = null; pb().then(r => { if (down && r) baseCC = r.cc; }); });
  uIOhook.on('mouseup', e => { if (e.button !== 1) return; down = false; if (visible) { clearTimeout(hideT); hideT = setTimeout(hideWheel, 700); } });
  uIOhook.on('mousemove', e => {
    if (!down || visible || busy) return;
    const t = Date.now(); hist.push({ x: e.x, t }); hist = hist.filter(p => t - p.t < 700);
    let rev = 0, dir = 0, last = hist[0];
    for (const p of hist) { const dx = p.x - last.x; if (Math.abs(dx) > 25) { const d = Math.sign(dx); if (dir && d !== dir) rev++; dir = d; last = p; } }
    if (rev >= 6 - S.sensitivity) { busy = true; hist = []; verify(); }
  });
  uIOhook.start();
}

// ---- settings window + tray ----
function openSettings() {
  if (settingsWin) { settingsWin.show(); app.focus({ steal: true }); return; }
  settingsWin = new BrowserWindow({ width: 480, height: 620, title: 'Shake Wheel Settings', webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  settingsWin.loadFile('settings.html'); settingsWin.on('closed', () => (settingsWin = null)); app.focus({ steal: true });
}
function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'assets', 'trayTemplate.png')); img.setTemplateImage(true);
  tray = new Tray(img); tray.setToolTip('Shake Wheel');
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Settings…', click: openSettings }, { type: 'separator' }, { label: 'Quit Shake Wheel', role: 'quit' }]));
}

ipcMain.handle('get', () => S);
ipcMain.handle('set', (e, s) => { S = s; fs.mkdirSync(path.dirname(sf()), { recursive: true }); fs.writeFileSync(sf(), JSON.stringify(S, null, 2)); });
ipcMain.handle('pick', async () => { const r = await dialog.showOpenDialog(settingsWin, { properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; });
ipcMain.handle('login', (e, on) => app.setLoginItemSettings({ openAtLogin: !!on }));
ipcMain.handle('hide', () => hideWheel());
ipcMain.handle('drop', async (e, { folderId, items }) => {
  const f = S.folders.find(x => x.id === folderId); if (!f) return;
  fs.mkdirSync(f.path, { recursive: true }); let ok = 0;
  for (const it of items) {
    try { if (it.path) move(it.path, f.path); else if (it.data) saveBuf(f.path, it.name, Buffer.from(it.data)); else if (it.url) await download(it.url, f.path); ok++; }
    catch (err) { console.error(err); }
  }
  new Notification({ title: 'Shake Wheel', body: ok ? `Saved ${ok} item${ok > 1 ? 's' : ''} to ${f.name}` : 'Could not save the item' }).show();
  clearTimeout(hideT); setTimeout(hideWheel, 200);
});

if (!app.requestSingleInstanceLock()) app.quit();
app.on('window-all-closed', () => {});
app.whenReady().then(() => {
  if (app.dock) app.dock.hide();
  systemPreferences.isTrustedAccessibilityClient(true);   // shows the macOS permission prompt if needed
  createTray(); createWheel();
  try { startMouseWatch(); } catch (e) { console.error(e); }
});
