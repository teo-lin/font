const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { findWorkbenchFile, isUpToDate } = require('./patch');

const UNSAFE_FONT = /[<>{};\\]/;
const DEFAULT_FAMILY = 'Lekton, Monaco, Menlo, monospace';
const REMOVED_KEY = 'explorerFont.removed';
const INTRODUCED_KEY = 'explorerFont.introduced';

let extensionContext;

function isSafeFamily(family) {
  return typeof family === 'string' && family.trim() !== '' && !UNSAFE_FONT.test(family);
}

function buildCss() {
  const configuration = vscode.workspace.getConfiguration('explorerFont');
  let family = configuration.get('family');
  if (!isSafeFamily(family)) {
    vscode.window.showWarningMessage(
      'Explorer Font: the font name has characters that are not allowed (< > { } ; \\). The default font is used.',
    );
    family = DEFAULT_FAMILY;
  }
  const size = Math.floor(Number(configuration.get('size')));
  const sizeRule = size > 0 && size < 100 ? ` font-size: ${size}px !important;` : '';
  return `.explorer-folders-view .monaco-list-row { font-family: ${family} !important;${sizeRule} }`;
}

function storageFile(name) {
  const folder = extensionContext.globalStorageUri.fsPath;
  fs.mkdirSync(folder, { recursive: true });
  return path.join(folder, name);
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

// The extension host is a child of the VSCode main process, so process.ppid is the process to outlive.
function ensureWatcher() {
  const lockFile = storageFile('watcher.json');
  try {
    const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
    if (lock.mainPid === process.ppid && isAlive(lock.watcherPid)) return;
  } catch {}
  const watcher = spawn(
    process.execPath,
    [path.join(__dirname, 'watcher.js'), String(process.ppid), storageFile('job.json'), storageFile('watcher.log'), lockFile],
    { detached: true, stdio: 'ignore', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } },
  );
  watcher.unref();
  fs.writeFileSync(lockFile, JSON.stringify({ mainPid: process.ppid, watcherPid: watcher.pid }));
}

// Returns true when the change waits for VSCode to quit, false when the file already has it.
function schedule(css) {
  const appRoot = vscode.env.appRoot;
  if (!findWorkbenchFile(appRoot)) throw new Error('cannot find the VSCode workbench file.');
  const jobFile = storageFile('job.json');
  if (isUpToDate(appRoot, css)) {
    fs.rmSync(jobFile, { force: true });
    return false;
  }
  fs.writeFileSync(jobFile, JSON.stringify({ appRoot, css }));
  ensureWatcher();
  return true;
}

async function offerQuit(message) {
  const choice = await vscode.window.showInformationMessage(message, 'Quit VSCode');
  if (choice === 'Quit VSCode') vscode.commands.executeCommand('workbench.action.quit');
}

async function applyOnRequest() {
  await extensionContext.globalState.update(REMOVED_KEY, false);
  try {
    if (schedule(buildCss())) await offerQuit('Explorer Font: the font shows after you quit and reopen VSCode.');
    else vscode.window.showInformationMessage('Explorer Font: the font is already in place.');
  } catch (error) {
    vscode.window.showErrorMessage(`Explorer Font: ${error.message}`);
  }
}

async function remove() {
  await extensionContext.globalState.update(REMOVED_KEY, true);
  try {
    if (schedule(null)) await offerQuit('Explorer Font: the normal font comes back after you quit and reopen VSCode.');
    else vscode.window.showInformationMessage('Explorer Font: nothing to remove.');
  } catch (error) {
    vscode.window.showErrorMessage(`Explorer Font: ${error.message}`);
  }
}

// After a VSCode update the font rule is gone; it is put back without a message.
async function restoreSilently() {
  if (extensionContext.globalState.get(REMOVED_KEY)) return;
  try {
    const scheduled = schedule(buildCss());
    if (extensionContext.globalState.get(INTRODUCED_KEY)) return;
    await extensionContext.globalState.update(INTRODUCED_KEY, true);
    if (scheduled) await offerQuit('Explorer Font: the font shows after you quit and reopen VSCode.');
  } catch (error) {
    console.error(`Explorer Font: ${error.message}`);
  }
}

const SUGGESTED_FONTS = [
  { label: 'Lekton', css: 'Lekton', description: 'narrow, free download' },
  { label: 'Iosevka', css: 'Iosevka', description: 'narrow, free download' },
  { label: 'Ubuntu Mono', css: "'Ubuntu Mono'", description: 'narrow, free download' },
  { label: 'JetBrains Mono', css: "'JetBrains Mono'", description: 'free download' },
  { label: 'Fira Code', css: "'Fira Code'", description: 'free download' },
  { label: 'Source Code Pro', css: "'Source Code Pro'", description: 'free download' },
  { label: 'SF Mono', css: 'ui-monospace', description: 'built in on macOS' },
  { label: 'Monaco', css: 'Monaco', description: 'built in on macOS' },
  { label: 'Menlo', css: 'Menlo', description: 'built in on macOS' },
  { label: 'Consolas', css: 'Consolas', description: 'built in on Windows' },
  { label: 'Cascadia Code', css: "'Cascadia Code'", description: 'built in on Windows' },
  { label: 'Courier New', css: "'Courier New'", description: 'built in on macOS and Windows' },
];

async function pickFont() {
  const configuration = vscode.workspace.getConfiguration('explorerFont');
  const current = configuration.get('family');
  const typeOwn = { label: '$(edit) Type a font name…', alwaysShow: true };
  const choice = await vscode.window.showQuickPick(
    [typeOwn, { label: '', kind: vscode.QuickPickItemKind.Separator }, ...SUGGESTED_FONTS],
    { placeHolder: `Current font: ${current}`, matchOnDescription: true },
  );
  if (!choice) return;
  let css = choice.css;
  if (choice === typeOwn) {
    const name = await vscode.window.showInputBox({
      prompt: 'Font name, exactly as installed on this computer',
      placeHolder: 'For example: Lekton',
      validateInput: (value) => (UNSAFE_FONT.test(value) ? 'These characters are not allowed: < > { } ; \\' : undefined),
    });
    if (!name || !name.trim()) return;
    css = name.includes(' ') ? `'${name.trim()}'` : name.trim();
  }
  await configuration.update('family', `${css}, monospace`, vscode.ConfigurationTarget.Global);
}

function activate(context) {
  extensionContext = context;
  context.subscriptions.push(
    vscode.commands.registerCommand('explorerFont.pick', pickFont),
    vscode.commands.registerCommand('explorerFont.apply', applyOnRequest),
    vscode.commands.registerCommand('explorerFont.remove', remove),
    vscode.workspace.onDidChangeConfiguration((event) => {
      // Every window gets this event; only the window in front shows the message.
      if (event.affectsConfiguration('explorerFont') && vscode.window.state.focused) applyOnRequest();
    }),
  );
  restoreSilently();
}

function deactivate() {}

module.exports = { activate, deactivate };
