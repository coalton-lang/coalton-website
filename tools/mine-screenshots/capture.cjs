const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { chromium } = require('playwright-core');

if (process.platform !== 'win32' || process.argv.length !== 5) {
  throw new Error('Usage on Windows: node capture.cjs <mine.exe> <mine-app dist> <new demo directory>');
}

const [core, dist, home] = process.argv.slice(2).map(p => path.resolve(p));
const temp = path.join(home, 'Temp');
const output = path.join(home, 'screenshots');
const project = path.join(home, 'mandelbrot');
const columns = 100;
const options = {
  cwd: home,
  windowsHide: true,
  env: {
    ...process.env,
    TERM: 'xterm-256color',
    HOME: home,
    USERPROFILE: home,
    LOCALAPPDATA: path.join(home, 'Local'),
    APPDATA: path.join(home, 'Roaming'),
    XDG_CACHE_HOME: path.join(home, 'Cache'),
    XDG_CONFIG_HOME: path.join(home, 'Config'),
    TMP: temp,
    TEMP: temp,
    TMPDIR: temp
  }
};

const assets = new Map([
  ['/', 'index.html'],
  ['/main.js', 'main.js'],
  ['/xterm.css', 'xterm.css'],
  ['/xterm.mjs', 'xterm.mjs'],
  ['/canvas.mjs', 'canvas.mjs']
]);
for (const style of ['', 'Bold', 'Italic', 'BoldItalic']) {
  const font = `IosevkaFixedSlab-Extended${style}.woff2`;
  assets.set(`/fonts/${font}`, path.join('fonts', font));
}

fs.accessSync(core);
for (const file of assets.values()) fs.accessSync(path.join(dist, file));

// Require a fresh home so the demo never reads or overwrites a user's .mine.
fs.mkdirSync(home);
fs.mkdirSync(output);
fs.mkdirSync(temp);
process.env.TEMP = process.env.TMP = temp;
fs.cpSync(path.join(__dirname, 'mandelbrot'), project, { recursive: true });
fs.writeFileSync(path.join(home, '.mine'),
  `(:project-roots (${JSON.stringify(home + path.sep)}) :app-font-size 33 :check-for-updates nil)\n`);
const [size, family] = execFileSync(core, ['--print-font-config'], { ...options, encoding: 'utf8' })
  .trim().split(/\r?\n/);

async function terminalControls(page, rows) {
  // xterm draws to a canvas. Read its live buffer without patching Mine's frontend.
  const cdp = await page.context().newCDPSession(page);
  const { result } = await cdp.send('Runtime.evaluate', {
    expression: "import(new URL('xterm.mjs', location.href).href).then(m => m.Terminal.prototype)",
    awaitPromise: true
  });
  const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: result.objectId });
  await cdp.send('Runtime.callFunctionOn', {
    objectId: objects.objectId,
    functionDeclaration: `function() { window.term = this.find(t => t.element?.closest('#terminal')); }`
  });
  const cell = await page.evaluate(() => {
    const t = window.term;
    t.options.cursorBlink = false;
    window.lines = () => Array.from({ length: t.rows }, (_, i) =>
      t.buffer.active.getLine(i + t.buffer.active.viewportY).translateToString(true));
    return t.dimensions.css.cell;
  });
  await page.setViewportSize({ width: Math.ceil(columns * cell.width), height: Math.ceil(rows * cell.height) });
  await page.waitForFunction(([cols, rows]) => window.term.cols === cols && window.term.rows === rows,
    [columns, rows]);

  const wait = text => page.waitForFunction(text => window.lines().some(line => line.includes(text)), text);
  async function key(name, count = 1) {
    for (let i = 0; i < count; i++) await page.keyboard.press(name);
    await sleep(60);
  }
  async function click(token, offset) {
    await wait(token);
    const lines = await page.evaluate(() => window.lines());
    const y = lines.findIndex(line => line.includes(token));
    const x = lines[y].indexOf(token) + offset;
    await page.mouse.click((x + 0.5) * cell.width, (y + 0.5) * cell.height);
    await page.mouse.move(0, 0);
    await sleep(60);
  }
  async function submit(form, expected) {
    await page.evaluate(s => window.term.paste(s), form);
    await key('Enter');
    await wait(expected);
  }
  async function beamFile() {
    await key('Alt+k');
    await wait('(0 diagnostics)');
  }
  await wait('F1:mine');
  return { key, click, wait, submit, beamFile, page };
}

