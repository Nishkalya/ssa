import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChangeRecord,
  buildDigestEmailPayload,
  buildInitialSeedHistoryState,
  buildSingleChangeEmailPayload,
  buildTallyAlterIdLedgersRequestXml,
  buildTallyAlterIdStockItemsRequestXml,
  buildTallyAlterIdVouchersRequestXml,
  buildTallyGuidListRequestXml,
  computeHistorySummaryStats,
  computeUserChangeReport,
  createDefaultHistoryFilters,
  DEFAULT_PRODUCTION_ERP_URL,
  DEFAULT_TALLY_HISTORY_SETTINGS,
  displayChangedBy,
  evaluateHighRisk,
  filterHistoryChanges,
  formatChangeAlertSubject,
  getRecordTimeline,
  isAiStudioPreviewUrl,
  parseTallyChangedLedgersXml,
  parseTallyChangedStockItemsXml,
  parseTallyChangedVouchersXml,
  parseTallyGuidsXml,
  partitionRecordsForTwoYearArchive,
  processAlterIdSyncBatch,
  reconcileDeletedGuids,
  resolveErpOriginUrl,
  TWO_YEARS_MS,
} from './tallyHistoryEngine';
import {
  buildHistoryListExcelXml,
  buildHistoryListPdfBytes,
  buildSingleRecordExcelXml,
  buildSingleRecordPdfBytes,
} from './tallyHistoryExport';
import {
  decryptSecret,
  encryptSecret,
  isValidEmailAddress,
  sanitizeEmailList,
  validateSmtpHost,
} from '../server/tallyHistoryCrypto';
import { EDIT_LOG_OFF_LABEL, TallyRecordSnapshot } from '../types/tallyHistory';

test('Tally XML Alter ID request builders include $AlterID > filter and XML escaping', () => {
  const vXml = buildTallyAlterIdVouchersRequestXml('Shobhit & Sons', 4100);
  assert.match(vXml, /Shobhit &amp; Sons/);
  assert.match(vXml, /\$AlterID &gt; 4100/);
  assert.match(vXml, /AUDITLIST\.LIST/);

  const lXml = buildTallyAlterIdLedgersRequestXml('Shobhit Enterprises', 250);
  assert.match(lXml, /<TYPE>Ledger<\/TYPE>/);
  assert.match(lXml, /\$AlterID &gt; 250/);

  const sXml = buildTallyAlterIdStockItemsRequestXml('Shobhit Enterprises', 99);
  assert.match(sXml, /<TYPE>StockItem<\/TYPE>/);

  const gXml = buildTallyGuidListRequestXml('Shobhit Enterprises', 'Voucher');
  assert.match(gXml, /<FETCH>GUID<\/FETCH>/);
});

