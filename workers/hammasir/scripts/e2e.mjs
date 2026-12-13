// Usage: with a fresh local DB (npm run db:migrate:local && npm run db:seed:local) and
// `npx wrangler dev --port 8787 --var CAMPAIGN_START:2026-06-01` running with the .dev.vars
// from README.md, run `node scripts/e2e.mjs`. It creates test units/personnel in that DB.
import { readFileSync } from 'node:fs';

const API = 'http://127.0.0.1:' + Number(process.env.HAMMASIR_TEST_PORT || 8787);
const ADMIN_PASSWORD = 'dev-admin-token-0123456789';
let failures = 0;
let passes = 0;

function check(name, condition, detail) {
  if (condition) passes++;
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? '' : JSON.stringify(detail).slice(0, 400));
  }
}

async function call(path, { token, body, method, raw, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (body !== undefined || raw !== undefined) h['Content-Type'] = 'application/json';
  const res = await fetch(API + path, {
    method: method ?? (body !== undefined || raw !== undefined ? 'POST' : 'GET'),
    headers: h,
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {}
  return { status: res.status, data, text, headers: res.headers };
}

const loginAdmin = (password = ADMIN_PASSWORD) => call('/api/admin/login', { body: { password } });
const signedIn = await loginAdmin();
const ADMIN = signedIn.data?.token;
check('admin login issues an opaque session', signedIn.status === 200 && /^[a-f0-9]{64}$/.test(ADMIN));
if (!ADMIN) process.exit(1);
const admin = (path, body) => call(path, { token: ADMIN, body });
const login = (code, pin) => call('/api/login', { body: { code, pin } });
const me = async (t) => (await call('/api/me', { token: t })).data;
const setFeature = (feature, enabled) => admin('/api/admin/features', { feature, enabled });

// ---------- admin auth & imports ----------
check('admin bad token 401', (await call('/api/admin/overview', { token: 'wrong-token-xxxxxxxxxx' })).status === 401);
check('admin password cannot authorize requests', (await call('/api/admin/overview', { token: ADMIN_PASSWORD })).status === 401);
check('admin bad password 401', (await loginAdmin('invalid-password')).status === 401);
const separateSession = (await loginAdmin()).data.token;
check('each admin login issues a different session', separateSession !== ADMIN);
check('admin logout succeeds', (await call('/api/admin/logout', { token: separateSession, body: {} })).status === 200);
check('signed-out admin session cannot be reused', (await call('/api/admin/overview', { token: separateSession })).status === 401);
let r = await call('/api/admin/overview', { token: ADMIN });
check('admin overview ok', r.status === 200 && r.data.ok, r.data);
check('overview has 11 tracks', r.data.tracks?.length === 11, r.data.tracks?.length);
check('overview store data', r.data.rewards?.length === 4 && Array.isArray(r.data.pendingRedemptions), r.data.rewards);
const initialStatus = await call('/api/status');
check('both features default off', initialStatus.data.features.campaign === false && initialStatus.data.features.strategy === false);
check('public status has only flags and is uncached', Object.keys(initialStatus.data).length === 2 && initialStatus.headers.get('cache-control') === 'no-store');
check('employee login stays closed when both features are off', (await login('2001', '123456')).status === 403);
check('signed-out visitor cannot change features', (await call('/api/admin/features', { body: { feature: 'campaign', enabled: true } })).status === 401);
check('switch rejects invalid value', (await setFeature('campaign', 'true')).status === 400);
check('switch rejects unknown feature', (await setFeature('unknown', true)).status === 400);
check('campaign can open independently', (await setFeature('campaign', true)).data.features.strategy === false);

r = await admin('/api/admin/teams', { text: 'id,name\nsite-a,کارگاه الف\nBad Id,غلط\nsite-b,کارگاه ب' });
check('teams import 2 ok + 1 error', r.data.imported === 2 && r.data.errors.length === 1, r.data);

r = await admin('/api/admin/employees', {
  text: [
    'کد\tنام\tواحد\tرمز\tحوزه\tمدیر',
    '۲۰۰۱\tتکنسین الف\tsite-a\t۱۲۳۴۵۶\ttechnical\t',
    '2002\tحسابدار ب\tsite-a\t223344\tfinance\t',
    '2003\tبدون واحد\tsite-b\t334455\t\t',
    '2004\tمدیر الف\tsite-a\t445566\ttechnical\tمدیر',
    '2005\tمدیر قدیمی\tsite-b\t556677\tmanagement\t',
    '2006\tکارخانه\tsite-b\t667788\tplants\t',
    '2007\tرمز کوتاه\tsite-a\t1234\ttechnical\t',
    '2008\tحوزه غلط\tsite-a\t556677\tmarketing\t',
  ].join('\n'),
});
check('employees import 6 ok + 2 errors', r.data.imported === 6 && r.data.errors.length === 2, r.data);

const tA = (await login('2001', '123456')).data.token;
const tB = (await login('2002', '۲۲۳۳۴۴')).data.token;
const tC = (await login('2003', '334455')).data.token;
const tM = (await login('2004', '445566')).data.token;
const tOld = (await login('2005', '556677')).data.token;
const tP = (await login('2006', '667788')).data.token;
check('logins', [tA, tB, tC, tM, tOld, tP].every((t) => t?.length === 64));
check('wrong pin 401', (await login('2001', '000000')).status === 401);

// ---------- roles ----------
let m = await me(tM);
check('manager flag + unit', m.employee.isManager && m.employee.department === 'technical', m.employee);
m = await me(tOld);
check('legacy "management" -> manager, no unit', m.employee.isManager && m.employee.department === null, m.employee);
m = await me(tA);
check('wallet has 3 shares + balance', ['knowledge', 'ai', 'missions', 'total', 'spent', 'balance'].every((k) => k in m.wallet), m.wallet);
check('operational tasks = shared + unit', m.operationalTasks.length === 3 + 3, m.operationalTasks);

const trackIds = async (t) => (await call('/api/tracks', { token: t })).data.tracks.map((x) => x.id).join(',');
check('A tracks', (await trackIds(tA)) === 'strategy,technical,ai', await trackIds(tA));
check('B tracks', (await trackIds(tB)) === 'strategy,finance,ai');
check('C tracks (no unit)', (await trackIds(tC)) === 'strategy,ai');
check('M tracks (manager + unit)', (await trackIds(tM)) === 'strategy,management,technical,ai', await trackIds(tM));
check('P tracks (plants)', (await trackIds(tP)) === 'strategy,plants,ai');
check('A cannot open management', (await call('/api/tracks/management', { token: tA })).status === 404);

r = await call('/api/tracks/technical', { token: tA });
check('track has learning map + ops tasks', r.data.track.learningMap.length === 4 && r.data.track.operationalTasks.length === 3);
r = await call('/api/tracks/ai', { token: tP });
check('AI capstone variant for plants', r.data.track.capstone.title.includes('کارخانه'), r.data.track.capstone.title);
r = await call('/api/tracks/ai', { token: tM });
check('AI capstone variant for managers', r.data.track.capstone.title.includes('مدیران'), r.data.track.capstone.title);
r = await call('/api/tracks/technical/modules/technical-1', { token: tA });
check('module hides answers', r.status === 200 && !r.text.includes('"answer"') && !r.text.includes('"explain"'));

// ---------- module quiz and shares ----------
const submitModule = (t, track, mod, answers) => call(`/api/tracks/${track}/modules/${mod}/submit`, { token: t, body: { answers } });
async function passTrack(t, trackId) {
  const track = (await call(`/api/tracks/${trackId}`, { token: t })).data.track;
  let earned = 0;
  for (const mod of track.modules) {
    const first = await submitModule(t, trackId, mod.id, [0, 0, 0, 0]);
    earned += first.data.result.earned;
    if (!first.data.result.passed) await submitModule(t, trackId, mod.id, first.data.answers);
  }
  return earned;
}
r = await submitModule(tA, 'technical', 'technical-1', [0, 0, 0, 0]);
const firstEarned = r.data.result.earned;
r = await submitModule(tA, 'technical', 'technical-1', r.data.answers);
check('retry passes, no points', r.data.result.passed && r.data.result.earned === 0);
const aiEarned = await passTrack(tA, 'ai');
m = await me(tA);
check('AI modules -> ai share', m.wallet.ai === aiEarned && m.wallet.knowledge === firstEarned, m.wallet);

// ---------- capstones ----------
const longText = 'گزارش پروژه پایانی کامل: '.repeat(8);
const capstone = (t, track, text) => call(`/api/tracks/${track}/capstone`, { token: t, body: { text } });
check('capstone before passing 403', (await capstone(tA, 'strategy', longText)).status === 403);
const strategyEarned = await passTrack(tA, 'strategy');
check('strategy capstone ok', (await capstone(tA, 'strategy', longText)).status === 200);
check('ai capstone ok', (await capstone(tA, 'ai', longText)).status === 200);
check('capstone duplicate 409', (await capstone(tA, 'strategy', longText)).status === 409);

// manager scope: M (site-a) can see/approve A (site-a); not their own; Old (site-b) cannot
let team = (await call('/api/team', { token: tM })).data;
check('team dashboard lists A capstones', team.pendingCapstones.filter((c) => c.employeeCode === '2001').length === 2, team.pendingCapstones);
check('team excludes manager self', !team.members.some((x) => x.code === '2004') && team.members.some((x) => x.code === '2001'));
check('non-manager team 403', (await call('/api/team', { token: tA })).status === 403);
check('other-site manager cannot approve', (await call('/api/team/capstones/review', { token: tOld, body: { employeeCode: '2001', trackId: 'strategy', approve: true } })).status === 404);
check('non-manager cannot approve', (await call('/api/team/capstones/review', { token: tB, body: { employeeCode: '2001', trackId: 'strategy', approve: true } })).status === 403);
const before = (await me(tA)).wallet;
check('manager approves strategy', (await call('/api/team/capstones/review', { token: tM, body: { employeeCode: '2001', trackId: 'strategy', approve: true } })).status === 200);
check('admin approves ai', (await admin('/api/admin/capstones/review', { employeeCode: '2001', trackId: 'ai', approve: true })).status === 200);
let after = (await me(tA)).wallet;
check('strategy capstone -> missions, ai capstone -> ai', after.missions - before.missions === 120 && after.ai - before.ai === 120, { before, after });
check('knowledge = lesson first attempts', after.knowledge === firstEarned + strategyEarned, after);

// ---------- profile ----------
check('profile bad mobile 400', (await call('/api/profile', { token: tB, body: { jobTitle: 'حسابدار', mobile: '12345' } })).status === 400);
r = await call('/api/profile', { token: tB, body: { jobTitle: 'حسابدار', mobile: '۰۹۱۲۳۴۵۶۷۸۹' } });
check('profile saved + awarded', r.status === 200 && r.data.awarded === 20, r.data);
r = await call('/api/profile', { token: tB, body: { jobTitle: 'حسابدار ارشد', mobile: '09123456789' } });
check('profile update no second award', r.data.awarded === 0);
m = await me(tB);
check('profile points once', m.wallet.missions === 20 && m.employee.mobile === '09123456789', m);

// ---------- improvement projects ----------
const proj = { title: 'نوبت‌بندی ارسال آسفالت', category: 'waste', problem: 'فینیشر روزانه ۹۰ دقیقه منتظر آسفالت است', solution: 'اعلام نیاز تا ساعت ۱۴ روز قبل و نوبت‌بندی ارسال' };
check('improvement bad category 400', (await call('/api/improvements', { token: tA, body: { ...proj, category: 'x' } })).status === 400);
check('improvement short 400', (await call('/api/improvements', { token: tA, body: { ...proj, problem: 'کوتاه' } })).status === 400);
check('improvement submit', (await call('/api/improvements', { token: tA, body: proj })).status === 200);
const projects = (await call('/api/improvements', { token: tA })).data.projects;
check('my projects', projects.length === 1 && projects[0].status === 'pending');
team = (await call('/api/team', { token: tM })).data;
const pid = team.pendingImprovements[0]?.id;
check('manager sees improvement', !!pid);
check('approve without scores 400', (await call('/api/team/improvements/review', { token: tM, body: { id: pid, approve: true } })).status === 400);
check('reject without feedback 400', (await call('/api/team/improvements/review', { token: tM, body: { id: pid, approve: false } })).status === 400);
check('other-site manager 404', (await call('/api/team/improvements/review', { token: tOld, body: { id: pid, approve: true, ease: 5, impact: 5 } })).status === 404);
const beforeImp = (await me(tA)).wallet.missions;
r = await call('/api/team/improvements/review', { token: tM, body: { id: pid, approve: true, ease: 4, impact: 5 } });
check('approve improvement 4x5x8=160', r.status === 200 && r.data.points === 160, r.data);
check('improvement points -> missions', (await me(tA)).wallet.missions - beforeImp === 160);
r = await call('/api/admin/overview', { token: ADMIN });
check('top improvements', r.data.topImprovements[0]?.points === 160);
for (let i = 0; i < 3; i++) await call('/api/improvements', { token: tC, body: proj });
check('max 3 pending', (await call('/api/improvements', { token: tC, body: proj })).status === 409);

// ---------- store ----------
check('add reward', (await admin('/api/admin/rewards', { title: 'تست', cost: 50, stock: 1 })).status === 200);
check('bad reward', (await admin('/api/admin/rewards', { title: 'x', cost: -5 })).status === 400);
let store = (await call('/api/store', { token: tC })).data;
const cheap = store.rewards.find((x) => x.title === 'تست');
check('store lists rewards', cheap && cheap.left === 1);
check('redeem without points 409', (await call('/api/store/redeem', { token: tC, body: { rewardId: cheap.id } })).status === 409);
const aBefore = (await me(tA)).wallet;
check('redeem ok', (await call('/api/store/redeem', { token: tA, body: { rewardId: cheap.id } })).status === 200);
const aAfter = (await me(tA)).wallet;
check('balance reduced, total unchanged', aAfter.balance === aBefore.balance - 50 && aAfter.total === aBefore.total, { aBefore, aAfter });
check('stock exhausted 409', (await call('/api/store/redeem', { token: tB, body: { rewardId: cheap.id } })).status === 409);
r = await call('/api/admin/overview', { token: ADMIN });
const red = r.data.pendingRedemptions.find((x) => x.employeeCode === '2001');
check('admin sees redemption', !!red);
check('reject refunds', (await admin('/api/admin/redemptions/review', { id: red.id, approve: false })).status === 200 && (await me(tA)).wallet.balance === aBefore.balance);
check('archive reward', (await admin(`/api/admin/rewards/${cheap.id}/archive`, {})).status === 200);
store = (await call('/api/store', { token: tA })).data;
check('archived hidden', !store.rewards.some((x) => x.id === cheap.id));

// ---------- messages ----------
check('manager message own team', (await call('/api/team/messages', { token: tM, body: { to: '2001', text: 'آفرین!' } })).status === 200);
check('manager message other team 404', (await call('/api/team/messages', { token: tM, body: { to: '2003', text: 'سلام' } })).status === 404);
check('admin message anyone', (await admin('/api/admin/messages', { to: '2003', text: 'خوش آمدید' })).status === 200);
m = await me(tA);
check('member sees message', m.messages[0]?.text === 'آفرین!' && m.messages[0]?.fromName === 'مدیر الف', m.messages);

// ---------- league, people export, claims scope ----------
r = await call('/api/leaderboard', { token: tB });
check('leaderboard has sites', r.data.teams.some((t) => t.id === 'site-a'));
r = await call('/api/admin/people', { token: ADMIN });
check('people export', r.data.people.length >= 6 && 'total' in r.data.people[0]);
const act = (await call('/api/activities', { token: tA })).data.activities[0];
await call(`/api/activities/${act.id}/claim`, { token: tA, body: { note: 'دیدم' } });
check('other-site manager cannot approve claim', (await call('/api/team/claims/review', { token: tOld, body: { employeeCode: '2001', activityId: act.id, approve: true } })).status === 404);
check('manager approves claim', (await call('/api/team/claims/review', { token: tM, body: { employeeCode: '2001', activityId: act.id, approve: true } })).status === 200);



// ---------- imports without a PIN column (sample-data files as shipped) ----------
const sampleDir = new URL('../sample-data/', import.meta.url);
r = await admin('/api/admin/employees', { text: readFileSync(new URL('personnel.csv', sampleDir), 'utf8') });
check('sample personnel.csv imports without PINs', r.data.imported === 24 && r.data.errors.length === 0 && r.data.pins.length === 24, r.data);
const sample = r.data.pins.find((p) => p.code === '9001');
check('generated sample PIN logs in', /^\d{6}$/.test(sample.pin) && (await login('9001', sample.pin)).status === 200);
r = await call('/api/admin/employees', { token: ADMIN });
const s9001 = r.data.employees.find((x) => x.code === '9001');
check('format without PIN keeps unit + manager', s9001.department === 'plants' && s9001.isManager === 1, s9001);
r = await admin('/api/admin/employees', { text: '9001,سرپرست نمونه گلبهار,golbahar,plants,مدیر' });
check('re-import existing keeps PIN (no new pins)', r.data.pins.length === 0 && (await login('9001', sample.pin)).status === 200);
r = await admin('/api/admin/employees', { text: '5001,نفر بی‌رمز,site-a,,hr' });
check('blank PIN for new person creates + generates', r.data.imported === 1 && r.data.pins.length === 1 && (await login('5001', r.data.pins[0].pin)).status === 200, r.data);
r = await admin('/api/admin/missions', { text: readFileSync(new URL('missions.csv', sampleDir), 'utf8') });
check('sample missions.csv imports', r.data.imported === 12 && r.data.errors.length === 0, r.data);

// ---------- admin CRUD tables ----------
check('team save bad id 400', (await admin('/api/admin/teams/save', { id: 'Bad Id', name: 'x' })).status === 400);
check('team create', (await admin('/api/admin/teams/save', { id: 'site-c', name: 'کارگاه ج' })).status === 200);
check('team rename', (await admin('/api/admin/teams/save', { id: 'site-c', name: 'کارگاه جیم' })).status === 200);
r = await call('/api/admin/overview', { token: ADMIN });
check('renamed in overview', r.data.units.find((u) => u.id === 'site-c')?.name === 'کارگاه جیم');
check('delete team with members 409', (await admin('/api/admin/teams/site-a/delete', {})).status === 409);

r = await admin('/api/admin/employees/save', { create: true, code: '3001', name: 'نفر جدید', teamId: 'site-c', department: 'rnd', isManager: false });
const genPin = r.data.pin;
check('create employee returns generated pin', r.status === 200 && /^\d{6}$/.test(genPin), r.data);
check('generated pin logs in', (await login('3001', genPin)).status === 200);
check('duplicate code 409', (await admin('/api/admin/employees/save', { create: true, code: '3001', name: 'x', teamId: 'site-c' })).status === 409);
check('bad unit 400', (await admin('/api/admin/employees/save', { create: true, code: '3002', name: 'x', teamId: 'nope' })).status === 400);
check('bad department 400', (await admin('/api/admin/employees/save', { create: true, code: '3002', name: 'x', teamId: 'site-c', department: 'zzz' })).status === 400);
check('custom pin', (await admin('/api/admin/employees/save', { create: true, code: '3002', name: 'دوم', teamId: 'site-c', pin: '135792' })).data.pin === '135792');
check('edit employee', (await admin('/api/admin/employees/save', { code: '3001', name: 'نفر ویرایش‌شده', teamId: 'site-c', department: 'hr', isManager: true })).status === 200);
r = await call('/api/admin/employees', { token: ADMIN });
const edited = r.data.employees.find((x) => x.code === '3001');
check('list shows edit', edited?.name === 'نفر ویرایش‌شده' && edited.department === 'hr' && edited.isManager === 1, edited);
check('edit unknown 404', (await admin('/api/admin/employees/save', { code: '9999', name: 'x', teamId: 'site-c' })).status === 404);
const t3001 = (await login('3001', genPin)).data.token;
for (let i = 0; i < 5; i++) await login('3001', '000000');
r = await call('/api/admin/employees', { token: ADMIN });
check('lock visible in list', r.data.employees.find((x) => x.code === '3001')?.locked === 1);
r = await admin('/api/admin/employees/3001/pin', {});
check('reset pin generates', /^\d{6}$/.test(r.data.pin) && r.data.pin !== genPin);
check('reset pin unlocks and logs in', (await login('3001', r.data.pin)).status === 200);
check('old pin rejected', (await login('3001', genPin)).status === 401);
check('reset pin ends old session', (await call('/api/me', { token: t3001 })).status === 401);
check('reset bad pin 400', (await admin('/api/admin/employees/3001/pin', { pin: '12' })).status === 400);

check('mission needs one target', (await admin('/api/admin/missions/save', { week: 1, points: 10 })).status === 400);
check('mission both targets 400', (await admin('/api/admin/missions/save', { employeeCode: '3001', teamId: 'site-c', week: 1, points: 10 })).status === 400);
check('mission bad week', (await admin('/api/admin/missions/save', { employeeCode: '3001', week: 99, points: 10 })).status === 400);
check('mission add person', (await admin('/api/admin/missions/save', { employeeCode: '3001', week: 2, points: 30, note: 'تست' })).status === 200);
check('mission add team', (await admin('/api/admin/missions/save', { teamId: 'site-c', week: 2, points: 10, note: 'تیمی' })).status === 200);
r = await call('/api/admin/missions', { token: ADMIN });
const mrow = r.data.missions.find((x) => x.employeeCode === '3001');
check('mission listed with name', mrow?.employeeName === 'نفر ویرایش‌شده' && r.data.missions.some((x) => x.teamName === 'کارگاه جیم'));
check('mission edit', (await admin('/api/admin/missions/save', { id: mrow.id, week: 3, points: 45, note: 'اصلاح' })).status === 200);
const t3002 = (await login('3002', '135792')).data.token;
check('team mission reaches member', (await me(t3002)).wallet.missions === 10);
check('delete team with missions 409', (await admin('/api/admin/teams/site-c/delete', {})).status === 409);
check('mission delete', (await admin(`/api/admin/missions/${mrow.id}/delete`, {})).status === 200);

check('delete employee', (await admin('/api/admin/employees/3001/delete', {})).status === 200);
check('deleted cannot log in', (await login('3001', '111111')).status === 401);
check('delete unknown 404', (await admin('/api/admin/employees/3001/delete', {})).status === 404);
check('crud needs admin', (await call('/api/admin/employees', { token: tA })).status === 401);

// ---------- private strategy snapshot and per-employee grant (draft fixture) ----------
if (process.argv.includes('--strategy')) {
  const strategy = '/api/strategy';
  const preview = '/api/admin/strategy';
  check('employee cannot preview strategy as admin', (await call(preview + '/graph', { token: tA })).status === 401);
  check('employee cannot change switches', (await call('/api/admin/features', { token: tA, body: { feature: 'strategy', enabled: true } })).status === 401);
  const reviewer = { code: '2001', name: 'تکنسین الف', teamId: 'site-a', department: 'technical', isManager: false };
  check('admin grants draft access', (await admin('/api/admin/employees/save', { ...reviewer, strategyReviewer: true })).status === 200);
  check('campaign-only mode suppresses guide capability even for a reviewer', !(await me(tA)).employee.canViewStrategy);
  check('campaign-only mode blocks direct guide read', (await call(strategy + '/graph', { token: tA })).status === 403);
  await setFeature('campaign', false);
  check('existing session cannot use campaign API while paused', (await call('/api/tracks', { token: tA })).status === 403);
  check('existing session cannot write campaign data while paused', (await call('/api/profile', { token: tA, body: {} })).status === 403);
  const previewGraph = await call(preview + '/graph', { token: ADMIN });
  check('admin can preview when both switches are off', previewGraph.status === 200 && previewGraph.headers.get('cache-control') === 'private, no-store');
  check('admin can read revision-scoped detail while paused', (await call(preview + '/objective/P12?version=' + encodeURIComponent(previewGraph.data.graph.revision), { token: ADMIN })).status === 200);
  check('strategy can open independently', (await setFeature('strategy', true)).data.features.campaign === false);
  const access = (await call('/api/access', { token: tA })).data;
  check('existing reviewer has guide-only access', access.canAccessGuide && !access.features.campaign && !Object.hasOwn(access, 'wallet'));
  check('reviewer can sign in to guide only', (await login('2001', '123456')).status === 200);
  check('ordinary employee cannot sign in while only guide is open', (await login('2002', '223344')).status === 403);
  check('guide-only session can read guide', (await call(strategy + '/graph', { token: tA })).status === 200);
  check('guide-only session cannot read campaign profile', (await call('/api/me', { token: tA })).status === 403);
  await setFeature('campaign', true);

  for (const suffix of ['/graph', '/overview', '/objective/P3', '/edge/HP4', '/unit/U-FIN', '/source_tables.json']) {
    check('strategy signed out ' + suffix, (await call(strategy + suffix)).status === 401);
    check('strategy ordinary employee ' + suffix, (await call(strategy + suffix, {token:tB})).status === 403);
    check('strategy ungranted manager ' + suffix, (await call(strategy + suffix, {token:tM})).status === 403);
  }
  check('same session advertises capability', (await me(tA)).employee.canViewStrategy === true);
  const graph = await call(strategy+'/graph',{token:tA});
  check('draft version private and uncached', graph.status===200 && graph.data.graph.status==='draft' && graph.headers.get('cache-control').includes('no-store'));
  const version='?version='+encodeURIComponent(graph.data.graph.revision);
  for (const suffix of ['/overview','/objective/P12','/edge/HP4','/unit/U-FIN']) {
    check('protected read '+suffix,(await call(strategy+suffix+version,{token:tA})).status===200);
  }
  check('snapshot changes cannot mix versions',(await call(strategy+'/objective/P3?version=old',{token:tA})).status===409);
  check('archive inaccessible to reviewer',(await call(strategy+'/source_tables.json'+version,{token:tA})).status===404);
  check('unknown objective',(await call(strategy+'/objective/missing'+version,{token:tA})).status===404);
  check('read-only graph',(await call(strategy+'/graph',{token:tA,body:{}})).status===404);
  await admin('/api/admin/employees/save',reviewer);
  check('older admin client preserves grant',(await me(tA)).employee.canViewStrategy===true);
  await admin('/api/admin/employees/save',{...reviewer,strategyReviewer:false});
  check('revocation effective on existing session',(await call(strategy+'/edge/HP4'+version,{token:tA})).status===403);
}

// ---------- access to mission records beyond the legacy cutoff ----------
const legacyBeforeBulk = (await call('/api/admin/missions', { token: ADMIN })).data.missions;
const oldMissionId = legacyBeforeBulk[legacyBeforeBulk.length - 1].id;
r = await admin('/api/admin/missions', {
  text: Array.from({ length: 505 }, (_, index) => `team:site-c,1,1,pagination fixture ${index}`).join('\n'),
});
check('import adds more than 500 mission rows', r.data.imported === 505);
const legacyAfterBulk = (await call('/api/admin/missions', { token: ADMIN })).data;
check('legacy mission list keeps its response and limit', legacyAfterBulk.missions.length === 500 && !Object.hasOwn(legacyAfterBulk, 'nextBefore'));
let missionCursor = '';
const missionIds = [];
do {
  const page = await call('/api/admin/missions?before=' + missionCursor, { token: ADMIN });
  check('mission page has at most 25 rows', page.data.missions.length <= 25);
  missionIds.push(...page.data.missions.map((mission) => mission.id));
  missionCursor = page.data.nextBefore;
} while (missionCursor !== null && missionIds.length < 1_000);
check('mission pagination reaches older rows without repeats', missionIds.includes(oldMissionId) && new Set(missionIds).size === missionIds.length);
check('invalid mission cursor rejected', (await call('/api/admin/missions?before=-1', { token: ADMIN })).status === 400);
check('older mission can be edited', (await admin('/api/admin/missions/save', { id: oldMissionId, week: 2, points: 15, note: 'updated old record' })).status === 200);

// ---------- hygiene ----------
check('non-object json 400', (await call('/api/login', { raw: '"x"' })).status === 400);
check('large body 413', (await call('/api/improvements', { token: tA, raw: JSON.stringify({ title: 'x'.repeat(70000) }) })).status === 413);
check('unknown route 404', (await call('/api/nothing', { token: tA })).status === 404);
check('logout', (await call('/api/logout', { token: tOld, body: {} })).status === 200);
check('session gone', (await call('/api/me', { token: tOld })).status === 401);
await setFeature('campaign', false);
await setFeature('strategy', false);

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
