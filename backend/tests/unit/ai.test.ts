// Tests unitaires de l'IA (sans appel réseau, sans base de données).
// Lancement : npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';

// IA coupée : on vérifie le comportement de repli, déterministe.
process.env.AI_ENABLED = 'false';

import { findReference, matchesKeyword, normalize } from '../../src/config/equipmentReference';
import { ruleBasedTriage, type TriageInput } from '../../src/services/ai/ticketTriageService';
import { rankAgents, type RankingCandidate } from '../../src/services/ai/agentRankingService';
import { asUntrustedData, chatJson, AiUnavailableError } from '../../src/services/ai/groqClient';
import { z } from 'zod';

const catalog = {
  categories: [
    { id: 1, name: 'Électricité' },
    { id: 2, name: 'Plomberie' },
    { id: 3, name: 'Climatisation' },
    { id: 4, name: 'Général' },
  ],
  priorities: [
    { id: 10, name: 'Critique', code: 'CRITICAL', sortOrder: 1 },
    { id: 11, name: 'Haute', code: 'HIGH', sortOrder: 2 },
    { id: 12, name: 'Moyenne', code: 'MEDIUM', sortOrder: 3 },
    { id: 13, name: 'Basse', code: 'LOW', sortOrder: 4 },
  ],
};

const input = (description: string, asset?: Partial<TriageInput['assets'][number]>): TriageInput => ({
  description,
  location: { name: 'Chambre 204', type: 'ROOM' },
  assets: asset ? [{ id: 1, name: 'Équipement', ...asset }] : [],
});

test('normalize retire accents et majuscules', () => {
  assert.equal(normalize('  Électricité   GÉNÉRALE '), 'electricite generale');
});

test('findReference reconnaît un équipement par son icône puis par mots-clés', () => {
  assert.equal(findReference({ icon: 'ShowerHead' }).type, 'SHOWER');
  assert.equal(findReference({ name: 'Climatiseur split' }).type, 'AIR_CONDITIONING');
  assert.equal(findReference({ name: 'Objet inconnu' }).type, 'OTHER');
});

test('fuite de douche → Plomberie, priorité au moins moyenne', () => {
  const result = ruleBasedTriage(input('La douche fuit un peu depuis hier soir', { icon: 'ShowerHead', name: 'Douche' }), catalog);
  assert.equal(result.categoryId, 2);
  assert.ok(['MEDIUM', 'HIGH'].includes(result.priorityCode));
  assert.equal(result.source, 'RULES');
});

test('étincelles sur une prise → Électricité, CRITIQUE, danger détecté', () => {
  const result = ruleBasedTriage(input('La prise fait des étincelles et sent le brûlé', { icon: 'PlugZap', name: 'Prise' }), catalog);
  assert.equal(result.categoryId, 1);
  assert.equal(result.priorityCode, 'CRITICAL');
  assert.equal(result.priorityId, 10);
  assert.equal(result.urgencyLevel, 5);
  assert.equal(result.dangerDetected, true);
});

test('personne bloquée dans l’ascenseur → CRITIQUE même sans catégorie ascenseur', () => {
  const result = ruleBasedTriage(input('Un client est bloqué dans l’ascenseur entre deux étages', { icon: 'ArrowUpDown', name: 'Ascenseur' }), catalog);
  assert.equal(result.priorityCode, 'CRITICAL');
  assert.equal(result.categoryId, 1); // repli sur « électricité » (hint de l'ascenseur)
});

test('sans équipement choisi, la description suffit à reconnaître le type', () => {
  const result = ruleBasedTriage(input('La climatisation ne refroidit plus du tout'), catalog);
  assert.equal(result.categoryId, 3);
  assert.deepEqual(result.referenceTypes, ['AIR_CONDITIONING']);
});

test('équipement inconnu → catégorie générale, priorité moyenne', () => {
  const result = ruleBasedTriage(input('Le tableau décoratif est de travers'), catalog);
  assert.equal(result.categoryId, 4);
  assert.equal(result.priorityCode, 'MEDIUM');
});

