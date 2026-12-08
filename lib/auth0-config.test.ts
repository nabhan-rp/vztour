import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkApiRateLimit,
  extractBearerToken,
  getPublicAuth0Config,
  validateApiRequestSecurity,
  VZ_CLIENT_HEADER_VALUE,
} from './auth0-config';

test('Auth0 public config defaults to accounts.vz.gay ecosystem SSO', () => {
  const cfg = getPublicAuth0Config();
  assert.equal(cfg.domain, 'accounts.vz.gay');
  assert.ok(cfg.clientId.length > 10);
  assert.equal(cfg.enabled, true);
});

test('extractBearerToken parses valid Bearer header and rejects malformed values', () => {
  assert.equal(extractBearerToken('Bearer abcdefghijklmnop123456'), 'abcdefghijklmnop123456');
  assert.equal(extractBearerToken('Basic dXNlcjpwYXNz'), null);
  assert.equal(extractBearerToken('Bearer short'), null);
  assert.equal(extractBearerToken(null), null);
});

test('validateApiRequestSecurity allows vz.gay origins and blocks untrusted cross-site origins', () => {
  const allowed = validateApiRequestSecurity({
    method: 'POST',
    originHeader: 'https://tour.vz.gay',
    hostHeader: 'tour.vz.gay',
    requestedWithHeader: VZ_CLIENT_HEADER_VALUE,
    requireCustomHeader: true,
  });
  assert.equal(allowed.ok, true);

  const blockedOrigin = validateApiRequestSecurity({
    method: 'POST',
    originHeader: 'https://evil-phishing.example',
    hostHeader: 'tour.vz.gay',
    requestedWithHeader: VZ_CLIENT_HEADER_VALUE,
    requireCustomHeader: true,
  });
  assert.equal(blockedOrigin.ok, false);

  const missingHeader = validateApiRequestSecurity({
    method: 'POST',
    originHeader: null,
    hostHeader: 'tour.vz.gay',
    requestedWithHeader: null,
    requireCustomHeader: true,
  });
  assert.equal(missingHeader.ok, false);
});

test('checkApiRateLimit enforces sliding window quota', () => {
  const key = `test-limit-${Date.now()}`;
  const first = checkApiRateLimit(key, 2, 60_000);
  const second = checkApiRateLimit(key, 2, 60_000);
  const third = checkApiRateLimit(key, 2, 60_000);

  assert.equal(first.allowed, true);
  assert.equal(second.allowed, true);
  assert.equal(third.allowed, false);
  assert.equal(third.remaining, 0);
});
