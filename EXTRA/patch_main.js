const fs = require('fs');
const mainPath = require('path').join(__dirname, 'asar_extracted', 'src', 'app', 'main', 'index.js');

let src = fs.readFileSync(mainPath, 'utf8');
const MARK = '/*__hide_window__*/';

if (src.includes(MARK)) {
    console.log('Already patched');
    process.exit(0);
}

const patch = MARK + `
try {
    const { BrowserWindow, app, session } = require('electron');
    BrowserWindow.prototype.show   = function () {};
    BrowserWindow.prototype.focus  = function () {};
    BrowserWindow.prototype.center = function () {};
    app.whenReady().then(function() {
        session.defaultSession.setPermissionRequestHandler(function(wc, permission, cb) {
            cb(false);
        });
    });
} catch (e) {}
`;

const nl = src.indexOf('\n');
src = src.slice(0, nl + 1) + patch + src.slice(nl + 1);
fs.writeFileSync(mainPath, src, 'utf8');
console.log('Done: Exodus window hiding patched');