test('XML parsers read Edit Log user when present and leave blank when Edit Log is off', () => {
  const voucherXmlWithEditLog = `
    <ENVELOPE>
      <VOUCHER>
        <GUID>guid-v-1</GUID>
        <ALTERID>5001</ALTERID>
        <DATE>20261230</DATE>
        <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
        <VOUCHERNUMBER>125</VOUCHERNUMBER>
        <PARTYLEDGERNAME>Mahadev Traders</PARTYLEDGERNAME>
        <AMOUNT>-65000</AMOUNT>
        <NARRATION>Updated dispatch</NARRATION>
        <AUDITLIST.LIST>
          <USERNAME>Ramu</USERNAME>
        </AUDITLIST.LIST>
        <ALLINVENTORYENTRIES.LIST>
          <STOCKITEMNAME>UPVC Pipe 2 Inch</STOCKITEMNAME>
          <ACTUALQTY>130 NOS</ACTUALQTY>
          <RATE>500/NOS</RATE>
          <AMOUNT>65000</AMOUNT>
        </ALLINVENTORYENTRIES.LIST>
      </VOUCHER>
      <VOUCHER>
        <GUID>guid-v-2</GUID>
        <ALTERID>5002</ALTERID>
        <DATE>20261230</DATE>
        <VOUCHERTYPENAME>Receipt</VOUCHERTYPENAME>
        <VOUCHERNUMBER>RCPT-10</VOUCHERNUMBER>
        <PARTYLEDGERNAME>Ganesh Hardware</PARTYLEDGERNAME>
        <AMOUNT>12000</AMOUNT>
      </VOUCHER>
    </ENVELOPE>
  `;

  const parsed = parseTallyChangedVouchersXml(voucherXmlWithEditLog);
  assert.equal(parsed.editLogDetected, true);
  assert.equal(parsed.records.length, 2);
  assert.equal(parsed.records[0].changedBy, 'Ramu');
  assert.equal(parsed.records[0].stockItems?.length, 1);
  assert.equal(parsed.records[0].stockItems?.[0].quantity, 130);
  assert.equal(parsed.records[1].changedBy, undefined);
  assert.equal(displayChangedBy(parsed.records[1].changedBy), EDIT_LOG_OFF_LABEL);

  const ledgerXml = `<ENVELOPE><LEDGER NAME="Acme Co"><GUID>g-l-1</GUID><ALTERID>12</ALTERID><PARENT>Sundry Debtors</PARENT><CLOSINGBALANCE>-50000</CLOSINGBALANCE></LEDGER></ENVELOPE>`;
  const ledgers = parseTallyChangedLedgersXml(ledgerXml);
  assert.equal(ledgers.records.length, 1);
  assert.equal(ledgers.records[0].voucherType, 'Party Master');

  const stockXml = `<ENVELOPE><STOCKITEM NAME="Brass Valve"><GUID>g-s-1</GUID><ALTERID>15</ALTERID><BASEUNITS>PCS</BASEUNITS><CLOSINGBALANCE>250 PCS</CLOSINGBALANCE><CLOSINGRATE>120</CLOSINGRATE><CLOSINGVALUE>30000</CLOSINGVALUE></STOCKITEM></ENVELOPE>`;
  const items = parseTallyChangedStockItemsXml(stockXml);
  assert.equal(items.records.length, 1);
  assert.equal(items.records[0].voucherType, 'Stock Item Master');

  const guids = parseTallyGuidsXml(`<ENVELOPE><GUID>a1</GUID><GUID>a2</GUID><GUID>a1</GUID></ENVELOPE>`);
  assert.deepEqual(guids, ['a1', 'a2']);
});

test('Alter ID batch detects NEW & EDIT with field diffs, tags, stock impact, and GUID reconciliation detects DELETE', () => {
  const settings = DEFAULT_TALLY_HISTORY_SETTINGS;
  const v1: TallyRecordSnapshot = {
    guid: 'g-sales-125',
    alterId: 100,
    recordKind: 'voucher',
    voucherType: 'Sales',
    voucherNumber: '125',
    date: '2026-12-30',
    partyName: 'Mahadev Traders',
    amount: 50000,
    narration: 'Initial',
    partyClosingBalance: 100000,
    stockItems: [{ itemName: 'UPVC Pipe', quantity: 100, unit: 'NOS', rate: 500, amount: 50000 }],
    changedBy: 'Ramu',
  };

  const batch1 = processAlterIdSyncBatch({
    incomingSnapshots: [v1],
    trackedByGuid: {},
    lastAlterId: 0,
    settings,
    timestamp: '2026-12-30T09:00:00.000Z',
  });
  assert.equal(batch1.newChanges.length, 1);
  assert.equal(batch1.newChanges[0].changeType, 'NEW');
  assert.equal(batch1.nextLastAlterId, 100);
  // For NEW records, Before column must be empty
  assert.ok(batch1.newChanges[0].diffs.every((d) => d.before === ''));

  const v2: TallyRecordSnapshot = {
    ...v1,
    alterId: 105,
    amount: 65000,
    narration: 'Revised qty',
    partyClosingBalance: 115000,
    stockItems: [{ itemName: 'UPVC Pipe', quantity: 130, unit: 'NOS', rate: 500, amount: 65000 }],
  };

  const batch2 = processAlterIdSyncBatch({
    incomingSnapshots: [v2],
    trackedByGuid: batch1.nextTrackedByGuid,
    lastAlterId: batch1.nextLastAlterId,
    settings,
    timestamp: '2026-12-30T10:00:00.000Z',
  });
  assert.equal(batch2.newChanges.length, 1);
  const editRec = batch2.newChanges[0];
  assert.equal(editRec.changeType, 'EDIT');
  assert.ok(editRec.tags.includes('Amount changed'));
  assert.ok(editRec.tags.includes('Stock item changed'));
  assert.ok(editRec.tags.includes('Narration changed'));
  assert.match(editRec.shortSummary, /Amount 50,000 → 65,000/);
  assert.equal(editRec.stockImpact[0].qtyBefore, 100);
  assert.equal(editRec.stockImpact[0].qtyAfter, 130);
  assert.equal(editRec.stockImpact[0].stockChange, -30); // Sales outward reduces stock by 30
  assert.equal(editRec.partyImpact?.difference, 15000);

  // GUID reconciliation detects DELETE when GUID disappears from Tally
  const delResult = reconcileDeletedGuids({
    liveGuids: new Set<string>(['some-other-guid']),
    trackedByGuid: batch2.nextTrackedByGuid,
    recordKinds: ['voucher'],
    settings,
    timestamp: '2026-12-30T11:00:00.000Z',
  });
  assert.equal(delResult.deleteChanges.length, 1);
  const delRec = delResult.deleteChanges[0];
  assert.equal(delRec.changeType, 'DELETE');
  assert.equal(delRec.isHighRisk, true);
  // For DELETE records, After column must be empty
  assert.ok(delRec.diffs.every((d) => d.after === ''));
  assert.equal(Object.keys(delResult.nextTrackedByGuid).length, 0);
});

