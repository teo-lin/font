const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const START_MARKER = '<!-- explorer-font:start -->';
const END_MARKER = '<!-- explorer-font:end -->';
const BLOCK_PATTERN = new RegExp(`\\s*${START_MARKER}[\\s\\S]*?${END_MARKER}`, 'g');

function findWorkbenchFile(appRoot) {
  const candidates = ['electron-browser', 'electron-sandbox'].map((folder) =>
    path.join(appRoot, 'out', 'vs', 'code', folder, 'workbench', 'workbench.html'),
  );
  return candidates.find((candidate) => fs.existsSync(candidate));
}

// A css of null gives back the original VSCode file.
function patchHtml(html, css) {
  const cleanHtml = html.replace(BLOCK_PATTERN, '');
  if (!css) return cleanHtml;
  return cleanHtml.replace('</head>', `\n\t\t${START_MARKER}<style>${css}</style>${END_MARKER}\n\t</head>`);
}

function checksumOf(html) {
  return crypto.createHash('sha256').update(html, 'utf8').digest('base64').replace(/=+$/, '');
}

function checksumPattern(appRoot, workbenchFile) {
  const checksumKey = path.relative(path.join(appRoot, 'out'), workbenchFile).split(path.sep).join('/');
  return new RegExp(`("${checksumKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"\\s*:\\s*")([^"]*)(")`);
}

function isUpToDate(appRoot, css) {
  const workbenchFile = findWorkbenchFile(appRoot);
  if (!workbenchFile) return true;
  const html = fs.readFileSync(workbenchFile, 'utf8');
  if (patchHtml(html, css) !== html) return false;
  const product = fs.readFileSync(path.join(appRoot, 'product.json'), 'utf8');
  const match = product.match(checksumPattern(appRoot, workbenchFile));
  return !match || match[2] === checksumOf(html);
}

// VSCode shows "installation appears to be corrupt" when product.json has another checksum for the file.
function applyPatch(appRoot, css) {
  const workbenchFile = findWorkbenchFile(appRoot);
  if (!workbenchFile) throw new Error(`no workbench file under ${appRoot}`);
  const html = fs.readFileSync(workbenchFile, 'utf8');
  const patchedHtml = patchHtml(html, css);
  if (patchedHtml !== html) fs.writeFileSync(workbenchFile, patchedHtml, 'utf8');
  const productFile = path.join(appRoot, 'product.json');
  const product = fs.readFileSync(productFile, 'utf8');
  const updated = product.replace(checksumPattern(appRoot, workbenchFile), `$1${checksumOf(patchedHtml)}$3`);
  if (updated !== product) fs.writeFileSync(productFile, updated, 'utf8');
}

module.exports = { findWorkbenchFile, isUpToDate, applyPatch };
