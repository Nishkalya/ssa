import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ALLOWED_TALLY_HOSTS,
  parseAllowedHostsEnv,
  resolveServerTallyConfig,
  validateProxyTargetUrl,
} from './tallyProxySecurity';
import {
  SHOBHIT_ENTERPRISES_TALLY_PROFILE,
  buildTallyVoucherExportRequestXml,
  diagnoseBrowserSyncFailure,
  isHtmlPortalResponse,
  isTallyCloudWebPortalUrl,
  migrateLegacyShobhitConfig,
  normalizeConnectorUrlInput,
  parseTallyImportResponse,
  parseTallyXmlVouchers,
  validateCloudJsonResponse,
  validateTallyXmlResponse,
} from './tallyConnector';
import { resolveActiveSyncTarget, TALLY_PROXY_ENDPOINT } from './tallySyncClient';

describe('TallyProxySecurity SSRF, Env Config & Allowlist Guard', () => {
  it('allows Shobhit Enterprises TallyCloud and TallyPrime port 9472 hosts by default', () => {
    const portal = validateProxyTargetUrl(
      'https://shobhit.tallycloud.in',
      DEFAULT_ALLOWED_TALLY_HOSTS
    );
    assert.equal(portal.valid, true);
    assert.equal(portal.normalizedUrl, 'https://shobhit.tallycloud.in/');

    const tallyServer = validateProxyTargetUrl(
      'http://103.49.124.156:9472',
      DEFAULT_ALLOWED_TALLY_HOSTS
    );
    assert.equal(tallyServer.valid, true);
    assert.equal(tallyServer.normalizedUrl, 'http://103.49.124.156:9472/');

    const wildcardSub = validateProxyTargetUrl(
      'https://api.tallycloud.in/v1/vouchers',
      DEFAULT_ALLOWED_TALLY_HOSTS
    );
    assert.equal(wildcardSub.valid, true);
  });

  it('blocks localhost, loopback, link-local metadata, private RFC1918 IPs, non-http protocols, and unlisted hosts', () => {
    const blockedUrls = [
      'http://localhost:9000',
      'http://127.0.0.1:9000',
      'http://169.254.169.254/latest/meta-data/',
      'http://10.0.0.15:9000',
      'http://192.168.1.50:9000',
      'http://172.16.0.8:9000',
      'file:///etc/passwd',
      'https://untrusted-external.example.com/vouchers',
    ];

    for (const url of blockedUrls) {
      const result = validateProxyTargetUrl(url, DEFAULT_ALLOWED_TALLY_HOSTS);
      assert.equal(result.valid, false, `Expected ${url} to be blocked`);
    }
  });

  it('resolves server-side env variables for target URLs, ALLOWED_TALLY_HOSTS, timeout, and optional API token', () => {
    const defaults = resolveServerTallyConfig({});
    assert.equal(defaults.tallyXmlServerUrl, 'http://103.49.124.156:9472');
    assert.equal(defaults.gatewayAddress, '103.49.124.155:20210');
    assert.equal(defaults.tallyCloudUrl, 'https://shobhit.tallycloud.in');
    assert.equal(defaults.companyName, 'Shobhit Enterprises');
    assert.equal(defaults.timeoutMs, 8000);
    assert.ok(defaults.allowedHosts.includes('103.49.124.156'));
    assert.ok(defaults.allowedHosts.includes('103.49.124.156:9472'));
    assert.ok(defaults.allowedHosts.includes('shobhit.tallycloud.in'));

    const custom = resolveServerTallyConfig({
      TALLY_XML_SERVER_URL: 'http://203.0.113.55:9000',
      TALLY_CLOUD_URL: 'https://erp.example.com/vouchers',
      ALLOWED_TALLY_HOSTS: 'erp.example.com,203.0.113.55',
      TALLY_PROXY_TIMEOUT_MS: '12000',
      TALLY_API_TOKEN: 'secret-token-value',
    });
    assert.equal(custom.tallyXmlServerUrl, 'http://203.0.113.55:9000');
    assert.equal(custom.timeoutMs, 12000);
    assert.equal(custom.apiToken, 'secret-token-value');
    assert.deepEqual(custom.allowedHosts, ['erp.example.com', '203.0.113.55']);

    // Out-of-range timeout safely clamps back to 8000ms
    const clamped = resolveServerTallyConfig({ TALLY_PROXY_TIMEOUT_MS: '500' });
    assert.equal(clamped.timeoutMs, 8000);
  });

  it('merges custom ALLOWED_TALLY_HOSTS safely with defaults', () => {
    const merged = parseAllowedHostsEnv('erp.example.com, 203.0.113.20');
    assert.ok(merged.includes('shobhit.tallycloud.in'));
    assert.ok(merged.includes('103.49.124.155'));
    assert.ok(merged.includes('erp.example.com'));
    assert.ok(merged.includes('203.0.113.20'));
  });

  it('auto-upgrades stale Shobhit AI Studio env vars (103.49.124.155:9000, timeout=9472, inverted gateway) to 103.49.124.156:9472', () => {
    const upgraded = resolveServerTallyConfig({
      TALLY_XML_SERVER_URL: 'http://103.49.124.155:9000/',
      ALLOWED_TALLY_HOSTS: 'shobhit.tallycloud.in,103.49.124.155',
      TALLY_GATEWAY_ADDRESS: '103.49.124.156:20210',
      TALLY_PROXY_TIMEOUT_MS: '9472',
    });
    assert.equal(upgraded.tallyXmlServerUrl, 'http://103.49.124.156:9472');
    assert.equal(upgraded.gatewayAddress, '103.49.124.155:20210');
    assert.equal(upgraded.timeoutMs, 8000);
    assert.ok(upgraded.allowedHosts.includes('103.49.124.156'));
    assert.ok(upgraded.allowedHosts.includes('103.49.124.156:9472'));
    assert.equal(
      validateProxyTargetUrl('http://103.49.124.156:9472', upgraded.allowedHosts).valid,
      true
    );
  });

  it('migrates cached frontend Shobhit configs with trailing slashes, bare legacy host, port 9000, or inverted gateway', () => {
    const trailing = migrateLegacyShobhitConfig({
      tallyEndpointUrl: 'http://103.49.124.155:9000/',
      serverIp: '103.49.124.155',
      odbcPort: 9000,
      gatewayAddress: '103.49.124.156:20210',
    });
    assert.equal(trailing.migrated, true);
    assert.equal(trailing.config.tallyEndpointUrl, 'http://103.49.124.156:9472');
    assert.equal(trailing.config.serverIp, '103.49.124.156');
    assert.equal(trailing.config.odbcPort, 9472);
    assert.equal(trailing.config.gatewayAddress, '103.49.124.155:20210');

    const bare = migrateLegacyShobhitConfig({
      tallyEndpointUrl: '103.49.124.155:9000',
    });
    assert.equal(bare.migrated, true);
    assert.equal(bare.config.tallyEndpointUrl, 'http://103.49.124.156:9472');

    const wrongIpPort9472 = migrateLegacyShobhitConfig({
      tallyEndpointUrl: 'http://103.49.124.155:9472/',
    });
    assert.equal(wrongIpPort9472.migrated, true);
    assert.equal(wrongIpPort9472.config.tallyEndpointUrl, 'http://103.49.124.156:9472');
    assert.equal(
      resolveActiveSyncTarget({
        ...SHOBHIT_ENTERPRISES_TALLY_PROFILE,
        tallyEndpointUrl: 'http://103.49.124.155:9472/',
      }).targetUrl,
      'http://103.49.124.156:9472'
    );

    const wrongPortOn156 = migrateLegacyShobhitConfig({
      tallyEndpointUrl: 'http://103.49.124.156:9000/',
    });
    assert.equal(wrongPortOn156.migrated, true);
    assert.equal(wrongPortOn156.config.tallyEndpointUrl, 'http://103.49.124.156:9472');

    const bare156 = migrateLegacyShobhitConfig({
      tallyEndpointUrl: '103.49.124.156',
    });
    assert.equal(bare156.migrated, true);
    assert.equal(bare156.config.tallyEndpointUrl, 'http://103.49.124.156:9472');

    const serverUpgraded156 = resolveServerTallyConfig({
      TALLY_XML_SERVER_URL: 'http://103.49.124.156:9000',
    });
    assert.equal(serverUpgraded156.tallyXmlServerUrl, 'http://103.49.124.156:9472');

    assert.equal(normalizeConnectorUrlInput('103.49.124.156:9472', 'http:'), 'http://103.49.124.156:9472');
    assert.equal(normalizeConnectorUrlInput('shobhit.tallycloud.in/', 'https:'), 'https://shobhit.tallycloud.in');
    assert.equal(isTallyCloudWebPortalUrl('https://shobhit.tallycloud.in'), true);
    assert.equal(isTallyCloudWebPortalUrl('https://shobhit.tallycloud.in/software/html5.html'), true);
    assert.equal(isTallyCloudWebPortalUrl('https://api.tallycloud.in/v1/vouchers'), false);

    const portalAsJson = migrateLegacyShobhitConfig({
      endpointUrl: 'https://shobhit.tallycloud.in',
      tallyEndpointUrl: 'http://103.49.124.156:9472',
      syncSource: 'cloud-json-api',
    });
    assert.equal(portalAsJson.migrated, true);
    assert.equal(portalAsJson.config.syncSource, 'tally-xml-9000');

    const customJsonApi = migrateLegacyShobhitConfig({
      endpointUrl: 'https://api.tallycloud.in/v1/vouchers',
      tallyEndpointUrl: 'http://103.49.124.156:9472',
      syncSource: 'cloud-json-api',
    });
    assert.equal(customJsonApi.migrated, false);
    assert.equal(customJsonApi.config.syncSource, 'cloud-json-api');

    const clean = migrateLegacyShobhitConfig({
      tallyEndpointUrl: 'http://103.49.124.156:9472',
      serverIp: '103.49.124.156',
      odbcPort: 9472,
      gatewayAddress: '103.49.124.155:20210',
    });
    assert.equal(clean.migrated, false);
  });
});

