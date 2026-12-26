// Vérifie l'échange entre index.html et le widget Android (pont et Supabase simulés).
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));

const element = () => ({ value: '', textContent: '', style: {}, classList: { add() {}, remove() {}, contains: () => true } });
global.document = { getElementById: element, querySelectorAll: () => [], querySelector: () => null };
const store = {};
global.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };

let pending = {}, published = null, cleared = 0, rows = [], failWrites = false;
const widget = {
  publish: async data => { published = data; },
  clear: async () => { cleared++; published = null; },
  getPending: async () => ({ days: { ...pending } }),
  ack: async ({ date, velo }) => { if (velo === undefined || pending[date] === velo) delete pending[date]; }
};
global.window = { innerWidth: 400, addEventListener() {}, Capacitor: { Plugins: { VeloWidget: widget } } };

const failure = () => (failWrites ? { error: new Error('hors ligne') } : { error: null });
const client = {
  auth: { signOut: async () => ({}) },
  from: table => ({
    select: () => ({ eq: () => ({
      maybeSingle: async () => ({ data: null, error: null }),
      then: done => done({ data: rows.map(r => ({ ...r })), error: null })
    }) }),
    upsert: async row => {
      if (table === 'zenleave_days' && !failWrites) rows = [...rows.filter(r => r.day_date !== row.day_date), row];
      return failure();
    },
    delete: () => ({ eq: () => ({ eq: async (_, date) => { if (!failWrites) rows = rows.filter(r => r.day_date !== date); return failure(); } }) })
  })
};

eval(script + `
renderAllViews = updateKpis = updateAuthUi = syncPreferencesFields = showToast = () => {};
globalThis.app = {
  login() { currentUser = { id: 'u1' }; supabaseClient = client; isDbConnected = true; },
  days: () => appData.days, pull: pullAllFromDatabase, resume: refreshFromWidget, save: saveAppData, signOut: handleSignOut,
  forgetRecent() { recentWidgetDays = {}; }
};`);

const now = new Date();
const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
const row = extra => ({ day_date: today, matin: 'TRAVAILLE', aprem: 'TRAVAILLE', velo: false, velo_trip: 'AR', note: '', ...extra });
const wait = () => new Promise(done => setTimeout(done, 5));

(async () => {
  pending = { [today]: true };
  await app.resume();
  assert.deepStrictEqual(published.days, [today]);
  assert.strictEqual(published.user, 'local');
  assert.deepStrictEqual(pending, {});
  console.log('✅ Sans base : appui repris et enregistré en local.');

  app.login(); app.forgetRecent();
  rows = [row({ matin: 'CP', note: 'dentiste' })];
  pending = { [today]: true };
  await app.pull(false); await wait();
  assert.strictEqual(rows[0].velo, true);
  assert.strictEqual(rows[0].matin, 'CP');
  assert.strictEqual(rows[0].note, 'dentiste');
  assert.deepStrictEqual(pending, {});
  assert.deepStrictEqual(published.days, [today]);
  console.log('✅ Avec base : vélo ajouté, demi-congé et note conservés.');

  app.forgetRecent();
  rows = [row({ velo: true })]; pending = { [today]: false };
  await app.pull(false);
  assert.strictEqual(rows.length, 0);
  console.log('✅ Annulation depuis le widget enregistrée.');

  app.forgetRecent();
  rows = [row({ note: 'x' })]; pending = { [today]: true }; failWrites = true;
  await app.pull(false);
  assert.deepStrictEqual(pending, { [today]: true });
  failWrites = false; app.forgetRecent();
  await app.resume();
  assert.strictEqual(rows[0].velo, true);
  assert.deepStrictEqual(pending, {});
  console.log('✅ Écriture en échec : appui gardé puis renvoyé.');

  app.forgetRecent();
  rows = [row({ matin: 'CP', aprem: 'CP' })]; pending = { [today]: true };
  await app.pull(false); await wait();
  assert.strictEqual(rows[0].velo, false);
  assert.deepStrictEqual(published.leave, [today]);
  console.log('✅ Congé complet : vélo refusé.');

  pending = { [today]: true };
  app.save(today); await wait();
  assert.deepStrictEqual(pending, {});
  console.log("✅ Une modification dans l'appli remplace l'appui en attente.");

  await app.signOut();
  assert.ok(cleared > 0 && published === null);
  console.log('✅ Déconnexion : widget vidé.');
})().catch(err => { console.error(err); process.exit(1); });
