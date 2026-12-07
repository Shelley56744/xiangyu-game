// node cdp.mjs URL OUTDIR [W H mobile(0/1) port]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const [url, out, W = '1280', H = '800', mob = '0', port = '9333', DPR = ''] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const prof = fs.mkdtempSync('/tmp/cdpprof-');
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let tgt;
for (let i = 0; i < 80; i++) { try { const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); tgt = l.find(t => t.type === 'page'); if (tgt) break; } catch (e) {} await sleep(150); }
const ws = new WebSocket(tgt.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result?.result?.value;
const mobile = mob === '1';
await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: DPR ? +DPR : (mobile ? 2 : 1), mobile });
if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Page.enable'); await send('Runtime.enable');
await send('Page.navigate', { url });
const t0 = Date.now(); let n = 0;
while (Date.now() - t0 < 480000) {
  const t = await ev('document.title');
  if (t && t.startsWith('SHOT:')) {
    const name = t.slice(5);
    let r;
    if (name.startsWith('FULL-')) { const lm = (await send('Page.getLayoutMetrics')).result; const cs = lm.cssContentSize || lm.contentSize; r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.ceil(cs.width), height: Math.min(16000, Math.ceil(cs.height)), scale: 1 } }); }
    else r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(`${out}/${name}.png`, Buffer.from(r.result.data, 'base64')); n++;
    await ev(`document.title='ACK:${name}'`);
  } else if (t === 'DONE') break;
  await sleep(80);
}
console.log('shots', n, '|', await ev(`(document.getElementById('errs')||{}).textContent||'no errs node'`));
ws.close(); chrome.kill('SIGKILL'); fs.rmSync(prof, { recursive: true, force: true }); process.exit(0);
