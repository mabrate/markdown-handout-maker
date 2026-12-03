const { app, BrowserWindow, dialog, ipcMain, Menu, shell, safeStorage, nativeImage } = require('electron');
const { once } = require('node:events');
const fs = require('fs/promises'); const path = require('path'); const { pathToFileURL } = require('url');
const { importImageAsset, renameImageAsset } = require('./assetImport');
const { renameDocumentFile, deleteDocumentFile } = require('./documentFiles');
const drive = require('./googleDrive');
const { createEntry, moveHandout, moveFolder, checkedPath } = require('./fileBrowser');
const { extractArchive } = require('./zipFiles');
const { RecoveryStore } = require('./recovery');
const { WorkspaceSessionStore, restoreSession } = require('./workspaceSession');
const insertMenu = require('../renderer/insert-menu');
let sessionStore;
const workspaceSession = () => sessionStore || (sessionStore = new WorkspaceSessionStore(app.getPath('userData')));
let recoveryStore;
const recovery = () => recoveryStore || (recoveryStore = new RecoveryStore(path.join(app.getPath('userData'), 'recovery')));
let mainWindow; let currentRoot = null;
let googleSession = null;
let editorWrapLines = true;
let editorShowWhitespace = false;
let handoutTheme = 'default';
let documentMode = 'handout';
let documentContext = { hasDocument: false, saved: false };
let presentationState = null;
const markdownExtension = /\.(md|markdown|mdown)$/i; const imageExtension = /\.(png|jpe?g|gif|webp|svg)$/i;
const videoExtension = /\.(mp4|m4v|webm|ogv|ogg|mov)$/i;
const settingsPath = () => path.join(app.getPath('userData'), 'settings.json');
const recentLimit = 12;
const productName = 'The Markdown Handout Maker';
async function readSettings() { try { return JSON.parse(await fs.readFile(settingsPath(), 'utf8')); } catch { return {}; } }
async function saveSettings(settings) { await fs.mkdir(app.getPath('userData'), { recursive: true }); await fs.writeFile(settingsPath(), JSON.stringify(settings), 'utf8'); }
function isInsideRoot(filePath) { return currentRoot && (filePath === currentRoot || filePath.startsWith(currentRoot + path.sep)); }
async function readTree(folder) { const entries = await fs.readdir(folder, { withFileTypes: true }); return Promise.all(entries.filter(e => !e.name.startsWith('.')).sort((a,b) => a.name.localeCompare(b.name)).map(async e => { const p = path.join(folder, e.name); const image = imageExtension.test(e.name), video = videoExtension.test(e.name); return e.isDirectory() ? { type: 'folder', name: e.name, path: p, children: await readTree(p) } : { type: 'file', name: e.name, path: p, markdown: markdownExtension.test(e.name), image, video, ...((image || video) ? { url: pathToFileURL(p).toString() } : {}) }; })); }
async function assetsIn(folder, root = folder, output = []) { const entries = await fs.readdir(folder, { withFileTypes: true }); for (const e of entries) { if (e.name.startsWith('.')) continue; const p = path.join(folder, e.name); if (e.isDirectory()) await assetsIn(p, root, output); else if (imageExtension.test(e.name) || (videoExtension.test(e.name) && await checkedPath(root,p).then(()=>true,()=>false))) output.push({ relative: path.relative(root,p).split(path.sep).join('/'), url: pathToFileURL(p).toString() }); } return output; }
function pdfOptions(layout) { if (layout === 'slides-wide' || layout === 'slides-standard') return { printBackground: true, preferCSSPageSize: true, pageSize: { width: layout === 'slides-wide' ? 338667 : 254000, height: 190500 }, margins: { top: 0, bottom: 0, left: 0, right: 0 } }; const sizes = { letter:{pageSize:'Letter',landscape:false}, 'letter-landscape':{pageSize:'Letter',landscape:true}, a4:{pageSize:'A4',landscape:false}, 'half-portrait':{pageSize:{width:139700,height:215900},landscape:false}, 'half-landscape':{pageSize:{width:215900,height:139700},landscape:false}, 'half-duplicate-portrait':{pageSize:'Letter',landscape:true}, 'half-duplicate-landscape':{pageSize:'Letter',landscape:false}, 'booklet-letter':{pageSize:'Letter',landscape:true}, booklet:{pageSize:'Tabloid',landscape:true} }; return { printBackground:true, marginsType:1, ...(sizes[layout] || sizes.letter) }; }
function safeDocumentName(title, fallback = 'handout') { const cleaned = String(title || '').replace(/[<>:"/\\|?*\x00-\x1F]/g, '').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, ''); return cleaned || fallback; }
function sendMenuCommand(command, payload) { mainWindow?.webContents.send('menu:command', { command, payload }); }
async function refreshApplicationMenu() {
  const settings = await readSettings();
  const recentFiles = [];
  for (const filePath of settings.recentFiles || []) {
    try { if (markdownExtension.test(filePath)) { await fs.access(filePath); recentFiles.push(filePath); } } catch {}
  }
  const recentFolders = [];
  for (const folderPath of settings.recentFolders || []) {
    try { if ((await fs.stat(folderPath)).isDirectory()) recentFolders.push(folderPath); } catch {}
  }
  const recentMenu = [
    ...(recentFolders.length ? [{ label: 'Folders', enabled: false }, ...recentFolders.map(folderPath => ({ label: path.basename(folderPath) || folderPath, toolTip: folderPath, click: () => sendMenuCommand('open-recent-folder', folderPath) }))] : []),
    ...(recentFolders.length && recentFiles.length ? [{ type: 'separator' }] : []),
    ...(recentFiles.length ? [{ label: 'Files', enabled: false }, ...recentFiles.map(filePath => ({ label: path.basename(filePath), toolTip: filePath, click: () => sendMenuCommand('open-recent', filePath) }))] : [])
  ];
  const layouts = [
    ['Letter', 'letter'], ['Letter landscape', 'letter-landscape'], ['A4', 'a4'], ['Half letter portrait', 'half-portrait'],
    ['Half letter landscape', 'half-landscape'], ['Two portrait half-sheet copies', 'half-duplicate-portrait'],
    ['Two landscape half-sheet copies', 'half-duplicate-landscape'], ['8.5×11 booklet', 'booklet-letter'], ['11×17 booklet', 'booklet']
  ];
  if (presentationState) return;
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [
      { label: 'New Handout', accelerator: 'CmdOrCtrl+N', click: () => sendMenuCommand('new-handout') },
      { label: 'New Example Handout', click: () => sendMenuCommand('new-example-handout') },
      { label: 'New Slide Deck', accelerator: 'CmdOrCtrl+Alt+N', click: () => sendMenuCommand('new-slides') },
      { label: 'Open File…', accelerator: 'CmdOrCtrl+O', click: () => sendMenuCommand('open-file') },
      { label: 'Open Folder…', accelerator: 'CmdOrCtrl+Shift+O', click: () => sendMenuCommand('open-folder') },
      { label: 'Open Recent', submenu: recentMenu.length ? recentMenu : [{ label: 'No recent files or folders', enabled: false }] },
      { type: 'separator' }, { label: 'Save', accelerator: 'CmdOrCtrl+S', click: () => sendMenuCommand('save') },
      { label: 'Document settings…', click: () => sendMenuCommand('document-settings') },
      { type: 'separator' }, { label: 'Export PDF…', accelerator: 'CmdOrCtrl+Shift+E', click: () => sendMenuCommand('export-pdf') },
      { label: 'Export ZIP…', click: () => sendMenuCommand('export-zip') },
      { label: 'Export PowerPoint…', enabled: documentMode === 'slides', click: () => sendMenuCommand('export-pptx') },
      { label: 'Google Drive', submenu: [
        { label: 'Settings and sign in…', click: () => sendMenuCommand('google-settings') },
        { label: 'Export PDF to Drive…', click: () => sendMenuCommand('google-export-pdf') },
        { type: 'separator' },
        { label: 'Sync to a Google Doc…', click: () => sendMenuCommand('google-sync') },
        { label: 'Push to Google Doc', click: () => sendMenuCommand('google-push') },
        { label: 'Pull from Google Doc', click: () => sendMenuCommand('google-pull') },
        { label: 'Google Doc link and QR…', click: () => sendMenuCommand('google-link') }
      ] },
      { label: 'Print…', accelerator: 'CmdOrCtrl+P', click: () => sendMenuCommand('print') },
      { type: 'separator' }, ...(process.platform === 'darwin' ? [{ role: 'close' }] : [{ role: 'quit' }])
    ] },
    { label: 'Edit', submenu: [
      { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, { type: 'separator' },
      { id: 'edit-convert-selection', label: 'Convert Selection…', enabled: documentContext.hasDocument, click: () => sendMenuCommand('convert-selection') },
      { label: 'Find…', accelerator: 'CmdOrCtrl+F', click: () => sendMenuCommand('find') }
    ] },
    { label: 'Insert', submenu: insertMenu.build({ mode: documentMode, ...documentContext }, sendMenuCommand) },
    { label: 'View', submenu: [
      { label: 'Toggle Answers', enabled: documentMode !== 'slides', click: () => sendMenuCommand('toggle-answers') },
      { label: 'Toggle Handout Files Panel', click: () => sendMenuCommand('toggle-panel', 'file') },
      { label: 'Toggle Markdown Editor Panel', click: () => sendMenuCommand('toggle-panel', 'editor') },
      { type: 'separator' },
      { id: 'wrap-lines', label: 'Wrap Lines', accelerator: 'Ctrl+W', type: 'checkbox', checked: editorWrapLines, click: menuItem => { editorWrapLines = menuItem.checked; sendMenuCommand('wrap-lines', editorWrapLines); } },
      { label: 'Show Whitespace', type: 'checkbox', checked: editorShowWhitespace, click: menuItem => { editorShowWhitespace = menuItem.checked; sendMenuCommand('show-whitespace', editorShowWhitespace); } },
      { type: 'separator' }, { label: 'Page Layout', enabled: documentMode !== 'slides', submenu: layouts.map(([label, value]) => ({ label, click: () => sendMenuCommand('set-layout', value) })) },
      { label: 'Handout Theme', enabled: documentMode !== 'slides', submenu: [
        ['Default', 'default'], ['Classic', 'classic'], ['Modern', 'modern'], ['Spacious', 'spacious']
      ].map(([label, value]) => ({ label, type: 'radio', checked: handoutTheme === value, click: () => { handoutTheme = value; sendMenuCommand('set-theme', value); } })) },
      { type: 'separator' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' },
      { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'reload' }, { role: 'toggleDevTools' }
    ] },
    { role: 'windowMenu', ...(process.platform === 'darwin' ? {} : { submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close', accelerator: 'Ctrl+Shift+W' }] }) },
    { role: 'help', submenu: [{ label: 'Slide Syntax Guide', click: () => sendMenuCommand('open-handout-guide', 'SLIDES_GUIDE.md') }, { label: 'AI Handout Syntax Guide', click: () => sendMenuCommand('open-handout-guide', path.join(__dirname, '..', 'demo', 'AI_HANDOUT_GUIDE.md')) }, { label: 'Handout Markdown Guide', click: () => sendMenuCommand('open-handout-guide', path.join(__dirname, '..', 'demo', 'HANDOUT_MARKDOWN.md')) }] }
  ]));
}
async function addRecent(filePath) { const settings = await readSettings(); const recentFiles = [filePath, ...(settings.recentFiles || []).filter(item => item !== filePath)].slice(0, recentLimit); await saveSettings({...settings, recentFiles}); await refreshApplicationMenu(); return recentFiles; }
function openExternalLink(url) {
  try {
    if (['http:', 'https:'].includes(new URL(url).protocol)) void shell.openExternal(url);
  } catch {}
}
async function setPresentation(active) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (active) {
    if (presentationState) return;
    presentationState = { fullScreen: mainWindow.isFullScreen(), menuVisible: process.platform !== 'darwin' && mainWindow.isMenuBarVisible() };
    Menu.setApplicationMenu(null);
    if (process.platform !== 'darwin') { mainWindow.setMenu(null); mainWindow.setMenuBarVisibility(false); }
    if (presentationState.fullScreen) return;
    const controller = new AbortController();
    const fullscreen = once(mainWindow, 'enter-full-screen', {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(2000)])
    }).catch(error => { if (error.name !== 'AbortError') throw error; });
    try {
      mainWindow.setFullScreen(true);
      await fullscreen;
    } finally { controller.abort(); }
  } else {
    const previous = presentationState; if (!previous) return;
    presentationState = null;
    if (!previous.fullScreen) mainWindow.setFullScreen(false);
    await refreshApplicationMenu();
    if (!presentationState && !mainWindow.isDestroyed() && process.platform !== 'darwin') mainWindow.setMenuBarVisibility(previous.menuVisible);
  }
}
function createWindow() {
  mainWindow = new BrowserWindow({ title:productName, icon:path.join(__dirname,'..','assets','markdown-handout-maker-icon.png'), width:1540, height:980, minWidth:1040, minHeight:680, resizable:true, minimizable:true, maximizable:true, webPreferences:{ preload:path.join(__dirname,'preload.js'), contextIsolation:true, nodeIntegration:false } });
  const contents = mainWindow.webContents;
  contents.on('will-prevent-unload', event => {
    const choice = dialog.showMessageBoxSync(mainWindow, { type: 'warning', title: 'Unsaved work',
      message: 'Unsaved changes could not be protected by recovery.', detail: 'Keep editing to save your files, or close and lose changes that could not be backed up.',
      buttons: ['Keep editing', 'Close without recovery'], defaultId: 0, cancelId: 0, noLink: true });
    if (choice === 1) event.preventDefault();
  });
  // File-based desktop renderers do not send a web Referer. Identify this app
  // for YouTube's embedded player, without changing other network requests.
  contents.session.webRequest.onBeforeSendHeaders({urls:['https://www.youtube-nocookie.com/embed/*','https://www.youtube.com/embed/*']},(details,callback)=>{
    const headers={...details.requestHeaders};
    if(details.webContentsId===contents.id && details.resourceType==='subFrame'){
      for(const key of Object.keys(headers))if(key.toLowerCase()==='referer')delete headers[key];
      headers.Referer='https://'+require('../package.json').build.appId+'/';
    }
    callback({requestHeaders:headers});
  });
  mainWindow.on('leave-full-screen', () => { if (presentationState) { sendMenuCommand('exit-presentation'); void setPresentation(false); } });
  contents.on('before-input-event', (event, input) => { if (presentationState && input.type === 'keyDown' && input.key === 'Escape') { event.preventDefault(); sendMenuCommand('exit-presentation'); } });
  contents.on('did-start-navigation', details => { if (presentationState && details.isMainFrame && !details.isSameDocument) void setPresentation(false); });
  mainWindow.on('closed', () => { if (presentationState) { presentationState = null; void refreshApplicationMenu(); } });
  contents.on('will-navigate', (event, url) => {
    if (url === contents.getURL() || url.startsWith(`${contents.getURL().split('#')[0]}#`)) return;
    event.preventDefault();
    openExternalLink(url);
  });
  contents.setWindowOpenHandler(({ url }) => { openExternalLink(url); return { action: 'deny' }; });
  contents.on('did-finish-load', () => sendMenuCommand('set-theme', handoutTheme));
  mainWindow.loadFile(path.join(__dirname,'..','renderer','index.html'));
}
app.setName(productName);
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (mainWindow && !mainWindow.isDestroyed()) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); } });
  app.whenReady().then(async () => { await refreshApplicationMenu(); createWindow(); app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); }); });
}
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
for (const [channel, action] of [['recovery:read', () => recovery().load()], ['recovery:write', snapshot => recovery().save(snapshot)]]) ipcMain.on(channel, (event, value) => {
  try {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw Error('Invalid recovery request.');
    event.returnValue = { ok: true, ...action(value) };
  } catch (error) { event.returnValue = { ok: false, error: error.message }; }
});
for (const [channel, action] of [['session:read', () => workspaceSession().load()], ['session:write', snapshot => {
  workspaceSession().save(snapshot);
  if (!snapshot.root && !snapshot.documents.length) currentRoot = null;
}]]) ipcMain.on(channel, (event, value) => {
  try {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw Error('Invalid session request.');
    event.returnValue = { ok: true, ...action(value) };
  } catch (error) { event.returnValue = { ok: false, error: error.message }; }
});
ipcMain.handle('session:restore', async event => {
  if (!mainWindow || event.sender !== mainWindow.webContents) throw Error('Invalid session request.');
  const restored = await restoreSession(workspaceSession().load().snapshot, {
    readFolder: openHandoutFolder, readDocument: filePath => fs.readFile(filePath, 'utf8'), readAssets: assetsIn
  });
  currentRoot = restored.folder?.path || restored.documents[0]?.root || null;
  return restored;
});
ipcMain.handle('recovery:restore', async event => {
  if (!mainWindow || event.sender !== mainWindow.webContents) throw Error('Invalid recovery request.');
  const snapshot = recovery().load().snapshot;
  if (!snapshot) return null;
  let restoredFolder = null;
  for (const root of new Set([snapshot.root, ...snapshot.documents.map(document => document.root)].filter(Boolean))) {
    try { restoredFolder = await openHandoutFolder(root); break; } catch {}
  }
  const assetCache = new Map(), documents = [];
  for (const document of snapshot.documents) {
    let disk = null, available = false;
    const documentRoot = document.root || currentRoot;
    if (document.path && documentRoot) {
      try { const target = await checkedPath(documentRoot, document.path); disk = await fs.readFile(target, 'utf8'); available = true; } catch {}
    }
    const sameFile = available && (disk === document.savedContent || disk === document.content);
    const file = sameFile ? { path: document.path, name: path.basename(document.path), type: 'file', markdown: true } : {
      path: '__recovered_' + require('crypto').randomUUID(), name: document.path ? path.basename(document.name, path.extname(document.name)) + '-recovered.md' : document.name,
      type: 'file', markdown: true, untitled: true, recoverySourcePath: document.path || document.sourcePath
    };
    const assetRoot = document.root || (document.path && path.dirname(document.path));
    if (assetRoot && !assetCache.has(assetRoot)) assetCache.set(assetRoot, await assetsIn(assetRoot).catch(() => []));
    documents.push({ ...document, file, assets: assetCache.get(assetRoot) || [], dirty: !sameFile || disk !== document.content,
      savedContent: sameFile ? disk : null, recoveryNote: document.path && !sameFile ? `${document.name}: original changed or is unavailable; recovered as a separate copy.` : null });
  }
  return { documents, folder: restoredFolder, activePath: documents.find(document => document.id === snapshot.activeId)?.file.path || documents[0]?.file.path };
});
async function openHandoutFolder(folderPath) {
  const tree = await readTree(folderPath);
  const assets = await assetsIn(folderPath);
  const settings = await readSettings();
  const recentFolders = [folderPath, ...(settings.recentFolders || []).filter(p => p !== folderPath)].slice(0, recentLimit);
  await saveSettings({ ...settings, lastFolder: folderPath, recentFolders });
  currentRoot = folderPath;
  await refreshApplicationMenu();
  return { path: folderPath, name: path.basename(folderPath), tree, assets };
}
ipcMain.handle('folders:open', async () => {
  const settings = await readSettings();
  const result = await dialog.showOpenDialog(mainWindow, { title: 'Choose handout folder', defaultPath: settings.lastFolder, properties: ['openDirectory', 'createDirectory'] });
  if (result.canceled) return null;
  return openHandoutFolder(result.filePaths[0]);
});
ipcMain.handle('folders:open-recent', async (_event, folderPath) => {
  const settings = await readSettings();
  if (typeof folderPath !== 'string' || !(settings.recentFolders || []).includes(folderPath)) throw Error('This folder is not in Open Recent.');
  return openHandoutFolder(folderPath);
});
ipcMain.handle('files:open-dialog', async () => { const settings = await readSettings(); const result = await dialog.showOpenDialog(mainWindow,{title:'Open Markdown file',defaultPath:settings.lastFolder,properties:['openFile'],filters:[{name:'Markdown',extensions:['md','markdown','mdown']}]}); if(result.canceled) return null; const filePath=result.filePaths[0]; if (!isInsideRoot(filePath)) currentRoot=path.dirname(filePath); const recentFiles=await addRecent(filePath); return {root:currentRoot,path:filePath,name:path.basename(filePath),content:await fs.readFile(filePath,'utf8'),assets:await assetsIn(currentRoot),recentFiles}; });
ipcMain.handle('files:recent', async () => { const settings = await readSettings(); const valid=[]; for (const filePath of settings.recentFiles || []) { try { if (markdownExtension.test(filePath)) { await fs.access(filePath); valid.push({path:filePath,name:path.basename(filePath)}); } } catch {} } return valid; });
ipcMain.handle('files:open-recent', async (_e, filePath) => { if (!markdownExtension.test(filePath)) throw Error('Only Markdown files can be opened.'); const content=await fs.readFile(filePath,'utf8'); if (!isInsideRoot(filePath)) currentRoot=path.dirname(filePath); const recentFiles=await addRecent(filePath); return {root:currentRoot,path:filePath,name:path.basename(filePath),content,assets:await assetsIn(currentRoot),recentFiles}; });
ipcMain.handle('files:read', async (_e,p) => { if(!isInsideRoot(p)||!markdownExtension.test(p)) throw Error('File is outside selected folder.'); await addRecent(p); return fs.readFile(p,'utf8'); }); ipcMain.handle('files:save', async (_e,p,content) => { if(!markdownExtension.test(p)||(!isInsideRoot(p)&&path.dirname(p)!==currentRoot)) throw Error('File is outside selected folder.'); await fs.writeFile(p,content,'utf8'); return true; });
ipcMain.handle('files:save-new', async (_event, content, suggestedName) => {
  const isSlides = require('../renderer/slides').metadata(content).enabled;
  const name = typeof suggestedName === 'string' && !/[\\/\0]/.test(suggestedName) && markdownExtension.test(suggestedName) ? suggestedName : isSlides ? 'new-slides.md' : 'new-handout.md';
  const result = await dialog.showSaveDialog(mainWindow, { title: isSlides ? 'Save slide deck' : 'Save handout', defaultPath: currentRoot ? path.join(currentRoot, name) : name, filters: [{ name: 'Markdown', extensions: ['md'] }] });
  if (result.canceled || !result.filePath) return null;
  const filePath = result.filePath; await fs.writeFile(filePath, content, 'utf8');
  if (!isInsideRoot(filePath)) currentRoot = path.dirname(filePath);
  await addRecent(filePath);
  return { path: filePath, name: path.basename(filePath), assets: await assetsIn(currentRoot) };
});
ipcMain.handle('files:new', async () => { if(!currentRoot) return null; const result=await dialog.showSaveDialog(mainWindow,{title:'New handout',defaultPath:path.join(currentRoot,'new-handout.md'),filters:[{name:'Markdown',extensions:['md']}]}); if(result.canceled||!isInsideRoot(result.filePath)) return null; await fs.writeFile(result.filePath,require('../renderer/handout-starter'),'utf8'); return result.filePath; });
ipcMain.handle('files:rename', async (_event, filePath, requestedName) => {
  if (typeof filePath !== 'string' || !markdownExtension.test(filePath) || !isInsideRoot(filePath)) throw new Error('The selected handout is outside the open folder.');
  const renamed = await renameDocumentFile(filePath, requestedName);
  if (renamed.path !== filePath) {
    const settings = await readSettings();
    if (settings.googleDocs?.[filePath]) {
      settings.googleDocs[renamed.path] = settings.googleDocs[filePath];
      delete settings.googleDocs[filePath];
      await saveSettings(settings);
    }
  }
  return renamed;
});
ipcMain.handle('browser:reveal', async (_event, target) => {
  const checked = await checkedPath(currentRoot, target);
  shell.showItemInFolder(checked);
  return true;
});
ipcMain.handle('browser:open-external', async (_event, target) => {
  const checked = await checkedPath(currentRoot, target);
  const error = await shell.openPath(checked);
  if (error) throw Error(error);
  return true;
});
ipcMain.handle('document:mode', async (_event, mode, theme, context) => {
  if (!['handout', 'slides'].includes(mode)) throw Error('Unknown document mode.');
  documentMode = mode;
  if (context) documentContext = { hasDocument: context.hasDocument === true, saved: context.saved === true };
  if (typeof context?.wrapLines === 'boolean') editorWrapLines = context.wrapLines;
  if (['default', 'classic', 'modern', 'spacious'].includes(theme)) handoutTheme = theme;
  await refreshApplicationMenu();
});
ipcMain.handle('slides:presentation', (event, active) => {
  if (event.sender !== mainWindow.webContents || typeof active !== 'boolean') throw Error('Invalid presentation request.');
  return setPresentation(active);
});
ipcMain.handle('slides:powerpoint', async (_event, content, documentPath) => {
  const { buffer, deck } = await require('./slidesExport').buildPresentation(content, { root: currentRoot, documentPath });
  const title = require('../renderer/slides').plain(deck.slides[0].outlineTitle || deck.slides[0].title) || 'Lesson slides';
  const result = await dialog.showSaveDialog(mainWindow, { title: 'Export PowerPoint', defaultPath: `${safeDocumentName(title)}.pptx`, filters: [{ name: 'PowerPoint', extensions: ['pptx'] }] });
  if (result.canceled || !result.filePath) return null;
  await fs.writeFile(result.filePath, buffer);
  return result.filePath;
});
ipcMain.handle('handout:zip', async (event, documentPath, content) => {
  if (event.sender !== mainWindow.webContents) throw Error('Invalid export request.');
  const { planHandoutExport, writeHandoutZip } = require('./handoutExport');
  const plan = await planHandoutExport(currentRoot, validHandoutPath(documentPath), content);
  const name = path.basename(documentPath).replace(markdownExtension, '');
  const result = await dialog.showSaveDialog(mainWindow, { title: 'Export handout ZIP', defaultPath: `${name}.zip`, filters: [{ name: 'ZIP archive', extensions: ['zip'] }] });
  if (result.canceled || !result.filePath) return null;
  const savedPath = await writeHandoutZip(plan, result.filePath);
  return { path: savedPath, assetCount: plan.assetCount };
});
ipcMain.handle('links:open', (_event, url) => {
  if (typeof url !== 'string' || !/^https?:$/i.test(new URL(url).protocol)) throw Error('Only web links can be opened.');
  return shell.openExternal(url);
});
ipcMain.handle('help:guide', (_event, name) => {
  if (!['AI_HANDOUT_GUIDE.md', 'HANDOUT_MARKDOWN.md', 'SLIDES_GUIDE.md'].includes(name)) throw Error('Unknown guide.');
  return fs.readFile(path.join(__dirname, '..', 'demo', name), 'utf8');
});
ipcMain.handle('help:save-guide', async (_event, name) => {
  if (!['AI_HANDOUT_GUIDE.md', 'HANDOUT_MARKDOWN.md', 'SLIDES_GUIDE.md'].includes(name)) throw Error('Unknown guide.');
  const sourcePath = path.join(__dirname, '..', 'demo', name);
  const content = await fs.readFile(sourcePath, 'utf8');
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Save syntax guide as…', defaultPath: name,
    filters: [{ name: 'Markdown', extensions: ['md'] }]
  });
  if (result.canceled || !result.filePath) return null;
  if (path.resolve(result.filePath) === path.resolve(sourcePath)) throw Error('Choose a different location to save a copy of the bundled guide.');
  await fs.writeFile(result.filePath, content, 'utf8');
  return result.filePath;
});
ipcMain.handle('browser:preview', (_event, target) => require('./supportingDocuments').previewDocument(currentRoot, target));
ipcMain.on('browser:drag', async (event, target) => {
  try {
    if (event.sender !== mainWindow.webContents) return;
    const file = await checkedPath(currentRoot, target);
    if (!(await fs.stat(file)).isFile()) throw Error('Choose a file to drag.');
    const icon = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'markdown-handout-maker-icon.png')).resize({ width: 48, height: 48 });
    event.sender.startDrag({ file, icon });
  } catch (error) { event.sender.send('browser:drag-error', error.message); }
});
ipcMain.handle('browser:extract-zip', (_event, target) => extractArchive(currentRoot, target));
ipcMain.handle('browser:create', (_event, parent, name, type) => {
  if (!['file', 'folder'].includes(type)) throw Error('Invalid item type.');
  return createEntry(currentRoot, parent, name, type);
});
ipcMain.handle('browser:move', async (_event, source, parent, content) => {
  const moved = await moveHandout(currentRoot, source, parent, content);
  if (moved.path !== source) {
    const settings = await readSettings();
    if (settings.googleDocs?.[source]) { settings.googleDocs[moved.path] = settings.googleDocs[source]; delete settings.googleDocs[source]; }
    settings.recentFiles = [...new Set((settings.recentFiles || []).map(p => p === source ? moved.path : p))];
    await saveSettings(settings); await refreshApplicationMenu();
  }
  return moved;
});
ipcMain.handle('browser:move-folder', async (_event, source, parent, drafts) => {
  const moved = await moveFolder(currentRoot, source, parent, drafts);
  if (moved.path !== source) {
    const relocate = value => value.startsWith(source + path.sep) ? moved.path + value.slice(source.length) : value;
    const settings = await readSettings();
    settings.recentFiles = [...new Set((settings.recentFiles || []).map(relocate))];
    settings.recentFolders = [...new Set((settings.recentFolders || []).map(value => value === source ? moved.path : relocate(value)))];
    if (settings.googleDocs) settings.googleDocs = Object.fromEntries(Object.entries(settings.googleDocs).map(([file, value]) => [relocate(file), value]));
    await saveSettings(settings); await refreshApplicationMenu();
  }
  return moved;
});
ipcMain.handle('files:delete', async (_event, filePath) => {
  if (typeof filePath !== 'string' || !markdownExtension.test(filePath) || !isInsideRoot(filePath)) throw new Error('The selected handout is outside the open folder.');
  return deleteDocumentFile(filePath);
});
ipcMain.handle('assets:import-image', async (_event, documentPath, imageBytes) => {
  if (typeof documentPath !== 'string' || !markdownExtension.test(documentPath) || !isInsideRoot(documentPath)) throw new Error('Open a saved Markdown handout before pasting an image.');
  if (!(imageBytes instanceof Uint8Array)) throw new Error('The clipboard did not provide valid image data.');
  return importImageAsset(documentPath, imageBytes);
});
ipcMain.handle('assets:reference', async (_event, documentPath, imagePath) => {
  if (typeof documentPath !== 'string' || !markdownExtension.test(documentPath) || !isInsideRoot(documentPath)) throw new Error('Open a saved Markdown handout before inserting an image.');
  if (typeof imagePath !== 'string' || !(imageExtension.test(imagePath)||videoExtension.test(imagePath))) throw new Error('Choose an image or video from the open folder.');
  await checkedPath(currentRoot,imagePath);
  return path.relative(path.dirname(documentPath), imagePath).split(path.sep).join('/');
});
ipcMain.handle('assets:choose-image', async (event, documentPath) => {
  if (event.sender !== mainWindow.webContents) throw Error('Invalid image request.');
  validHandoutPath(documentPath);
  const root = currentRoot;
  await checkedPath(root, documentPath);
  const result = await dialog.showOpenDialog(mainWindow, { title: 'Insert image', defaultPath: path.dirname(documentPath),
    properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'] }] });
  if (result.canceled || !result.filePaths.length) return null;
  const imagePath = result.filePaths[0], name = path.basename(imagePath);
  if (!imageExtension.test(imagePath)) throw Error('Choose a PNG, JPEG, GIF, WebP, or SVG image.');
  if (currentRoot !== root) throw Error('The open folder changed. Choose the image again.');
  if (isInsideRoot(imagePath) && await checkedPath(root, imagePath).then(() => true, () => false)) {
    return { path: imagePath, name, relative: path.relative(path.dirname(documentPath), imagePath).split(path.sep).join('/'), url: pathToFileURL(imagePath).toString() };
  }
  const stat = await fs.stat(imagePath);
  if (!stat.isFile() || stat.size > 25 * 1024 * 1024) throw Error('Choose an image smaller than 25 MB.');
  return { ...await importImageAsset(documentPath, await fs.readFile(imagePath)), name };
});
ipcMain.handle('assets:rename-image', async (_event, imagePath, requestedName) => {
  if (typeof imagePath !== 'string' || !imageExtension.test(imagePath) || !isInsideRoot(imagePath)) throw new Error('The selected image is outside the open folder.');
  return renameImageAsset(imagePath, requestedName);
});
ipcMain.handle('folders:refresh', async () => currentRoot ? { path: currentRoot, name: path.basename(currentRoot), tree: await readTree(currentRoot), assets: await assetsIn(currentRoot) } : null);
ipcMain.handle('handout:print', (_e, title) => { mainWindow.setTitle(safeDocumentName(title)); return new Promise(resolve => mainWindow.webContents.print({silent:false,printBackground:true},(success,failureReason) => resolve({success,failureReason}))); }); ipcMain.handle('handout:pdf', async (_e,layout,title) => { const documentName=safeDocumentName(title); const result=await dialog.showSaveDialog(mainWindow,{title:'Export handout PDF',defaultPath:`${documentName}.pdf`,filters:[{name:'PDF',extensions:['pdf']}]}); if(result.canceled) return null; await fs.writeFile(result.filePath,await mainWindow.webContents.printToPDF(pdfOptions(layout))); return result.filePath; });
function validHandoutPath(filePath) {
  if (typeof filePath !== 'string' || !markdownExtension.test(filePath) || !isInsideRoot(filePath)) throw new Error('Open a saved Markdown handout first.');
  return filePath;
}
function secureGoogleStorage() {
  return safeStorage.isEncryptionAvailable() && safeStorage.getSelectedStorageBackend?.() !== 'basic_text';
}
function decryptGoogleSetting(value) {
  if (!value || !secureGoogleStorage()) return null;
  try { return safeStorage.decryptString(Buffer.from(value, 'base64')); } catch { return null; }
}
function storedGoogleToken(settings) { return decryptGoogleSetting(settings.googleRefreshToken); }
function googleClientSecret(settings) {
  if (googleSession?.clientId === settings.googleClientId && googleSession.clientSecret) return googleSession.clientSecret;
  return decryptGoogleSetting(settings.googleClientSecret);
}
async function googleAccessToken() {
  const settings = await readSettings();
  if (!settings.googleClientId) throw new Error('Set a Google OAuth Desktop client ID in Google Drive settings.');
  if (googleSession?.clientId === settings.googleClientId && googleSession.expiresAt > Date.now() + 60000) return googleSession.accessToken;
  const refreshToken = (googleSession?.clientId === settings.googleClientId && googleSession.refreshToken) || storedGoogleToken(settings);
  if (!refreshToken) throw new Error('Sign in to Google Drive from the File menu first.');
  const clientSecret = googleClientSecret(settings) || '';
  const tokens = await drive.refresh(settings.googleClientId, refreshToken, clientSecret);
  googleSession = { clientId: settings.googleClientId, clientSecret, refreshToken, accessToken: tokens.access_token, expiresAt: Date.now() + tokens.expires_in * 1000 };
  return googleSession.accessToken;
}
ipcMain.handle('google:settings', async () => { const settings = await readSettings(); return { clientId: settings.googleClientId || '', hasClientSecret: Boolean(googleClientSecret(settings)), signedIn: Boolean(googleSession?.refreshToken || storedGoogleToken(settings)), persistentSignIn: Boolean(storedGoogleToken(settings)) }; });
ipcMain.handle('google:save-client-id', async (_event, clientId, clientSecret = '') => {
  if (typeof clientId !== 'string' || !/^[a-zA-Z0-9._-]+\.apps\.googleusercontent\.com$/.test(clientId.trim())) throw new Error('Enter a valid Google OAuth Desktop client ID.');
  if (typeof clientSecret !== 'string') throw new Error('Google client secret must be text.');
  const settings = await readSettings();
  const normalizedId = clientId.trim();
  const unchangedId = normalizedId === settings.googleClientId;
  const secret = clientSecret.trim() || (unchangedId ? googleClientSecret(settings) : null);
  googleSession = secret ? { clientId: normalizedId, clientSecret: secret } : null;
  const encryptedSecret = secret && secureGoogleStorage() ? safeStorage.encryptString(secret).toString('base64') : undefined;
  await saveSettings({ ...settings, googleClientId: normalizedId, googleClientSecret: encryptedSecret, googleRefreshToken: unchangedId ? settings.googleRefreshToken : undefined });
  return { secureStorage: Boolean(encryptedSecret) };
});
ipcMain.handle('google:sign-in', async () => {
  const settings = await readSettings();
  const clientSecret = googleClientSecret(settings) || '';
  const tokens = await drive.authorize(settings.googleClientId || '', url => shell.openExternal(url), clientSecret);
  googleSession = { clientId: settings.googleClientId, clientSecret, refreshToken: tokens.refresh_token, accessToken: tokens.access_token, expiresAt: Date.now() + tokens.expires_in * 1000 };
  if (tokens.refresh_token && secureGoogleStorage()) await saveSettings({ ...settings, googleRefreshToken: safeStorage.encryptString(tokens.refresh_token).toString('base64') });
  return { persistentSignIn: Boolean(tokens.refresh_token && secureGoogleStorage()) };
});
ipcMain.handle('google:sign-out', async () => { googleSession = null; const settings = await readSettings(); await saveSettings({ ...settings, googleRefreshToken: undefined }); return true; });
ipcMain.handle('google:export-pdf', async (_event, layout, title) => {
  const token = await googleAccessToken();
  const name = `${safeDocumentName(title)}.pdf`;
  const content = await mainWindow.webContents.printToPDF(pdfOptions(layout));
  const file = await drive.upload(token, { name, content, mimeType: drive.PDF_MIME });
  return { name: file.name, url: file.webViewLink || `https://drive.google.com/file/d/${encodeURIComponent(file.id)}/view` };
});
ipcMain.handle('google:doc-link', async (_event, filePath) => {
  validHandoutPath(filePath);
  const link = (await readSettings()).googleDocs?.[filePath];
  return link ? { url: drive.docUrl(link.id), name: link.name } : null;
});
ipcMain.handle('google:sync', async (_event, filePath, title) => {
  validHandoutPath(filePath);
  const settings = await readSettings();
  if (settings.googleDocs?.[filePath]) throw new Error('This handout is already linked. Use Push or Pull.');
  const token = await googleAccessToken();
  const content = await fs.readFile(filePath, 'utf8');
  const name = safeDocumentName(title);
  const id = await drive.createPlainDoc(token, name, content);
  const file = await drive.metadata(token, id);
  const next = await readSettings();
  next.googleDocs = { ...(next.googleDocs || {}), [filePath]: { id, name, version: file.version, localHash: drive.digest(content), format: 'literal' } };
  await saveSettings(next);
  return { url: drive.docUrl(id), name };
});
ipcMain.handle('google:push', async (_event, filePath) => {
  validHandoutPath(filePath);
  const token = await googleAccessToken();
  const settings = await readSettings();
  const link = settings.googleDocs?.[filePath];
  if (!link) throw new Error('Link this handout with Sync to a Google Doc first.');
  const remote = await drive.metadata(token, link.id);
  if (String(remote.version) !== String(link.version)) throw new Error('The Google Doc changed since the last sync. Pull it before pushing, or review its changes in Google Docs.');
  const content = await fs.readFile(filePath, 'utf8');
  const document = await drive.getDocument(token, link.id);
  await drive.writePlainMarkdown(token, document, content);
  const file = await drive.metadata(token, link.id);
  const next = await readSettings();
  next.googleDocs = { ...(next.googleDocs || {}), [filePath]: { ...link, version: file.version, localHash: drive.digest(content), format: 'literal' } };
  await saveSettings(next);
  return { url: drive.docUrl(link.id), name: link.name };
});
ipcMain.handle('google:pull', async (_event, filePath) => {
  validHandoutPath(filePath);
  const token = await googleAccessToken();
  const settings = await readSettings();
  const link = settings.googleDocs?.[filePath];
  if (!link) throw new Error('Link this handout with Sync to a Google Doc first.');
  if (link.format !== 'literal') throw new Error('This link was made with the older Markdown conversion. Push the local handout first to switch it to plain text.');
  const local = await fs.readFile(filePath, 'utf8');
  const remote = await drive.metadata(token, link.id);
  const document = await drive.getDocument(token, link.id);
  const content = drive.plainDocumentText(document).text;
  const latest = await drive.metadata(token, link.id);
  if (String(remote.version) !== String(latest.version)) throw new Error('The Google Doc changed during pull. Try again.');
  let backupPath = null;
  if (drive.digest(local) !== link.localHash) {
    backupPath = `${filePath.replace(markdownExtension, '')}.before-google-pull-${Date.now()}-${require('crypto').randomBytes(3).toString('hex')}.md`;
    await fs.writeFile(backupPath, local, { encoding: 'utf8', flag: 'wx' });
  }
  await fs.writeFile(filePath, content, 'utf8');
  const next = await readSettings();
  next.googleDocs = { ...(next.googleDocs || {}), [filePath]: { ...link, version: remote.version, localHash: drive.digest(content) } };
  await saveSettings(next);
  return { content, url: drive.docUrl(link.id), name: link.name, backupPath };
});

require('./vectorLab').register({ ipcMain, BrowserWindow, dialog, mainWindow: () => mainWindow, root: () => currentRoot, checkedPath });
