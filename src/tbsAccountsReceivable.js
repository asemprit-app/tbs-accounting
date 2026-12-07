// A/R recognition for invoices and their payments. Read-only reporting logic; no
// transaction, invoice or journal-entry records are modified by these helpers.
export function findTradeReceivableCode(accounts = []) {
  const assets = accounts.filter(a => a?.type === 'Asset');
  const normalized = name => String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const exact = assets.find(a => ['accounts receivable', 'account receivable', 'trade accounts receivable', 'a/r'].includes(normalized(a.name)));
  if (exact) return exact.code;
  // Only the trade A/R account. Reimbursable Expenses Receivable is a separate account.
  const byName = assets.find(a => /accounts receivable/i.test(a.name || '') && !/reimbursable/i.test(a.name || ''));
  if (byName) return byName.code;
  return assets.find(a => String(a.code) === '1100')?.code || '';
}

const numeric = value => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};


export const INVOICE_WITHHOLDING_GL = '1350';
export const INVOICE_WITHHOLDING_ACCOUNT = {
  code: INVOICE_WITHHOLDING_GL,
  name: 'Prepaid Income Tax',
  type: 'Asset',
  isCogs: false,
};

// Tax withholding reduces the invoice's cash/A/R amount, but it is not a
// reduction of gross service revenue. The withheld amount is a tax-credit
// asset from the issue date, including on historical reports. It stays in 1350
// until a separately recorded tax-credit application settles it.
export function invoiceWithholdingAmount(inv) {
  if (!inv?.retention) return 0;
  const lines = Array.isArray(inv.lines) ? inv.lines : [];
  const eligibleBase = lines
    .filter(l => l.applyRetention !== false)
    .reduce((sum, l) => sum + numeric(l.qty) * numeric(l.rate), 0);
  const withholding = (inv.retentionMode || 'percent') === 'amount'
    ? numeric(inv.retentionAmount)
    : eligibleBase * numeric(inv.retentionPct) / 100;
  // Round each invoice's withholding independently to the currency cent.
  return Math.max(0, Math.round(withholding * 100) / 100);
}

export function invoiceWithholdingEntries(invoices = []) {
  return invoices.flatMap(inv => {
    if (!inv?.date) return [];
    const amount = invoiceWithholdingAmount(inv);
    if (amount <= 0) return [];
    return [{
      id: `invoice-withholding-${inv.id || `${inv.date}-${inv.number || ''}`}`,
      date: inv.date,
      gl: INVOICE_WITHHOLDING_GL,
      amount,
      source: 'Invoice Withholding',
      description: `Withholding tax — Invoice ${inv.number || ''} — ${inv.client || ''}`,
    }];
  });
}


export const INVOICE_REIMBURSEMENT_GL = '1150';
export const INVOICE_REIMBURSEMENT_ACCOUNT = {
  code: INVOICE_REIMBURSEMENT_GL,
  name: 'Reimbursable Expenses Receivable',
  type: 'Asset',
  isCogs: false,
};

// A reimbursable invoice line is a collection of costs advanced on behalf of
// the customer, not sales revenue. On billing, A/R increases for the full net
// invoice, while the advanced-cost receivable 1150 is credited for the
// reimbursable portion. This is a derived reporting posting, not a new JE;
// historical invoices respect their own issue dates.
export function invoiceReimbursableAmount(inv) {
  const lines = Array.isArray(inv?.lines) ? inv.lines : [];
  const amount = lines
    .filter(l => l?.lineType === 'reimbursable')
    .reduce((sum, l) => sum + numeric(l.qty) * numeric(l.rate), 0);
  return Math.round(amount * 100) / 100;
}

export function invoiceReimbursableEntries(invoices = []) {
  return invoices.flatMap(inv => {
    if (!inv?.date) return [];
    const reimbursable = invoiceReimbursableAmount(inv);
    if (Math.abs(reimbursable) < 0.005) return [];
    return [{
      id: `invoice-reimbursable-${inv.id || `${inv.date}-${inv.number || ''}`}`,
      date: inv.date,
      gl: INVOICE_REIMBURSEMENT_GL,
      amount: -reimbursable,
      source: 'Invoice Reimbursable Expense',
      description: `Advance recovery — Invoice ${inv.number || ''} — ${inv.client || ''}`,
    }];
  });
}

export function invoicePaidAsOfDate(inv, asOfDate) {
  const payments = Array.isArray(inv?.payments) ? inv.payments : [];
  const sumPayments = payments.reduce((sum, p) => sum + numeric(p.amount), 0);
  // Old invoices may carry paid amounts without a corresponding dated payment.
  // Only the residual is legacy: never subtract the same payment twice.
  const undatedLegacyPaid = Math.max(0, numeric(inv?.paid) - sumPayments);
  const datedPaid = payments
    .filter(p => !p.date || p.date <= asOfDate)
    .reduce((sum, p) => sum + numeric(p.amount), 0);
  return undatedLegacyPaid + datedPaid;
}

export function invoiceReceivableEntries(invoices, invoiceTotal, arCode) {
  if (!arCode) return [];
  const result = [];
  for (const inv of invoices || []) {
    if (!inv?.date) continue;
    const amount = numeric(invoiceTotal(inv));
    result.push({
      date: inv.date, gl: arCode, amount,
      source: 'Invoice', description: `Invoice ${inv.number || ''} — ${inv.client || ''}`,
    });
    const payments = Array.isArray(inv.payments) ? inv.payments : [];
    const trackedTotal = payments.reduce((sum, p) => sum + numeric(p.amount), 0);
    const legacyAmount = Math.max(0, numeric(inv.paid) - trackedTotal);
    if (legacyAmount > 0) {
      result.push({
        date: inv.date, gl: arCode, amount: -legacyAmount,
        source: 'Legacy Payment', description: `Undated prior payment — Invoice ${inv.number || ''}`,
      });
    }
    for (const p of payments) {
      const paid = numeric(p.amount);
      if (!paid) continue;
      result.push({
        date: p.date || inv.date, gl: arCode, amount: -paid,
        source: 'Invoice Payment', description: `Payment — Invoice ${inv.number || ''} — ${inv.client || ''}`,
      });
    }
  }
  return result;
}

export function linkedInvoiceTransactionIds(invoices = []) {
  return new Set((invoices || []).flatMap(inv =>
    (Array.isArray(inv.payments) ? inv.payments : [])
      .map(p => p.transactionId).filter(Boolean)
  ));
}

// An invoice-linked bank deposit is ALREADY reflected by its invoice-payment
// credit above. Exclude its A/R category leg, but ALWAYS retain its bank/cash leg.
export function arBankCategoryPosting(t, arCode, linkedIds) {
  if (!arCode || t.gl !== arCode) return null;
  // A customer-owned deposit is credited to the advances liability, even
  // before it is applied to an invoice. Do not also credit trade A/R.
  if (linkedIds.has(t.id) || String(t.creditCustomer || '').trim()) return null;
  // Bank deposits (positive) credit/reduce receivables; withdrawals debit/increase them.
  return -numeric(t.amount);
}