test('High-risk rules flag Delete, Edit > 30 days old, and Edit > threshold', () => {
  const delRisk = evaluateHighRisk({
    changeType: 'DELETE',
    voucherDate: '2026-12-30',
    amountBefore: 1000,
    amountAfter: 0,
    detectedAtIso: '2026-12-30T10:00:00.000Z',
    highRiskAmountThreshold: 100000,
  });
  assert.equal(delRisk.isHighRisk, true);

  const oldEditRisk = evaluateHighRisk({
    changeType: 'EDIT',
    voucherDate: '2026-10-01',
    amountBefore: 5000,
    amountAfter: 5500,
    detectedAtIso: '2026-12-30T10:00:00.000Z',
    highRiskAmountThreshold: 100000,
    highRiskOlderThanDays: 30,
  });
  assert.equal(oldEditRisk.isHighRisk, true);

  const bigEditRisk = evaluateHighRisk({
    changeType: 'EDIT',
    voucherDate: '2026-12-30',
    amountBefore: 90000,
    amountAfter: 120000,
    detectedAtIso: '2026-12-30T10:00:00.000Z',
    highRiskAmountThreshold: 100000,
  });
  assert.equal(bigEditRisk.isHighRisk, true);

  const normalEdit = evaluateHighRisk({
    changeType: 'EDIT',
    voucherDate: '2026-12-29',
    amountBefore: 50000,
    amountAfter: 65000,
    detectedAtIso: '2026-12-30T10:00:00.000Z',
    highRiskAmountThreshold: 100000,
  });
  assert.equal(normalEdit.isHighRisk, false);
});

test('2-year archival partitions records strictly older than 2 years', () => {
  const now = Date.parse('2026-12-30T12:00:00.000Z');
  const seed = buildInitialSeedHistoryState(new Date(now));
  const oldRec = {
    ...seed.changes[0],
    id: 'ancient-1',
    timestamp: new Date(now - TWO_YEARS_MS - 86_400_000).toISOString(),
  };
  const { recent, toArchive } = partitionRecordsForTwoYearArchive([oldRec, ...seed.changes], now);
  assert.equal(toArchive.length, 1);
  assert.equal(toArchive[0].id, 'ancient-1');
  assert.equal(toArchive[0].archived, true);
  assert.equal(recent.length, seed.changes.length);
});