async function capture(browser, name, rows, drive) {
  const page = await browser.newPage({ viewport: { width: columns * 19, height: rows * 41 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(15000);
  let child, done, failure;
  let writing = Promise.resolve();
  const fail = error => {
    failure = error;
    console.error(error);
  };
  page.on('pageerror', fail);
  try {
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      const file = assets.get(url.pathname);
      if (url.origin !== 'http://mine.localhost' || !file) return route.abort();
      return route.fulfill({ path: path.join(dist, file) });
    });

    // Mirror the Windows Tauri host's stdin/stdout bridge, including its resize sequence.
    await page.exposeFunction('invoke', (cmd, args) => {
      switch (cmd) {
        case 'get_font_config':
          return { font_family: family, font_size: Number(size) };
        case 'spawn_pty': {
          if (child) throw new Error('Duplicate launch');
          const files = name === 'build' ? [] : [path.join(project, 'mandelbrot.asd')];
          child = spawn(core, files, {
            ...options,
            env: { ...options.env, COLUMNS: String(args.cols), LINES: String(args.rows) }
          });
          done = once(child, 'close').catch(fail);
          child.stderr.pipe(process.stderr, { end: false });
          child.stdin.on('error', fail);
          child.stdout.on('data', bytes => {
            writing = writing.then(() => page.evaluate(data => window.emitData(data), [...bytes])).catch(fail);
          });
          return;
        }
        case 'write_pty':
          child.stdin.write(args.data);
          return;
        case 'resize_pty':
          child.stdin.write(`\x1b[8;${args.rows};${args.cols}t`);
          return;
        case 'close_window':
          child.stdin.end();
          return;
        default:
          throw new Error(`Unhandled command ${cmd}`);
      }
    });
    await page.addInitScript(() => {
      const events = new Map();
      window.__TAURI__ = {
        core: { invoke: window.invoke },
        event: { listen: async (name, callback) => { events.set(name, callback); } }
      };
      window.emitData = payload => events.get('pty-data')({ payload });
    });
    await page.goto('http://mine.localhost/');
    await page.waitForSelector('#terminal canvas');
    await drive(await terminalControls(page, rows));
    await writing;
    await page.evaluate(() => new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    if (failure) throw failure;
    if (child.exitCode !== null) throw new Error(`Mine exited before capturing ${name}`);
    const file = path.join(output, `mine-${name}.png`);
    await page.screenshot({ path: file, caret: 'initial' });
    console.log(file);
  } finally {
    if (child?.pid && child.exitCode === null) {
      if (child.stdin.writable) child.stdin.end('\x11');
      await Promise.race([done, sleep(3000, undefined, { ref: false })]);
      if (child.exitCode === null) {
        execFileSync('powershell.exe', ['-NoProfile', '-Command', `Stop-Process -Id ${child.pid}`]);
        throw new Error('Mine did not terminate after input closed');
      }
    }
    await writing;
    await page.close();
  }
}

async function main() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    await capture(browser, 'repl', 41, async ({ key, click, wait, submit, beamFile }) => {
      await key('Control+e');
      await wait('[EDIT');
      await click('(define (escape-time', 13);
      await beamFile();
      await key('Control+r');
      await submit('(in-package #:mandelbrot)', 'Package: MANDELBROT');
      await submit('(main)', 'No values returned');
      await key('Control+e');
      await wait('50x zoom');
      await wait('escape-time ::');
    });

    await capture(browser, 'build', 43, async ({ key, click, wait, submit, beamFile, page }) => {
      await key('F5');
      await wait('New Project');
      await key('Enter');
      await wait('Project name:');
      await page.keyboard.type('hello');
      await key('ArrowDown', 3);
      await key('Enter');
      await wait('hello.asd');
      await key('Control+e');
      await wait('[EDIT');
      await click('(define (main)', 11);
      await key('Control+r');
      await wait('Status: Ready');
      await submit(',clear', 'Output cleared');
      await key('Control+e');
      await beamFile();
      await key('Control+r');
      await submit('(in-package #:hello)', 'Package: HELLO');
      await submit('(main)', 'No values returned');
      await key('Control+e');
      await key('F5');
      await wait('Build Executable');
      await key('ArrowUp');
      await key('Enter');
      await wait('hello::main');
      for (const label of ['Output file:', 'Build log:', 'Entry point:']) {
        await key('ArrowDown');
        await page.waitForFunction(text => window.lines()[window.term.buffer.active.cursorY].includes(text), label);
      }
      // Move past the Coalton mode selector to the Build button.
      await key('ArrowDown', 2);
      await page.waitForFunction(() => {
        const lines = window.lines();
        const row = lines.findIndex(line => /Build\s+Cancel/.test(line));
        const buffer = window.term.buffer.active;
        return row >= 0 && buffer.getLine(row + buffer.viewportY).getCell(lines[row].indexOf('Build')).isBold();
      });
    });

    await capture(browser, 'debugger', 29, async ({ key, wait, submit, beamFile }) => {
      await key('Control+e');
      await beamFile();
      await key('Control+r');
      await submit('(in-package #:mandelbrot)', 'Package: MANDELBROT');
      await key('Control+r');
      await submit('(cl:/ 1 0)', 'DIVISION-BY-ZERO');
      await wait('MISER-INTERNAL');
    });

    await capture(browser, 'diagnostics', 38, async ({ key, wait, click, page }) => {
      await key('Control+e');
      await wait('[EDIT');
      await click('2 (* x y)', 1);
      await page.keyboard.type('.0');
      await wait('2.0 (* x y)');
      await key('Alt+k');
      await wait('Type mismatch');
      await key('Control+e');
      await key('Alt+]');
      await wait("Expected type 'F64' but got 'F32'");
      await key('ArrowRight', 2);
    });

    await capture(browser, 'autocomplete', 31, async ({ key, wait, click, beamFile }) => {
      await key('Control+e');
      await beamFile();
      await key('Control+e');
      const end = fs.readFileSync(path.join(project, 'src', 'main.ct'), 'utf8').split('\n').length;
      await key('ArrowDown', end);
      await wait(`\u2502${end}`);
      await click('list:range', 6);
      await key('Delete', 4);
      await key('Tab');
      await wait('list:reverse');
    });

    await capture(browser, 'structural', 32, async ({ key, wait }) => {
      await key('F3');
      await wait('Structural Lessons');
      await key('ArrowUp');
      await key('Enter');
      await wait('Introduction');
      await key('Enter');
      await wait('Parentheses');
      for (const lesson of ['Deletion', 'Join (4/10)']) {
        await key('Tab');
        await key('ArrowRight', 2);
        await key('Enter');
        await wait(lesson);
      }
      await key('ArrowLeft', 5);
      await key('Alt+ArrowRight');
      await key('Enter');
      await wait('Correct!');
    });
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