describe('TallyPrime XML & JSON Response Validation + Parsing', () => {
  it('builds a valid TallyPrime XML export request scoped to Shobhit Enterprises', () => {
    const xml = buildTallyVoucherExportRequestXml('Shobhit Enterprises');
    assert.ok(xml.includes('<TALLYREQUEST>Export</TALLYREQUEST>'));
    assert.ok(xml.includes('<SVCURRENTCOMPANY>Shobhit Enterprises</SVCURRENTCOMPANY>'));
  });

  it('validates TallyPrime XML and Cloud JSON responses crisply', () => {
    assert.equal(validateTallyXmlResponse('').code, 'INVALID_XML');
    assert.equal(
      validateTallyXmlResponse('<!DOCTYPE html><html><body>Login</body></html>', 'text/html').code,
      'HTML_PORTAL_RESPONSE'
    );
    assert.equal(validateTallyXmlResponse('plain text error').code, 'INVALID_XML');
    assert.equal(
      validateTallyXmlResponse('<RESPONSE><LINEERROR>Company not open</LINEERROR></RESPONSE>')
        .lineError,
      'Company not open'
    );
    assert.equal(
      validateTallyXmlResponse('<ENVELOPE><BODY><DATA></DATA></BODY></ENVELOPE>').valid,
      true
    );

    assert.equal(validateCloudJsonResponse('').code, 'INVALID_JSON');
    assert.equal(
      validateCloudJsonResponse('<!DOCTYPE html><html></html>', 'text/html').code,
      'HTML_PORTAL_RESPONSE'
    );
    assert.equal(validateCloudJsonResponse('{"hello":"world"}').code, 'INVALID_JSON');
    assert.equal(validateCloudJsonResponse('[{"voucherNo":"BILL-1"}]').valid, true);
    assert.equal(validateCloudJsonResponse('{"vouchers":[]}').valid, true);
  });

  it('parses TallyPrime XML Purchase, Sales, and Debit Note vouchers with CGST/SGST totals', () => {
    const sampleXml = `
      <ENVELOPE>
        <BODY>
          <DATA>
            <COLLECTION>
              <VOUCHER>
                <DATE>20261215</DATE>
                <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
                <VOUCHERNUMBER>BILL-101</VOUCHERNUMBER>
                <REFERENCE>PO-001 / RCV-001</REFERENCE>
                <PARTYLEDGERNAME>Shree Shayam Masala</PARTYLEDGERNAME>
                <PARTYGSTIN>08AABCS1429B1Z5</PARTYGSTIN>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Shree Shayam Masala</LEDGERNAME>
                  <AMOUNT>10500.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Purchase Accounts</LEDGERNAME>
                  <AMOUNT>-10000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Input CGST</LEDGERNAME>
                  <AMOUNT>-250.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Input SGST</LEDGERNAME>
                  <AMOUNT>-250.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>
              <VOUCHER>
                <DATE>20261216</DATE>
                <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
                <VOUCHERNUMBER>SO-201</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Sunil Meena</PARTYLEDGERNAME>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Sunil Meena</LEDGERNAME>
                  <AMOUNT>-5250.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Sales Accounts</LEDGERNAME>
                  <AMOUNT>5000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Output CGST</LEDGERNAME>
                  <AMOUNT>125.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Output SGST</LEDGERNAME>
                  <AMOUNT>125.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>
              <VOUCHER>
                <DATE>20261217</DATE>
                <VOUCHERTYPENAME>Debit Note</VOUCHERTYPENAME>
                <VOUCHERNUMBER>DN-301</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Shree Shayam Masala</PARTYLEDGERNAME>
                <AMOUNT>1050</AMOUNT>
              </VOUCHER>
            </COLLECTION>
          </DATA>
        </BODY>
      </ENVELOPE>
    `;

    const parsed = parseTallyXmlVouchers(sampleXml);
    assert.equal(parsed.length, 3);
    assert.equal(parsed[0].voucherNo, 'BILL-101');
    assert.equal(parsed[0].gstAmount, 500);
    assert.equal(parsed[0].totalAmount, 10500);
    assert.equal(parsed[1].voucherNo, 'SO-201');
    assert.equal(parsed[2].voucherNo, 'DN-301');
  });

  it('parses TallyPrime import responses for success and line errors', () => {
    const okResp = parseTallyImportResponse(
      '<RESPONSE><CREATED>2</CREATED><ALTERED>0</ALTERED><ERRORS>0</ERRORS></RESPONSE>'
    );
    assert.equal(okResp.ok, true);
    assert.equal(okResp.created, 2);

    const errResp = parseTallyImportResponse(
      '<RESPONSE><CREATED>0</CREATED><ERRORS>1</ERRORS><LINEERROR>Ledger does not exist</LINEERROR></RESPONSE>'
    );
    assert.equal(errResp.ok, false);
    assert.equal(errResp.lineError, 'Ledger does not exist');
  });
});

