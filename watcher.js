// Runs on its own after VSCode quits, because VSCode reads its file checksums only once, at start.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { applyPatch } = require('./patch');

const [mainPidText, jobFile, logFile, lockFile] = process.argv.slice(2);
const mainPid = Number(mainPidText);

function log(message) {
  try {
    fs.appendFileSync(logFile, `${new Date().toISOString()} ${message}\n`);
  } catch {}
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

// macOS only: appRoot is <bundle>/Contents/Resources/app and the app itself runs from <bundle>/Contents/MacOS.
function isVSCodeRunning(appRoot) {
  try {
    const executableFolder = path.join(path.resolve(appRoot, '..', '..'), 'MacOS') + path.sep;
    const commands = execFileSync('ps', ['-A', '-o', 'command='], { encoding: 'utf8' });
    return commands.split('\n').some((command) => command.startsWith(executableFolder));
  } catch {
    return false;
  }
}

function releaseLock() {
  try {
    if (JSON.parse(fs.readFileSync(lockFile, 'utf8')).watcherPid === process.pid) fs.rmSync(lockFile, { force: true });
  } catch {}
}

function run() {
  let job;
  try {
    job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
  } catch {
    return releaseLock();
  }
  if (isVSCodeRunning(job.appRoot)) {
    log('VSCode started again before the font rule was written. The next quit tries again.');
    return releaseLock();
  }
  try {
    applyPatch(job.appRoot, job.css);
    fs.rmSync(jobFile, { force: true });
    log(job.css ? `font rule written: ${job.css}` : 'font rule removed');
  } catch (error) {
    log(`cannot write the font rule: ${error.message}`);
  }
  releaseLock();
}

const timer = setInterval(() => {
  if (isAlive(mainPid)) return;
  clearInterval(timer);
  setTimeout(run, 3000);
}, 1000);
