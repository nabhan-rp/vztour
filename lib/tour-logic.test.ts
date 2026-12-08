import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTicketOffers, isSafeExternalUrl } from './ticket-engine';
import {
  buildInternalRssXml,
  buildLlmsDocument,
  CURATED_TOURISM_RSS_SOURCES,
  isAllowedRssUrl,
  parseRssXml,
} from './rss-parser';
import {
  buildOsmIdEditorUrl,
  buildOsmNoteText,
  getOsmNotesApiEndpoint,
  normalizeOsmTag,
  validateOsmContribution,
} from './osm-helpers';
import {
  getRolePermissions,
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './rbac-auth';
import { SEED_ARTICLES, SEED_DESTINATIONS } from './seed-data';

test('ticket engine builds valid https deep-links across travel categories', () => {
  const trainOffers = buildTicketOffers({
    category: 'train',
    origin: 'Gambir',
    destination: 'Malang',
    date: '2026-12-20',
    guests: 2,
  });
  assert.ok(trainOffers.length >= 2);
  assert.ok(trainOffers.some((o) => o.domain === 'booking.kai.id'));
  assert.ok(trainOffers.every((o) => isSafeExternalUrl(o.bookingUrl)));

  const hotelOffers = buildTicketOffers({
    category: 'hotel',
    origin: 'Jakarta',
    destination: 'Yogyakarta',
    date: '2026-12-22',
    guests: 3,
  });
  assert.ok(hotelOffers.some((o) => o.domain === 'reddoorz.com'));
  assert.ok(hotelOffers.some((o) => o.domain === 'traveloka.com'));
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
});

test('RSS parser enforces SSRF allowlist and extracts RSS/Atom items safely', () => {
  assert.equal(isAllowedRssUrl('https://www.antaranews.com/rss/lifestyle-wisata.xml'), true);
  assert.equal(isAllowedRssUrl('http://127.0.0.1/internal'), false);
  assert.equal(isAllowedRssUrl('https://169.254.169.254/latest/meta-data'), false);

  const sampleXml = `<?xml version="1.0"?>
    <rss version="2.0"><channel>
      <item>
        <title><![CDATA[Eksplorasi Karimunjawa &amp; Jepara]]></title>
        <link>https://travel.detik.com/cerita/karimunjawa</link>
        <pubDate>Mon, 07 Dec 2026 07:00:00 GMT</pubDate>
        <description><![CDATA[<p>Panduan lengkap menuju kepulauan Karimunjawa.</p>]]></description>
      </item>
      <item>
        <title>Blocked Javascript URL</title>
        <link>javascript:alert(1)</link>
      </item>
    </channel></rss>`;

  const parsed = parseRssXml(sampleXml, CURATED_TOURISM_RSS_SOURCES[3]);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, 'Eksplorasi Karimunjawa & Jepara');
  assert.equal(parsed[0].summary, 'Panduan lengkap menuju kepulauan Karimunjawa.');
});

test('outbound RSS XML and llms/llvm AI crawler documents render properly', () => {
  const xml = buildInternalRssXml('https://tour.vz.gay', SEED_ARTICLES, SEED_DESTINATIONS);
  assert.ok(xml.includes('<rss version="2.0"'));
  assert.ok(xml.includes('https://tour.vz.gay/rss.xml'));
  assert.ok(xml.includes('Itinerary 3 Hari Bromo'));

  const summaryDoc = buildLlmsDocument('https://tour.vz.gay', 'summary', SEED_DESTINATIONS, SEED_ARTICLES);
  const fullDoc = buildLlmsDocument('https://tour.vz.gay', 'full', SEED_DESTINATIONS, SEED_ARTICLES);
  assert.ok(summaryDoc.includes('tour.vz.gay'));
  assert.ok(fullDoc.length > summaryDoc.length);
  assert.ok(fullDoc.includes('Gunung Bromo'));
  assert.equal(fullDoc.includes('/docs'), false);
  assert.equal(fullDoc.includes('/guide'), false);
});

test('OSM helpers validate coordinates, normalize tags, and build upstream Note/iD URLs', () => {
  assert.equal(
    validateOsmContribution({
      name: 'Pantai Menganti',
      category: 'bahari',
      lat: -7.7703,
      lng: 109.4131,
      description: 'Pantai tebing karst dengan dermaga nelayan di Kebumen.',
      region: 'Jawa Tengah',
      contributorName: 'Nabhan',
    }).valid,
    true
  );

  assert.equal(
    validateOsmContribution({
      name: 'Bad Coords',
      category: 'alam',
      lat: 120,
      lng: 109,
      description: 'Koordinat invalid untuk pengujian.',
      region: 'Jawa',
      contributorName: 'Test',
    }).valid,
    false
  );

  assert.equal(normalizeOsmTag('bahari', 'INVALID TAG!'), 'natural=beach');
  assert.equal(normalizeOsmTag('alam', 'tourism=camp_site'), 'tourism=camp_site');

  const idUrl = buildOsmIdEditorUrl(-7.7703, 109.4131, 'Pantai Menganti', 'natural=beach');
  assert.ok(idUrl.startsWith('https://www.openstreetmap.org/edit?'));
  assert.ok(idUrl.includes('#map=17/-7.770300/109.413100'));

  const noteText = buildOsmNoteText(
    {
      name: 'Pantai Menganti',
      category: 'bahari',
      lat: -7.7703,
      lng: 109.4131,
      description: 'Pantai tebing karst di Kebumen.',
      region: 'Jawa Tengah',
      contributorName: 'Nabhan',
    },
    'natural=beach'
  );
  assert.ok(noteText.includes('tour.vz.gay'));
  assert.ok(getOsmNotesApiEndpoint('sandbox').includes('master.apis.dev.openstreetmap.org'));
  assert.ok(getOsmNotesApiEndpoint('production').includes('api.openstreetmap.org'));
});

test('RBAC auth hashes passwords with scrypt, signs/verifies bearer tokens, and gates permissions', () => {
  const hash = hashPassword('vz-tour-secret-2026');
  assert.equal(verifyPassword('vz-tour-secret-2026', hash), true);
  assert.equal(verifyPassword('wrong-password', hash), false);

  const token = signSessionToken({
    sub: 'usr-1',
    email: 'nabhanraflipratama.publik@gmail.com',
    name: 'Nabhan Rafli Pratama',
    role: 'super_admin',
  });
  const verified = verifySessionToken(token);
  assert.ok(verified);
  assert.equal(verified?.role, 'super_admin');
  assert.equal(verifySessionToken(`${token}tampered`), null);

  assert.equal(getRolePermissions('super_admin').canManageUsers, true);
  assert.equal(getRolePermissions('editor').canManageUsers, false);
  assert.equal(getRolePermissions('editor').canPublishEditorial, true);
  assert.equal(getRolePermissions('member').canPublishEditorial, false);
});
