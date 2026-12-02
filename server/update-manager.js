// Owner: Time And Time Studio

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function copyFilter(templateRoot) {
  return source => {
    const relative = path.relative(templateRoot, source);
    if (!relative) return true;
    return !relative.split(path.sep).some(part =>
      part === '.git' || part === 'website' || part === 'node_modules');
  };
}

function cleanLegacyFiles(projectRoot) {
  const tmePath = path.join(projectRoot, 'TME');
  for (const target of [
    path.join(tmePath, '.git'),
    path.join(tmePath, 'website'),
    path.join(tmePath, 'TSL'),
    path.join(projectRoot, 'TSL', '.git'),
    path.join(projectRoot, 'TSL', 'website'),
  ]) {
    fs.rmSync(target, { recursive: true, force: true });
  }
}

function updateEngine(projectPath, engine, onStdout, onStderr, onEnd) {
  const projectRoot = path.resolve(projectPath);
  const targetRoot = path.join(projectRoot, 'TME');
  const templateRoot = path.join(ROOT, engine === 'tme' ? 'TME' : 'TSL');
  const targetPath = engine === 'tme' ? targetRoot : path.join(projectRoot, 'TSL');
  const label = engine.toUpperCase();
  let ended = false;

  const finish = (error, result) => {
    if (ended) return;
    ended = true;
    if (onEnd) onEnd(error, result);
  };

  setImmediate(async () => {
    try {
      if (!fs.existsSync(targetRoot) || !fs.statSync(targetRoot).isDirectory()) {
        throw new Error('Project TME folder not found: ' + targetRoot);
      }
      if (!fs.existsSync(templateRoot) || !fs.statSync(templateRoot).isDirectory()) {
        throw new Error('Bundled ' + label + ' files are missing: ' + templateRoot);
      }
      if (onStdout) onStdout('Copying bundled ' + label + ' files into ' + path.relative(projectPath, targetPath) + '\n');
      await fs.promises.cp(templateRoot, targetPath, {
        recursive: true,
        force: true,
        filter: copyFilter(templateRoot),
      });
      cleanLegacyFiles(projectRoot);
      if (onStdout) onStdout(label + ' copy complete\n');
      finish(null, { success: true });
    } catch (error) {
      if (onStderr) onStderr(error.message + '\n');
      finish(error, { success: false });
    }
  });
}

function updateTme(projectPath, onStdout, onStderr, onEnd) {
  return updateEngine(projectPath, 'tme', onStdout, onStderr, onEnd);
}

function updateTsl(projectPath, onStdout, onStderr, onEnd) {
  return updateEngine(projectPath, 'tsl', onStdout, onStderr, onEnd);
}

function updateAll(projectPath, onStdout, onStderr, onEnd) {
  updateTme(projectPath, data => {
    if (onStdout) onStdout('[TME] ' + data);
  }, data => {
    if (onStderr) onStderr('[TME] ' + data);
  }, error => {
    if (error) return onEnd && onEnd(error, { success: false });
    updateTsl(projectPath, data => {
      if (onStdout) onStdout('[TSL] ' + data);
    }, data => {
      if (onStderr) onStderr('[TSL] ' + data);
    }, (tslError, result) => {
      if (onEnd) onEnd(tslError, { success: !tslError, results: [
        { target: 'TME', success: true },
        { target: 'TSL', success: !tslError, result },
      ] });
    });
  });
}

module.exports = { updateTme, updateTsl, updateAll };
