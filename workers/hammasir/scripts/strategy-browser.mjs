// Local Chromium smoke test. Run only against the disposable localhost Worker and website.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const api = 'http://127.0.0.1:8787',
  site = 'http://127.0.0.1:3108/hammasir';
const adminPassword = 'dev-admin-token-0123456789';
const adminLogin = await fetch(api + '/api/admin/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ password: adminPassword }),
});
assert.equal(adminLogin.status, 200);
const { token: adminToken } = await adminLogin.json();
async function admin(path, body) {
  const r = await fetch(api + '/api/admin/' + path, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + adminToken, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal(r.status, 200, 'local admin ' + path);
}
await admin('features', { feature: 'campaign', enabled: false });
await admin('features', { feature: 'strategy', enabled: false });
await admin('teams/save', { id: 'strategy-qa', name: 'واحد آزمایش' });
const employee = { code: 'strategy-qa', name: 'بازبین آزمایشی', teamId: 'strategy-qa', isManager: false };
const all = await (
  await fetch(api + '/api/admin/employees', { headers: { Authorization: 'Bearer ' + adminToken } })
).json();
if (all.employees.some((e) => e.code === employee.code)) await admin('employees/strategy-qa/delete', {});
await admin('employees/save', { ...employee, create: true, pin: '539271', strategyReviewer: false });
const profile = mkdtempSync(join(tmpdir(), 'strategy-chromium-'));
const chrome = spawn(
  process.env.CHROME_BIN || 'google-chrome',
  [
    '--headless',
    '--disable-gpu',
    '--disable-background-networking',
    '--disable-component-update',
    '--no-first-run',
    '--disable-extensions',
    '--no-proxy-server',
    '--disable-sync',
    '--remote-debugging-pipe',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
    '--user-data-dir=' + profile,
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
);
const pending = new Map(),
  errors = [];
let seq = 0,
  buffer = '',
  session;
chrome.stdio[4].setEncoding('utf8');
chrome.stdio[4].on('data', (chunk) => {
  buffer += chunk;
  let end;
  while ((end = buffer.indexOf('\0')) >= 0) {
    const m = JSON.parse(buffer.slice(0, end));
    buffer = buffer.slice(end + 1);
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
      errors.push('browser console error');
    if (m.id && pending.has(m.id)) {
      const done = pending.get(m.id);
      pending.delete(m.id);
      done(m);
    }
  }
});
function send(method, params = {}, sessionId = session) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('CDP timeout: ' + method)), 15000);
    pending.set(id, (m) => {
      clearTimeout(timer);
      if (m.error) reject(new Error(m.error.message));
      else resolve(m.result);
    });
    chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId: sessionId || undefined }) + '\0');
  });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    userGesture: true,
    awaitPromise: true,
  });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}