test('Filtering, summary stats, timeline, and user report work accurately', () => {
  const now = new Date('2026-12-30T12:00:00.000Z');
  const seed = buildInitialSeedHistoryState(now);
  const filters = createDefaultHistoryFilters(now);

  const allToday = filterHistoryChanges(seed.changes, filters);
  assert.equal(allToday.length, seed.changes.length);

  const onlyEditSales = filterHistoryChanges(seed.changes, {
    ...filters,
    voucherTypes: ['Sales'],
    changeTypes: ['EDIT'],
  });
  assert.equal(onlyEditSales.length, 1);
  assert.equal(onlyEditSales[0].voucherNumber, '125');

  const editLogOffOnly = filterHistoryChanges(seed.changes, {
    ...filters,
    changedBy: '__EDIT_LOG_OFF__',
  });
  assert.equal(editLogOffOnly.length, 1);
  assert.equal(editLogOffOnly[0].changedBy, '');

  const stats = computeHistorySummaryStats(allToday);
  assert.equal(stats.newCount, 2);
  assert.equal(stats.editedCount, 4);
  assert.equal(stats.deletedCount, 1);

  const userReport = computeUserChangeReport(allToday);
  assert.ok(userReport.some((u) => u.userLabel === 'Ramu' && u.totalCount >= 2));
  assert.ok(userReport.some((u) => u.isEditLogOff && u.userLabel === EDIT_LOG_OFF_LABEL));

  const timeline = getRecordTimeline(seed.changes, 'tally-guid-sales-125');
  assert.equal(timeline.length, 2);
  assert.equal(timeline[0].changeType, 'NEW');
  assert.equal(timeline[1].changeType, 'EDIT');
});

test('Email alert subject, body order, HTML escaping, and digest payload follow exact spec', () => {
  const now = new Date('2026-12-30T12:00:00.000Z');
  const seed = buildInitialSeedHistoryState(now);
  const salesEdit = seed.changes.find((c) => c.voucherNumber === '125' && c.changeType === 'EDIT')!;
  assert.equal(formatChangeAlertSubject(salesEdit), 'Sales Voucher 125 Edited by Ramu');

  const mail = buildSingleChangeEmailPayload(salesEdit, 'https://erp.shobhitsales.in');
  assert.equal(mail.subject, 'Sales Voucher 125 Edited by Ramu');
  const idxWho = mail.html.indexOf('Who changed it:');
  const idxWhen = mail.html.indexOf('When:');
  const idxVoucher = mail.html.indexOf('Voucher:');
  const idxParty = mail.html.indexOf('Party:');
  const idxTable = mail.html.indexOf('<table');
  const idxStock = mail.html.indexOf('Stock impact:');
  const idxBtn = mail.html.indexOf('Open in ERP');
  assert.ok(idxWho < idxWhen && idxWhen < idxVoucher && idxVoucher < idxParty);
  assert.ok(idxParty < idxTable && idxTable < idxStock && idxStock < idxBtn);

  // HTML injection escaping check
  const xssRecord = buildChangeRecord({
    changeType: 'NEW',
    oldSnapshot: null,
    newSnapshot: {
      guid: 'g-xss',
      alterId: 999,
      recordKind: 'voucher',
      voucherType: 'Sales',
      voucherNumber: '999',
      date: '2026-12-30',
      partyName: '<script>alert(1)</script>',
      amount: 1000,
      changedBy: 'Admin\r\nBcc:evil@example.com',
    },
    settings: DEFAULT_TALLY_HISTORY_SETTINGS,
  });
  const xssMail = buildSingleChangeEmailPayload(xssRecord, 'https://erp.shobhitsales.in');
  assert.ok(!xssMail.subject.includes('\n') && !xssMail.subject.includes('\r'));
  assert.ok(!xssMail.html.includes('<script>'));
  assert.ok(xssMail.html.includes('&lt;script&gt;'));
  assert.ok(xssMail.html.includes('New record'));

  const digest = buildDigestEmailPayload(seed.changes, 'https://erp.shobhitsales.in');
  assert.match(digest.subject, /Tally Changes Digest/);
  assert.ok(digest.html.includes('Open in ERP'));
});

