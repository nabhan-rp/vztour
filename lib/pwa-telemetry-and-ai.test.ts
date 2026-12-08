import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_ARTICLES, SEED_DESTINATIONS } from './seed-data';
import {
  AI_SEARCH_MODELS,
  buildCuratedAiFallback,
  computeRouteEmissionsKg,
  DEFAULT_WORKERS_AI_MODEL,
  estimateRegionalGridIntensity,
  estimateTrafficAndCrowd,
  haversineDistanceKm,
  isAllowedAiSearchModel,
  resolveAiSearchModel,
} from './pwa-telemetry-and-ai';

test('AI search catalog defaults to Llama 3.1 8B Fast and enforces lightweight model whitelist', () => {
  assert.equal(DEFAULT_WORKERS_AI_MODEL, '@cf/meta/llama-3.1-8b-instruct-fast');
  assert.ok(AI_SEARCH_MODELS.length >= 8);

  // Workers AI models allowed
  assert.equal(isAllowedAiSearchModel('@cf/meta/llama-3.1-8b-instruct-fast'), true);
  assert.equal(isAllowedAiSearchModel('@cf/google/gemma-3-12b-it'), true);

  // Gemini/Gemma Lite server models allowed
  assert.equal(isAllowedAiSearchModel('gemini-3.1-flash-lite'), true);
  assert.equal(isAllowedAiSearchModel('gemini-2.5-flash-lite'), true);
  assert.equal(isAllowedAiSearchModel('gemma-3-12b-it'), true);

  // Unapproved expensive flagship models blocked
  assert.equal(isAllowedAiSearchModel('gemini-3.1-pro-preview'), false);
  assert.equal(isAllowedAiSearchModel('claude-opus-4'), false);

  const fallbackResolved = resolveAiSearchModel('unknown-flagship-model');
  assert.equal(fallbackResolved.id, DEFAULT_WORKERS_AI_MODEL);
});

test('estimateRegionalGridIntensity matches VZ Green PLN regional grids and global IEA grids', () => {
  const jamali = estimateRegionalGridIntensity('Jawa Timur', 'Indonesia', -7.9425, 112.953);
  assert.equal(jamali.gridName, 'Grid PLN Jawa–Madura–Bali (JAMALI)');
  assert.equal(jamali.gco2PerKwh, 780);

  const sumatera = estimateRegionalGridIntensity('Sumatera Utara', 'Indonesia', 2.618, 98.829);
  assert.equal(sumatera.gridName, 'Grid PLN Interkoneksi Sumatera');
  assert.equal(sumatera.gco2PerKwh, 710);

  const papua = estimateRegionalGridIntensity('Papua Barat Daya', 'Indonesia', 0.1658, 130.0339);
  assert.equal(papua.gridName, 'Grid PLN Maluku & Papua');
  assert.equal(papua.gco2PerKwh, 680);

  const swiss = estimateRegionalGridIntensity('Graubünden', 'Swiss', 46.6808, 9.6761);
  assert.equal(swiss.gco2PerKwh, 42);
});

test('computeRouteEmissionsKg and estimateTrafficAndCrowd produce ordered emissions and valid traffic levels', () => {
  const dist = haversineDistanceKm([-7.2654, 112.7519], [-7.9425, 112.953]);
  assert.ok(dist > 60 && dist < 110);

  const emissions = computeRouteEmissionsKg(100);
  assert.ok(emissions.trainKAI < emissions.busRedbus);
  assert.ok(emissions.busRedbus < emissions.carPrivate);
  assert.ok(emissions.carPrivate < emissions.flightEconomy);

  const heavy = estimateTrafficAndCrowd(20, 45, 112.953);
  assert.equal(heavy.trafficLevel, 'padat');
  assert.ok(heavy.congestionPct >= 62);

  const clear = estimateTrafficAndCrowd(68, 45, 112.953);
  assert.ok(clear.trafficLevel === 'lancar' || clear.trafficLevel === 'sedang');
});

test('buildCuratedAiFallback synthesizes grounded ecosystem answer with VZ Green carbon tip', () => {
  const out = buildCuratedAiFallback('Bromo', SEED_DESTINATIONS, SEED_ARTICLES);
  assert.ok(out.answer.includes('Gunung Bromo'));
  assert.ok(out.highlights.length >= 3);
  assert.ok(out.relatedDestinations.length >= 1);
  assert.ok(out.ecoTip.includes('VZ Green'));
});
