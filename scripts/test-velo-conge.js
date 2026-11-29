const assert = require('assert');
const fs = require('fs');
const path = require('path');

// Charger index.html et extraire les fonctions clés dans une sandbox
const indexPath = path.join(__dirname, '..', 'index.html');
const indexHtml = fs.readFileSync(indexPath, 'utf8');

// Extraction du dernier bloc script de l'application (ligne 1236+)
const lastScriptStart = indexHtml.lastIndexOf('<script>');
const lastScriptEnd = indexHtml.lastIndexOf('</script>');
if (lastScriptStart === -1 || lastScriptEnd === -1) {
  console.error("Impossible d'extraire le script depuis index.html");
  process.exit(1);
}
const appScript = indexHtml.slice(lastScriptStart + '<script>'.length, lastScriptEnd);

// Simuler un environnement minimal DOM & LocalStorage pour tester la logique JavaScript
const domElements = {};
global.document = {
  getElementById: (id) => {
    if (!domElements[id]) {
      domElements[id] = {
        value: '',
        textContent: '',
        checked: false,
        disabled: false,
        classList: {
          classes: new Set(),
          add: function(...c) { c.forEach(x => this.classes.add(x)); },
          remove: function(...c) { c.forEach(x => this.classes.delete(x)); },
          contains: function(c) { return this.classes.has(c); }
        },
        style: {},
        innerHTML: ''
      };
    }
    return domElements[id];
  },
  querySelectorAll: (selector) => {
    return [];
  },
  querySelector: (selector) => {
    return null;
  }
};

global.localStorage = {
  store: {},
  getItem: function(k) { return this.store[k] || null; },
  setItem: function(k, v) { this.store[k] = String(v); },
  removeItem: function(k) { delete this.store[k]; }
};

global.window = {
  innerWidth: 1024,
  addEventListener: () => {}
};

// Fonctions dummy pour éviter les erreurs d'interface durant les tests unitaires
let toastLogs = [];
global.showToast = (msg) => { toastLogs.push(msg); };
global.renderAllViews = () => {};
global.saveAppData = () => {};

// Évaluer le script d'index.html avec injection d'accès aux variables internes
eval(appScript + `
globalThis.getAppData = () => appData;
globalThis.setDays = (days) => { appData.days = days; };
renderAllViews = () => {};
saveAppData = () => {};
showToast = (msg) => { toastLogs.push(msg); };
`);

console.log("=== Lancement des tests de validation Vélo vs Congé complet ===");

// 1. Test isFullDayLeave
console.log("\n1. Test de isFullDayLeave :");
assert.strictEqual(isFullDayLeave(null), false, "null ne doit pas être un congé complet");
assert.strictEqual(isFullDayLeave({ matin: 'TRAVAILLE', aprem: 'TRAVAILLE' }), false, "Jour travaillé = false");
assert.strictEqual(isFullDayLeave({ matin: 'CP', aprem: 'TRAVAILLE' }), false, "Matin CP seul = false (demi-journée)");
assert.strictEqual(isFullDayLeave({ matin: 'TRAVAILLE', aprem: 'RTT' }), false, "Aprem RTT seul = false (demi-journée)");
assert.strictEqual(isFullDayLeave({ matin: 'CP', aprem: 'CP' }), true, "Journée entière CP = true");
assert.strictEqual(isFullDayLeave({ matin: 'CP', aprem: 'RTT' }), true, "CP matin + RTT aprem = true (journée complète congé)");
assert.strictEqual(isFullDayLeave({ matin: 'ANCIENNETE', aprem: 'MALADIE' }), true, "Ancienneté + Maladie = true");
assert.strictEqual(isFullDayLeave({ matin: 'SANS_SOLDE', aprem: 'SANS_SOLDE' }), true, "Sans solde journée = true");
console.log("✅ isFullDayLeave valide avec succès tous les cas de figure.");

// 2. Test applyQuickTool (Desktop)
console.log("\n2. Test de applyQuickTool (Desktop) :");
setDays({});

// 2.1 Jour en congé complet : tentative d'activer le vélo
getAppData().days['2026-06-01'] = { matin: 'CP', aprem: 'CP', velo: false, veloTrip: 'AR', note: '' };
toastLogs = [];
applyQuickTool('2026-06-01', 'VELO_TOGGLE');
assert.strictEqual(getAppData().days['2026-06-01'].velo, false, "Le vélo NE DOIT PAS s'activer sur une journée complète CP");
assert(toastLogs.some(m => m.includes("impossible")), `Un toast d'erreur doit être affiché (logs: ${JSON.stringify(toastLogs)})`);
console.log("✅ VELO_TOGGLE bloqué sur un jour en congé complet (toast d'erreur affiché).");