test('mots-clés : mots entiers, pas des morceaux de mots (régression CI)', () => {
  assert.equal(matchesKeyword('le tableau est de travers', 'eau'), false);
  assert.equal(matchesKeyword('il y a de l eau partout', 'eau'), true);
  assert.equal(matchesKeyword('une feuille est tombee', 'feu'), false);
  assert.equal(matchesKeyword('il y a le feu', 'feu'), true);
  assert.equal(matchesKeyword('probleme electrique', 'electri'), true); // préfixe volontaire
  assert.equal(matchesKeyword('la douche fuite', 'fuit'), true);
  assert.equal(matchesKeyword('electricite', 'it'), false);
});

test('« bureau », « rideau » ne déclenchent pas la plomberie', () => {
  for (const text of ['Le bureau est rayé', 'Le rideau est déchiré']) {
    assert.equal(ruleBasedTriage(input(text), catalog).categoryId, 4, text);
  }
});

test('une catégorie « Informatique » n’est pas confondue avec « Électricité » (indice « it »)', () => {
  const withIt = { ...catalog, categories: [...catalog.categories, { id: 5, name: 'Informatique' }] };
  const result = ruleBasedTriage(input('Le wifi ne marche plus', { icon: 'Wifi', name: 'Routeur' }), withIt);
  assert.equal(result.categoryId, 5);
});

test('le titre ne reprend pas la description (pas de données personnelles)', () => {
  const result = ruleBasedTriage(input('Je suis M. Dupont, tél 0600000000, la lampe ne marche pas', { icon: 'LampDesk', name: 'Lampe de chevet' }), catalog);
  assert.equal(result.title, 'Lampe de chevet — Chambre 204');
});

const candidate = (id: number, ruleScore: number): RankingCandidate => ({
  agentProfileId: id,
  level: 'CONFIRMED',
  shift: 'DAY',
  isCurrentShift: true,
  mainSpecialty: null,
  team: null,
  skills: [],
  availabilityStatus: 'AVAILABLE',
  activeTickets: 0,
  maxActiveTickets: 5,
  loadPct: 0,
  canHandleCritical: false,
  isOnCall: false,
  ruleScore,
});

test('rankAgents sans IA : classement par règles, scores ramenés sur 100', async () => {
  const ticket = {
    title: 't', description: 'd', category: null, priority: null, location: null,
    riskLevel: 'LOW', requiresCertifiedAgent: false, requiredSkills: [],
  };
  const result = await rankAgents(ticket, [candidate(1, 40), candidate(2, 120), candidate(3, 0)]);
  assert.equal(result.method, 'RULES');
  assert.deepEqual(result.ranking.map((r) => r.agentProfileId), [2, 1, 3]);
  assert.equal(result.ranking[0].score, 100);
  assert.ok(result.ranking.every((r) => r.score >= 0 && r.score <= 100));
});

test('rankAgents sans candidat : liste vide', async () => {
  const result = await rankAgents(
    { title: '', description: '', category: null, priority: null, location: null, riskLevel: 'LOW', requiresCertifiedAgent: false, requiredSkills: [] },
    [],
  );
  assert.deepEqual(result.ranking, []);
});

test('chatJson refuse de partir sans clé / IA désactivée', async () => {
  await assert.rejects(() => chatJson([{ role: 'user', content: 'x' }], z.object({})), AiUnavailableError);
});

test('asUntrustedData borne et nettoie le texte client (anti prompt-injection)', () => {
  const wrapped = asUntrustedData('DESC', 'a\u0000b'.padEnd(5000, 'x'), 100);
  assert.ok(wrapped.startsWith('<<<DESC\n') && wrapped.endsWith('\nDESC>>>'));
  assert.ok(!wrapped.includes('\u0000'));
  assert.ok(wrapped.length < 130);
});