async function until(expression, label) {
  for (let i = 0; i < 130; i++) {
    if (await evaluate(expression)) return;
    await new Promise((r) => setTimeout(r, 150));
  }
  const state = await evaluate(
    "({ready:document.readyState,hash:location.hash,dialog:!!document.querySelector('dialog[open]'),focus:document.activeElement?.tagName,fullscreen:!!document.fullscreenElement,fallback:!!document.querySelector('.st-full'),alert:document.querySelector('[role=alert]')?.textContent?.slice(0,100)})",
  );
  throw new Error('UI timeout: ' + label + ' · ' + JSON.stringify(state) + ' · ' + errors.join(', '));
}
async function resize(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
}
async function clickButton(label, scope = 'body') {
  const clicked = await evaluate(`(() => {
    const buttons = document.querySelectorAll(${JSON.stringify(scope)} + ' button');
    const button = Array.from(buttons).find(b => b.getClientRects().length && (b.textContent.trim() === ${JSON.stringify(label)} || b.getAttribute('aria-label') === ${JSON.stringify(label)}));
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`);
  assert.ok(clicked, 'clickable button ' + label);
}
async function fill(selector, value) {
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).select()`);
  await send('Input.insertText', { text: value });
}
async function loginEmployee() {
  await until("!!document.querySelector('#hammasir-code')", 'employee login');
  await fill('#hammasir-code', employee.code);
  await fill('#hammasir-pin', '539271');
  await clickButton('ورود', 'form');
}
async function key(keyName, code = keyName) {
  for (const type of ['keyDown', 'keyUp'])
    await send('Input.dispatchKeyEvent', {
      type,
      key: keyName,
      code,
      text: keyName === 'Enter' && type === 'keyDown' ? '\r' : undefined,
      windowsVirtualKeyCode: { Escape: 27, Tab: 9, Enter: 13 }[keyName],
    });
}
async function screenshot(name) {
  if (!process.env.STRATEGY_SCREENSHOT_DIR) return;
  await evaluate(
    "document.querySelector('.strategy-explorer').scrollIntoView({block:'start',behavior:'instant'})",
  );
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(process.env.STRATEGY_SCREENSHOT_DIR, name + '.png'), Buffer.from(data, 'base64'), {
    mode: 0o600,
  });
}
try {
  const target = (await send('Target.getTargets')).targetInfos.find((t) => t.type === 'page');
  session = (await send('Target.attachToTarget', { targetId: target.targetId, flatten: true })).sessionId;
  await send('Runtime.enable');
  await send('Page.enable');
  await resize(1440, 1000);
  await send('Page.navigate', { url: site + '#strategy/map' });
  await until("document.body.innerText.includes('دسترسی پرسنل فعلاً غیرفعال است')", 'closed employee portal');
  assert.equal(await evaluate("!!document.querySelector('#hammasir-code')"), false);
  await clickButton('پنل کارکنان');
  await until("!!document.querySelector('a[href*=tousradieh][href*=auto]')", 'employee menu opens');
  assert.equal(await evaluate("!!document.querySelector('a[href^=\"/hammasir\"]')"), false);

  await evaluate("sessionStorage.setItem('hammasir-admin-token', 'legacy-test-password')");
  await send('Page.navigate', { url: site + '/admin' });
  await until("!!document.querySelector('#admin-password')", 'admin sign-in while paused');
  await until("sessionStorage.getItem('hammasir-admin-token') === null", 'legacy password removed');
  await fill('#admin-password', adminPassword);
  await clickButton('ورود');
  await until("document.querySelectorAll('[role=switch][aria-checked=false]').length===2", 'both admin switches off');
  assert.equal(await evaluate("/^[a-f0-9]{64}$/.test(sessionStorage.getItem('hammasir-admin-session'))"), true);
  await clickButton('راهنمای استراتژی');
  await until("document.querySelectorAll('[data-objective]').length===25", 'admin preview while paused');
  await evaluate("document.querySelector('.st-tabs a[href*=overview]').click()");
  await until("!!document.querySelector('.st-statement')", 'admin preview overview');
  await clickButton('داشبورد');
  await evaluate("document.querySelector('[aria-labelledby=access-strategy]').click()");
  await until("document.querySelector('[aria-labelledby=access-strategy]').getAttribute('aria-checked')==='true'", 'enable guide in admin');
  assert.equal(await evaluate("document.querySelector('[aria-labelledby=access-campaign]').getAttribute('aria-checked')"), 'false');
  await clickButton('پنل کارکنان');
  await until("!!document.querySelector('a[href=\"/hammasir#strategy/map\"]')", 'guide-only employee menu');
  await clickButton('پنل کارکنان');

  await admin('employees/save', { ...employee, strategyReviewer: true });
  await send('Page.navigate', { url: site });
  await loginEmployee();
  await until("document.querySelectorAll('[data-objective]').length===25", 'guide-only login opens map');
  assert.equal(await evaluate("Array.from(document.querySelectorAll('#hammasir-app > div > nav button')).length"), 1);
  await clickButton('خروج');
  await until("!!document.querySelector('#hammasir-code')", 'guide-only logout');
  await admin('employees/save', { ...employee, strategyReviewer: false });

  await send('Page.navigate', { url: site + '/admin' });
  await until("!!document.querySelector('[aria-labelledby=access-campaign]')", 'return to access settings');
  await evaluate("document.querySelector('[aria-labelledby=access-campaign]').click()");
  await until("document.querySelectorAll('[role=switch][aria-checked=true]').length===2", 'enable campaign in admin');

  const nav = await send('Page.navigate', { url: site + '#strategy/map' });
  assert.ok(!nav.errorText, nav.errorText);
  await until("!!document.querySelector('#hammasir-code')", 'existing login');
  assert.equal(await evaluate("!!document.querySelector('.strategy-explorer')"), false);
  await loginEmployee();
  await until(
    "document.body.innerText.includes('مجوز مشاهده این نسخه استراتژی را ندارید')",
    'ungranted deep link',
  );
  assert.equal(
    await evaluate(
      "!!Array.from(document.querySelectorAll('nav button')).find(b=>b.textContent.includes('استراتژی سازمان'))",
    ),
    false,
  );
  await admin('employees/save', { ...employee, strategyReviewer: true });
  await send('Page.reload');
  await until(
    "document.querySelectorAll('[data-objective]').length===25 && document.querySelectorAll('.st-line').length>0",
    'authorized map',
  );
  await screenshot('strategy-map');
  await evaluate("document.querySelector('.st-map>details:last-of-type summary').click()");
  await evaluate("document.querySelector('.st-relations button').click()");
  await until(
    "!!document.querySelector('dialog h3') && document.querySelector('dialog').textContent.includes('فرضیه نیازمند آزمون')",
    'relation drawer',
  );
  await key('Escape');
  await evaluate("document.querySelector('.st-primary-tools button').click()");
  await evaluate("document.querySelector('[data-objective=P3]').focus()");
  await key('Enter');
  await until("document.querySelector('dialog[open] h3')?.textContent.includes('P3')", 'keyboard detail');
  await key('Tab');
  assert.ok(await evaluate("document.querySelector('dialog').contains(document.activeElement)"));
  await key('Escape');
  await until("!document.querySelector('dialog')", 'escape detail');
  assert.equal(await evaluate('document.activeElement?.dataset.objective'), 'P3');
  await evaluate("document.querySelector('.st-search input').focus()");
  await send('Input.insertText', { text: 'P12' });
  await until(
    "document.querySelector('.st-results button')?.textContent.includes('P12')",
    'hidden objective search',
  );
  await evaluate("document.querySelector('.st-results button').click()");
  await until("document.querySelector('dialog h3')?.textContent.includes('P12')", 'hidden objective detail');
  await key('Escape');
  await evaluate(
    "Array.from(document.querySelectorAll('.st-primary-tools button')).find(b=>b.textContent.includes('تمام‌صفحه')).click()",
  );
  await until("!!document.fullscreenElement || !!document.querySelector('.st-full')", 'fullscreen');
  await until(
    "Array.from(document.querySelectorAll('.st-primary-tools button')).some(b=>b.textContent.includes('خروج از تمام‌صفحه'))",
    'fullscreen controls',
  );
  await key('Escape');

  await until("!document.fullscreenElement && !document.querySelector('.st-full')", 'fullscreen exit');
  assert.ok(
    await evaluate("document.activeElement.textContent.includes('تمام‌صفحه') && location.hash.includes('P12')"),
  );
  await evaluate("document.querySelector('.st-tabs a[href*=overview]').click()");
  await until("!!document.querySelector('.st-statement')", 'overview');
  await evaluate("document.querySelector('.st-cards a').click()");
  await until("!!document.querySelector('.st-note') && location.hash.includes('path=')", 'story to map');
  await evaluate("document.querySelector('.st-tabs a[href*=unit]').click()");
  await until("!!document.querySelector('.st-stack select:last-child')", 'unit');
  await evaluate("(()=>{const s=document.querySelector('.st-stack select');s.value='current';s.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await until("Array.from(document.querySelectorAll('.st-stack select')[1].options).some(o=>o.value==='CUR-1')",'reported current units');
  await evaluate("(()=>{const s=document.querySelector('.st-stack select');s.value='proposed';s.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await evaluate(
    "(()=>{const s=document.querySelectorAll('.st-stack select')[1];s.value='U-FIN';s.dispatchEvent(new Event('change',{bubbles:true}));})()",
  );
  await until("!!document.querySelector('.st-stack article .st-links a')", 'unit activity');
  await evaluate("document.querySelector('.st-stack article .st-links a').click()");
  await until("location.hash.includes('focus=out') && !!document.querySelector('.st-map')", 'activity to graph');
  await evaluate('history.back()');
  await until(
    "location.hash.includes('unit=U-FIN') && !!document.querySelector('.st-stack article')",
    'back to unit',
  );
  await resize(320, 800);
  await evaluate("document.querySelector('.st-tabs a[href*=map]').click()");
  await until(
    "!!document.querySelector('.st-list-view') && getComputedStyle(document.querySelector('.st-list-view')).display==='grid'",
    'mobile list',
  );
  assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), 'no page overflow at 320px');
  await screenshot('strategy-mobile');
  await evaluate("document.querySelector('.st-list-view button').click()");
  await until("!!document.querySelector('dialog h3')", 'mobile detail');
  await key('Escape');

  await send('Page.navigate', { url: site + '/admin' });
  await until("document.querySelectorAll('[role=switch][aria-checked=true]').length===2", 'admin settings persist after navigation');
  assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), 'admin dashboard fits 320px');
  await clickButton('اطلاعات پایه');
  await until("!!document.querySelector('[aria-label=\"جدول واحدها و کارگاه‌ها\"]')", 'responsive units table');
  assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), 'records fit 320px');
  await evaluate("document.querySelector('[aria-label=\"جزئیات واحد آزمایش\"]').focus()");
  await key('Enter');
  await until("!!document.querySelector('dialog[open] h3')", 'unit details open by keyboard');
  await key('Tab');
  assert.ok(await evaluate("document.querySelector('dialog').contains(document.activeElement)"));
  await key('Escape');
  await until("!document.querySelector('dialog[open]')", 'unit details close by keyboard');
  assert.equal(await evaluate("document.activeElement.getAttribute('aria-label')"), 'جزئیات واحد آزمایش');

  await clickButton('پرسنل');
  await until("!!document.querySelector('[aria-label=\"جستجوی پرسنل\"]')", 'personnel search');
  await fill('[aria-label="جستجوی پرسنل"]', employee.code);
  await clickButton('جزئیات بازبین آزمایشی');
  await until("!!document.querySelector('dialog[open] input[readonly]')", 'personnel details');
  await evaluate('window.confirm = () => true');
  await clickButton('رمز جدید', 'dialog');
  await until("!!document.querySelector('dialog [role=alert]')", 'one-time replacement PIN');
  await key('Escape');
  await until("!document.querySelector('dialog[open]')", 'close personnel details');

  await clickButton('ورود گروهی');
  await until("!!document.querySelector('textarea[aria-label=\"ردیف‌های امتیاز ماموریت‌ها\"]')", 'mission import form');
  await fill('textarea[aria-label="ردیف‌های امتیاز ماموریت‌ها"]', 'team:strategy-qa,1,7,browser import check');
  await evaluate("document.querySelector('textarea[aria-label=\"ردیف‌های امتیاز ماموریت‌ها\"]').closest('section').querySelector('button').click()");
  await until("document.body.innerText.includes('۱ ردیف ثبت شد')", 'mission import completes');
  await clickButton('امتیاز مأموریت‌ها');
  await until("document.querySelector('[aria-label=\"جدول امتیاز مأموریت‌ها\"]')?.innerText.includes('browser import check')", 'mission list refreshes after import');
  await evaluate("Array.from(document.querySelectorAll('tr')).find(row => row.textContent.includes('browser import check')).querySelector('button').click()");
  await until("!!document.querySelector('dialog[open] input[type=number]')", 'mission details');
  await fill('dialog input[type=number]', '0');
  await clickButton('ذخیره امتیاز', 'dialog');
  await until("document.querySelector('dialog [role=alert]')?.textContent.includes('امتیاز نامعتبر است')", 'mission error stays in dialog');
  assert.equal(await evaluate("document.querySelector('dialog input[type=number]').value"), '0');
  await fill('dialog input[type=number]', '12');
  await clickButton('ذخیره امتیاز', 'dialog');
  await until("!document.querySelector('dialog[open]') && Array.from(document.querySelectorAll('tr')).some(r=>r.textContent.includes('browser import check') && r.textContent.includes('۱۲'))", 'corrected mission score refreshes');
  await evaluate("Array.from(document.querySelectorAll('tr')).find(row => row.textContent.includes('browser import check')).querySelector('button').click()");
  await clickButton('حذف امتیاز', 'dialog');
  await until("!document.querySelector('dialog[open]') && !document.body.innerText.includes('browser import check')", 'mission deleted from list');
  await clickButton('خروج');
  await until("!!document.querySelector('#admin-password') && !sessionStorage.getItem('hammasir-admin-session')", 'admin sign-out clears the session');
  assert.deepEqual(errors, []);
  console.log(
    'Browser passed: employee menus and permissions, admin preview and switches, strategy navigation, 320px tables and dialogs, PIN reset, CSV refresh and mission editing.',
  );
} finally {
  await admin('employees/strategy-qa/delete', {});
  await admin('features', { feature: 'campaign', enabled: false });
  await admin('features', { feature: 'strategy', enabled: false });
  await admin('logout', {});
  if (chrome.exitCode === null && chrome.signalCode === null) {
    const stopped = new Promise((resolve) => chrome.once('close', resolve));
    await send('Browser.close', {}, null).catch(() => chrome.kill());
    await stopped;
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