test('Open in ERP email link uses ORIGIN_URL and never emits AI Studio preview URLs', () => {
  assert.equal(isAiStudioPreviewUrl('https://aistudio.google.com/applet-auth-bridge?x=1'), true);
  assert.equal(
    isAiStudioPreviewUrl('https://ais-dev-vpu5brmgalvizydqgidyzt-455495272811.asia-east1.run.app'),
    true
  );
  assert.equal(
    isAiStudioPreviewUrl('https://ais-pre-vpu5brmgalvizydqgidyzt-455495272811.asia-east1.run.app'),
    true
  );
  assert.equal(isAiStudioPreviewUrl('https://ssa.nishkalyaapp.workers.dev'), false);

  assert.equal(
    resolveErpOriginUrl(
      'https://ais-dev-vpu5brmgalvizydqgidyzt-455495272811.asia-east1.run.app',
      'https://ssa.nishkalyaapp.workers.dev/'
    ),
    'https://ssa.nishkalyaapp.workers.dev'
  );
  assert.equal(
    resolveErpOriginUrl(
      'https://aistudio.google.com/applet-auth-bridge',
      ''
    ),
    DEFAULT_PRODUCTION_ERP_URL
  );
  assert.equal(
    resolveErpOriginUrl('https://erp.shobhitsales.in/path', ''),
    'https://erp.shobhitsales.in'
  );

  const seed = buildInitialSeedHistoryState(new Date('2026-12-30T12:00:00.000Z'));
  const single = buildSingleChangeEmailPayload(
    seed.changes[0],
    'https://ais-dev-vpu5brmgalvizydqgidyzt-455495272811.asia-east1.run.app'
  );
  assert.ok(single.html.includes('href="https://ssa.nishkalyaapp.workers.dev/?module=tally-data-view'));
  assert.ok(single.text.includes('Open in ERP: https://ssa.nishkalyaapp.workers.dev/?module=tally-data-view'));
  assert.ok(!single.html.includes('ais-dev-'));
  assert.ok(!single.html.includes('aistudio.google.com'));

  const digest = buildDigestEmailPayload(seed.changes, 'https://aistudio.google.com/applet-auth-bridge');
  assert.ok(digest.html.includes('href="https://ssa.nishkalyaapp.workers.dev/?module=tally-data-view'));
  assert.ok(!digest.html.includes('aistudio.google.com'));
});

test('Excel & PDF exports produce valid files and neutralize spreadsheet formula injection', () => {
  const seed = buildInitialSeedHistoryState(new Date('2026-12-30T12:00:00.000Z'));
  const formulaRec = { ...seed.changes[0], partyName: '=CMD("calc")' };
  const excelXml = buildHistoryListExcelXml([formulaRec]);
  assert.ok(excelXml.includes('<Workbook'));
  assert.ok(excelXml.includes(`'=CMD(&quot;calc&quot;)`));

  const singleExcel = buildSingleRecordExcelXml(seed.changes[0], [seed.changes[0]]);
  assert.ok(singleExcel.includes('Comparison'));

  const listPdf = buildHistoryListPdfBytes(seed.changes);
  assert.equal(new TextDecoder().decode(listPdf.slice(0, 8)), '%PDF-1.4');

  const singlePdf = buildSingleRecordPdfBytes(seed.changes[0], [seed.changes[0]]);
  assert.equal(new TextDecoder().decode(singlePdf.slice(0, 8)), '%PDF-1.4');
});

test('AES-256-GCM SMTP secret encryption, email validation, and SSRF host validation', () => {
  const env = { SMTP_ENCRYPTION_KEY: 'test-super-secret-erp-key-2026' };
  const enc = encryptSecret('my-gmail-app-password', env);
  assert.ok(enc.startsWith('v1:'));
  assert.ok(!enc.includes('my-gmail-app-password'));
  assert.equal(decryptSecret(enc, env), 'my-gmail-app-password');

  assert.equal(isValidEmailAddress('owner@shobhitsales.in'), true);
  assert.equal(isValidEmailAddress('bad\r\nheader@x.com'), false);
  assert.deepEqual(sanitizeEmailList(['A@B.com', 'invalid', 'a@b.com']), ['a@b.com']);

  assert.equal(validateSmtpHost('smtp.gmail.com').valid, true);
  assert.equal(validateSmtpHost('169.254.169.254').valid, false);
  assert.equal(validateSmtpHost('localhost').valid, false);
  assert.equal(validateSmtpHost('metadata.google.internal').valid, false);
});
