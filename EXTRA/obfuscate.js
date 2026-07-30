#!/usr/bin/env node
/**
 * 6-pass JS obfuscation using javascript-obfuscator.
 * Usage: node obfuscate.js input.js [output.js]
 */

const { execFileSync, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PASS_FULL = {
  'compact': 'true',
  'control-flow-flattening': 'false',
  'dead-code-injection': 'true',
  'dead-code-injection-threshold': '0.1',
  'identifier-names-generator': 'hexadecimal',
  'rename-globals': 'true',
  'rename-properties': 'false',
  'split-strings': 'true',
  'split-strings-chunk-length': '5',
  'string-array': 'true',
  'string-array-encoding': 'base64',
  'string-array-threshold': '0.75',
  'transform-object-keys': 'true',
  'unicode-escape-sequence': 'false',
  'self-defending': 'false',
};

const PASS_LIGHT = {
  'compact': 'true',
  'control-flow-flattening': 'false',
  'dead-code-injection': 'false',
  'identifier-names-generator': 'hexadecimal',
  'rename-globals': 'false',
  'rename-properties': 'false',
  'string-array': 'false',
  'string-array-encoding': 'none',
  'unicode-escape-sequence': 'false',
  'self-defending': 'false',
  'split-strings': 'false',
  'numbers-to-expressions': 'true',
  'simplify': 'true',
};

const DEFAULT_PASSES = [PASS_FULL, PASS_LIGHT, PASS_LIGHT, PASS_LIGHT, PASS_LIGHT];
const PASSES_FULL_ONLY = [PASS_FULL, PASS_FULL, PASS_FULL, PASS_LIGHT];

function findObfuscator() {
  const appdata = process.env.APPDATA || '';
  const userprofile = process.env.USERPROFILE || '';
  const candidates = [
    path.join(appdata, 'npm', 'javascript-obfuscator.cmd'),
    path.join(userprofile, 'AppData', 'Roaming', 'npm', 'javascript-obfuscator.cmd'),
    'javascript-obfuscator',
  ];
  for (const cmd of candidates) {
    try {
      execFileSync(cmd, ['--version'], { stdio: 'ignore', shell: true, timeout: 15000 });
      return cmd;
    } catch (_) {}
  }
  return null;
}

function fixBadEscapes(code) {
  return code.replace(/\\x(..)/g, (match, after) => {
    return /^[0-9a-fA-F]{2}$/.test(after) ? match : '\\\\x' + after;
  });
}

function stripStrictMode(filePath) {
  let code = fs.readFileSync(filePath, 'utf8');
  const stripped = code.replace(/'use strict';/g, '').replace(/"use strict";/g, '');
  if (stripped !== code) fs.writeFileSync(filePath, stripped, 'utf8');
}

function runPass(cmd, inputPath, outputPath, options, passNum) {
  const args = [inputPath, '--output', outputPath];
  for (const [key, val] of Object.entries(options)) {
    args.push(`--${key}`, val);
  }
  try {
    execFileSync(cmd, args, {
      stdio: 'pipe',
      shell: true,
      timeout: 300000,
      env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=4096' },
    });
    return true;
  } catch (err) {
    console.error(`\n  [!] Pass ${passNum} error:`);
    console.error('      ' + (err.stderr ? err.stderr.toString().trim() : err.message));
    return false;
  }
}

function main() {
  const rawArgs = process.argv.slice(2);
  const fullOnly = rawArgs.includes('--full-only');
  const args = rawArgs.filter(a => a !== '--full-only');

  if (args.length < 1) {
    console.error(`Usage: node ${path.basename(__filename)} <input.js> [output.js] [--full-only]`);
    process.exit(1);
  }

  const inputPath = path.resolve(args[0]);
  let outputPath = args[1] ? path.resolve(args[1]) : null;

  if (!fs.existsSync(inputPath)) {
    console.error(`Error: file not found: ${inputPath}`);
    process.exit(1);
  }

  const PASSES = fullOnly ? PASSES_FULL_ONLY : DEFAULT_PASSES;

  const cmd = findObfuscator();
  if (!cmd) {
    console.error('Error: javascript-obfuscator not found.');
    console.error('Install it:  npm install -g javascript-obfuscator');
    process.exit(1);
  }

  console.log(`[*] Using: ${cmd}`);

  let content = fs.readFileSync(inputPath, 'utf8');
  content = fixBadEscapes(content);

  const origSize = Buffer.byteLength(content, 'utf8');
  console.log(`[*] Input: ${origSize.toLocaleString()} bytes`);
  console.log(`[*] Starting ${PASSES.length}-pass obfuscation...\n`);

  const tmpdir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsob_'));
  try {
    let current = path.join(tmpdir, 'pass_input.js');
    fs.writeFileSync(current, content, 'utf8');

    for (let i = 0; i < PASSES.length; i++) {
      const passOutput = path.join(tmpdir, `pass_${i + 1}.js`);
      process.stdout.write(`  Pass ${i + 1}/${PASSES.length} ... `);

      if (!runPass(cmd, current, passOutput, PASSES[i], i + 1)) {
        console.log('FAILED — stopping.');
        process.exit(1);
      }

      const size = fs.statSync(passOutput).size;
      console.log(`done (${size.toLocaleString()} bytes)`);
      if (i < PASSES.length - 1) stripStrictMode(passOutput);
      fs.unlinkSync(current);
      current = passOutput;
    }

    if (outputPath === null) {
      const ext = path.extname(inputPath);
      outputPath = inputPath.slice(0, -ext.length) + '.obf' + ext;
    }

    fs.copyFileSync(current, outputPath);
  } finally {
    fs.rmSync(tmpdir, { recursive: true, force: true });
  }

  const outSize = Buffer.byteLength(fs.readFileSync(outputPath, 'utf8'), 'utf8');
  console.log(`\n[*] Original:   ${origSize.toLocaleString()} bytes`);
  console.log(`[*] Obfuscated: ${outSize.toLocaleString()} bytes (${Math.round(outSize / Math.max(origSize, 1) * 100)}%)`);
  console.log(`[*] Saved to:   ${outputPath}`);
}

main();