describe('Proxy Sync Diagnostics & /api/tallyProxy Enforcement', () => {
  it('detects HTML web portal pages from shobhit.tallycloud.in', () => {
    assert.equal(
      isHtmlPortalResponse('<!DOCTYPE html><html><head><title>TallyCloud Login</title></head></html>'),
      true
    );
    assert.equal(isHtmlPortalResponse('[{"voucherNo":"BILL-1"}]', 'application/json'), false);

    const diag = diagnoseBrowserSyncFailure({
      targetUrl: 'https://shobhit.tallycloud.in',
      via: 'server-proxy',
      httpStatus: 200,
      contentType: 'text/html; charset=utf-8',
      responsePreview: '<!DOCTYPE html><html><body>Login</body></html>',
    });
    assert.equal(diag.code, 'HTML_PORTAL_RESPONSE');
    assert.match(diag.summary, /web portal page/i);
  });

  it('unwraps Node fetch cause codes into crisp TALLY_TIMEOUT, TALLY_CONN_REFUSED, TALLY_UNREACHABLE, and DNS_ERROR feedback', () => {
    const refusedErr = Object.assign(new TypeError('fetch failed'), {
      cause: { code: 'ECONNREFUSED' },
    });
    const refusedDiag = diagnoseBrowserSyncFailure({
      targetUrl: 'http://103.49.124.155:9000',
      via: 'server-proxy',
      error: refusedErr,
    });
    assert.equal(refusedDiag.code, 'TALLY_CONN_REFUSED');
    assert.match(refusedDiag.summary, /Connection refused/i);

    const unreachErr = Object.assign(new TypeError('fetch failed'), {
      cause: { code: 'EHOSTUNREACH' },
    });
    const unreachDiag = diagnoseBrowserSyncFailure({
      targetUrl: 'http://103.49.124.155:9000',
      via: 'server-proxy',
      error: unreachErr,
    });
    assert.equal(unreachDiag.code, 'TALLY_UNREACHABLE');
    assert.match(unreachDiag.summary, /Firewall|unreachable|network/i);

    const abortErr = new Error('The operation was aborted');
    abortErr.name = 'AbortError';
    const timeoutDiag = diagnoseBrowserSyncFailure({
      targetUrl: 'http://103.49.124.155:9000',
      via: 'server-proxy',
      error: abortErr,
      timeoutMs: 8000,
    });
    assert.equal(timeoutDiag.code, 'TALLY_TIMEOUT');
    assert.match(timeoutDiag.summary, /8s|timed out/i);

    const dnsErr = Object.assign(new TypeError('fetch failed'), {
      cause: { code: 'ENOTFOUND' },
    });
    const dnsDiag = diagnoseBrowserSyncFailure({
      targetUrl: 'https://shobhit.tallycloud.in',
      via: 'server-proxy',
      error: dnsErr,
    });
    assert.equal(dnsDiag.code, 'TALLY_UNREACHABLE');
  });

  it('always routes sync operations through /api/tallyProxy (server-proxy)', () => {
    assert.equal(TALLY_PROXY_ENDPOINT, '/api/tallyProxy');
    const tallyTarget = resolveActiveSyncTarget({
      ...SHOBHIT_ENTERPRISES_TALLY_PROFILE,
      routingMode: 'direct-browser', // even legacy saved configs force server-proxy
    });
    assert.equal(tallyTarget.routing, 'server-proxy');
    assert.equal(tallyTarget.targetUrl, 'http://103.49.124.156:9472');

    const cloudTarget = resolveActiveSyncTarget({
      ...SHOBHIT_ENTERPRISES_TALLY_PROFILE,
      syncSource: 'cloud-json-api',
    });
    assert.equal(cloudTarget.routing, 'server-proxy');
    assert.equal(cloudTarget.targetUrl, 'https://shobhit.tallycloud.in');
  });
});
