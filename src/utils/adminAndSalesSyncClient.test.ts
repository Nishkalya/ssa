import assert from 'node:assert/strict';
import test from 'node:test';
import {
  fetchAdminConfigState,
  normalizeAdminConfigState,
  resolveApiUrl,
  validateAdminConfigStateResponse,
} from './adminAndSalesSyncClient';
import type { ERPUser } from '../types/erp';

test('resolveApiUrl strips trailing slashes and falls back to relative path', () => {
  assert.equal(resolveApiUrl('/api/admin-config/state', ''), '/api/admin-config/state');
  assert.equal(resolveApiUrl('api/admin-config/state', ''), '/api/admin-config/state');
  assert.equal(
    resolveApiUrl('/api/admin-config/state', 'https://api.example.com/'),
    'https://api.example.com/api/admin-config/state'
  );
  assert.equal(
    resolveApiUrl('/api/admin-config/state', 'https://api.example.com///'),
    'https://api.example.com/api/admin-config/state'
  );
  assert.equal(
    resolveApiUrl('api/admin-config/settings', 'https://api.example.com'),
    'https://api.example.com/api/admin-config/settings'
  );
});

test('validateAdminConfigStateResponse rejects Tally proxy health response and missing settings', () => {
  assert.throws(
    () =>
      validateAdminConfigStateResponse(
        { ok: true, proxy: 'active', route: '/api/tallyProxy' },
        200
      ),
    /Tally proxy health response/
  );

  assert.throws(
    () => validateAdminConfigStateResponse({ ok: true }, 200),
    /missing settings data/
  );

  assert.throws(
    () => validateAdminConfigStateResponse({ ok: false, error: 'Forbidden' }, 403),
    /Forbidden/
  );
});

test('normalizeAdminConfigState fills missing email/smtp/recipients safely without losing saved values', () => {
  const normalized = normalizeAdminConfigState({
    ok: true,
    settings: {
      tally: {
        host: '103.49.124.156',
        port: 9472,
        companyName: 'SHOBHIT SALES AGENCIES',
        timeoutMs: 9000,
        retryCount: 3,
        retryDelayMs: 2000,
      },
      // Simulate partial payload missing email/smtp/recipients
    } as never,
  });

  assert.equal(normalized.ok, true);
  assert.equal(normalized.settings.tally.host, '103.49.124.156');
  assert.equal(normalized.settings.tally.port, 9472);
  assert.equal(normalized.settings.tally.companyName, 'SHOBHIT SALES AGENCIES');
  assert.equal(normalized.settings.email.enabled, false);
  assert.equal(normalized.settings.email.mode, 'per-change');
  assert.deepEqual(normalized.settings.email.recipients, []);
  assert.equal(normalized.settings.email.smtp.host, '');
  assert.equal(normalized.settings.email.smtp.port, 587);
  assert.equal(normalized.settings.email.smtp.hasPassword, false);
  assert.equal('password' in normalized.settings.email.smtp, false);
  assert.deepEqual(normalized.users, []);
  assert.deepEqual(normalized.auditLogs, []);
});

test('normalizeAdminConfigState preserves saved email & SMTP metadata without exposing password', () => {
  const normalized = normalizeAdminConfigState({
    ok: true,
    settings: {
      email: {
        enabled: true,
        mode: 'digest-15m',
        digestIntervalMinutes: 15,
        maxRetries: 7,
        recipients: [' owner@example.com ', '', 'accounts@example.com'],
        erpBaseUrl: 'https://ssa.example.com',
        smtp: {
          host: 'smtp.gmail.com',
          port: 587,
          username: 'alerts@example.com',
          hasPassword: true,
          senderName: 'Shobhit ERP',
          senderAddress: 'alerts@example.com',
          tls: true,
          password: 'should-not-leak',
        } as never,
      },
    } as never,
  });

  assert.equal(normalized.settings.email.enabled, true);
  assert.equal(normalized.settings.email.mode, 'digest-15m');
  assert.equal(normalized.settings.email.maxRetries, 7);
  assert.deepEqual(normalized.settings.email.recipients, [
    'owner@example.com',
    'accounts@example.com',
  ]);
  assert.equal(normalized.settings.email.smtp.host, 'smtp.gmail.com');
  assert.equal(normalized.settings.email.smtp.hasPassword, true);
  assert.equal('password' in normalized.settings.email.smtp, false);
});

test('fetchAdminConfigState rejects missing user details cleanly', async () => {
  await assert.rejects(
    () => fetchAdminConfigState(null),
    /Could not load user details\. Please sign in again\./
  );

  await assert.rejects(
    () => fetchAdminConfigState({} as ERPUser),
    /Could not load user details\. Please sign in again\./
  );
});