// 2.2 Demi-journée congé : le vélo DOIT être autorisé
getAppData().days['2026-06-02'] = { matin: 'CP', aprem: 'TRAVAILLE', velo: false, veloTrip: 'AR', note: '' };
toastLogs = [];
applyQuickTool('2026-06-02', 'VELO_TOGGLE');
assert.strictEqual(getAppData().days['2026-06-02'].velo, true, "Le vélo DOIT s'activer sur une demi-journée travaillée");
console.log("✅ VELO_TOGGLE autorisé sur une demi-journée travaillée (Matin CP + Aprem TRAVAILLE).");

// 2.3 Pose d'un congé complet sur un jour avec vélo existant
getAppData().days['2026-06-03'] = { matin: 'TRAVAILLE', aprem: 'TRAVAILLE', velo: true, veloTrip: 'AR', note: '' };
applyQuickTool('2026-06-03', 'CP_JOUR');
assert.strictEqual(getAppData().days['2026-06-03'].matin, 'CP');
assert.strictEqual(getAppData().days['2026-06-03'].aprem, 'CP');
assert.strictEqual(getAppData().days['2026-06-03'].velo, false, "Le vélo doit être automatiquement retiré lors de la pose d'1j CP");
console.log("✅ La pose de CP_JOUR désactive automatiquement le vélo préexistant.");

// 2.4 Pose de deux demi-journées formant un jour complet
getAppData().days['2026-06-04'] = { matin: 'CP', aprem: 'TRAVAILLE', velo: true, veloTrip: 'AR', note: '' };
applyQuickTool('2026-06-04', 'CP_APREM');
assert.strictEqual(getAppData().days['2026-06-04'].matin, 'CP');
assert.strictEqual(getAppData().days['2026-06-04'].aprem, 'CP');
assert.strictEqual(getAppData().days['2026-06-04'].velo, false, "Le vélo doit être retiré quand le matin et l'après-midi deviennent tous deux des congés");
console.log("✅ L'ajout d'une seconde demi-journée formant 1j complet retire automatiquement le vélo.");

// 3. Test handleMobileDayClick (Mobile)
console.log("\n3. Test de handleMobileDayClick (Mobile) :");
getAppData().days['2026-07-01'] = { matin: 'RTT', aprem: 'RTT', velo: false, veloTrip: 'AR', note: '' };
setMobileQuickTool('VELO');
toastLogs = [];
handleMobileDayClick('2026-07-01');
assert.strictEqual(getAppData().days['2026-07-01'].velo, false, "Outil mobile VELO bloqué sur journée RTT");
assert(toastLogs.some(m => m.includes("impossible")), `Toast d'erreur mobile affiché (logs: ${JSON.stringify(toastLogs)})`);

getAppData().days['2026-07-02'] = { matin: 'TRAVAILLE', aprem: 'TRAVAILLE', velo: true, veloTrip: 'AR', note: '' };
setMobileQuickTool('RTT');
handleMobileDayClick('2026-07-02');
assert.strictEqual(getAppData().days['2026-07-02'].matin, 'RTT');
assert.strictEqual(getAppData().days['2026-07-02'].aprem, 'RTT');
assert.strictEqual(getAppData().days['2026-07-02'].velo, false, "Outil mobile RTT retire automatiquement le vélo");
console.log("✅ Outils mobiles (VELO, RTT) correctement protégés.");

// 4. Test KPIs & Filtres
console.log("\n4. Test des KPIs et Filtres :");
setDays({
  // 1 jour ouvré normal avec vélo
  '2026-05-04': { matin: 'TRAVAILLE', aprem: 'TRAVAILLE', velo: true, veloTrip: 'AR' },
  // 1 demi-journée avec vélo
  '2026-05-05': { matin: 'CP', aprem: 'TRAVAILLE', velo: true, veloTrip: 'ALLER' },
  // 1 congé complet avec résidu erroné velo=true (simulation de donnée corrompue)
  '2026-05-06': { matin: 'CP', aprem: 'CP', velo: true, veloTrip: 'AR' }
});

currentViewDate = new Date('2026-05-01T00:00:00');
document.getElementById('exportFilterScope').value = 'ALL';
const filtered = getFilteredBikeDays();
assert.strictEqual(filtered.length, 2, "Seuls les 2 jours travaillés (1j plein et 0.5j) doivent être comptabilisés");
assert.strictEqual(filtered.some(e => e.date === '2026-05-06'), false, "La date 2026-05-06 en congé complet est bien exclue");
console.log("✅ Les calculs et filtres d'exportation excluent formellement les congés complets.");

console.log("\n🎉 TOUS LES TESTS UNITAIRES ONT RÉUSSI AVEC SUCCÈS !");
