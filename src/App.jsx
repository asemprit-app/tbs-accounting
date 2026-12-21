import {exportReportRows,exportLegacyReportCsv} from './tbsReportExport.js';
import { accountRunningBalance } from './tbsAccountRunningBalance.js';
import { clearedReconciliationSnapshot } from './tbsReconciliationCleared.js';
import { reconciliationResidualGuidance } from './tbsReconciliationResidualGuidance.js';
import { reconciliationBookPresentation, reconciliationOutstandingExplanation } from './tbsReconciliationBookPresentation.js';
import { bankReconciliationDrift, receivableLedgerBridge } from './tbsAccountingDiagnostics.js';
import { transactionMatchesFilters, journalEntryMatchesTransactionFilters, visibleTransactionRows, transactionPageSelectionIds } from './tbsTransactionListFilter.js';
import {fetchAllClientRows} from './tbsPaginatedClientRows.js';
import { eligibleSupplierInvoices, consolidateSupplierInvoices } from './tbsConsolidatedSupplierCheck.js';
import { reportMonthOptions } from './tbsReportMonthOptions.js';
import { drawRegisterPdf, assertNonblankPdfPages } from './tbsRegisterPdf.js';
import { jsPDF } from 'jspdf';
import { drawInvoiceEmailPdf } from './tbsInvoiceEmailPdf.js';
import { incomeThroughDate } from './tbsBalanceSheetIncome.js';
import { OTHER_INCOME_TYPE, OTHER_INCOME_ACCOUNT_CODE, pnlWithOtherIncome } from './tbsOtherIncome.js';
import { drawSinglePagePaymentPdf, payStubPdfModel, serviceReceiptPdfModel } from './tbsPaymentEmailPdf.js';
import { cardAwareTransactionPostings, potentiallyUnmatchedCardTransfers } from './tbsCardPaymentAccounting.js';
import { inferCreditCardSourceSigns } from './tbsCreditCardStatementSigns.js';
import TBSFinancialReportPrint from './TBSFinancialReportPrint.jsx';
import { createPortal } from 'react-dom';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { LayoutDashboard, Receipt, FileText, Users, BarChart3, Plus, Trash2, Check, Printer, X, AlertCircle, BookOpen, ListChecks, Landmark, Wallet, Package, DollarSign, Gift } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts';
import { supabase } from './supabaseClient';
import TBSControlCenter from './TBSControlCenter';
import TBSExecutiveFinancialReport from './TBSExecutiveFinancialReport.jsx';
import { INDUSTRY_OPTIONS, normalizeIndustry } from './tbsExecutiveReportRules.js';
import {previousComparablePeriod} from './tbsExecutiveReportRules.js';
import TBSMonthlyCloseOverview from './TBSMonthlyCloseOverview.jsx';
import TBSClientRequests from './TBSClientRequests';
import TBSClientPortal from './TBSClientPortal.jsx';
import { CLIENT_ACCESS_PORTAL, CLIENT_ACCESS_OPERATIONS, CLIENT_ACCESS_INVOICING, CLIENT_ACCESS_LOYALTY, CLIENT_ACCESS_OPTIONS, normalizeClientAccessLevel, clientAccessTabs, clientAccessNavItems, canManageClientAccess } from './tbsClientAccess.js';
import {canOpenStaffWorkspaceTab,staffAccessNavItems,groupWorkspaceNav} from './tbsWorkspaceNavigation.js';
import TBSCheckTemplatesAdmin from './TBSCheckTemplatesAdmin';
import TBSStaffInvite from './TBSStaffInvite.jsx';
import {TBSOperationalKPIs,TBSOperationalKPIReport} from './TBSOperationalKPIs.jsx';
import TBSLoyalty from './TBSLoyalty.jsx';
import TBSStaffPasswordSetup from './TBSStaffPasswordSetup.jsx';
import { isSupervisor } from './tbsStaffPermissions.js';
import TBSRetentionsView from './TBSRetentionsView.jsx';
import {TRANSACTION_PAGE_SIZE_OPTIONS, transactionPageModel} from './tbsTransactionPagination.js';
import TBSPaymentVerificationPanel, {confirmOperationalCheck} from './TBSPaymentVerificationPanel.jsx';
import { shouldPrintCheckNumber, shouldPrintMicrLine, validateCheckPrintFields } from './tbsCheckPrintOptions.js';
import { CUSTOM_CHECK_FIELDS, defaultCustomCheckPositions, updateCustomCheckPosition, normalizeCustomCheckPositions, formatCustomCheckDate } from './tbsCustomCheckLayout.js';
import { payrollCheckVoucher, serviceCheckVoucher, customCheckStubSlots } from './tbsCheckVoucher.js';
import { findTradeReceivableCode, invoicePaidAsOfDate, invoiceReceivableEntries, linkedInvoiceTransactionIds, arBankCategoryPosting, INVOICE_WITHHOLDING_GL, INVOICE_WITHHOLDING_ACCOUNT, invoiceWithholdingEntries, INVOICE_REIMBURSEMENT_GL, INVOICE_REIMBURSEMENT_ACCOUNT, invoiceReimbursableEntries } from './tbsAccountsReceivable.js';
import { productsServicesBilledAnalytics } from './tbsProductsServicesAnalytics.js';
import ProductsBillingPanel from './tbsProductsBillingPanel.jsx';
import { visibleClientsForUser, canSeeTbsClient } from './tbsPrivateClientAccess.js';
import { creditDepositAllocations, customerCreditBalances, customerCreditLiabilityPostings, customerAllocationAmounts, CUSTOMER_CREDITS_ACCOUNT, CUSTOMER_CREDITS_GL } from './tbsCustomerCredits.js';
import { journalEntryBalance } from './tbsJournalBalance.js';
import { serviceExpenseAccountCode, serviceReimbursementAccountCode } from './tbsServiceExpenseAccount.js';
import { impactedTransactionReconciliations, impactedJournalReconciliations, impactedAccountReconciliations, uniqueImpactedReconciliations, pendingReviewReconciliations, reconciliationImpactConfirmation } from './tbsReconciliationReview.js';
import { formatDecimal, formatDecimalInput, formatPercentage } from './tbsNumberFormatting.js';
import { normalizeReceiptEmail, isValidReceiptEmail, resolveReceiptEmail } from './tbsServiceReceiptEmail.js';
import { bulkPayrollSelection, bulkMissingRecipients } from './tbsBulkPayroll.js';
import { PAYROLL_CHECK_TEMPLATE_IDS, selectPayrollChecks, nextPayrollCheckNumber, payrollCheckPrintSheets } from './tbsBulkCheckPrint.js';
import { emptyCustomCheckSettings, getNamedCustomCheckProfile, normalizeCustomCheckProfileLibrary, saveNamedCustomCheckProfile, selectNamedCustomCheckProfile, deleteNamedCustomCheckProfile } from './tbsCustomCheckProfiles.js';

const MONTHS_ES = { jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12 };

function normalizeDate(raw) {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s; // ya es ISO
  const m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/); // ej. 2-Jan-26
  if (m) {
    const day = m[1].padStart(2, '0');
    const mon = MONTHS_ES[m[2].toLowerCase()];
    let year = m[3];
    if (year.length === 2) year = '20' + year;
    if (mon) return `${year}-${String(mon).padStart(2, '0')}-${day}`;
  }
  const d = new Date(s);
  if (!isNaN(d)) return d.toISOString().slice(0, 10);
  return null;
}

function parseAmount(raw) {
  let s = String(raw).trim();
  const negative = /^\(.*\)$/.test(s);
  s = s.replace(/[()$,]/g, '').trim();
  const n = Number(s);
  if (isNaN(n)) return null;
  return negative ? -Math.abs(n) : n;
}

const STOPWORDS = new Set(['and', 'the', 'of', 'for', 'a', 'de', 'y', 'la', 'el', 'en', 'expense', 'expenses']);

const CATEGORY_ALIASES = {
  'computer internet': 'Software, Technology Tools and Subscriptions',
  'telephone wireless': 'Telecommunications Expense',
  'uncategorized expense': 'Other Expenses',
  'uncategorized income': 'Service Revenue',
  'vehicle registration': 'Automobile Expense',
  'vehicle toll': 'Parking and Tolls',
  'vehicle fuel': 'Automobile Expense',
};

function matchAccountByName(text, accounts) {
  const t = text.trim().toLowerCase();
  let best = accounts.find(a => a.name.toLowerCase() === t);
  if (best) return best.code;
  best = accounts.find(a => t.includes(a.name.toLowerCase()) || a.name.toLowerCase().includes(t));
  if (best) return best.code;
  const key = t.replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  if (CATEGORY_ALIASES[key]) {
    const alias = accounts.find(a => a.name === CATEGORY_ALIASES[key]);
    if (alias) return alias.code;
  }
  // third attempt: compare by shared significant words
  const words = t.split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !STOPWORDS.has(w));
  if (words.length === 0) return '';
  let bestScore = 0, bestCode = '';
  accounts.forEach(a => {
    const aWords = a.name.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !STOPWORDS.has(w));
    const shared = words.filter(w => aWords.includes(w)).length;
    if (shared > bestScore) { bestScore = shared; bestCode = a.code; }
  });
  return bestScore > 0 ? bestCode : '';
}

function parseBankCSV(text, accounts, rules, source = 'bank', cardGL = '', cardSigns = new Map()) {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  const rows = [];
  for (const line of lines) {
    const delim = line.includes('\t') ? '\t' : ',';
    const cols = line.split(delim).map(c => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 3) continue;
    if (/^(date|fecha)$/i.test(cols[0])) continue; // encabezado
    const date = normalizeDate(cols[0]);
    const description = cols[1];
    if (!date || !description) continue;

    if (cols.length >= 4) {
      // category format (e.g. Wave export): date,description,category,amount
      const category = cols[2];
      let amount = parseAmount(cols[3]);
      if (amount === null) continue;
      let gl = '';
      let mode = 'REVIEW';
      let finalDesc = description;
      if (/^Invoice #/i.test(category)) {
        gl = matchAccountByName('Accounts Receivable', accounts);
        mode = 'MATCH';
        // store the Wave reference as a visible note, for manual linking later
        const m = category.match(/Invoice #(\S+)\s*\|\s*Payment from (.+)$/i);
        if (m) finalDesc = `${description} (Wave: Invoice #${m[1]} — ${m[2].replace(/\s*\+\s*\d+$/, '')})`;
      } else if (/^Transfer (from|to)\s+/i.test(category) && source === 'card' && cardGL) {
        // on a card import, a "Transfer" is a payment to/from the card itself
        gl = cardGL;
        mode = 'MATCH';
      } else if (/^Refund for /i.test(category)) {
        gl = matchAccountByName(category.replace(/^Refund for /i, ''), accounts);
        mode = gl ? 'AUTO' : 'REVIEW';
      } else {
        gl = matchAccountByName(category.replace(/\s*\+\s*\d+$/, ''), accounts);
        mode = gl ? 'AUTO' : 'REVIEW';
      }
      // if the category name didn't match an account, try the description rules before giving up
      if (!gl) {
        const bySuggest = suggestGL(description, rules);
        if (bySuggest.gl) { gl = bySuggest.gl; mode = bySuggest.mode; }
      }
      // on a credit card, a charge (expense) arrives positive — it needs to be inverted so
      // the internal sign stays consistent (negative = expense), same as the bank format.
      if (source === 'card' && gl) {
        const acct = accounts.find(a => a.code === gl);
        if (acct?.type === 'Expense' && (cardSigns.get(cardGL) ?? -1) === -1) amount = -amount;
      }
      rows.push({ date, description: finalDesc, amount, gl, mode, rawCategory: category });
    } else {
      const amount = parseAmount(cols[2]);
      if (amount === null) continue;
      rows.push({ date, description, amount });
    }
  }
  return rows;
}

function uid() { return Math.random().toString(36).slice(2, 10); }

const TWELVE_LOGO_DATA_URI = 'data:image/png;base64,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';
function money(n) { return (Number(n) || 0).toLocaleString('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2,
}); }

// Decimal fields display two places when idle but retain full editable values.
function DecimalInput({ value, defaultValue, onChange, onFocus, onBlur, ...props }) {
  const [editing, setEditing] = useState(false);
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue ?? '');
  const isControlled = value !== undefined;
  const rawValue = isControlled ? value : uncontrolledValue;
  return <input {...props} type="number"
    value={editing ? (rawValue ?? '') : formatDecimalInput(rawValue)}
    onChange={e => {
      if (!isControlled) setUncontrolledValue(e.target.value);
      if (onChange) onChange(e);
    }}
    onFocus={e => {
      setEditing(true);
      if (onFocus) onFocus(e);
    }}
    onBlur={e => {
      if (onBlur) onBlur(e);
      setEditing(false);
    }}
  />;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
function registerPdfFromElement(elementId, filename, details = {}) {
  const source = document.getElementById(elementId);
  if (!source) throw new Error('Nothing to convert to PDF.');
  const tables = Array.from(source.querySelectorAll('table')).map(table => ({
    headers: Array.from(table.querySelectorAll('thead tr:last-child th')).map(cell => cell.innerText.trim()),
    rows: Array.from(table.querySelectorAll('tbody tr, tfoot tr')).map(row =>
      Array.from(row.cells).flatMap(cell => [cell.innerText.trim(), ...Array(Math.max(0, cell.colSpan - 1)).fill('')]))
  }));
  const headingCopy = source.cloneNode(true);
  headingCopy.querySelectorAll('table, img, style, .print-hide').forEach(node => node.remove());
  const headings = Array.from(headingCopy.children).map(node => node.textContent.trim()).filter(Boolean);
  return assertNonblankPdfPages(drawRegisterPdf(jsPDF, { title: filename.replace(/\.pdf$/i, ''), headings, tables, ...details }));
}
async function generatePdfBase64FromElement(elementId, filename, details = {}) {
  return blobToBase64(registerPdfFromElement(elementId, filename, details).output('blob'));
}
function previewNativePdf(makeDoc, filename, onError) {
  const preview = window.open('about:blank', '_blank');
  if (preview) { preview.opener = null; preview.document.body.textContent = 'Preparing PDF…'; }
  try {
    const doc = assertNonblankPdfPages(makeDoc());
    const url = URL.createObjectURL(doc.output('blob'));
    if (preview && !preview.closed) preview.location.replace(url);
    else {
      const link = document.createElement('a'); link.href = url; link.download = filename;
      document.body.appendChild(link); link.click(); link.remove();
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 120000);
  } catch (error) { if (preview && !preview.closed) preview.close(); onError(error.message); }
}

async function loadJsPdf() {
  return jsPDF;
}

// Personal payment documents use jsPDF text rather than a screenshot of a
// fixed/scrollable modal. That avoids blank captures, overflow and ghost pages.
async function generatePersonalPaymentPdfBase64(model) {
  const JsPdf = await loadJsPdf();
  const doc = drawSinglePagePaymentPdf(JsPdf, model);
  if (doc.getNumberOfPages() !== 1) {
    throw new Error('Payment PDF has an unexpected page count; email was not sent.');
  }
  assertNonblankPdfPages(doc);
  const blob = doc.output('blob');
  if (!blob || blob.size < 950) {
    throw new Error('Payment PDF is empty; email was not sent.');
  }
  return blobToBase64(blob);
}

async function generateCustomerStatementPdfBase64({
  businessName,
  client,
  customerEmail,
  from,
  to,
  openingBalance,
  totalCharges,
  totalPayments,
  closingBalance,
  statementRows,
  legacyUndatedPayments,
  filename,
}) {
  const jsPDF = await loadJsPdf();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const left = 44;
  const right = 44;
  const contentW = pageW - left - right;
  const bottom = 46;

  const moneyPdf = n => (Number(n) || 0).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  function addHeader(isFirstPage = false) {
    let y = 48;

    doc.setTextColor(20, 33, 61);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isFirstPage ? 20 : 14);
    doc.text(String(businessName || 'Business'), left, y);

    if (isFirstPage) {
      y += 20;
      doc.setTextColor(91, 100, 114);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(11);
      doc.text(`Customer Statement — ${client}`, left, y);
    } else {
      doc.setTextColor(91, 100, 114);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(`Customer Statement — ${client} — ${from} to ${to}`, left, y + 14);
      y += 14;
    }

    y += 14;
    doc.setDrawColor(176, 141, 87);
    doc.setLineWidth(1.4);
    doc.line(left, y, pageW - right, y);

    return y + 20;
  }

  function drawSummaryBox(x, y, w, title, value, emphasis = false) {
    doc.setFillColor(emphasis ? 234 : 247, emphasis ? 243 : 248, emphasis ? 222 : 250);
    doc.roundedRect(x, y, w, 46, 4, 4, 'F');

    doc.setTextColor(107, 114, 128);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(title, x + 8, y + 13);

    doc.setTextColor(31, 41, 55);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(value, x + 8, y + 31);
  }

  function drawTableHeader(y) {
    const widths = [60, 64, 166, 78, 78, 82];
    const labels = ['Date', 'Type', 'Reference', 'Charges', 'Payments', 'Balance'];

    doc.setFillColor(243, 244, 246);
    doc.rect(left, y, contentW, 22, 'F');

    let x = left;
    labels.forEach((label, idx) => {
      doc.setTextColor(75, 85, 99);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      if (idx >= 3) {
        doc.text(label, x + widths[idx] - 4, y + 14, { align: 'right' });
      } else {
        doc.text(label, x + 4, y + 14);
      }
      x += widths[idx];
    });

    doc.setDrawColor(203, 208, 214);
    doc.setLineWidth(0.5);
    doc.line(left, y + 22, pageW - right, y + 22);

    return y + 22;
  }

  function newPageWithTable() {
    doc.addPage();
    let y = addHeader(false);
    return drawTableHeader(y);
  }

  let y = addHeader(true);

  doc.setTextColor(107, 114, 128);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('CUSTOMER', left, y);
  doc.text('STATEMENT PERIOD', pageW - right, y, { align: 'right' });

  y += 13;
  doc.setTextColor(31, 41, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(String(client || ''), left, y);
  doc.text(`${from} to ${to}`, pageW - right, y, { align: 'right' });

  if (customerEmail) {
    y += 12;
    doc.setTextColor(107, 114, 128);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(String(customerEmail), left, y);
  }

  y += 22;

  const gap = 7;
  const boxW = (contentW - gap * 3) / 4;
  drawSummaryBox(left, y, boxW, 'Opening Balance', moneyPdf(openingBalance));
  drawSummaryBox(left + (boxW + gap), y, boxW, 'Charges', moneyPdf(totalCharges));
  drawSummaryBox(left + (boxW + gap) * 2, y, boxW, 'Payments', moneyPdf(totalPayments));
  drawSummaryBox(left + (boxW + gap) * 3, y, boxW, `Balance as of ${to}`, moneyPdf(closingBalance), true);

  y += 64;
  y = drawTableHeader(y);

  const widths = [60, 64, 166, 78, 78, 82];
  const rows = [];

  if (Math.abs(Number(openingBalance) || 0) > 0.005) {
    rows.push({
      date: from,
      type: 'Opening',
      reference: 'Balance forward',
      charge: 0,
      payment: 0,
      runningBalance: Number(openingBalance) || 0,
    });
  }
  (statementRows || []).forEach(r => rows.push(r));

  if (!rows.length) {
    doc.setTextColor(107, 114, 128);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('No statement activity for this period.', left + 4, y + 18);
    y += 30;
  } else {
    for (const r of rows) {
      const refLines = doc.splitTextToSize(String(r.reference || ''), widths[2] - 8);
      const rowH = Math.max(22, refLines.length * 10 + 8);

      if (y + rowH > pageH - bottom - 45) {
        y = newPageWithTable();
      }

      let x = left;
      const textY = y + 14;

      doc.setTextColor(31, 41, 55);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);

      doc.text(String(r.date || ''), x + 4, textY);
      x += widths[0];

      doc.text(String(r.type || ''), x + 4, textY);
      x += widths[1];

      doc.text(refLines, x + 4, textY);
      x += widths[2];

      if (Number(r.charge)) {
        doc.text(moneyPdf(r.charge), x + widths[3] - 4, textY, { align: 'right' });
      }
      x += widths[3];

      if (Number(r.payment)) {
        doc.text(`-${moneyPdf(r.payment)}`, x + widths[4] - 4, textY, { align: 'right' });
      }
      x += widths[4];

      doc.setFont('helvetica', 'bold');
      doc.text(moneyPdf(r.runningBalance), x + widths[5] - 4, textY, { align: 'right' });

      doc.setDrawColor(230, 232, 235);
      doc.setLineWidth(0.4);
      doc.line(left, y + rowH, pageW - right, y + rowH);

      y += rowH;
    }
  }

  if (y + 50 > pageH - bottom) {
    doc.addPage();
    y = addHeader(false);
  }

  y += 18;
  const totalBoxW = 230;
  const totalX = pageW - right - totalBoxW;

  doc.setDrawColor(31, 41, 55);
  doc.setLineWidth(1.2);
  doc.line(totalX, y, pageW - right, y);

  y += 18;
  doc.setTextColor(31, 41, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`Balance as of ${to}`, totalX, y);
  doc.text(moneyPdf(closingBalance), pageW - right, y, { align: 'right' });

  if (legacyUndatedPayments) {
    y += 28;
    doc.setTextColor(107, 114, 128);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const note = 'Note: some older invoices contain aggregate payments without individual payment dates. Those amounts are included in the balance, but may not appear as separate payment activity within the selected period.';
    const noteLines = doc.splitTextToSize(note, contentW);
    doc.text(noteLines, left, y);
  }

  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setTextColor(156, 163, 175);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(`Page ${p} of ${pageCount}`, pageW - right, pageH - 22, { align: 'right' });
  }

  const blob = doc.output('blob');
  if (!blob || blob.size < 1000) {
    throw new Error('The statement PDF could not be generated correctly.');
  }
  return blobToBase64(blob);
}

async function sendInvoiceViaResend({ to, subject, text, pdfBase64, filename, from, replyTo }) {
  const { data: sessionData, error } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;
  if (error || !token) throw new Error('Your session has expired. Sign in again to send invoices.');
  const res = await fetch('/api/send-invoice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ to, subject, text, pdfBase64, filename, from, replyTo }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Send failed.');
  return data;
}

async function sendServiceReceipt({ serviceId, pdfBase64 }) {
  const { data: sessionData, error } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;
  if (error || !token) throw new Error('Your session has expired. Sign in again to email this receipt.');
  const response = await fetch('/api/send-service-receipt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ serviceId, pdfBase64 }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Payment receipt email request failed.');
  return data;
}

async function sendPayrollStub({ lineId, pdfBase64 }) {
  const { data: sessionData, error } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;
  if (error || !token) throw new Error('Your session has expired. Sign in again before sending.');
  const response = await fetch('/api/send-paystub', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ lineId, pdfBase64 }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Could not send pay stub.');
  return result;
}

function TestInvoiceEmailButton() {
  const [busy, setBusy] = useState(false);
  const [recipientInput, setRecipientInput] = useState('');
  const [result, setResult] = useState('');
  async function sendTest() {
    const recipient = recipientInput.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      setResult('Enter a valid email address.');
      return;
    }
    setBusy(true);
    setResult('');
    try {
      const JsPDF = await loadJsPdf();
      const doc = new JsPDF({ unit: 'pt', format: 'letter' });
      doc.setFontSize(18);
      doc.text('PRUEBA - SIN VALOR CONTABLE', 40, 65);
      doc.setFontSize(11);
      doc.text('TBS Accounting Engine - prueba autorizada de correo.', 40, 100);
      doc.text('Este documento no representa una factura, venta ni cuenta por cobrar.', 40, 125);
      const payload = await blobToBase64(doc.output('blob'));
      const sent = await sendInvoiceViaResend({
        to: recipient,
        subject: 'TBS Accounting Engine - PRUEBA SIN VALOR CONTABLE',
        text: 'Prueba autorizada del envio de correo y PDF. No representa una factura ni requiere pago.',
        pdfBase64: payload,
        filename: 'TBS_PRUEBA_SIN_VALOR_CONTABLE.pdf',
      });
      setResult('Provider accepted test email to ' + recipient + (sent.id ? ' (ID: ' + sent.id + ')' : '') + '. Receipt is not yet confirmed.');
    } catch (err) {
      setResult('Test email failed: ' + (err.message || 'Unknown error.'));
    } finally {
      setBusy(false);
    }
  }
  return <div>
    <input aria-label="Test email recipient" type="email" value={recipientInput} onChange={e => setRecipientInput(e.target.value)} placeholder="Test email recipient" disabled={busy} />
    <button type="button" disabled={busy} onClick={sendTest} style={iconBtn}>{busy ? 'Sending test...' : 'Send test email'}</button>
    {result && <div role="status" style={{ fontSize: 12, maxWidth: 420 }}>{result}</div>}
  </div>;
}

const ACCOUNT_TYPE_LABELS = { Asset: 'Assets', Liability: 'Liabilities', Equity: 'Capital', Revenue: 'Income', Expense: 'Expenses', 'Other Income': 'Non-Operating Income' };
const ACCOUNT_TYPE_ORDER = ['Asset', 'Liability', 'Equity', 'Revenue', 'Expense', OTHER_INCOME_TYPE];
function AccountOptions({ accounts }) {
  return ACCOUNT_TYPE_ORDER.map(t => {
    const rows = accounts.filter(a => a.type === t);
    if (rows.length === 0) return null;
    return (
      <optgroup key={t} label={ACCOUNT_TYPE_LABELS[t]}>
        {rows.map(a => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
      </optgroup>
    );
  });
}

function AccountSearchSelect({ value, onChange, accounts, emptyLabel, width }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const ref = useRef(null);
  const selected = accounts.find(a => a.code === value);

  useEffect(() => {
    function handleClick(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const q = query.trim().toLowerCase();
  const filtered = q ? accounts.filter(a => a.name.toLowerCase().includes(q) || a.code.includes(q)) : accounts;
  const grouped = ACCOUNT_TYPE_ORDER.map(t => ({ type: t, rows: filtered.filter(a => a.type === t) })).filter(g => g.rows.length);

  function pick(code) {
    onChange(code);
    setOpen(false);
    setQuery('');
  }

  return (
    <div ref={ref} style={{ position: 'relative', width: width || '100%' }}>
      <input
        style={{ width: '100%', boxSizing: 'border-box' }}
        value={open ? query : (selected ? `${selected.code} — ${selected.name}` : (emptyLabel || ''))}
        placeholder="Type to search…"
        onFocus={() => { setOpen(true); setQuery(''); }}
        onChange={e => setQuery(e.target.value)}
      />
      {open && (
        <div style={{ position: 'absolute', zIndex: 60, top: '100%', left: 0, background: '#fff', border: '1px solid #E2E5E9', borderRadius: 6, maxHeight: 240, overflowY: 'auto', width: 280, boxShadow: '0 4px 14px rgba(0,0,0,0.12)' }}>
          {emptyLabel && (
            <div onClick={() => pick('')} style={{ padding: '6px 10px', cursor: 'pointer', fontSize: 14, color: '#6B7280' }}>{emptyLabel}</div>
          )}
          {grouped.map(g => (
            <div key={g.type}>
              <div style={{ padding: '4px 10px', fontSize: 12, fontWeight: 700, color: '#6B7280', background: '#F7F8FA' }}>{ACCOUNT_TYPE_LABELS[g.type]}</div>
              {g.rows.map(a => (
                <div key={a.code} onClick={() => pick(a.code)} style={{ padding: '6px 10px', cursor: 'pointer', fontSize: 14 }}>{a.code} — {a.name}</div>
              ))}
            </div>
          ))}
          {grouped.length === 0 && <div style={{ padding: '8px 10px', fontSize: 13, color: '#6B7280' }}>No matches</div>}
        </div>
      )}
    </div>
  );
}
function todayStr() { return new Date().toISOString().slice(0, 10); }

function ProductSearchSelect({ value, onChange, onPick, products }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    function handleClick(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const active = products.filter(p => p.active !== false);
  const q = (value || '').trim().toLowerCase();
  const filtered = q ? active.filter(p => p.name.toLowerCase().includes(q)) : active;

  function pick(p) {
    onPick(p);
    setOpen(false);
  }

  return (
    <div ref={ref} style={{ position: 'relative', flex: 1 }}>
      <input
        style={{ width: '100%', boxSizing: 'border-box' }}
        value={value}
        placeholder="Service description"
        onFocus={() => setOpen(true)}
        onChange={e => { onChange(e.target.value); setOpen(true); }}
      />
      {open && (
        <div style={{ position: 'absolute', zIndex: 60, top: '100%', left: 0, background: '#fff', border: '1px solid #E2E5E9', borderRadius: 6, maxHeight: 240, overflowY: 'auto', width: 280, boxShadow: '0 4px 14px rgba(0,0,0,0.12)' }}>
          {filtered.map(p => (
            <div key={p.id} onClick={() => pick(p)} style={{ padding: '6px 10px', cursor: 'pointer', fontSize: 14, display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <span>{p.name}</span><span style={{ color: '#6B7280' }}>{money(p.price)}</span>
            </div>
          ))}
          {active.length === 0 && <div style={{ padding: '8px 10px', fontSize: 13, color: '#6B7280' }}>No products/services added yet in the Products & Services tab — you can still type a one-off description.</div>}
          {active.length > 0 && filtered.length === 0 && <div style={{ padding: '8px 10px', fontSize: 13, color: '#6B7280' }}>No match — this stays as a one-off line.</div>}
        </div>
      )}
    </div>
  );
}

function CustomerSearchSelect({ value, onChange, customers }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    function handleClick(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const q = (value || '').trim().toLowerCase();
  const filtered = q ? customers.filter(c => c.name.toLowerCase().includes(q)) : customers;

  function pick(name) {
    onChange(name);
    setOpen(false);
  }

  return (
    <div ref={ref} style={{ position: 'relative', width: '100%' }}>
      <input
        style={{ width: '100%', boxSizing: 'border-box' }}
        value={value}
        placeholder="Customer name"
        onFocus={() => setOpen(true)}
        onChange={e => { onChange(e.target.value); setOpen(true); }}
      />
      {open && (
        <div style={{ position: 'absolute', zIndex: 60, top: '100%', left: 0, background: '#fff', border: '1px solid #E2E5E9', borderRadius: 6, maxHeight: 240, overflowY: 'auto', width: '100%', boxShadow: '0 4px 14px rgba(0,0,0,0.12)' }}>
          {filtered.map(c => (
            <div key={c.id} onClick={() => pick(c.name)} style={{ padding: '6px 10px', cursor: 'pointer', fontSize: 14 }}>{c.name}</div>
          ))}
          {customers.length === 0 && <div style={{ padding: '8px 10px', fontSize: 13, color: '#6B7280' }}>No customers added yet in the Customers tab — this will be saved as a new name.</div>}
          {customers.length > 0 && filtered.length === 0 && <div style={{ padding: '8px 10px', fontSize: 13, color: '#6B7280' }}>No existing customer matches — this will be saved as a new name.</div>}
        </div>
      )}
    </div>
  );
}

function ReportHeader({ businessName, reportName }) {
  return (
    <div style={{ fontFamily: "'Inter', system-ui, sans-serif", background: '#FFFFFF', color: '#1B2333', width: '100%', boxSizing: 'border-box', marginBottom: 20 }}>
      <div style={{ marginBottom: 18, marginTop: 10 }}>
        <div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: 26, fontWeight: 600, color: '#14213D', lineHeight: 1.15, marginBottom: 6 }}>
          {businessName}
        </div>
        <div style={{ fontSize: 15, color: '#5B6472', fontWeight: 500 }}>{reportName}</div>
      </div>
      <div style={{ height: 2, background: 'linear-gradient(90deg, #B08D57 0%, #E4D3B0 60%, transparent 100%)' }} />
    </div>
  );
}

function suggestGL(description, rules) {
  const desc = (description || '').toUpperCase();
  const hit = rules.find(r => desc.includes(r.keyword.toUpperCase()));
  return hit ? { gl: hit.gl, mode: hit.mode } : { gl: '', mode: 'REVIEW' };
}

function diffSync(table, prevArr, nextArr, clientId, onError) {
  diffSyncByKey(table, 'id', prevArr, nextArr, clientId, onError);
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function diffSyncByKey(table, key, prevArr, nextArr, clientId, onError) {
  function write(query,action,expected){
    const request=onError?query.select(key):query;
    request.then(({data,error})=>{if(error||(onError&&(data||[]).length!==expected)){const failure=error||new Error('The change was not authorized or the row no longer exists.');console.error(table,action,failure);onError?.(failure);}}).catch(error=>{console.error(table,action,error);onError?.(error);});
  }
  const prevMap = new Map(prevArr.map(x => [x[key], x]));
  const nextMap = new Map(nextArr.map(x => [x[key], x]));
  const toDelete = prevArr.filter(x => !nextMap.has(x[key])).map(x => x[key]);
  const toInsert = nextArr.filter(x => !prevMap.has(x[key])).map(x => ({ ...x, client_id: clientId }));
  const toUpdate = nextArr.filter(x => prevMap.has(x[key]) && JSON.stringify(prevMap.get(x[key])) !== JSON.stringify(x));
  if (toDelete.length) {
    chunk(toDelete, 200).forEach(batch => {
      write(supabase.from(table).delete().in(key, batch),'delete',batch.length);
    });
  }
  if (toInsert.length) {
    chunk(toInsert, 200).forEach(batch => {
      write(supabase.from(table).insert(batch),'insert',batch.length);
    });
  }
  toUpdate.forEach(row => {
    write(supabase.from(table).update(row).eq(key, row[key]),'update',1);
  });
}

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = loading, null = logged out
  const [profile, setProfile] = useState(null);
  const [clients, setClients] = useState([]);
  const [selectedClientId, setSelectedClientId] = useState(null);
  const [authError, setAuthError] = useState('');
  const [authForm, setAuthForm] = useState({ email: '', password: '' });
  const [authBusy, setAuthBusy] = useState(false);
  const [requiresPasswordSetup, setRequiresPasswordSetup] = useState(() => new URLSearchParams(window.location.search).get('setup') === 'staff');
  const [addClientBusy, setAddClientBusy] = useState(false);

  async function addClient(name, financialReportsRequired = true, industry = 'general') {
    const trimmed = (name || '').trim();
    if (!trimmed) return;
    setAddClientBusy(true);
    try {
      const { data, error } = await supabase.from('clients').insert({ name: trimmed, financial_reports_required: financialReportsRequired, industry: normalizeIndustry(industry) }).select().single();
      if (error) { alert('Could not create the client: ' + error.message); return; }
      await supabase.rpc('sync_chart_of_accounts_from_tbs');
      setClients(prev => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)));
      window.localStorage.setItem('tbs_last_client_id', data.id);
      setSelectedClientId(data.id);
    } finally {
      setAddClientBusy(false);
    }
  }

  async function editClient(id, name, financialReportsRequired = true, industry = 'general') {
    const trimmed = (name || '').trim();
    if (!id || !trimmed) return false;
    const { data, error } = await supabase.from('clients').update({ name: trimmed, financial_reports_required: financialReportsRequired, industry: normalizeIndustry(industry) }).eq('id', id).select().single();
    if (error) {
      alert('Could not update the client: ' + error.message);
      return false;
    }
    setClients(prev => prev.map(c => c.id === id ? { ...c, ...data } : c).sort((a, b) => a.name.localeCompare(b.name)));
    return true;
  }

  async function deleteClient(id) {
    const client = clients.find(c => c.id === id);
    if (!client) return false;
    if (client.name === 'Twelve Business Strategies') {
      alert('Twelve Business Strategies is the master client and cannot be deleted.');
      return false;
    }
    if (clients.length <= 1) {
      alert('At least one client must remain in the system.');
      return false;
    }

    const { error } = await supabase.from('clients').delete().eq('id', id);
    if (error) {
      alert('Could not delete the client: ' + error.message);
      return false;
    }

    const remaining = clients.filter(c => c.id !== id);
    setClients(remaining);

    if (selectedClientId === id) {
      const nextClient = remaining.find(c => c.name === 'Twelve Business Strategies') || remaining[0];
      if (nextClient) {
        window.localStorage.setItem('tbs_last_client_id', nextClient.id);
        setSelectedClientId(nextClient.id);
      } else {
        window.localStorage.removeItem('tbs_last_client_id');
        setSelectedClientId(null);
      }
    }
    return true;
  }

  useEffect(() => {
    if (session?.user?.user_metadata?.tbs_staff_setup === true) {
      setRequiresPasswordSetup(true);
    }
  }, [session?.user?.id, session?.user?.user_metadata?.tbs_staff_setup]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, sess) => setSession(sess));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setProfile(null); return; }
    (async () => {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', session.user.id).single();
      if (!error) {
        setProfile(data);
        if (data.role === 'staff') {
          const { data: cl } = await supabase.from('clients').select('*').order('name');
          const permittedClients = visibleClientsForUser(cl, session.user.id);
          setClients(permittedClients);
          if (permittedClients.length) {
            const savedId = window.localStorage.getItem('tbs_last_client_id');
            const savedClient = savedId && permittedClients.find(c => c.id === savedId);
            const defaultClient = savedClient || permittedClients.find(c => c.name === 'Twelve Business Strategies') || permittedClients[0];
            setSelectedClientId(defaultClient.id);
          } else {
            setSelectedClientId(null);
          }
        } else {
          setSelectedClientId(canSeeTbsClient(data.client_id, session.user.id) ? data.client_id : null);
        }
      }
    })();
  }, [session]);

  useEffect(()=>{
    if(!session?.user?.id||profile?.role!=='client')return;
    let active=true;
    async function refreshClientPermissions(){
      const {data,error}=await supabase.from('profiles').select('*').eq('id',session.user.id).maybeSingle();
      if(!active||error)return;
      if(!data||data.role!=='client'||!canSeeTbsClient(data.client_id,session.user.id)){await supabase.auth.signOut();return;}
      setProfile(old=>old?.access_level===data.access_level&&old?.client_id===data.client_id?old:data);
      setSelectedClientId(data.client_id);
    }
    const interval=window.setInterval(refreshClientPermissions,30000);
    window.addEventListener('focus',refreshClientPermissions);
    return()=>{active=false;window.clearInterval(interval);window.removeEventListener('focus',refreshClientPermissions);};
  },[session?.user?.id,profile?.role]);

  async function handleLogin(e) {
    e.preventDefault();
    setAuthBusy(true); setAuthError('');
    const { error } = await supabase.auth.signInWithPassword({ email: authForm.email, password: authForm.password });
    if (error) setAuthError(error.message);
    setAuthBusy(false);
  }
  async function handleLogout() {
    await supabase.auth.signOut();
    window.localStorage.removeItem('tbs_last_client_id');
    setProfile(null); setSelectedClientId(null); setClients([]);
  }

  if (session === undefined) {
    return <div style={{ padding: 40, fontFamily: 'system-ui, sans-serif', color: '#6B7280' }}>Loading…</div>;
  }

  if (requiresPasswordSetup) {
    return <TBSStaffPasswordSetup onComplete={() => setRequiresPasswordSetup(false)} />;
  }

  if (!session) {
    return (
      <div style={{ minHeight: '640px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'system-ui, sans-serif', background: '#F4F6F8' }}>
        <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #E2E5E9', padding: 28, width: 320 }}>
          <div style={{ fontWeight: 700, fontSize: 18, color: '#17365D', marginBottom: 16 }}>TBS Accounting — Sign In</div>
          <form onSubmit={handleLogin}>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block', marginBottom: 4 }}>Email</label>
            <input type="email" required style={{ width: '100%', marginBottom: 10 }} value={authForm.email} onChange={e => setAuthForm(f => ({ ...f, email: e.target.value }))} />
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block', marginBottom: 4 }}>Password</label>
            <input type="password" required style={{ width: '100%', marginBottom: 16 }} value={authForm.password} onChange={e => setAuthForm(f => ({ ...f, password: e.target.value }))} />
            {authError && <div style={{ color: '#B00020', fontSize: 13, marginBottom: 10 }}>{authError}</div>}
            <button type="submit" disabled={authBusy} style={{ width: '100%', background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '10px', cursor: 'pointer' }}>
              {authBusy ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!profile || !selectedClientId) {
    return <div style={{ padding: 40, fontFamily: 'system-ui, sans-serif', color: '#6B7280' }}>Preparing your workspace…</div>;
  }

  return (
    <Workspace
      key={`${selectedClientId}:${profile.access_level||''}`}
      clientId={selectedClientId}
      isStaff={profile.role === 'staff'}
      isSupervisor={isSupervisor(profile)}
      isCfo={canManageClientAccess(session.user,profile)}
      clients={clients}
      selectedClientId={selectedClientId}
      onSwitchClient={(id) => { window.localStorage.setItem('tbs_last_client_id', id); setSelectedClientId(id); }}
      onAddClient={addClient}
      onEditClient={editClient}
      onDeleteClient={deleteClient}
      addClientBusy={addClientBusy}
      onLogout={handleLogout}
      userEmail={session.user.email}
      accessRole={profile.role}
      clientAccessLevel={normalizeClientAccessLevel(profile.access_level)}
      canGrantClientAccess={canManageClientAccess(session.user,profile)&&canSeeTbsClient(selectedClientId,'client-external-account')}
    />
  );
}

function Workspace({ clientId, isStaff, isSupervisor, isCfo=false, clients, selectedClientId, onSwitchClient, onAddClient, onEditClient, onDeleteClient, addClientBusy, onLogout, userEmail, accessRole, clientAccessLevel = CLIENT_ACCESS_PORTAL, canGrantClientAccess = false }) {
  const portalLimited = accessRole !== 'staff';
  const allowedTabs=clientAccessTabs(clientAccessLevel);
  const canPayroll=isStaff||clientAccessLevel===CLIENT_ACCESS_OPERATIONS;
  const canInvoicing=isStaff||clientAccessLevel===CLIENT_ACCESS_INVOICING;
  const canLoyalty=isStaff?isCfo:clientAccessLevel===CLIENT_ACCESS_LOYALTY;
  const canPortal=!isStaff||isCfo;
  const portalOnly=portalLimited&&clientAccessLevel===CLIENT_ACCESS_PORTAL;
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const clientWriteFailed=useRef(false);
  function reportClientWriteError(error){if(clientWriteFailed.current)return;clientWriteFailed.current=true;window.alert('No se pudo guardar el cambio: '+(error?.message||String(error))+'. Se recargarán los datos guardados.');window.location.reload();}
  const [kpiGuard,setKpiGuard]=useState({saving:false,dirty:false});
  const [tab, setTab] = useState(()=>{
    if(portalLimited)return 'client-portal';
    const requested=window.sessionStorage.getItem('tbs_open_tab_once');
    if(requested==='monthly-close'){
      window.sessionStorage.removeItem('tbs_open_tab_once');
      return requested;
    }
    return 'dashboard';
  });
  function canLeaveKpi(){
    if(tab!=='operational-kpis')return true;
    if(kpiGuard.saving){window.alert('Espere a que termine la verificación del KPI antes de salir.');return false;}
    return !kpiGuard.dirty||window.confirm('Hay cambios de KPI sin guardar o verificar. ¿Desea descartarlos y salir?');
  }
  function canOpenTab(next){return portalLimited?allowedTabs.includes(next):canOpenStaffWorkspaceTab(next,{isCfo,isSupervisor});}
  function navigateTab(next){if(!canOpenTab(next))return;if(next===tab||canLeaveKpi())setTab(next);}
  useEffect(()=>{if(!canOpenTab(tab))setTab(portalLimited?'client-portal':'dashboard');},[tab,portalLimited,isCfo,isSupervisor,clientAccessLevel]);
  function switchClientGuarded(id){if(id===selectedClientId||canLeaveKpi())onSwitchClient(id);}
  function logoutGuarded(){if(canLeaveKpi())onLogout();}
  const [transactions, setTransactionsRaw] = useState([]);
  const [invoices, setInvoicesRaw] = useState([]);
  const [customers, setCustomersRaw] = useState([]);
  const [accounts, setAccountsRaw] = useState([]);
  const [rules, setRulesRaw] = useState([]);
  const [journalEntries, setJournalEntriesRaw] = useState([]);
  const [reconciliations, setReconciliationsRaw] = useState([]);
  const [dismissedSuggestions, setDismissedSuggestionsRaw] = useState([]);
  const [employees, setEmployeesRaw] = useState([]);
  const [products, setProductsRaw] = useState([]);
  const [services, setServicesRaw] = useState([]);
  const [payrollRuns, setPayrollRunsRaw] = useState([]);
  const [payrollLines, setPayrollLinesRaw] = useState([]);
  const [leaveEntries, setLeaveEntriesRaw] = useState([]);
  const [leaveRules, setLeaveRulesRaw] = useState([]);
  const [businessName, setBusinessName] = useState('');

  useEffect(() => {
    const currentClient = clients.find(c => c.id === clientId);
    if (currentClient?.name) setBusinessName(currentClient.name);
  }, [clients, clientId]);

  const [sendingEmail, setSendingEmail] = useState('');
  const [logoDataUri, setLogoDataUri] = useState('');
  const [replyToEmail, setReplyToEmail] = useState('');
  const [invoiceLanguage, setInvoiceLanguage] = useState('en');
  const [businessPhone, setBusinessPhone] = useState('');
  const [invoicePrefix, setInvoicePrefix] = useState('TBS');
  const [invoiceNumberPadding, setInvoiceNumberPadding] = useState(4);
  const [savingInvoiceSettings, setSavingInvoiceSettings] = useState(false);
  async function saveInvoiceSettings({ sendingEmail: newEmail, logoDataUri: newLogo, replyToEmail: newReplyTo, invoiceLanguage: newLang, businessPhone: newPhone, invoicePrefix: newPrefix, invoiceNumberPadding: newPadding }) {
    setSavingInvoiceSettings(true);
    try {
      const { error } = await supabase.from('clients').update({
        sending_email: newEmail, logo_data_uri: newLogo, reply_to_email: newReplyTo,
        invoice_language: newLang, business_phone: newPhone,
        invoice_prefix: newPrefix, invoice_number_padding: newPadding,
      }).eq('id', clientId);
      if (error) { alert('Could not save: ' + error.message); return; }
      setSendingEmail(newEmail);
      setLogoDataUri(newLogo);
      setReplyToEmail(newReplyTo);
      setInvoiceLanguage(newLang);
      setBusinessPhone(newPhone);
      setInvoicePrefix(newPrefix);
      setInvoiceNumberPadding(newPadding);
    } finally {
      setSavingInvoiceSettings(false);
    }
  }
  const [reconcilingReviewId, setReconcilingReviewId] = useState(null);
  const [reconcilingVerified, setReconcilingVerified] = useState([]);
  const [printInvoice, setPrintInvoice] = useState(null);
  const [statementClient, setStatementClient] = useState(null);

async function fetchAllRows(table, clientId, orderCol) {
  return fetchAllClientRows(supabase,table,clientId,orderCol);
}

  useEffect(() => {
    (async () => {
      if (portalLimited&&!canPayroll&&!canInvoicing) {
        const { data: cl, error: clErr } = await supabase.from('clients').select('name').eq('id', clientId).single();
        if (clErr) setLoadError(clErr.message);
        else setBusinessName(cl?.name || 'Business');
        setLoaded(true);
        return;
      }
      if (portalLimited&&canPayroll) {
        const portalResults = await Promise.all([
          supabase.from('clients').select('name, sending_email, logo_data_uri, reply_to_email, invoice_language, business_phone, invoice_prefix, invoice_number_padding').eq('id', clientId).single(),
          supabase.from('employees').select('*').eq('client_id', clientId).order('name'),
          supabase.from('payroll_runs').select('*').eq('client_id', clientId).order('period_end'),
          fetchAllRows('payroll_lines', clientId),
          supabase.from('services').select('*').eq('client_id', clientId).order('service_date'),
          fetchAllRows('leave_entries', clientId, 'entry_date'),
          fetchAllRows('leave_accrual_rules', clientId, 'effective_from'),
        ]);
        const [cl, emp, pr, pl, svc, leave, leaveRuleRows] = portalResults;
        const firstErr = [cl, emp, pr, pl, svc, leave, leaveRuleRows].find(x => x.error);
        if (firstErr) {
          setLoadError(firstErr.error.message);
        } else {
          setBusinessName(cl?.data?.name || 'Business');
          setSendingEmail(cl?.data?.sending_email || '');
          setLogoDataUri(cl?.data?.logo_data_uri || '');
          setReplyToEmail(cl?.data?.reply_to_email || '');
          setInvoiceLanguage(cl?.data?.invoice_language || 'en');
          setBusinessPhone(cl?.data?.business_phone || '');
          setInvoicePrefix(cl?.data?.invoice_prefix || 'TBS');
          setInvoiceNumberPadding(cl?.data?.invoice_number_padding || 4);
          setEmployeesRaw((emp.data || []).map(row => ({ ...row, rate: Number(row.rate), payType: row.pay_type, active: row.active !== false, prTaxPct: Number(row.pr_tax_pct) || 0, sinotPct: Number(row.sinot_pct) || 0 })));
          setPayrollRunsRaw((pr.data || []).map(row => ({ ...row, periodStart: row.period_start, periodEnd: row.period_end, payDate: row.pay_date, postedJeId: row.posted_je_id || null })));
          setPayrollLinesRaw((pl.data || []).map(row => ({
            ...row, payrollRunId: row.payroll_run_id, employeeId: row.employee_id,
            hours: row.hours === null ? '' : Number(row.hours), extraGross: Number(row.extra_gross) || 0,
            gross: Number(row.gross), federalIncomeTax: Number(row.federal_income_tax) || 0,
            prIncomeTax: Number(row.pr_income_tax) || 0, socialSecurity: Number(row.social_security) || 0,
            medicare: Number(row.medicare) || 0, sinot: Number(row.sinot) || 0,
            otherDeductions: Number(row.other_deductions) || 0, otherDeductionsDesc: row.other_deductions_desc || '',
            reimbursement: Number(row.reimbursement) || 0,
            regularHours: Number(row.regular_hours) || 0, vacationHours: Number(row.vacation_hours) || 0,
            sickHours: Number(row.sick_hours) || 0, overtimeHours: Number(row.overtime_hours) || 0,
            doubleOvertimeHours: Number(row.double_overtime_hours) || 0, holidayHours: Number(row.holiday_hours) || 0,
            tips: Number(row.tips) || 0,
          })));
          setServicesRaw((svc.data || []).map(row => ({
            ...row, employeeName: row.employee_name, date: row.service_date, email: row.email || '',
            resourceType: row.resource_type || ((emp.data || []).some(e => (e.name || '').trim().toLowerCase() === (row.employee_name || '').trim().toLowerCase()) ? 'employee' : 'service_provider'),
            ivuPct: Number(row.ivu_pct) || 0,
            ivuAmountOverride: row.ivu_amount_override === null || row.ivu_amount_override === undefined ? '' : Number(row.ivu_amount_override),
            invoiceNumber: row.invoice_number || '',
            sourceInvoiceId: row.source_invoice_id || '',
            sourceClientId: row.source_client_id || '',
            sourceInvoiceTotal: Number(row.source_invoice_total) || 0,
            hours: Number(row.hours) || 0, payRate: Number(row.pay_rate) || 0,
            tipsRaw: Number(row.tips_raw) || 0, tipsRetentionPct: Number(row.tips_retention_pct) || 0,
            grossOverride: row.gross_override === null || row.gross_override === undefined ? '' : Number(row.gross_override),
            retentionAmount: Number(row.retention_amount) || 0, reimbursement: Number(row.reimbursement) || 0,
            status: row.status || 'DRAFT', postedJeId: row.posted_je_id || null,
          })));
          setLeaveEntriesRaw((leave.data || []).map(row => ({ ...row, employeeId: row.employee_id, date: row.entry_date, leaveType: row.leave_type, action: row.action, hours: Number(row.hours) || 0, note: row.note || '' })));
          setLeaveRulesRaw((leaveRuleRows.data || []).map(row => ({ ...row, employeeId: row.employee_id, effectiveFrom: row.effective_from, workedHoursBase: Number(row.worked_hours_base) || 0, vacationHoursEarned: Number(row.vacation_hours_earned) || 0, sickHoursEarned: Number(row.sick_hours_earned) || 0 })));
        }
        setLoaded(true);
        return;
      }

      const staffOnlyRows=fetcher=>isStaff?fetcher():Promise.resolve({data:[],error:null});
      const results = await Promise.all([
        staffOnlyRows(()=>fetchAllRows('transactions', clientId, 'date')),
        fetchAllRows('invoices', clientId, 'date'),
        supabase.from('customers').select('*').eq('client_id', clientId),
        staffOnlyRows(()=>supabase.from('accounts').select('*').eq('client_id', clientId).order('code')),
        staffOnlyRows(()=>supabase.from('rules').select('*').eq('client_id', clientId)),
        staffOnlyRows(()=>fetchAllRows('journal_entries', clientId, 'date')),
        staffOnlyRows(()=>supabase.from('reconciliations').select('*').eq('client_id', clientId).order('period_end')),
        staffOnlyRows(()=>supabase.from('dismissed_suggestions').select('*').eq('client_id', clientId)),
        supabase.from('clients').select('name, sending_email, logo_data_uri, reply_to_email, invoice_language, business_phone, invoice_prefix, invoice_number_padding').eq('id', clientId).single(),
        staffOnlyRows(()=>supabase.from('employees').select('*').eq('client_id', clientId).order('name')),
        staffOnlyRows(()=>supabase.from('payroll_runs').select('*').eq('client_id', clientId).order('period_end')),
        staffOnlyRows(()=>fetchAllRows('payroll_lines', clientId)),
        supabase.from('products').select('*').eq('client_id', clientId).order('name'),
        staffOnlyRows(()=>supabase.from('services').select('*').eq('client_id', clientId).order('service_date')),
        staffOnlyRows(()=>fetchAllRows('leave_entries', clientId, 'entry_date')),
        staffOnlyRows(()=>fetchAllRows('leave_accrual_rules', clientId, 'effective_from')),
      ]);
      const [t, i, c, a, r, j, rec, ds, cl, emp, pr, pl, prod, svc, leave, leaveRuleRows] = results;
      const firstErr = [t, i, c, a, r, j, rec, ds, cl, emp, pr, pl, prod, svc, leave, leaveRuleRows].find(x => x.error);
      if (firstErr) {
        setLoadError(firstErr.error.message);
      } else {
        setTransactionsRaw((t.data || []).map(row => ({ ...row, amount: Number(row.amount), sourceGL: row.source_gl, creditCustomer: row.credit_customer || '' })));
        setInvoicesRaw((i.data || []).map(row => ({
          ...row,
          syncClientId: row.synced_client_id || '',
          syncServiceId: row.synced_service_id || '',
          syncedAt: row.synced_at || '',
          retentionPct: row.retention_pct,
          retentionMode: row.retention_mode || 'percent',
          retentionAmount: Number(row.retention_amount) || 0,
          paid: Number(row.paid) || 0,
          ivuPct: Number(row.ivu_pct) || 0,
          paymentMethod: row.payment_method || '',
          notes: row.notes || '',
          payments: Array.isArray(row.payments) ? row.payments : [],
        })));
        setCustomersRaw((c.data || []).map(row => ({ ...row, linkedClientId: row.linked_client_id || '' })));
        setAccountsRaw((a.data || []).map(row => ({ ...row, isCogs: !!row.is_cogs })));
        setRulesRaw(r.data || []);
        setJournalEntriesRaw(j.data || []);
        setReconciliationsRaw((rec.data || []).map(row => ({ ...row, statementBalance: Number(row.statement_balance), ledgerBalance: Number(row.ledger_balance), difference: Number(row.difference), periodEnd: row.period_end, verifiedIds: row.verified_ids || [] })));
        setDismissedSuggestionsRaw((ds.data || []).map(row => row.suggestion_key));
        setBusinessName(cl?.data?.name || 'Business');
        setSendingEmail(cl?.data?.sending_email || '');
        setLogoDataUri(cl?.data?.logo_data_uri || '');
        setReplyToEmail(cl?.data?.reply_to_email || '');
        setInvoiceLanguage(cl?.data?.invoice_language || 'en');
        setBusinessPhone(cl?.data?.business_phone || '');
        setInvoicePrefix(cl?.data?.invoice_prefix || 'TBS');
        setInvoiceNumberPadding(cl?.data?.invoice_number_padding || 4);
        setEmployeesRaw((emp.data || []).map(row => ({ ...row, rate: Number(row.rate), payType: row.pay_type, active: row.active !== false, prTaxPct: Number(row.pr_tax_pct) || 0, sinotPct: Number(row.sinot_pct) || 0 })));
        setPayrollRunsRaw((pr.data || []).map(row => ({ ...row, periodStart: row.period_start, periodEnd: row.period_end, payDate: row.pay_date, postedJeId: row.posted_je_id || null })));
        setPayrollLinesRaw((pl.data || []).map(row => ({
          ...row, payrollRunId: row.payroll_run_id, employeeId: row.employee_id,
          hours: row.hours === null ? '' : Number(row.hours), extraGross: Number(row.extra_gross) || 0,
          gross: Number(row.gross), federalIncomeTax: Number(row.federal_income_tax) || 0,
          prIncomeTax: Number(row.pr_income_tax) || 0, socialSecurity: Number(row.social_security) || 0,
          medicare: Number(row.medicare) || 0, sinot: Number(row.sinot) || 0,
          otherDeductions: Number(row.other_deductions) || 0, otherDeductionsDesc: row.other_deductions_desc || '',
          reimbursement: Number(row.reimbursement) || 0,
          regularHours: Number(row.regular_hours) || 0, vacationHours: Number(row.vacation_hours) || 0,
          sickHours: Number(row.sick_hours) || 0, overtimeHours: Number(row.overtime_hours) || 0,
          doubleOvertimeHours: Number(row.double_overtime_hours) || 0, holidayHours: Number(row.holiday_hours) || 0,
          tips: Number(row.tips) || 0,
        })));
        setProductsRaw((prod.data || []).map(row => ({ ...row, price: Number(row.price), active: row.active !== false })));
        setServicesRaw((svc.data || []).map(row => ({
          ...row, employeeName: row.employee_name, date: row.service_date, email: row.email || '',
          resourceType: row.resource_type || ((emp.data || []).some(e => (e.name || '').trim().toLowerCase() === (row.employee_name || '').trim().toLowerCase()) ? 'employee' : 'service_provider'),
          ivuPct: Number(row.ivu_pct) || 0,
          ivuAmountOverride: row.ivu_amount_override === null || row.ivu_amount_override === undefined ? '' : Number(row.ivu_amount_override),
          invoiceNumber: row.invoice_number || '',
          sourceInvoiceId: row.source_invoice_id || '',
          sourceClientId: row.source_client_id || '',
          sourceInvoiceTotal: Number(row.source_invoice_total) || 0,
          hours: Number(row.hours) || 0, payRate: Number(row.pay_rate) || 0,
          tipsRaw: Number(row.tips_raw) || 0, tipsRetentionPct: Number(row.tips_retention_pct) || 0,
          grossOverride: row.gross_override === null || row.gross_override === undefined ? '' : Number(row.gross_override),
          retentionAmount: Number(row.retention_amount) || 0, reimbursement: Number(row.reimbursement) || 0,
          status: row.status || 'DRAFT', postedJeId: row.posted_je_id || null,
        })));
        setLeaveEntriesRaw((leave.data || []).map(row => ({
          ...row,
          employeeId: row.employee_id,
          date: row.entry_date,
          leaveType: row.leave_type,
          action: row.action,
          hours: Number(row.hours) || 0,
          note: row.note || '',
        })));
        setLeaveRulesRaw((leaveRuleRows.data || []).map(row => ({
          ...row,
          employeeId: row.employee_id,
          effectiveFrom: row.effective_from,
          workedHoursBase: Number(row.worked_hours_base) || 0,
          vacationHoursEarned: Number(row.vacation_hours_earned) || 0,
          sickHoursEarned: Number(row.sick_hours_earned) || 0,
        })));
      }
      setLoaded(true);
    })();
  }, []);

  const setTransactions = useCallback((updater) => {
    setTransactionsRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const toDb = arr => arr.map(t => ({ id: t.id, date: t.date, description: t.description, amount: t.amount, gl: t.gl, status: t.status, source_gl: t.sourceGL || null, credit_customer: t.creditCustomer?.trim() || null }));
      diffSync('transactions', toDb(prev), toDb(next), clientId);
      return next;
    });
  }, []);
  const setInvoices = useCallback((updater) => {
    setInvoicesRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const forDb = next.map(inv => ({
        id: inv.id, number: inv.number, client: inv.client, date: inv.date, lines: inv.lines,
        retention: inv.retention, retention_pct: inv.retentionPct,
        retention_mode: inv.retentionMode || 'percent',
        retention_amount: Number(inv.retentionAmount) || 0,
        status: inv.status, paid: inv.paid || 0,
        ivu_pct: inv.ivuPct || 0, payment_method: inv.paymentMethod || '', notes: inv.notes || '',
        payments: Array.isArray(inv.payments) ? inv.payments : [],
        synced_client_id: inv.syncClientId || null,
        synced_service_id: inv.syncServiceId || null,
        synced_at: inv.syncedAt || null,
      }));
      const prevForDb = prev.map(inv => ({
        id: inv.id, number: inv.number, client: inv.client, date: inv.date, lines: inv.lines,
        retention: inv.retention, retention_pct: inv.retentionPct,
        retention_mode: inv.retentionMode || 'percent',
        retention_amount: Number(inv.retentionAmount) || 0,
        status: inv.status, paid: inv.paid || 0,
        ivu_pct: inv.ivuPct || 0, payment_method: inv.paymentMethod || '', notes: inv.notes || '',
        payments: Array.isArray(inv.payments) ? inv.payments : [],
        synced_client_id: inv.syncClientId || null,
        synced_service_id: inv.syncServiceId || null,
        synced_at: inv.syncedAt || null,
      }));
      diffSync('invoices', prevForDb, forDb, clientId, isStaff?undefined:reportClientWriteError);
      return next;
    });
  }, []);
  const setCustomers = useCallback((updater) => {
    setCustomersRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const toDb = arr => arr.map(c => ({
        id: c.id,
        name: c.name,
        email: c.email || '',
        linked_client_id: c.linkedClientId || null,
      }));
      diffSync('customers', toDb(prev), toDb(next), clientId, isStaff?undefined:reportClientWriteError);
      return next;
    });
  }, []);
  const setAccounts = useCallback((updater) => {
    let pendingWrites = [];
    setAccountsRaw(prev => {
      let next = typeof updater === 'function' ? updater(prev) : updater;
      next = next.slice().sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
      // ojo: "code" se repite entre clientes (cada cliente tiene su propio 6050, etc.), así que
      // cada operación debe ir siempre acompañada de client_id — nunca solo por code.
      const prevMap = new Map(prev.map(x => [x.code, x]));
      const nextMap = new Map(next.map(x => [x.code, x]));
      const toDelete = prev.filter(x => !nextMap.has(x.code)).map(x => x.code);
      const toInsert = next.filter(x => !prevMap.has(x.code)).map(x => ({ code: x.code, name: x.name, type: x.type, is_cogs: x.isCogs || false, client_id: clientId }));
      const toUpdate = next.filter(x => prevMap.has(x.code) && JSON.stringify(prevMap.get(x.code)) !== JSON.stringify(x));
      if (toDelete.length) pendingWrites.push(supabase.from('accounts').delete().eq('client_id', clientId).in('code', toDelete));
      if (toInsert.length) pendingWrites.push(supabase.from('accounts').insert(toInsert));
      toUpdate.forEach(row => {
        pendingWrites.push(supabase.from('accounts').update({ name: row.name, type: row.type, is_cogs: row.isCogs || false }).eq('client_id', clientId).eq('code', row.code));
      });
      return next;
    });
    // solo Twelve es el maestro: si algo cambió ahí, espera a que se guarde y sincroniza sola a todos los demás
    if (pendingWrites.length && businessName === 'Twelve Business Strategies') {
      Promise.all(pendingWrites).then(results => {
        const err = results.find(r => r.error);
        if (err) { console.error('accounts write', err.error); return; }
        supabase.rpc('sync_chart_of_accounts_from_tbs').then(({ error }) => error && console.error('auto-sync', error));
      });
    } else if (pendingWrites.length) {
      pendingWrites.forEach(p => p.then(({ error }) => error && console.error('accounts write', error)));
    }
  }, []);
  const setRules = useCallback((updater) => {
    setRulesRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      diffSync('rules', prev, next, clientId);
      return next;
    });
  }, []);
  const setJournalEntries = useCallback((updater) => {
    setJournalEntriesRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      diffSync('journal_entries', prev, next, clientId);
      return next;
    });
  }, []);
  const setReconciliations = useCallback((updater) => {
    setReconciliationsRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const forDb = next.map(r => ({ id: r.id, gl: r.gl, period_end: r.periodEnd, statement_balance: r.statementBalance, ledger_balance: r.ledgerBalance, difference: r.difference, status: r.status, verified_ids: r.verifiedIds || [] }));
      const prevForDb = prev.map(r => ({ id: r.id, gl: r.gl, period_end: r.periodEnd, statement_balance: r.statementBalance, ledger_balance: r.ledgerBalance, difference: r.difference, status: r.status, verified_ids: r.verifiedIds || [] }));
      diffSync('reconciliations', prevForDb, forDb, clientId);
      return next;
    });
  }, []);
  // Confirm in the UI once before a user-initiated change. Database triggers
  // are the durable protection, including edits from other screens/sessions.
  function confirmReconciliationImpact(impacted) {
    if (!impacted.length) return true;
    if (!window.confirm(reconciliationImpactConfirmation(impacted))) return false;
    const ids = impacted.map(r => r.id);
    setReconciliationsRaw(prev => pendingReviewReconciliations(prev, ids));
    return true;
  }
  const confirmTransactionImpact = (before, after) =>
    confirmReconciliationImpact(impactedTransactionReconciliations(before, after, reconciliations));
  const confirmJournalImpact = (before, after) =>
    confirmReconciliationImpact(impactedJournalReconciliations(before, after, reconciliations));
  const confirmAccountImpact = (before, after) =>
    confirmReconciliationImpact(impactedAccountReconciliations(before, after, reconciliations));
  const confirmBulkTransactionImpact = changes =>
    confirmReconciliationImpact(uniqueImpactedReconciliations(changes.map(([before, after]) =>
      impactedTransactionReconciliations(before, after, reconciliations))));

  const setDismissedSuggestions = useCallback((updater) => {
    setDismissedSuggestionsRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const toDb = arr => arr.map(key => ({ id: key, suggestion_key: key }));
      diffSync('dismissed_suggestions', toDb(prev), toDb(next), clientId);
      return next;
    });
  }, []);

  const setEmployees = useCallback((updater) => {
    setEmployeesRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const toDb = arr => arr.map(e => ({ id: e.id, name: e.name, pay_type: e.payType, rate: e.rate, active: e.active !== false, pr_tax_pct: e.prTaxPct || 0, email: e.email || '', sinot_pct: e.sinotPct || 0 }));
      diffSync('employees', toDb(prev), toDb(next), clientId);
      return next;
    });
  }, []);
  const setProducts = useCallback((updater) => {
    setProductsRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const toDb = arr => arr.map(p => ({ id: p.id, name: p.name, description: p.description || '', price: p.price, active: p.active !== false }));
      diffSync('products', toDb(prev), toDb(next), clientId, isStaff?undefined:reportClientWriteError);
      return next;
    });
  }, []);
  const setServices = useCallback((updater) => {
    setServicesRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const toDb = arr => arr.map(s => ({
        id: s.id, employee_name: s.employeeName, service_date: s.date, email: normalizeReceiptEmail(s.email),
        resource_type: s.resourceType || 'service_provider',
        ivu_pct: Number(s.ivuPct) || 0,
        ivu_amount_override: s.ivuAmountOverride === '' || s.ivuAmountOverride === null || s.ivuAmountOverride === undefined ? null : Number(s.ivuAmountOverride),
        invoice_number: s.invoiceNumber || '',
        source_invoice_id: s.sourceInvoiceId || null,
        source_client_id: s.sourceClientId || null,
        source_invoice_total: Number(s.sourceInvoiceTotal) || 0,
        hours: Number(s.hours) || 0, pay_rate: Number(s.payRate) || 0,
        tips_raw: Number(s.tipsRaw) || 0, tips_retention_pct: Number(s.tipsRetentionPct) || 0,
        gross_override: s.grossOverride === '' || s.grossOverride === null || s.grossOverride === undefined ? null : Number(s.grossOverride),
        retention_amount: Number(s.retentionAmount) || 0, reimbursement: Number(s.reimbursement) || 0,
        status: s.status || 'DRAFT', posted_je_id: s.postedJeId || null,
      }));
      diffSync('services', toDb(prev), toDb(next), clientId);
      return next;
    });
  }, []);
  const setPayrollRuns = useCallback((updater) => {
    setPayrollRunsRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const toDb = arr => arr.map(r => ({ id: r.id, period_start: r.periodStart, period_end: r.periodEnd, pay_date: r.payDate, status: r.status, posted_je_id: r.postedJeId || null }));
      diffSync('payroll_runs', toDb(prev), toDb(next), clientId);
      return next;
    });
  }, []);
  const setPayrollLines = useCallback((updater) => {
    setPayrollLinesRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const toDb = arr => arr.map(l => ({
        id: l.id, payroll_run_id: l.payrollRunId, employee_id: l.employeeId,
        hours: l.hours === '' ? null : Number(l.hours), extra_gross: Number(l.extraGross) || 0,
        gross: Number(l.gross), federal_income_tax: Number(l.federalIncomeTax) || 0,
        pr_income_tax: Number(l.prIncomeTax) || 0, social_security: Number(l.socialSecurity) || 0,
        medicare: Number(l.medicare) || 0, sinot: Number(l.sinot) || 0,
        other_deductions: Number(l.otherDeductions) || 0, other_deductions_desc: l.otherDeductionsDesc || '',
        reimbursement: Number(l.reimbursement) || 0,
        regular_hours: Number(l.regularHours) || 0, vacation_hours: Number(l.vacationHours) || 0,
        sick_hours: Number(l.sickHours) || 0, overtime_hours: Number(l.overtimeHours) || 0,
        double_overtime_hours: Number(l.doubleOvertimeHours) || 0, holiday_hours: Number(l.holidayHours) || 0,
        tips: Number(l.tips) || 0,
      }));
      diffSync('payroll_lines', toDb(prev), toDb(next), clientId);
      return next;
    });
  }, []);

  const setLeaveEntries = useCallback((updater) => {
    setLeaveEntriesRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const toDb = arr => arr.map(e => ({
        id: e.id,
        employee_id: e.employeeId,
        entry_date: e.date,
        leave_type: e.leaveType,
        action: e.action,
        hours: Number(e.hours) || 0,
        note: e.note || '',
      }));
      diffSync('leave_entries', toDb(prev), toDb(next), clientId);
      return next;
    });
  }, []);

  const setLeaveRules = useCallback((updater) => {
    setLeaveRulesRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const toDb = arr => arr.map(r => ({
        id: r.id,
        employee_id: r.employeeId,
        effective_from: r.effectiveFrom,
        worked_hours_base: Number(r.workedHoursBase) || 0,
        vacation_hours_earned: Number(r.vacationHoursEarned) || 0,
        sick_hours_earned: Number(r.sickHoursEarned) || 0,
      }));
      diffSync('leave_accrual_rules', toDb(prev), toDb(next), clientId);
      return next;
    });
  }, []);

  const glName = (code) => accounts.find(g => g.code === code)?.name || 'Uncategorized';

  const summary = useMemo(() => {
    const month = todayStr().slice(0, 7);
    const year = todayStr().slice(0, 4);

    function transactionNaturalAmount(t) {
      const acct = accounts.find(a => a.code === t.gl);
      if (!acct) return { revenue: 0, expense: 0 };
      if (acct.type === 'Revenue') return { revenue: Number(t.amount) || 0, expense: 0 };
      if (acct.type === OTHER_INCOME_TYPE) return { revenue:0,otherIncome:Number(t.amount)||0,expense:0 };
      if (acct.type === 'Expense') return { revenue: 0, expense: -(Number(t.amount) || 0) };
      return { revenue: 0, expense: 0 };
    }

    function journalNaturalAmount(je, line) {
      const acct = accounts.find(a => a.code === line.gl);
      if (!acct) return { revenue: 0, expense: 0 };
      const debit = Number(line.debit) || 0;
      const credit = Number(line.credit) || 0;
      if (acct.type === 'Revenue') return { revenue: credit - debit, expense: 0 };
      if (acct.type === OTHER_INCOME_TYPE) return { revenue:0,otherIncome:credit-debit,expense:0 };
      if (acct.type === 'Expense') return { revenue: 0, expense: debit - credit };
      return { revenue: 0, expense: 0 };
    }

    let txRevenueMTD = 0, txExpenseMTD = 0, txOtherIncomeMTD=0;
    let txRevenueYTD = 0, txExpenseYTD = 0, txOtherIncomeYTD=0;

    transactions.forEach(t => {
      const natural = transactionNaturalAmount(t);
      if (t.date?.slice(0, 7) === month) {
        txRevenueMTD += natural.revenue;
        txExpenseMTD += natural.expense;
        txOtherIncomeMTD += natural.otherIncome||0;
      }
      if (t.date?.slice(0, 4) === year) {
        txRevenueYTD += natural.revenue;
        txExpenseYTD += natural.expense;
        txOtherIncomeYTD += natural.otherIncome||0;
      }
    });

    let jeRevenueMTD = 0, jeExpenseMTD = 0, jeOtherIncomeMTD=0;
    let jeRevenueYTD = 0, jeExpenseYTD = 0, jeOtherIncomeYTD=0;

    journalEntries.forEach(je => {
      (je.lines || []).forEach(line => {
        if (!line.gl) return;
        const natural = journalNaturalAmount(je, line);
        if (je.date?.slice(0, 7) === month) {
          jeRevenueMTD += natural.revenue;
          jeExpenseMTD += natural.expense;
          jeOtherIncomeMTD += natural.otherIncome||0;
        }
        if (je.date?.slice(0, 4) === year) {
          jeRevenueYTD += natural.revenue;
          jeExpenseYTD += natural.expense;
          jeOtherIncomeYTD += natural.otherIncome||0;
        }
      });
    });

    // Invoice revenue includes Service/Product lines only.
    // Reimbursable Expense lines stay in A/R but are excluded from Income.
    const invoiceRevenueMTD = invoices
      .filter(i => i.date?.slice(0, 7) === month)
      .reduce((s, i) => s + invoiceRevenueSubtotal(i), 0);
    const invoiceRevenueYTD = invoices
      .filter(i => i.date?.slice(0, 4) === year)
      .reduce((s, i) => s + invoiceRevenueSubtotal(i), 0);

    const revenueMTD = txRevenueMTD + jeRevenueMTD + invoiceRevenueMTD;
    const otherIncomeMTD=txOtherIncomeMTD+jeOtherIncomeMTD;
    const expensesMTD = txExpenseMTD + jeExpenseMTD;
    const netIncomeMTD = revenueMTD + otherIncomeMTD - expensesMTD;

    const salesYTD = txRevenueYTD + jeRevenueYTD + invoiceRevenueYTD;
    const otherIncomeYTD=txOtherIncomeYTD+jeOtherIncomeYTD;
    const expensesYTD = txExpenseYTD + jeExpenseYTD;
    const netIncomeYTD = salesYTD + otherIncomeYTD - expensesYTD;

    const arOpen = invoices
      .filter(i => i.date <= todayStr())
      .reduce((s, i) => s + Math.max(0, invoiceTotal(i) - invoicePaidAsOfDate(i, todayStr())), 0);

    // Bank balance uses the transaction source account when available, not only a hard-coded GL.
    const cash = transactions.reduce((s, t) => {
      const source = accounts.find(a => a.code === t.sourceGL);
      if (source?.type === 'Asset' && /banc|bank|bppr|cash|efectivo|caja/i.test(source.name || '')) {
        return s + (Number(t.amount) || 0);
      }
      if (t.gl === '1010') return s + (Number(t.amount) || 0);
      return s;
    }, 0);

    const review = transactions.filter(t => t.status === 'REVIEW').length;

    return {
      revenueMTD,
      otherIncomeMTD,
      expensesMTD,
      netIncomeMTD,
      salesYTD,
      otherIncomeYTD,
      expensesYTD,
      netIncomeYTD,
      arOpen,
      cash,
      review,
    };
  }, [transactions, invoices, accounts, journalEntries]);
  function invoiceLineAmount(line) {
    return (Number(line.qty) || 0) * (Number(line.rate) || 0);
  }
  function invoiceSubtotal(inv) {
    return (inv.lines || []).reduce((s, l) => s + invoiceLineAmount(l), 0);
  }
  function invoiceRevenueSubtotal(inv) {
    return (inv.lines || [])
      .filter(l => (l.lineType || 'service') !== 'reimbursable')
      .reduce((s, l) => s + invoiceLineAmount(l), 0);
  }
  function invoiceReimbursableSubtotal(inv) {
    return (inv.lines || [])
      .filter(l => (l.lineType || 'service') === 'reimbursable')
      .reduce((s, l) => s + invoiceLineAmount(l), 0);
  }
  function invoiceRetentionBase(inv) {
    return (inv.lines || [])
      .filter(l => l.applyRetention !== false)
      .reduce((s, l) => s + invoiceLineAmount(l), 0);
  }
  function invoiceIvuBase(inv) {
    return (inv.lines || [])
      .filter(l => l.applyIvu !== false)
      .reduce((s, l) => s + invoiceLineAmount(l), 0);
  }
  function invoiceTotal(inv) {
    const sub = invoiceSubtotal(inv);
    const retentionBase = invoiceRetentionBase(inv);
    const ivuBase = invoiceIvuBase(inv);
    let ret = 0;
    if (inv.retention) {
      ret = (inv.retentionMode || 'percent') === 'amount'
        ? (Number(inv.retentionAmount) || 0)
        : retentionBase * (Number(inv.retentionPct) || 0) / 100;
    }
    const ivu = ivuBase * (Number(inv.ivuPct) || 0) / 100;
    return sub - ret + ivu;
  }

  return (
    <div style={{ display: 'flex', minHeight: '640px', fontFamily: 'system-ui, sans-serif', background: '#F4F6F8', color: '#1F2933' }}>
      <Sidebar tab={tab} setTab={navigateTab} reviewCount={summary.review} isStaff={isStaff} isSupervisor={isSupervisor} isCfo={isCfo} portalLimited={portalLimited} clientAccessLevel={clientAccessLevel} canGrantClientAccess={canGrantClientAccess} clients={clients}
        selectedClientId={selectedClientId} onSwitchClient={switchClientGuarded} onAddClient={onAddClient} onEditClient={onEditClient} onDeleteClient={onDeleteClient} addClientBusy={addClientBusy} onLogout={logoutGuarded} userEmail={userEmail} businessName={businessName} />
      <div style={{ flex: 1, padding: '24px 28px', overflow: 'auto' }}>
        {portalLimited && !portalOnly && (
          <div style={{ background: '#EAF3DE', color: '#27500A', padding: '9px 12px', borderRadius: 8, marginBottom: 14, fontSize: 13 }}>
            Client access: {CLIENT_ACCESS_OPTIONS.find(o=>o.value===clientAccessLevel)?.description}
          </div>
        )}
        {loadError && (
          <div style={{ background: '#FCEBEB', color: '#791F1F', padding: 12, borderRadius: 8, marginBottom: 16, fontSize: 14 }}>
            Could not connect to the database: {loadError}. Check your .env file (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).
          </div>
        )}
        {!loaded ? (
          <div style={{ fontSize: 14, color: '#6B7280' }}>Loading data...</div>
        ) : (
        <>
        {(isStaff||allowedTabs.includes('client-requests')) && tab === 'client-requests' && <TBSClientRequests clientId={selectedClientId} isStaff={isStaff} />}
        {canPortal && tab === 'client-portal' && <TBSClientPortal clientId={selectedClientId} businessName={businessName} isStaff={isStaff} />}
        {isStaff && tab === 'monthly-close' && <TBSControlCenter clientId={selectedClientId} view="close" financialReportsRequired={clients.find(c=>c.id===selectedClientId)?.financial_reports_required!==false} />}
        {isSupervisor && tab === 'monthly-close-overview' && <TBSMonthlyCloseOverview clients={clients}
          onOpenClient={(id,period)=>{
            window.sessionStorage.setItem('tbs_open_close_month_once',period);
            if(id===selectedClientId)setTab('monthly-close');
            else {
              window.sessionStorage.setItem('tbs_open_tab_once','monthly-close');
              onSwitchClient(id);
            }
          }}/>}
        {isSupervisor && tab === 'staff-access' && <TBSStaffInvite />}
        {isStaff && tab === 'operational-kpis' && <TBSOperationalKPIs clientId={selectedClientId} businessName={businessName} onPendingChange={setKpiGuard} />}
        {canLoyalty && tab === 'loyalty' && <TBSLoyalty clientId={selectedClientId} businessName={businessName} isStaff={isStaff} accounts={accounts} newId={uid} onPostJournalEntry={isStaff?je => setJournalEntries(prev => [...prev, je]):undefined} />}
        {isStaff && tab === 'tbs-review' && <TBSControlCenter clientId={selectedClientId} view="review" />}
        {isCfo && tab === 'check-templates' && <TBSCheckTemplatesAdmin clients={clients} selectedClientId={selectedClientId} onSwitchClient={onSwitchClient} />}
        {!portalLimited && tab === 'dashboard' && <Dashboard summary={summary} transactions={transactions} invoices={invoices} accounts={accounts} journalEntries={journalEntries} invoiceTotal={invoiceTotal} invoiceSubtotal={invoiceSubtotal} invoiceRevenueSubtotal={invoiceRevenueSubtotal} />}
        {!portalLimited && tab === 'transactions' && (
          <TransactionsView
            transactions={transactions} setTransactions={setTransactions} confirmTransactionImpact={confirmTransactionImpact} confirmBulkTransactionImpact={confirmBulkTransactionImpact} rules={rules} setRules={setRules} glName={glName} accounts={accounts}
            invoices={invoices} setInvoices={setInvoices} invoiceTotal={invoiceTotal} customers={customers}
            dismissedSuggestions={dismissedSuggestions} setDismissedSuggestions={setDismissedSuggestions}
            journalEntries={journalEntries} reconciliations={reconciliations} setReconciliations={setReconciliations}
            pendingReviewIds={reconcilingVerified} setReconcilingVerified={setReconcilingVerified}
          />
        )}
        {canInvoicing && tab === 'invoices' && (
          <InvoicesView
            invoiceSubtotal={invoiceSubtotal}
            invoiceRevenueSubtotal={invoiceRevenueSubtotal}
            invoiceReimbursableSubtotal={invoiceReimbursableSubtotal}
            invoiceRetentionBase={invoiceRetentionBase}
            invoiceIvuBase={invoiceIvuBase}
            invoices={invoices} setInvoices={setInvoices} customers={customers}
            transactions={transactions} setTransactions={setTransactions} confirmTransactionImpact={confirmTransactionImpact} accounts={accounts} reconciliations={reconciliations}
            invoiceTotal={invoiceTotal} onPrint={setPrintInvoice} businessName={businessName}
            products={products}
            sendingEmail={sendingEmail} logoDataUri={logoDataUri} replyToEmail={replyToEmail}
            invoiceLanguage={invoiceLanguage} businessPhone={businessPhone}
            invoicePrefix={invoicePrefix} invoiceNumberPadding={invoiceNumberPadding}
            onSaveInvoiceSettings={saveInvoiceSettings} savingInvoiceSettings={savingInvoiceSettings}
            clients={clients} isStaff={isStaff}
          />
        )}
        {canInvoicing && tab === 'products' && (
          <ProductsView products={products} setProducts={setProducts} invoices={invoices} />
        )}
        {isStaff && tab === 'retentions' && (
          <TBSRetentionsView clientId={clientId} businessName={businessName} services={services}
            employees={employees} payrollRuns={payrollRuns} payrollLines={payrollLines} />
        )}
        {canPayroll && tab === 'services' && (
          <ServicesView clientId={selectedClientId} services={services} setServices={setServices} employees={employees}
            businessName={businessName} logoDataUri={logoDataUri} sendingEmail={sendingEmail} replyToEmail={replyToEmail}
            accounts={accounts} journalEntries={journalEntries} setJournalEntries={setJournalEntries} canPostJournal={isStaff} />
        )}
        {canInvoicing && tab === 'customers' && (
          <CustomersView
            customers={customers} setCustomers={setCustomers}
            invoices={invoices} setInvoices={setInvoices} transactions={transactions} setTransactions={setTransactions}
            invoiceTotal={invoiceTotal} invoiceSubtotal={invoiceSubtotal}
            onPrintStatement={setStatementClient}
            clients={clients} isStaff={isStaff} businessName={businessName}
          />
        )}
        {!portalLimited && tab === 'reports' && <ReportsView isStaff={isStaff} canExecutive={isSupervisor} clientId={clientId} clientIndustry={normalizeIndustry(clients.find(c=>c.id===clientId)?.industry)} transactions={transactions} invoices={invoices} glName={glName} invoiceTotal={invoiceTotal} invoiceSubtotal={invoiceSubtotal} invoiceRevenueSubtotal={invoiceRevenueSubtotal} invoiceReimbursableSubtotal={invoiceReimbursableSubtotal} accounts={accounts} journalEntries={journalEntries} businessName={businessName} reconciliations={reconciliations} />}
        {!portalLimited && tab === 'accounts' && <ChartOfAccountsView accounts={accounts} setAccounts={setAccounts} confirmAccountImpact={confirmAccountImpact} isMaster={businessName === 'Twelve Business Strategies'} />}
        {!portalLimited && tab === 'rules' && <RulesView rules={rules} setRules={setRules} accounts={accounts} />}
        {!portalLimited && tab === 'journal' && <JournalEntriesView journalEntries={journalEntries} setJournalEntries={setJournalEntries} confirmJournalImpact={confirmJournalImpact} accounts={accounts} />}
        {!portalLimited && tab === 'reconciliation' && <ReconciliationView reconciliations={reconciliations} setReconciliations={setReconciliations} transactions={transactions} setTransactions={setTransactions} confirmTransactionImpact={confirmTransactionImpact} accounts={accounts} journalEntries={journalEntries}
          reviewingId={reconcilingReviewId} setReviewingId={setReconcilingReviewId} verified={reconcilingVerified} setVerified={setReconcilingVerified} businessName={businessName} />}
        {canPayroll && tab === 'payroll' && <PayrollView clientId={selectedClientId} employees={employees} setEmployees={setEmployees} payrollRuns={payrollRuns} setPayrollRuns={setPayrollRuns}
          payrollLines={payrollLines} setPayrollLines={setPayrollLines} leaveEntries={leaveEntries} setLeaveEntries={setLeaveEntries}
          leaveRules={leaveRules} setLeaveRules={setLeaveRules}
          businessName={businessName} accounts={accounts}
          journalEntries={journalEntries} setJournalEntries={setJournalEntries} logoDataUri={logoDataUri}
          sendingEmail={sendingEmail} replyToEmail={replyToEmail} canPostJournal={isStaff} />}
        </>
        )}
      </div>
      {canInvoicing && printInvoice && <InvoicePrintModal isStaff={isStaff} inv={printInvoice} total={invoiceTotal(printInvoice)} onClose={() => setPrintInvoice(null)} businessName={businessName} customers={customers} sendingEmail={sendingEmail} logoDataUri={logoDataUri} replyToEmail={replyToEmail} invoiceLanguage={invoiceLanguage} businessPhone={businessPhone} />}
      {canInvoicing && statementClient && (
        <CustomerStatementModal
          isStaff={isStaff}
          statement={statementClient}
          customers={customers}
          invoices={invoices}
          invoiceTotal={invoiceTotal}
          onClose={() => setStatementClient(null)}
          businessName={businessName}
          sendingEmail={sendingEmail}
          replyToEmail={replyToEmail}
        />
      )}
    </div>
  );
}

function Sidebar({ tab, setTab, reviewCount, isStaff, isSupervisor, isCfo=false, portalLimited, clientAccessLevel = CLIENT_ACCESS_PORTAL, canGrantClientAccess = false, clients, selectedClientId, onSwitchClient, onAddClient, onEditClient, onDeleteClient, addClientBusy, onLogout, userEmail, businessName }) {
  const [addingClient, setAddingClient] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [editingClient, setEditingClient] = useState(false);
  const [editClientName, setEditClientName] = useState('');
  const [editReportsRequired,setEditReportsRequired]=useState(true);
  const [newReportsRequired,setNewReportsRequired]=useState(true);
  const [newIndustry,setNewIndustry]=useState('general');
  const [editIndustry,setEditIndustry]=useState('general');
  const [editingClientId,setEditingClientId]=useState(null);
  const [showClientAccess, setShowClientAccess] = useState(false);
  const [accessEmail, setAccessEmail] = useState('');
  const [accessPassword, setAccessPassword] = useState('');
  const [accessBusy, setAccessBusy] = useState(false);
  const [accessMsg, setAccessMsg] = useState('');
  const [accessLevel, setAccessLevel] = useState(CLIENT_ACCESS_PORTAL);

  const [accessUsers,setAccessUsers]=useState([]);
  const [accessUserId,setAccessUserId]=useState('');
  const [accessListBusy,setAccessListBusy]=useState(false);
  async function accessRequest(body){
    const {data}=await supabase.auth.getSession();
    const token=data?.session?.access_token;
    if(!token)throw new Error('Sign in again as the TBS owner.');
    const res=await fetch('/api/create-client-user',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({clientId:selectedClientId,...body})});
    const payload=await res.json().catch(()=>({}));
    if(!res.ok)throw new Error(payload.error||`Client access request failed (HTTP ${res.status}).`);
    return payload;
  }
  async function loadAccessUsers(){
    if(!canGrantClientAccess)return;
    setAccessListBusy(true);
    try{const payload=await accessRequest({action:'list'});setAccessUsers(payload.users||[]);}
    catch(e){setAccessMsg(e.message||String(e));setAccessUsers([]);}
    finally{setAccessListBusy(false);}
  }
  useEffect(()=>{if(showClientAccess&&canGrantClientAccess)loadAccessUsers();},[showClientAccess,selectedClientId,canGrantClientAccess]);
  function selectAccessUser(value){
    setAccessUserId(value);setAccessPassword('');setAccessMsg('');
    const u=accessUsers.find(x=>x.id===value);
    setAccessEmail(u?.email||'');setAccessLevel(normalizeClientAccessLevel(u?.accessLevel));
  }
  async function createClientAccess(){
    if(!canGrantClientAccess)return;
    if(!accessEmail.trim()){setAccessMsg('Enter the client email.');return;}
    if(!accessUserId&&accessPassword.length<8){setAccessMsg('New users need a password of at least 8 characters.');return;}
    if(accessPassword&&accessPassword.length<8){setAccessMsg('Password must contain at least 8 characters.');return;}
    setAccessBusy(true);setAccessMsg('');
    try{
      const payload=await accessRequest({action:'save',email:accessEmail.trim(),password:accessPassword,accessLevel});
      setAccessUserId(payload.userId);setAccessPassword('');
      setAccessMsg(payload.mode==='updated'?'Client access updated successfully.':'Client access created successfully.');
      await loadAccessUsers();
    }catch(e){setAccessMsg(e.message||String(e));}
    finally{setAccessBusy(false);}
  }

  function beginEditClient() {
    const client = clients.find(c => c.id === selectedClientId);
    if (!client) return;
    setEditClientName(client.name || '');
    setEditReportsRequired(client.financial_reports_required!==false);
    setEditIndustry(normalizeIndustry(client.industry));
    setEditingClientId(client.id);
    setEditingClient(true);
    setAddingClient(false);
  }

  async function submitEditClient() {
    if (!editClientName.trim()) return;
    if(editingClientId!==selectedClientId){setEditingClient(false);return;}
    const ok = await onEditClient(editingClientId, editClientName,editReportsRequired,editIndustry);
    if (ok) {
      setEditingClient(false);
      setEditClientName('');
    }
  }

  async function confirmDeleteClient() {
    const client = clients.find(c => c.id === selectedClientId);
    if (!client) return;
    if (!window.confirm(`Delete "${client.name}"?\n\nThis action cannot be undone. If the client has related accounting data and Supabase does not allow cascading deletion, the deletion will be blocked.`)) return;
    const ok = await onDeleteClient(selectedClientId);
    if (ok) {
      setEditingClient(false);
      setEditClientName('');
    }
  }

  function submitNewClient() {
    if (!newClientName.trim()) return;
    onAddClient(newClientName,newReportsRequired,newIndustry);
    setNewIndustry('general');
    setNewReportsRequired(true);
    setNewClientName('');
    setAddingClient(false);
  }
  const allItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'transactions', label: 'Transactions', icon: Receipt, badge: reviewCount },
    { id: 'invoices', label: 'Invoices', icon: FileText },
    { id: 'products', label: 'Products & Services', icon: Package },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    ...(isStaff ? [{ id: 'operational-kpis', label: 'Operational KPIs', icon: BarChart3 }] : []),
    { id: 'loyalty', label: 'Loyalty (TBLP)', icon: Gift },
    { id: 'accounts', label: 'Chart of Accounts', icon: BookOpen },
    { id: 'rules', label: 'Rules', icon: ListChecks },
    { id: 'journal', label: 'Journal Entries', icon: FileText },
    { id: 'reconciliation', label: 'Reconciliation', icon: Landmark },
    { id: 'payroll', label: 'Payroll', icon: Wallet },
    { id: 'services', label: 'Services', icon: DollarSign },
    ...(isStaff ? [{ id: 'retentions', label: 'Retenciones / Retentions', icon: ListChecks }] : []),
    ...(isStaff ? [
      { id: 'monthly-close', label: 'Monthly Close', icon: ListChecks },
      ...(isSupervisor ? [{ id: 'monthly-close-overview', label: 'CFO Close Overview', icon: LayoutDashboard },
                         { id: 'staff-access', label: 'Staff Access', icon: Users }] : []),
      { id: 'tbs-review', label: 'TBS Review Queue', icon: AlertCircle },
      { id: 'check-templates', label: 'Check Templates', icon: Printer }
    ] : []),
    { id: 'client-requests', label: 'Client Requests', icon: FileText },
    { id: 'client-portal', label: isStaff ? 'Portal del cliente' : 'Mi negocio', icon: LayoutDashboard },
  ];
  const items = portalLimited ? clientAccessNavItems(allItems,clientAccessLevel) : staffAccessNavItems(allItems,{isCfo,isSupervisor});
  const navGroups=groupWorkspaceNav(items,{isStaff});
  return (
    <div style={{ width: 210, background: '#17365D', color: '#fff', padding: '20px 12px', flexShrink: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ fontWeight: 700, fontSize: 16, padding: '0 10px 12px' }}>{businessName || 'Accounting'}</div>
      {isStaff && (
        <>
          <select value={selectedClientId} onChange={e => onSwitchClient(e.target.value)}
            style={{ margin: '0 10px 8px', fontSize: 13, borderRadius: 6, border: 'none', padding: '6px 8px' }}>
            {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {!addingClient && !editingClient && (
            <div style={{ margin: '0 10px 16px', display: 'flex', gap: 6 }}>
              <button onClick={() => {setNewReportsRequired(true);setNewIndustry('general');setAddingClient(true);}} style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, background: 'transparent', color: '#fff', border: '1px dashed rgba(255,255,255,0.4)', borderRadius: 6, padding: '5px 6px', cursor: 'pointer', fontSize: 11 }}>
                <Plus size={12} /> New
              </button>
              <button onClick={beginEditClient} style={{ flex: 1, background: 'rgba(255,255,255,0.12)', color: '#fff', border: '1px solid rgba(255,255,255,0.25)', borderRadius: 6, padding: '5px 6px', cursor: 'pointer', fontSize: 11 }}>
                Edit
              </button>
              <button onClick={confirmDeleteClient} style={{ background: 'rgba(226,75,74,0.25)', color: '#fff', border: '1px solid rgba(255,255,255,0.25)', borderRadius: 6, padding: '5px 7px', cursor: 'pointer', fontSize: 11 }} title="Delete selected client">
                <Trash2 size={12} />
              </button>
            </div>
          )}
          {canGrantClientAccess && !addingClient && !editingClient && (
            <div style={{ margin: '-8px 10px 16px' }}>
              <button onClick={() => { setShowClientAccess(v => !v); setAccessMsg(''); }} style={{ width: '100%', background: 'rgba(255,255,255,0.12)', color: '#fff', border: '1px solid rgba(255,255,255,0.25)', borderRadius: 6, padding: '6px 8px', cursor: 'pointer', fontSize: 11 }}>
                Client Access
              </button>
            </div>
          )}
          {canGrantClientAccess && showClientAccess && !addingClient && !editingClient && (
            <div style={{ margin: '0 10px 16px', padding: 9, background: 'rgba(255,255,255,0.10)', borderRadius: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 11, fontWeight: 700 }}>Access for {clients.find(c => c.id === selectedClientId)?.name || 'selected client'}</div>
              <label style={{fontSize:11}}>Usuario del cliente<select aria-label="Existing client user" value={accessUserId} disabled={accessListBusy||accessBusy} onChange={e=>selectAccessUser(e.target.value)} style={{width:'100%',fontSize:12,borderRadius:5,border:'none',padding:'6px 7px',marginTop:4}}>
                <option value="">{accessListBusy?'Cargando…':'Nuevo usuario'}</option>
                {accessUsers.map(u=><option key={u.id} value={u.id}>{u.email}</option>)}
              </select></label>
              <input type="email" aria-label="Client email" placeholder="Client email" value={accessEmail} readOnly={!!accessUserId} onChange={e => setAccessEmail(e.target.value)} style={{ fontSize: 12, borderRadius: 5, border: 'none', padding: '6px 7px' }} />
              <input type="password" aria-label="Password" placeholder={accessUserId?'New password (optional)':'Temporary password (8+ chars)'} value={accessPassword} onChange={e => setAccessPassword(e.target.value)} style={{ fontSize: 12, borderRadius: 5, border: 'none', padding: '6px 7px' }} />
              <label style={{fontSize:11}}>Tipo de acceso<select aria-label="Client access type" value={accessLevel} onChange={e => setAccessLevel(e.target.value)} style={{width:'100%',fontSize:12,borderRadius:5,border:'none',padding:'6px 7px',marginTop:4}}>
                {CLIENT_ACCESS_OPTIONS.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
              </select></label>
              <button onClick={createClientAccess} disabled={accessBusy||accessListBusy} style={{ background: '#0F6E56', color: '#fff', border: 'none', borderRadius: 5, padding: '6px 8px', cursor: accessBusy ? 'default' : 'pointer', fontSize: 11 }}>
                {accessBusy ? 'Saving…' : accessUserId?'Save Access':'Create Access'}
              </button>
              {accessMsg && <div style={{ fontSize: 10.5, lineHeight: 1.3, color: accessMsg.toLowerCase().includes('success') ? '#DFF7E8' : '#FFE3E3' }}>{accessMsg}</div>}
              <div style={{ fontSize: 10, opacity: 0.78 }}>{CLIENT_ACCESS_OPTIONS.find(o=>o.value===accessLevel)?.description}</div>
            </div>
          )}

          {addingClient && (
            <div style={{ margin: '0 10px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <input autoFocus placeholder="Client name" value={newClientName} onChange={e => setNewClientName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') submitNewClient(); if (e.key === 'Escape') { setAddingClient(false); setNewClientName(''); } }}
                style={{ fontSize: 13, borderRadius: 6, border: 'none', padding: '6px 8px' }} />
              <label style={{fontSize:12,display:'flex',flexDirection:'column',gap:5}}>Industry / Industria
                <select value={newIndustry} onChange={e=>setNewIndustry(e.target.value)} style={{width:'100%',minWidth:0,boxSizing:'border-box',border:0,borderRadius:6,padding:'6px 8px',fontSize:12,color:'#17365D',background:'#fff'}}>
                  {INDUSTRY_OPTIONS.map(([key,label])=><option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <label style={{fontSize:12,display:'flex',alignItems:'center',gap:6}}><input type="checkbox" checked={newReportsRequired} onChange={e=>setNewReportsRequired(e.target.checked)}/> Financial reports required</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={submitNewClient} disabled={addClientBusy} style={{ flex: 1, background: '#0F6E56', color: '#fff', border: 'none', borderRadius: 6, padding: '5px 8px', cursor: 'pointer', fontSize: 12 }}>
                  {addClientBusy ? 'Creating…' : 'Create'}
                </button>
                <button onClick={() => { setAddingClient(false); setNewClientName(''); }} style={{ background: 'rgba(255,255,255,0.15)', color: '#fff', border: 'none', borderRadius: 6, padding: '5px 8px', cursor: 'pointer', fontSize: 12 }}>Cancel</button>
              </div>
            </div>
          )}

          {editingClient && (
            <div style={{ margin: '0 10px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 11, opacity: 0.8 }}>Client profile — {clients.find(c=>c.id===editingClientId)?.name}</div>
              <input autoFocus placeholder="Client name" value={editClientName} onChange={e => setEditClientName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') submitEditClient(); if (e.key === 'Escape') { setEditingClient(false); setEditClientName(''); } }}
                style={{ fontSize: 13, borderRadius: 6, border: 'none', padding: '6px 8px' }} />
              <label style={{fontSize:12,display:'flex',flexDirection:'column',gap:5}}>Industry / Industria
                <select value={editIndustry} onChange={e=>setEditIndustry(e.target.value)} style={{width:'100%',minWidth:0,boxSizing:'border-box',border:0,borderRadius:6,padding:'6px 8px',fontSize:12,color:'#17365D',background:'#fff'}}>
                  {INDUSTRY_OPTIONS.map(([key,label])=><option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <div style={{fontSize:10,opacity:0.85}}>Default industry for new executive financial reports.</div>
              <label style={{fontSize:12,display:'flex',alignItems:'center',gap:6}}><input type="checkbox" checked={editReportsRequired} onChange={e=>setEditReportsRequired(e.target.checked)}/> Financial reports required</label>
              <div style={{fontSize:10,opacity:0.85}}>Uncheck if the client does not receive financial reports. Report delivery is excluded from open monthly close progress.</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={submitEditClient} style={{ flex: 1, background: '#0F6E56', color: '#fff', border: 'none', borderRadius: 6, padding: '5px 8px', cursor: 'pointer', fontSize: 12 }}>
                  Save
                </button>
                <button onClick={() => { setEditingClient(false); setEditClientName(''); }} style={{ background: 'rgba(255,255,255,0.15)', color: '#fff', border: 'none', borderRadius: 6, padding: '5px 8px', cursor: 'pointer', fontSize: 12 }}>Cancel</button>
              </div>
            </div>
          )}
        </>
      )}
      <nav aria-label={isStaff?'TBS Engine modules':'Client modules'} style={{display:'flex',flexDirection:'column',gap:8}}>
      {navGroups.map(group=><div key={group.label}>
        <div style={{padding:'7px 10px 4px',fontSize:10,fontWeight:600,color:'#B8CDE4',textTransform:'uppercase',letterSpacing:'.05em'}}>{group.label}</div>
        {group.items.map(it => {
        const Icon = it.icon;
        const active = tab === it.id;
        return (
          <button type="button" key={it.id} onClick={() => setTab(it.id)} aria-current={active?'page':undefined}
            style={{
              width:'100%',border:'none',color:'#fff',textAlign:'left',
              display: 'flex', alignItems: 'center', gap: 9, padding: '9px 10px', borderRadius: 6,
              cursor: 'pointer', marginBottom: 2, background: active ? 'rgba(255,255,255,0.17)' : 'transparent',
              fontSize: 13, fontWeight: active ? 600 : 400,
            }}>
            <Icon size={17} />
            <span style={{ flex: 1 }}>{it.label}</span>
            {!!it.badge && (
              <span style={{ background: '#E24B4A', color: '#fff', fontSize: 12, borderRadius: 10, padding: '1px 7px' }}>
                {it.badge}
              </span>
            )}
          </button>
        );
      })}
      </div>)}
      </nav>
      <div style={{ flex: 1 }} />
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.15)', paddingTop: 10, fontSize: 13 }}>
        <div style={{ opacity: 0.8, marginBottom: 6, wordBreak: 'break-all' }}>{userEmail}</div>
        <div onClick={onLogout} style={{ cursor: 'pointer', opacity: 0.9 }}>Sign out</div>
      </div>
    </div>
  );
}

function Card({ children, style }) {
  return <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #E2E5E9', padding: 16, ...style }}>{children}</div>;
}

function Dashboard({ summary, transactions, invoices, accounts, journalEntries, invoiceTotal, invoiceSubtotal, invoiceRevenueSubtotal }) {
  const cards = [
    { label: 'Bank (net recorded)', value: money(summary.cash) },
    { label: 'Open A/R', value: money(summary.arOpen) },
    { label: 'Sales this month', value: money(summary.revenueMTD) },
    { label: 'Other Income this month', value: money(summary.otherIncomeMTD) },
    { label: 'Expenses this month', value: money(summary.expensesMTD) },
    { label: 'Net Income this month', value: money(summary.netIncomeMTD) },
    { label: 'Total Sales (YTD)', value: money(summary.salesYTD) },
    { label: 'Net Income (YTD)', value: money(summary.netIncomeYTD) },
    { label: 'Transactions in Review', value: summary.review },
  ];
  const byMonth = useMemo(() => {
    const map = {};
    const ensure = m => {
      if (!map[m]) map[m] = { revenue: 0, expense: 0, otherIncome:0 };
      return map[m];
    };

    transactions.forEach(t => {
      if (!t.date) return;
      const m = t.date.slice(0, 7);
      const bucket = ensure(m);
      const acct = accounts.find(a => a.code === t.gl);
      if (acct?.type === 'Revenue') bucket.revenue += Number(t.amount) || 0;
      if (acct?.type === OTHER_INCOME_TYPE) bucket.otherIncome += Number(t.amount)||0;
      if (acct?.type === 'Expense') bucket.expense += -(Number(t.amount) || 0);
    });

    (journalEntries || []).forEach(je => {
      if (!je.date) return;
      const m = je.date.slice(0, 7);
      const bucket = ensure(m);
      (je.lines || []).forEach(line => {
        if (!line.gl) return;
        const acct = accounts.find(a => a.code === line.gl);
        const debit = Number(line.debit) || 0;
        const credit = Number(line.credit) || 0;
        if (acct?.type === 'Revenue') bucket.revenue += credit - debit;
        if (acct?.type === OTHER_INCOME_TYPE) bucket.otherIncome += credit-debit;
        if (acct?.type === 'Expense') bucket.expense += debit - credit;
      });
    });

    invoices.forEach(inv => {
      if (!inv.date) return;
      const m = inv.date.slice(0, 7);
      ensure(m).revenue += invoiceRevenueSubtotal(inv);
    });

    return Object.entries(map).sort();
  }, [transactions, invoices, journalEntries, invoiceRevenueSubtotal, accounts]);

  function downloadCSV(format='xlsx') {
    exportReportRows([['Month','Sales','Operating and COGS Expenses','Other Income','Net Income'],...byMonth.map(([m,v])=>[m,v.revenue,v.expense,v.otherIncome,v.revenue+v.otherIncome-v.expense])],'monthly_trend',format,'Monthly trend');
  }

  return (
    <div>
      <h2 style={{ margin: '0 0 6px' }}>Dashboard</h2>
      <div style={{ fontSize: 12.5, color: '#6B7280', marginBottom: 16 }}>
        Sales exclude Other Income. Net Income includes non-operating income and Journal Entries, and excludes Reimbursable Expense invoice lines from revenue.
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 24 }}>
        {cards.map(c => (
          <Card key={c.label}>
            <div style={{ fontSize: 13, color: '#6B7280', marginBottom: 6 }}>{c.label}</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{c.value}</div>
          </Card>
        ))}
      </div>
      <Card style={{ marginBottom: 20 }}>
        <div style={{ fontWeight: 600, marginBottom: 10 }}>Recent activity</div>
        {transactions.slice(-5).reverse().map(t => (
          <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, padding: '6px 0', borderBottom: '1px solid #F0F1F3' }}>
            <span>{t.date} — {t.description}</span>
            <span>{money(t.amount)}</span>
          </div>
        ))}
        {transactions.length === 0 && <div style={{ fontSize: 14, color: '#6B7280' }}>No transactions yet. Go to the Transactions tab to add one.</div>}
      </Card>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h3 style={{ margin: 0 }}>Monthly trend</h3>
        <div style={{display:'flex',gap:8}}><button onClick={()=>downloadCSV('xlsx')} style={iconBtn}>Download Excel</button><button onClick={()=>downloadCSV('pdf')} style={iconBtn}>Download PDF</button></div>
      </div>

      {byMonth.length > 0 && (
        <Card style={{ marginBottom: 16 }}>
          <div style={{ height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byMonth.map(([m, v]) => ({ mes:m, Sales:Number(v.revenue.toFixed(2)),
                Expenses:Number(v.expense.toFixed(2)), 'Other Income':Number(v.otherIncome.toFixed(2)) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F0F1F3" />
                <XAxis dataKey="mes" fontSize={12} />
                <YAxis fontSize={12} tickFormatter={formatDecimal} />
                <Tooltip formatter={(v) => money(v)} />
                <Legend />
                <Bar dataKey="Sales" fill="#0F6E56" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Expenses" fill="#D85A30" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Other Income" fill="#3C78AC" radius={[4,4,0,0]}/>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <Card>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
          <thead><tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
            <th style={{ padding: '6px 4px' }}>Month</th><th style={{ padding: '6px 4px' }}>Sales</th><th style={{ padding: '6px 4px' }}>Expenses</th><th style={{ padding: '6px 4px' }}>Other Income</th><th style={{ padding: '6px 4px' }}>Net Income</th>
          </tr></thead>
          <tbody>
            {byMonth.map(([m, v]) => (
              <tr key={m} style={{ borderBottom: '1px solid #F0F1F3' }}>
                <td style={{ padding: '6px 4px' }}>{m}</td>
                <td style={{ padding: '6px 4px' }}>{money(v.revenue)}</td>
                <td style={{ padding: '6px 4px' }}>{money(v.expense)}</td>
                <td style={{ padding: '6px 4px' }}>{money(v.otherIncome)}</td>
                <td style={{ padding: '6px 4px', fontWeight: 600 }}>{money(v.revenue+v.otherIncome-v.expense)}</td>
              </tr>
            ))}
          </tbody>
        </table>
</div>
        {byMonth.length === 0 && <div style={{ fontSize: 14, color: '#6B7280', padding: 8 }}>Add transactions and invoices to see the trend.</div>}
      </Card>
    </div>
  );
}

function transactionFilterAccountOptions(accounts) {
  return ACCOUNT_TYPE_ORDER.flatMap(type => accounts.filter(a => a.type === type)
    .map(a => ({value:a.code,label:`${a.code} — ${a.name}`,group:ACCOUNT_TYPE_LABELS[type]})));
}

function TransactionMultiFilter({label,values,onChange,options}) {
  const [open,setOpen]=useState(false);
  const [query,setQuery]=useState('');
  const ref=useRef(null);
  const selected=new Set(values);
  const visible=options.filter(o => (o.label+' '+(o.group||'')).toLowerCase().includes(query.trim().toLowerCase()));
  useEffect(()=>{
    if(!open)return;
    function outside(e){if(ref.current&&!ref.current.contains(e.target)){setOpen(false);setQuery('');}}
    function keydown(e){if(e.key==='Escape'){setOpen(false);setQuery('');ref.current?.querySelector('button')?.focus();}}
    document.addEventListener('mousedown',outside);
    document.addEventListener('keydown',keydown);
    return ()=>{document.removeEventListener('mousedown',outside);document.removeEventListener('keydown',keydown);};
  },[open]);
  function toggle(value){onChange(selected.has(value)?values.filter(v=>v!==value):[...values,value]);}
  const caption=values.length===0?'All':values.length===1?(options.find(o=>o.value===values[0])?.label||values[0]):values.length+' selected';
  return <div ref={ref} style={{position:'relative',minWidth:130,maxWidth:210}}>
    <label style={{fontSize:13,color:'#6B7280',display:'block'}}>{label}</label>
    <button type="button" aria-label={label+' filter: '+caption} aria-expanded={open}
      onClick={()=>{setOpen(!open);setQuery('');}}
      style={{width:'100%',minHeight:34,border:'1px solid #CBD5E1',borderRadius:6,background:'#fff',padding:'6px 9px',textAlign:'left',cursor:'pointer',display:'flex',alignItems:'center',gap:8}}>
      <span title={caption} style={{flex:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{caption}</span><span aria-hidden="true">▾</span>
    </button>
    {open&&<div role="group" aria-label={label+' options'} style={{position:'absolute',top:'100%',left:0,zIndex:100,minWidth:210,width:'max-content',maxWidth:'min(320px, 80vw)',background:'#fff',border:'1px solid #CBD5E1',borderRadius:8,boxShadow:'0 6px 20px #0002',padding:8,marginTop:4}}>
      {options.length>5&&<input aria-label={'Search '+label} placeholder={'Search '+label+'...'} value={query} onChange={e=>setQuery(e.target.value)} style={{width:'100%',boxSizing:'border-box',marginBottom:6}} />}
      <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:6}}>
        <button type="button" onClick={()=>onChange([])} style={{fontSize:12}}>Clear / All</button>
        <button type="button" disabled={!visible.length} onClick={()=>onChange([...new Set([...values,...visible.map(o=>o.value)])])} style={{fontSize:12}}>Select shown</button>
      </div>
      <div style={{maxHeight:240,overflowY:'auto'}}>
        {visible.map(o=><label key={o.value} style={{display:'flex',alignItems:'center',gap:7,padding:'5px 2px',cursor:'pointer',fontSize:13}}>
          <input type="checkbox" checked={selected.has(o.value)} onChange={()=>toggle(o.value)} />
          <span>{o.label}</span>
        </label>)}
        {!visible.length&&<span style={{fontSize:12,color:'#6B7280'}}>No matching options</span>}
      </div>
      <button type="button" onClick={()=>{setOpen(false);setQuery('');}} style={{marginTop:6,width:'100%',fontSize:12}}>Done</button>
    </div>}
  </div>;
}

function TransactionsView({ transactions, setTransactions, confirmTransactionImpact, confirmBulkTransactionImpact, rules, setRules, glName, accounts, invoices, setInvoices, invoiceTotal, customers=[], dismissedSuggestions, setDismissedSuggestions, journalEntries, reconciliations, setReconciliations, pendingReviewIds, setReconcilingVerified }) {
  const cardSourceSigns = useMemo(() => inferCreditCardSourceSigns(accounts,transactions,journalEntries,reconciliations),[accounts,transactions,journalEntries,reconciliations]);
  const [form, setForm] = useState({ date: todayStr(), description: '', amount: '', sourceGL: '' });
  const [error, setError] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [importError, setImportError] = useState('');
  const [splittingId, setSplittingId] = useState(null);
  const [splitLines, setSplitLines] = useState([]);
  const [splitError, setSplitError] = useState('');
  const [linkingId, setLinkingId] = useState(null);
  const [allocationCustomer, setAllocationCustomer] = useState('');
  const [allocationDate, setAllocationDate] = useState(todayStr());
  const [invoiceAllocations, setInvoiceAllocations] = useState({});
  const [allocationError, setAllocationError] = useState('');
  const [editingLinkedPaymentTxId, setEditingLinkedPaymentTxId] = useState(null);
  const [linkedPaymentDraft, setLinkedPaymentDraft] = useState({ date: '', amount: '', method: '', sourceGL: '' });
  const [linkedPaymentError, setLinkedPaymentError] = useState('');
  const [importSource, setImportSource] = useState('bank');
  const [importCardGL, setImportCardGL] = useState('');
  const [filters, setFilters] = useState({ dateFrom: '', dateTo: '', gl: [], sourceGL: [], status: [], amount: '', reconciled: '', sign: '' });
  const [search, setSearch] = useState('');
  const [showJournalEntries, setShowJournalEntries] = useState(false);
  const [matchMode, setMatchMode] = useState('all');
  const [selected, setSelected] = useState([]);
  const [selectedSuggestions, setSelectedSuggestions] = useState([]);
  const [bulkGL, setBulkGL] = useState(null);
  const [bulkSourceGL, setBulkSourceGL] = useState('');

  const reconciledIds = useMemo(() => {
    const set = new Set();
    (reconciliations || []).filter(r => r.status === 'PASS').forEach(r => (r.verifiedIds || []).forEach(id => set.add(id)));
    return set;
  }, [reconciliations]);

  const pendingReconciliationIds = useMemo(() => {
    const set = new Set();
    (reconciliations || []).filter(r => r.status !== 'PASS').forEach(r =>
      (r.verifiedIds || []).forEach(id => set.add(id)));
    return set;
  }, [reconciliations]);

  const filteredTransactions = useMemo(() => {
    // Dates always constrain rows; all other criteria are combined by default.
    return transactions.filter(t => transactionMatchesFilters(t, filters, search, {
      matchMode, reconciledIds, pendingReconciliationIds, pendingReviewIds,
    }));
  }, [transactions, filters, search, matchMode, reconciledIds, pendingReconciliationIds, pendingReviewIds]);
  const filtersActive = filters.dateFrom || filters.dateTo || filters.gl.length || filters.sourceGL.length || filters.status.length || filters.amount.trim() || filters.reconciled || filters.sign || search.trim();

  const quickPeriods = useMemo(() => {
    const months = new Set();
    const years = new Set();
    transactions.forEach(t => {
      months.add(t.date.slice(0, 7));
      years.add(t.date.slice(0, 4));
    });
    const monthOpts = Array.from(months).sort().reverse().map(m => {
      const [y, mo] = m.split('-');
      const label = new Date(Number(y), Number(mo) - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
      const from = `${m}-01`;
      const to = formatLocalDate2(new Date(Number(y), Number(mo), 0));
      return { value: `m:${m}`, label, from, to };
    });
    const yearOpts = Array.from(years).sort().reverse().map(y => ({ value: `y:${y}`, label: y, from: `${y}-01-01`, to: `${y}-12-31` }));
    return { monthOpts, yearOpts };
  }, [transactions]);
  // Keep the Period dropdown in sync with manual dates and Clear filters,
  // so selecting the same month again always triggers a new filter.
  const quickPeriodValue=[...quickPeriods.yearOpts,...quickPeriods.monthOpts]
    .find(option=>option.from===filters.dateFrom&&option.to===filters.dateTo)?.value||'';
  function formatLocalDate2(d) {
    const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  function applyQuickPeriod(value) {
    if (!value) return;
    const opt = [...quickPeriods.yearOpts, ...quickPeriods.monthOpts].find(o => o.value === value);
    if (opt) setFilters(f => ({ ...f, dateFrom: opt.from, dateTo: opt.to }));
  }

  function jeNaturalAmount(gl, line) {
    const acct = accounts.find(a => a.code === gl);
    const debit = Number(line.debit) || 0, credit = Number(line.credit) || 0;
    const isDebitSide = acct && (acct.type === 'Asset' || acct.type === 'Expense');
    return isDebitSide ? (debit - credit) : (credit - debit);
  }
  // Transactions are the default dataset. Journal Entry lines are displayed
  // only when the user explicitly chooses to include them; unlike transactions,
  // they have no bank source, reconciliation mark, or transaction status.
  const journalEntryRows = useMemo(() => {
    if (!showJournalEntries) return [];
    const rows = [];
    (journalEntries || []).forEach(je => {
      (je.lines || []).forEach((l, idx) => {
        if (!l.gl) return;
        rows.push({
          id: `je-${je.id}-${idx}`, date: je.date,
          description: `Journal Entry — ${je.memo || l.desc || 'no memo'}`,
          amount: jeNaturalAmount(l.gl, l), gl: l.gl, sourceGL: null, isJE: true,
        });
      });
    });
    return rows.filter(r => journalEntryMatchesTransactionFilters(r, filters, search, matchMode));
  }, [showJournalEntries, journalEntries, filters, search, matchMode, accounts]);

  const combinedRows = useMemo(() => {
    return visibleTransactionRows(filteredTransactions, journalEntryRows, showJournalEntries)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [filteredTransactions, journalEntryRows, showJournalEntries]);
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(50);
  const {pageSize: PAGE_SIZE,totalPages,firstVisible,lastVisible} =
    transactionPageModel(combinedRows.length,page,rowsPerPage);
  const pagedRows = useMemo(() => {
    const reversed = combinedRows.slice().reverse();
    const start = (page - 1) * PAGE_SIZE;
    return reversed.slice(start, start + PAGE_SIZE);
  }, [combinedRows, page, PAGE_SIZE]);
  function changeRowsPerPage(e) {
    const requested = e.target.value;
    setRowsPerPage(requested === 'all' ? 'all' : Number(requested));
    setPage(1);
    setSelected([]); // Avoid hidden/off-page bulk selections after resizing.
  }
  const pageTransactionIds=transactionPageSelectionIds(pagedRows);
  // Changes to a filter must not leave hidden rows selected for bulk edits.
  useEffect(() => { setPage(1); setSelected([]); }, [filters, search, matchMode, showJournalEntries]);
  useEffect(() => { setPage(current=>Math.min(current,totalPages)); }, [totalPages]);
  function normalizeDesc(d) {
    return d.toUpperCase().replace(/\d+/g, '').replace(/\s+/g, ' ').trim();
  }
  const ruleSuggestions = useMemo(() => {
    const arAccount = accounts.find(a => a.name.toLowerCase().includes('accounts receivable'));
    const groups = {};
    transactions.forEach(t => {
      if (!t.gl) return;
      if (arAccount && t.gl === arAccount.code) return; // invoice payments are linked individually, they aren't grouped into a rule
      const key = normalizeDesc(t.description);
      if (key.length < 4) return;
      groups[key] = groups[key] || {};
      groups[key][t.gl] = (groups[key][t.gl] || 0) + 1;
    });
    const suggestions = [];
    Object.entries(groups).forEach(([key, byGl]) => {
      Object.entries(byGl).forEach(([gl, count]) => {
        if (count < 4) return;
        const alreadyRule = rules.some(r => key.includes(r.keyword.toUpperCase()) || r.keyword.toUpperCase().includes(key));
        if (alreadyRule) return;
        if (dismissedSuggestions.includes(key + '|' + gl)) return;
        suggestions.push({ key, gl, count });
      });
    });
    return suggestions.sort((a, b) => b.count - a.count);
  }, [transactions, rules, dismissedSuggestions, accounts]);

  function toggleSelect(id) {
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }
  function toggleSelectAll() {
    const allSelected = pageTransactionIds.length > 0 &&
      pageTransactionIds.every(id=>selected.includes(id));
    setSelected(allSelected ? selected.filter(id=>!pageTransactionIds.includes(id)) :
      Array.from(new Set([...selected,...pageTransactionIds])));
  }
  function applyBulkCategory() {
    if (bulkGL === null || selected.length === 0) return;
    if(selected.some(id=>transactions.some(t=>t.id===id&&t.creditCustomer))){
      alert('Customer-owned deposits cannot be recategorized in bulk. Their unused portion is a customer liability.');return;
    }
    const status = bulkGL === '' ? 'REVIEW' : 'AUTO';
    setTransactions(prev => prev.map(t => selected.includes(t.id) ? { ...t, gl: bulkGL, status } : t));
    setSelected([]);
    setBulkGL(null);
  }
  function deleteSelected() {
    if(selected.some(id=>transactions.some(t=>t.id===id&&(t.creditCustomer||transactionAlreadyLinked(t.id))))){
      alert('Unlink the invoice payments and resolve any customer credit before deleting its original bank deposit.');return;
    }
    const reconciledSelected = selected.filter(id => reconciledIds.has(id));
    if (reconciledSelected.length > 0) {
      alert(`${reconciledSelected.length} of the selected transactions are part of an approved reconciliation and can't be deleted. Go to Reconciliation, reopen that period, and reset its approval first — then try again.`);
      return;
    }
    if (!window.confirm(`Delete ${selected.length} transaction${selected.length === 1 ? '' : 's'}? This cannot be undone.`)) return;
    setTransactions(prev => prev.filter(t => !selected.includes(t.id)));
    setSelected([]);
  }

  function createRuleFromSuggestion(s) {
    setRules(prev => [...prev, { id: uid(), keyword: s.key, gl: s.gl, mode: 'AUTO' }]);
    setDismissedSuggestions(prev => [...prev, s.key + '|' + s.gl]);
  }
  function dismissSuggestion(s) {
    setDismissedSuggestions(prev => [...prev, s.key + '|' + s.gl]);
  }
  function createSelectedSuggestions() {
    const toCreate = ruleSuggestions.filter(s => selectedSuggestions.includes(s.key + '|' + s.gl));
    setRules(prev => [...prev, ...toCreate.map(s => ({ id: uid(), keyword: s.key, gl: s.gl, mode: 'AUTO' }))]);
    setDismissedSuggestions(prev => [...prev, ...toCreate.map(s => s.key + '|' + s.gl)]);
    setSelectedSuggestions([]);
  }
  function dismissSelectedSuggestions() {
    setDismissedSuggestions(prev => [...prev, ...selectedSuggestions]);
    setSelectedSuggestions([]);
  }
  function toggleSuggestion(id) {
    setSelectedSuggestions(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }
  function toggleSuggestionAll() {
    const ids = ruleSuggestions.map(s => s.key + '|' + s.gl);
    const allSelected = ids.length > 0 && ids.every(id => selectedSuggestions.includes(id));
    setSelectedSuggestions(allSelected ? [] : ids);
  }

  function importCSV() {
    const rows = parseBankCSV(csvText, accounts, rules, importSource, importCardGL, cardSourceSigns);
    if (rows.length === 0) {
      setImportError('No valid rows were recognized. Expected format: date,description,amount — or date,description,category,amount (Wave export).');
      return;
    }
    setImportError('');
    const newTx = rows.map(r => {
      if (r.gl !== undefined) {
        // category row (Wave) already comes with gl/mode resolved
        return { id: uid(), date: r.date, description: r.description, amount: r.amount, gl: r.gl, status: r.mode, sourceGL: importCardGL || null };
      }
      const { gl, mode } = suggestGL(r.description, rules);
      return { id: uid(), date: r.date, description: r.description, amount: r.amount, gl, status: mode, sourceGL: importCardGL || null };
    });
    if (!confirmBulkTransactionImpact(newTx.map(row => [null, row]))) return;
    setTransactions(prev => [...prev, ...newTx]);
    setCsvText('');
    setShowImport(false);
  }

  function addTransaction() {
    if (!form.description.trim() || !form.amount || isNaN(Number(form.amount))) {
      setError('Enter a description and a valid amount.');
      return;
    }
    setError('');
    const { gl, mode } = suggestGL(form.description, rules);
    const t = { id: uid(), date: form.date, description: form.description.trim(), amount: Number(form.amount), gl, status: mode, sourceGL: form.sourceGL || null };
    if (!confirmTransactionImpact(null, t)) return;
    setTransactions(prev => [...prev, t]);
    setForm({ date: todayStr(), description: '', amount: '', sourceGL: '' });
  }

  function updateGL(id, gl) {
    if(transactions.some(t=>t.id===id&&t.creditCustomer)){
      alert('This deposit belongs to a customer credit. Keep its A/R category and use Allocate Payment to manage the credit.');return;
    }
    setTransactions(prev => prev.map(t => t.id === id ? { ...t, gl, status: 'AUTO' } : t));
  }
  function updateSourceGL(id, sourceGL) {
    const original = transactions.find(t => t.id === id);
    if (!confirmTransactionImpact(original, original && { ...original, sourceGL })) return;
    setTransactions(prev => prev.map(t => t.id === id ? { ...t, sourceGL } : t));
  }
  function updateDate(id, date) {
    const original = transactions.find(t => t.id === id);
    if(original?.creditCustomer && getTransactionAllocations(id).some(x=>
      (x.payment.date||'')<date)){
      alert('The deposit cannot be dated after an existing invoice credit application.');return;
    }
    if (!confirmTransactionImpact(original, original && { ...original, date })) return;
    setTransactions(prev => prev.map(t => t.id === id ? { ...t, date } : t));
    const linked = findLinkedPayment(id);
    if (linked && date && !original?.creditCustomer) {
      setInvoices(prev => prev.map(inv => {
        if (inv.id !== linked.inv.id) return inv;
        const payments = (inv.payments || []).map(p => p.id === linked.payment.id ? { ...p, date } : p);
        return recalcInvoiceAfterPayments(inv, payments);
      }));
    }
  }
  function updateDescription(id, description) {
    setTransactions(prev => prev.map(t => t.id === id ? { ...t, description } : t));
  }
  function updateAmount(id, amount) {
    if(amount===''||!Number.isFinite(Number(amount)))return;
    const numeric=Number(amount);
    const original=transactions.find(t=>t.id===id);
    const links=getTransactionAllocations(id);
    const allocated=links.reduce((sum,x)=>sum+(Number(x.payment.amount)||0),0);
    if(links.length && (numeric<=0||numeric<allocated-0.005)){
      alert('This bank deposit must cover the existing invoice applications of '+money(allocated)+'. Adjust the invoice allocations first.');return;
    }
    if(!confirmTransactionImpact(original,original&&{...original,amount:numeric}))return;
    // The invoice payment amounts belong to invoices, not the bank deposit.
    // If the corrected bank deposit exceeds allocations, the surplus stays
    // owned by the same customer instead of overstating an invoice payment.
    const owners=Array.from(new Set(links.map(x=>x.inv.client).filter(Boolean)));
    setTransactions(prev=>prev.map(t=>t.id===id?
      {...t,amount:numeric,
        creditCustomer:t.creditCustomer||(links.length&&owners.length===1?owners[0]:'')}:t));
  }
  function applyBulkAccount() {
    if (!bulkSourceGL || selected.length === 0) return;
    if(selected.some(id=>transactions.some(t=>t.id===id&&t.creditCustomer))){
      alert('Do not reassign the bank account of a customer-owned deposit in a bulk action.');return;
    }
    if (!confirmBulkTransactionImpact(transactions.filter(t => selected.includes(t.id))
      .map(t => [t, { ...t, sourceGL: bulkSourceGL }]))) return;
    setTransactions(prev => prev.map(t => selected.includes(t.id) ? { ...t, sourceGL: bulkSourceGL } : t));
    setSelected([]);
    setBulkSourceGL('');
  }
  function confirmRow(id) {
    setTransactions(prev => prev.map(t => t.id === id ? { ...t, status: t.gl ? 'AUTO' : 'REVIEW' } : t));
  }
  function exportFilteredCSV(format='xlsx') {
    const glSuffix = filters.gl.length === 1 && !filters.gl[0].startsWith('__uncat') ? `_${filters.gl[0]}` : '';
    exportReportRows([['Date','Description','Amount','Category','Account','Status'],...filteredTransactions.map(t=>[t.date,t.description,Number(t.amount),glName(t.gl)||'Uncategorized',glName(t.sourceGL)||'',t.status])],`transactions${glSuffix}_${todayStr()}`,format,'Transactions');
  }
  function removeRow(id) {
    if(transactions.some(t=>t.id===id&&t.creditCustomer)){
      alert('Resolve the customer credit and its invoice applications before deleting this bank deposit.');return;
    }
    if (reconciledIds.has(id)) {
      alert("This transaction is part of an approved reconciliation and can't be deleted. Go to Reconciliation, reopen that period, and reset its approval first — then try again.");
      return;
    }

    const linked = findLinkedPayment(id);
    if (linked) {
      if (!window.confirm(`Delete this transaction AND remove its payment from invoice ${linked.inv.number}?\n\nThe invoice balance and status will be recalculated automatically.`)) return;
      removeLinkedPayment(id, { keepTransaction: false });
      setTransactions(prev => prev.filter(t => t.id !== id));
      return;
    }

    if (!window.confirm('Delete this transaction? This cannot be undone.')) return;
    setTransactions(prev => prev.filter(t => t.id !== id));
  }

  function openSplit(t) {
    if(t.creditCustomer){
      alert('Customer-owned deposits cannot be split. Apply the credit to invoices or resolve it before changing the deposit.');return;
    }
    if (transactionAlreadyLinked(t.id)) {
      alert('Remove the invoice payment link before splitting this transaction.');
      return;
    }
    if (reconciledIds.has(t.id) || (pendingReviewIds || []).includes(t.id)) {
      if (!window.confirm("This transaction is already marked in a reconciliation (approved or in review). Splitting it will carry that verified mark over to the new split lines automatically, so the reconciled total stays correct. Continue?")) return;
    }
    setSplittingId(t.id);
    setSplitLines([{ gl: t.gl || '', amount: t.amount }, { gl: '', amount: 0 }]);
    setSplitError('');
  }
  function updateSplitLine(i, field, val) {
    setSplitLines(prev => prev.map((l, idx) => idx === i ? { ...l, [field]: val } : l));
  }
  function addSplitLine() { setSplitLines(prev => [...prev, { gl: '', amount: 0 }]); }
  function removeSplitLine(i) { setSplitLines(prev => prev.filter((_, idx) => idx !== i)); }
  function confirmSplit() {
    const original = transactions.find(t => t.id === splittingId);
    if (!original) return;
    const sum = splitLines.reduce((s, l) => s + (Number(l.amount) || 0), 0);
    if (Math.abs(sum - original.amount) > 0.01) {
      setSplitError(`The sum of the lines (${money(sum)}) must equal the original amount (${money(original.amount)}).`);
      return;
    }
    if (splitLines.some(l => !l.gl)) { setSplitError('Each line needs an account.'); return; }
    setSplitError('');
    const newRows = splitLines.map(l => ({
      id: uid(), date: original.date, description: original.description + ' (split)',
      amount: Number(l.amount), gl: l.gl, sourceGL: original.sourceGL, status: 'AUTO',
    }));
    const newIds = newRows.map(r => r.id);
    setTransactions(prev => [...prev.filter(t => t.id !== splittingId), ...newRows]);
    // Si la transacción original ya estaba marcada en alguna reconciliación (aprobada o en revisión),
    // las filas nuevas heredan esa marca en su lugar, para que el total siga cuadrando sin rehacer nada.
    if (reconciledIds.has(splittingId) || (pendingReviewIds || []).includes(splittingId)) {
      setReconciliations(prev => prev.map(r => {
        if (!r.verifiedIds || !r.verifiedIds.includes(splittingId)) return r;
        return { ...r, verifiedIds: [...r.verifiedIds.filter(id => id !== splittingId), ...newIds] };
      }));
      if ((pendingReviewIds || []).includes(splittingId) && setReconcilingVerified) {
        setReconcilingVerified(prev => [...prev.filter(id => id !== splittingId), ...newIds]);
      }
    }
    setSplittingId(null);
  }

  function getTransactionAllocations(transactionId) {
    const links = [];
    invoices.forEach(inv => {
      (inv.payments || []).forEach(payment => {
        if (payment.transactionId === transactionId) links.push({ inv, payment });
      });
    });
    return links;
  }

  function findLinkedPayment(transactionId) {
    return getTransactionAllocations(transactionId)[0] || null;
  }

  function transactionLinkedAmount(transactionId) {
    return getTransactionAllocations(transactionId)
      .reduce((s, x) => s + (Number(x.payment.amount) || 0), 0);
  }

  function transactionRemainingToAllocate(t) {
    return Math.max(0, Number((Number(t.amount || 0) - transactionLinkedAmount(t.id)).toFixed(2)));
  }

  function recalcInvoiceAfterPayments(inv, payments) {
    const paid = Number(payments.reduce((s, p) => s + (Number(p.amount) || 0), 0).toFixed(2));
    const total = invoiceTotal(inv);
    return {
      ...inv,
      payments,
      paid,
      status: paid >= total - 0.005 ? 'Paid' : paid > 0 ? 'Partial' : 'Pending',
    };
  }

  function transactionAlreadyLinked(transactionId) {
    return getTransactionAllocations(transactionId).length > 0;
  }

  function openLinkedPaymentEditor(t) {
    const linked = findLinkedPayment(t.id);
    if (!linked) return;
    setEditingLinkedPaymentTxId(t.id);
    setLinkedPaymentDraft({
      date: linked.payment.date || t.date || todayStr(),
      amount: String(linked.payment.amount ?? t.amount ?? ''),
      method: linked.payment.method || 'Bank transaction',
      sourceGL: linked.payment.sourceGL || t.sourceGL || '',
    });
    setLinkedPaymentError('');
  }

  function saveLinkedPaymentEdit() {
    const txId = editingLinkedPaymentTxId;
    const linked = findLinkedPayment(txId);
    const tx = transactions.find(t => t.id === txId);
    if (!linked || !tx) {
      setLinkedPaymentError('The linked payment could not be found.');
      return;
    }

    const amount = Number(linkedPaymentDraft.amount);
    if (!linkedPaymentDraft.date || !Number.isFinite(amount) || amount <= 0) {
      setLinkedPaymentError('Enter a valid date and payment amount greater than zero.');
      return;
    }
    if (!linkedPaymentDraft.method.trim()) {
      setLinkedPaymentError('Enter a payment method.');
      return;
    }
    if (!linkedPaymentDraft.sourceGL || linkedPaymentDraft.sourceGL !== tx.sourceGL) {
      setLinkedPaymentError('Change the bank account in Transactions, not in an invoice allocation.');return;
    }
    if(linkedPaymentDraft.date < tx.date || linkedPaymentDraft.date < (linked.inv.date||'')){
      setLinkedPaymentError('Application date cannot precede the bank deposit or invoice.');return;
    }

    const otherPaid = (linked.inv.payments || [])
      .filter(p => p.id !== linked.payment.id)
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const maxPayment = Math.max(0, invoiceTotal(linked.inv) - otherPaid);
    if (amount > maxPayment + 0.005) {
      setLinkedPaymentError(`Payment cannot exceed the remaining invoice balance of ${money(maxPayment)}.`);
      return;
    }

    const roundedAmount = Number(amount.toFixed(2));
    const otherLinkedAmount=getTransactionAllocations(txId)
      .filter(x=>x.payment.id!==linked.payment.id)
      .reduce((sum,x)=>sum+(Number(x.payment.amount)||0),0);
    if(roundedAmount+otherLinkedAmount>Number(tx.amount)+0.005){
      setLinkedPaymentError('Invoice applications cannot exceed the original bank deposit of '+money(tx.amount)+'.');
      return;
    }
    const updatedPayment = {
      ...linked.payment,
      date: linkedPaymentDraft.date,
      amount: roundedAmount,
      method: linkedPaymentDraft.method.trim(),
      sourceGL: linkedPaymentDraft.sourceGL,
      transactionId: txId,
    };

    setInvoices(prev => prev.map(inv => {
      if (inv.id !== linked.inv.id) return inv;
      const payments = (inv.payments || []).map(p => p.id === linked.payment.id ? updatedPayment : p);
      return recalcInvoiceAfterPayments(inv, payments);
    }));

    // Never overwrite the original bank amount/date when editing an invoice application.

    setEditingLinkedPaymentTxId(null);
    setLinkedPaymentError('');
  }

  function removeLinkedPayment(transactionId, { keepTransaction = true } = {}) {
    const linked = findLinkedPayment(transactionId);
    if (!linked) return false;

    setInvoices(prev => prev.map(inv => {
      if (inv.id !== linked.inv.id) return inv;
      const payments = (inv.payments || []).filter(p => p.id !== linked.payment.id);
      return recalcInvoiceAfterPayments(inv, payments);
    }));

    if (keepTransaction) {
      const remainingLinks=getTransactionAllocations(transactionId)
        .filter(x=>x.payment.id!==linked.payment.id);
      setTransactions(prev=>prev.map(t=>{
        if(t.id!==transactionId)return t;
        const cleanDescription=(t.description||'')
          .replace(/\s*\[Matched to invoice [^\]]+\]\s*/gi,'')
          .replace(/\s*\[Allocated to invoices [^\]]+\]\s*/gi,'').trim();
        if(t.creditCustomer||remainingLinks.length){
          const nums=Array.from(new Set(remainingLinks.map(x=>x.inv.number)));
          return {...t,description:nums.length>1
            ?cleanDescription+' [Allocated to invoices '+nums.join(', ')+']'
            :nums.length===1?cleanDescription+' [Matched to invoice '+nums[0]+']'
              :cleanDescription,
            gl:matchAccountByName('Accounts Receivable',accounts)||'1100',status:'MATCH'};
        }
        return {...t,description:cleanDescription,gl:'',status:'REVIEW'};
      }));
    }
    return true;
  }

  function unlinkLinkedPayment(transactionId) {
    const linked = findLinkedPayment(transactionId);
    if (!linked) return;
    if (reconciledIds.has(transactionId)) {
      alert("This transaction is part of an approved reconciliation. Reopen/reset that reconciliation before removing the invoice payment.");
      return;
    }
    if (!window.confirm(`Remove the payment from invoice ${linked.inv.number}?\n\nThe bank transaction will remain in Transactions as REVIEW so you can recategorize or match it again.`)) return;
    removeLinkedPayment(transactionId, { keepTransaction: true });
    if (editingLinkedPaymentTxId === transactionId) {
      setEditingLinkedPaymentTxId(null);
      setLinkedPaymentError('');
    }
  }

  function openLink(t) {
    if (Number(t.amount) <= 0) {
      alert('Only positive bank deposits can be allocated to invoices.');
      return;
    }

    const remaining = transactionRemainingToAllocate(t);
    if (remaining <= 0.005) {
      alert('This bank transaction is already fully allocated to invoice payments.');
      return;
    }

    const existingLinks = getTransactionAllocations(t.id);
    const existingClients = Array.from(new Set([
      ...existingLinks.map(x=>x.inv.client).filter(Boolean),
      t.creditCustomer||'',
    ].filter(Boolean)));

    // Keep one bank deposit within one customer. If part of the deposit is already
    // allocated, automatically lock the remainder to that same customer.
    setAllocationCustomer(existingClients.length===1?existingClients[0]:'');
    setAllocationDate(t.creditCustomer?todayStr():t.date);
    setInvoiceAllocations({});
    setAllocationError('');
    setLinkingId(t.id);
  }

  function updateInvoiceAllocation(invoiceId, value) {
    const clean = value === '' ? '' : Number(value);
    setInvoiceAllocations(prev => ({ ...prev, [invoiceId]: clean }));
    setAllocationError('');
  }

  function autoAllocateOldest(t, customer) {
    if (!customer) {
      setAllocationError('Select a customer first.');
      return;
    }

    let remaining = transactionRemainingToAllocate(t);
    const next = {};
    const eligible = invoices
      .filter(i => i.client === customer && i.status !== 'Paid')
      .map(i => ({
        inv: i,
        outstanding: Math.max(0, Number((invoiceTotal(i) - (Number(i.paid) || 0)).toFixed(2))),
      }))
      .filter(x => x.outstanding > 0.005)
      .sort((a, b) => (a.inv.date || '').localeCompare(b.inv.date || '') || a.inv.number.localeCompare(b.inv.number, undefined, { numeric: true }));

    eligible.forEach(({ inv, outstanding }) => {
      if (remaining <= 0.005) return;
      const apply = Math.min(remaining, outstanding);
      if (apply > 0.005) {
        next[inv.id] = Number(apply.toFixed(2));
        remaining = Number((remaining - apply).toFixed(2));
      }
    });

    setInvoiceAllocations(next);
    // Any excess becomes a customer advance, not an allocation error.
    setAllocationError('');
  }

  function confirmAllocation() {
    const t=transactions.find(x=>x.id===linkingId);
    if(!t)return;
    const available=transactionRemainingToAllocate(t);
    if(available<=0.005){setAllocationError('This deposit has no remaining credit.');return;}
    const customer=allocationCustomer.trim();
    if(!customer){setAllocationError('Select a customer.');return;}
    const existingOwners=Array.from(new Set([
      t.creditCustomer,...getTransactionAllocations(t.id).map(x=>x.inv.client),
    ].filter(Boolean)));
    if(existingOwners.some(name=>name!==customer)){
      setAllocationError('The bank deposit is already assigned to another customer.');return;
    }
    if(!/^\d{4}-\d{2}-\d{2}$/.test(allocationDate)||allocationDate<t.date){
      setAllocationError('Choose an application date on or after the bank deposit.');return;
    }
    const selected=Object.entries(invoiceAllocations)
      .map(([invoiceId,raw])=>({invoiceId,amount:Number(raw)}))
      .filter(x=>Number.isFinite(x.amount)&&x.amount>0);
    const amounts=customerAllocationAmounts(available,selected.map(x=>x.amount));
    if(!amounts.canSave){
      setAllocationError('Invoice applications cannot exceed the available deposit of '+money(available)+'.');return;
    }
    for(const row of selected) {
      const inv=invoices.find(i=>i.id===row.invoiceId);
      if(!inv||inv.client!==customer){
        setAllocationError('Every invoice must belong to the selected customer.');return;
      }
      const outstanding=Math.max(0,Number((invoiceTotal(inv)-(Number(inv.paid)||0)).toFixed(2)));
      if(row.amount>outstanding+0.005){
        setAllocationError(inv.number+' only has '+money(outstanding)+' outstanding.');return;
      }
    }
    const selectedMap=new Map(selected.map(x=>[x.invoiceId,Number(x.amount.toFixed(2))]));
    const arGL=matchAccountByName('Accounts Receivable',accounts)||'1100';
    setInvoices(prev=>prev.map(inv=>{
      const amount=selectedMap.get(inv.id);
      if(!amount)return inv;
      const payments=Array.isArray(inv.payments)?inv.payments:[];
      // The application is distinct from the original bank deposit.
      const paymentDate=[allocationDate,t.date,inv.date].filter(Boolean).sort().at(-1);
      const payment={
        id:uid(),date:paymentDate,amount,
        method:'Bank deposit / customer credit',
        sourceGL:t.sourceGL||'',transactionId:t.id,
        source:'bank_allocation',
      };
      return recalcInvoiceAfterPayments(inv,[...payments,payment]);
    }));
    const previousInvoiceNumbers=getTransactionAllocations(t.id).map(x=>x.inv.number);
    const newInvoiceNumbers=selected.map(x=>invoices.find(i=>i.id===x.invoiceId)?.number).filter(Boolean);
    const invoiceNumbers=Array.from(new Set([...previousInvoiceNumbers,...newInvoiceNumbers]));
    setTransactions(prev=>prev.map(x=>{
      if(x.id!==t.id)return x;
      const cleanDescription=(x.description||'')
        .replace(/\s*\[Matched to invoice [^\]]+\]\s*/gi,'')
        .replace(/\s*\[Allocated to invoices [^\]]+\]\s*/gi,'')
        .replace(/\s*\[Customer credit for [^\]]+\]\s*/gi,'')
        .trim();
      const suffix=invoiceNumbers.length>1
        ?' [Allocated to invoices '+invoiceNumbers.join(', ')+']'
        :invoiceNumbers.length===1
          ?' [Matched to invoice '+invoiceNumbers[0]+']'
          :' [Customer credit for '+customer+']';
      return {...x,creditCustomer:customer,gl:arGL,status:'MATCH',
        description:cleanDescription+suffix};
    }));
    setLinkingId(null);
    setAllocationCustomer('');
    setInvoiceAllocations({});
    setAllocationError('');
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>Transactions</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={()=>exportFilteredCSV('xlsx')} style={iconBtn}>Export Excel ({filteredTransactions.length})</button><button onClick={()=>exportFilteredCSV('pdf')} style={iconBtn}>Export PDF</button>
          <button onClick={() => setShowImport(s => !s)} style={{ ...iconBtn, padding: '8px 14px' }}>Import bank CSV</button>
        </div>
      </div>

      {showImport && (
        <Card style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 13, color: '#6B7280', marginBottom: 6 }}>
            Paste the CSV content: one row per line, format <code>date,description,amount</code> (negative amount = outflow, positive = inflow) —
            or <code>date,description,category,amount</code> (Wave export).
          </div>
          <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 10 }}>
            <label style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="radio" checked={importSource === 'bank'} onChange={() => setImportSource('bank')} /> Bank (expenses negative)
            </label>
            <label style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="radio" checked={importSource === 'card'} onChange={() => setImportSource('card')} /> Credit card (expenses positive)
            </label>
            {importSource === 'card' && (
              <select value={importCardGL} onChange={e => setImportCardGL(e.target.value)}>
                <option value="">Which card is this?</option>
                {accounts.filter(a => a.type === 'Liability').map(a => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
              </select>
            )}
            {importSource === 'bank' && (
              <select value={importCardGL} onChange={e => setImportCardGL(e.target.value)}>
                <option value="">Which bank account is this?</option>
                {accounts.filter(a => a.type === 'Asset').map(a => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
              </select>
            )}
          </div>
          <textarea rows={6} style={{ width: '100%', fontFamily: 'monospace', fontSize: 13 }}
            placeholder={'2026-09-05,RESTAURANTE GUSTO SEVILLA,-45.20\n2026-09-06,EFT DEPOSIT CLIENTE ABC,850.00'}
            value={csvText} onChange={e => setCsvText(e.target.value)} />
          {importError && <div style={{ color: '#B00020', fontSize: 13, marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 }}><AlertCircle size={14} />{importError}</div>}
          <div style={{ marginTop: 8 }}>
            <button onClick={importCSV} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>Import and categorize</button>
          </div>
        </Card>
      )}

      <Card style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Date</label>
            <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
          </div>
          <div style={{ flex: 1, minWidth: 200 }}>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Description</label>
            <input style={{ width: '100%' }} placeholder="E.g. RESTAURANT GUSTO SEVILLA" value={form.description}
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Amount</label>
            <DecimalInput type="number" step="0.01" style={{ width: 120 }} placeholder="0.00" value={form.amount}
              onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Account (bank/card)</label>
            <select value={form.sourceGL} onChange={e => setForm(f => ({ ...f, sourceGL: e.target.value }))}>
              <option value="">—</option>
              <AccountOptions accounts={accounts.filter(a => a.type === 'Asset' || a.type === 'Liability')} />
            </select>
          </div>
          <button onClick={addTransaction} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>
            <Plus size={15} /> Add
          </button>
        </div>
        {error && <div style={{ color: '#B00020', fontSize: 13, marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}><AlertCircle size={14} />{error}</div>}
      </Card>

      <Card style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Search description</label>
            <input style={{ width: '100%' }} placeholder="E.g. STARBUCKS, UTILITIES..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <div>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Period</label>
            <select value={quickPeriodValue} onChange={e => applyQuickPeriod(e.target.value)}>
              <option value="">Custom range...</option>
              <optgroup label="Years">
                {quickPeriods.yearOpts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </optgroup>
              <optgroup label="Months">
                {quickPeriods.monthOpts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </optgroup>
            </select>
          </div>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>From</label>
            <input type="date" value={filters.dateFrom} onChange={e => setFilters(f => ({ ...f, dateFrom: e.target.value }))} /></div>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>To</label>
            <input type="date" value={filters.dateTo} onChange={e => setFilters(f => ({ ...f, dateTo: e.target.value }))} /></div>
          <TransactionMultiFilter label="Category" values={filters.gl}
            onChange={gl => setFilters(f => ({ ...f, gl }))}
            options={[
              {value:'__uncat__',label:'Uncategorized (all)'},
              {value:'__uncat_income__',label:'Uncategorized Income'},
              {value:'__uncat_expense__',label:'Uncategorized Expenses'},
              ...transactionFilterAccountOptions(accounts)
            ]} />
          <TransactionMultiFilter label="Account" values={filters.sourceGL}
            onChange={sourceGL => setFilters(f => ({ ...f, sourceGL }))}
            options={[{value:'__unassigned__',label:'Unassigned'},
              ...transactionFilterAccountOptions(accounts.filter(a => a.type === 'Asset' || a.type === 'Liability'))]} />
          <TransactionMultiFilter label="Status" values={filters.status}
            onChange={status => setFilters(f => ({ ...f, status }))}
            options={['AUTO','MATCH','REVIEW'].map(value => ({value,label:value}))} />
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Amount</label>
            <DecimalInput type="number" step="0.01" placeholder="e.g. 397.02" style={{ width: 120 }} value={filters.amount} onChange={e => setFilters(f => ({ ...f, amount: e.target.value }))} /></div>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Reconciled</label>
            <select value={filters.reconciled} onChange={e => setFilters(f => ({ ...f, reconciled: e.target.value }))}>
              <option value="">All</option>
              <option value="reconciled">Reconciled</option>
              <option value="pending">Marked (pending)</option>
              <option value="none">Not marked</option>
            </select></div>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Sign</label>
            <select value={filters.sign} onChange={e => setFilters(f => ({ ...f, sign: e.target.value }))}>
              <option value="">All</option>
              <option value="positive">Positive only</option>
              <option value="negative">Negative only</option>
            </select></div>
          {filtersActive && (
            <button onClick={() => { setFilters({ dateFrom: '', dateTo: '', gl: [], sourceGL: [], status: [], amount: '', reconciled: '', sign: '' }); setSearch(''); setMatchMode('all'); }} style={iconBtn}>Clear filters</button>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 12, fontSize: 13, color: '#52647B' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            Filter matching
            <select aria-label="Filter matching" value={matchMode} onChange={e => setMatchMode(e.target.value)}>
              <option value="all">Match all selected filters (AND)</option>
              <option value="any">Match any other selected filter within dates (OR)</option>
            </select>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            <input type="checkbox" checked={showJournalEntries} onChange={e => setShowJournalEntries(e.target.checked)} />
            Include Journal Entries
          </label>
          <span>{matchMode === 'any'
            ? 'Date range always applies; other filters match at least one criterion.'
            : 'Only transactions meeting every active filter group appear. Multiple choices within a group match any selected option.'} Journal Entries remain hidden unless included.</span>
        </div>
        {filters.dateFrom&&filters.dateTo&&filters.dateFrom>filters.dateTo&&(
          <div role="alert" style={{fontSize:13,color:'#B91C1C',marginTop:8}}>From must be earlier than or equal to To.</div>
        )}
        {(filtersActive || showJournalEntries) && (
          <div role="status" style={{ fontSize: 13, color: '#6B7280', marginTop: 8 }}>
            {filteredTransactions.length} of {transactions.length} transactions
            {showJournalEntries ? ` · ${journalEntryRows.length} matching journal lines` : ''}
          </div>
        )}
      </Card>

      {ruleSuggestions.length > 0 && (
        <Card style={{ marginBottom: 20, borderColor: '#B7E4C7' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <div style={{ fontWeight: 700 }}>Rule suggestions ({ruleSuggestions.length})</div>
            {selectedSuggestions.length > 0 && (
              <div style={{ display: 'flex', gap: 6 }}>
                <span style={{ fontSize: 13, color: '#6B7280', alignSelf: 'center' }}>{selectedSuggestions.length} selected</span>
                <button onClick={createSelectedSuggestions} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '6px 12px', cursor: 'pointer' }}>Create selected</button>
                <button onClick={dismissSelectedSuggestions} style={iconBtn}>Dismiss selected</button>
              </div>
            )}
          </div>
          <div style={{ fontSize: 13, color: '#6B7280', marginBottom: 10 }}>
            These patterns repeated 4 or more times with the same category. Create the rule so similar future transactions get categorized automatically.
          </div>
          <div style={{ display: 'flex', alignItems: 'center', padding: '4px 0', borderBottom: '1px solid #E2E5E9', fontSize: 13, color: '#6B7280' }}>
            <input type="checkbox" checked={ruleSuggestions.length > 0 && ruleSuggestions.every(s => selectedSuggestions.includes(s.key + '|' + s.gl))} onChange={toggleSuggestionAll} style={{ marginRight: 8 }} />
            Select all
          </div>
          {ruleSuggestions.map(s => {
            const id = s.key + '|' + s.gl;
            return (
              <div key={id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid #F0F1F3', fontSize: 14 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="checkbox" checked={selectedSuggestions.includes(id)} onChange={() => toggleSuggestion(id)} />
                  "{s.key}" → {s.gl} — {glName(s.gl)} <span style={{ color: '#6B7280' }}>({s.count} times)</span>
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button onClick={() => createRuleFromSuggestion(s)} style={iconBtn}>Create rule</button>
                  <button onClick={() => dismissSuggestion(s)} style={iconBtn}><X size={14} /></button>
                </div>
              </div>
            );
          })}
        </Card>
      )}

      {selected.length > 0 && (
        <Card style={{ marginBottom: 20, borderColor: '#17365D' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{selected.length} selected</span>
            <div style={{ width: 220 }}>
              <AccountSearchSelect value={bulkGL === null ? '' : bulkGL} onChange={v => setBulkGL(v)} accounts={accounts} emptyLabel="Uncategorized" />
            </div>
            <button onClick={applyBulkCategory} disabled={bulkGL === null} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>Apply category</button>
            <div style={{ width: 220 }}>
              <AccountSearchSelect value={bulkSourceGL} onChange={setBulkSourceGL} accounts={accounts.filter(a => a.type === 'Asset' || a.type === 'Liability')} emptyLabel="Choose account..." />
            </div>
            <button onClick={applyBulkAccount} disabled={!bulkSourceGL} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>Set account</button>
            <button onClick={deleteSelected} style={iconBtn}>Delete selected</button>
            <button onClick={() => setSelected([])} style={iconBtn}>Cancel selection</button>
          </div>
        </Card>
      )}

      <Card>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',
          gap:12,flexWrap:'wrap',marginBottom:12}}>
          <span style={{fontSize:13,color:'#6B7280'}}>
            {combinedRows.length} transacciones en el filtro
          </span>
          <label style={{display:'flex',alignItems:'center',gap:8,fontSize:13,color:'#475569'}}>
            Transacciones por página
            <select aria-label="Transacciones por página" value={rowsPerPage}
              onChange={changeRowsPerPage}
              style={{padding:'7px 9px',border:'1px solid #CBD5E1',borderRadius:6,
                background:'#fff',color:'#17365D'}}>
              {TRANSACTION_PAGE_SIZE_OPTIONS.map(size=>
                <option key={size} value={size}>{size === 'all' ? 'Todas (puede tardar)' : size}</option>
              )}
            </select>
          </label>
        </div>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
              <th style={{ padding: '6px 4px' }}>
                <input type="checkbox"
                  aria-label="Select transactions on this page"
                  checked={pageTransactionIds.length > 0 && pageTransactionIds.every(id => selected.includes(id))}
                  onChange={toggleSelectAll} />
              </th>
              <th style={{ padding: '6px 4px' }}>Date</th>
              <th style={{ padding: '6px 4px' }}>Description</th>
              <th style={{ padding: '6px 4px' }}>Amount</th>
              <th style={{ padding: '6px 4px' }}>Account</th>
              <th style={{ padding: '6px 4px' }}>Category</th>
              <th style={{ padding: '6px 4px' }}>Status</th>
              <th style={{ padding: '6px 4px' }}>Reconciled</th>
              <th style={{ padding: '6px 4px' }}></th>
            </tr>
          </thead>
          <tbody>
            {pagedRows.map(t => t.isJE ? (
              <tr key={t.id} style={{ borderBottom: '1px solid #F0F1F3', background: '#FAF7FF' }}>
                <td style={{ padding: '6px 4px' }}></td>
                <td style={{ padding: '6px 4px' }}>{t.date}</td>
                <td style={{ padding: '6px 4px' }}>{t.description} <span style={{ fontSize: 11, color: '#6B7280' }}>(edit from Journal Entries tab)</span></td>
                <td style={{ padding: '6px 4px' }}>{money(t.amount)}</td>
                <td style={{ padding: '6px 4px', fontSize: 13, color: '#6B7280' }}>—</td>
                <td style={{ padding: '6px 4px', fontSize: 13, color: '#6B7280' }}>{glName(t.gl)}</td>
                <td style={{ padding: '6px 4px' }}><StatusBadge status="JOURNAL ENTRY" /></td>
                <td style={{ padding: '6px 4px', fontSize: 13, color: '#6B7280' }}>—</td>
                <td style={{ padding: '6px 4px' }}></td>
              </tr>
            ) : (
              <tr key={t.id} style={{ borderBottom: '1px solid #F0F1F3', background: selected.includes(t.id) ? '#F0F5FA' : 'transparent' }}>
                <td style={{ padding: '6px 4px' }}>
                  <input type="checkbox" checked={selected.includes(t.id)} onChange={() => toggleSelect(t.id)} />
                </td>
                <td style={{ padding: '6px 4px' }}>
                  <input type="date" style={{ width: 130 }} value={t.date} onChange={e => updateDate(t.id, e.target.value)} />
                </td>
                <td style={{ padding: '6px 4px', minWidth: 200 }}>
                  <input type="text" style={{ width: '100%', boxSizing: 'border-box' }} value={t.description} onChange={e => updateDescription(t.id, e.target.value)} />
                </td>
                <td style={{ padding: '6px 4px' }}>
                  <DecimalInput type="number" step="0.01" style={{ width: 100 }} defaultValue={t.amount} key={t.id + '-' + t.amount} onBlur={e => updateAmount(t.id, e.target.value)} />
                </td>
                <td style={{ padding: '6px 4px', minWidth: 160 }}>
                  <AccountSearchSelect value={t.sourceGL || ''} onChange={gl => updateSourceGL(t.id, gl)}
                    accounts={accounts.filter(a => a.type === 'Asset' || a.type === 'Liability')} emptyLabel="—" />
                </td>
                <td style={{ padding: '6px 4px', minWidth: 200 }}>
                  <AccountSearchSelect value={t.gl} onChange={gl => updateGL(t.id, gl)}
                    accounts={accounts} emptyLabel="Uncategorized" />
                </td>
                <td style={{ padding: '6px 4px' }}>
                  <StatusBadge status={t.status} />
                </td>
                <td style={{ padding: '6px 4px' }}>
                  {reconciledIds.has(t.id)
                    ? <span style={{ color: '#0F6E56', fontWeight: 600, fontSize: 13 }}>✓ Reconciled</span>
                    : (pendingReconciliationIds.has(t.id) || (pendingReviewIds || []).includes(t.id))
                      ? <span style={{ color: '#0C447C', fontWeight: 600, fontSize: 13 }}>Pending Review</span>
                      : <span style={{ color: '#6B7280', fontSize: 13 }}>—</span>}
                </td>
                <td style={{ padding: '6px 4px', display: 'flex', gap: 6 }}>
                  {t.status === 'REVIEW' && (
                    <button title="Confirm" onClick={() => confirmRow(t.id)} style={iconBtn}><Check size={14} /></button>
                  )}
                  <button title="Split across multiple accounts" onClick={() => openSplit(t)} style={iconBtn}>Split</button>
                  {Number(t.amount) > 0 && transactionRemainingToAllocate(t) > 0.005 && (
                    <button title="Allocate this bank deposit to one or more open invoices" onClick={() => openLink(t)} style={iconBtn}>
                      {t.creditCustomer?'Apply customer credit':transactionAlreadyLinked(t.id)?'Allocate remainder':'Allocate payment'}
                    </button>
                  )}
                  {t.creditCustomer&&transactionRemainingToAllocate(t)>0.005&&(
                    <span style={{color:'#0F6E56',fontSize:11.5,fontWeight:600,alignSelf:'center'}}>
                      Credit: {money(transactionRemainingToAllocate(t))} · {t.creditCustomer}
                    </span>
                  )}
                  {transactionAlreadyLinked(t.id) && (
                    <span style={{ color: '#0F6E56', fontSize: 11.5, fontWeight: 600, alignSelf: 'center' }}>
                      ✓ {getTransactionAllocations(t.id).length} invoice{getTransactionAllocations(t.id).length === 1 ? '' : 's'} matched
                    </span>
                  )}
                  <button title={transactionAlreadyLinked(t.id) ? 'Delete transaction and linked invoice payment' : 'Delete'} onClick={() => removeRow(t.id)} style={iconBtn}><Trash2 size={14} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
</div>
        {combinedRows.length === 0 && <div style={{ fontSize: 14, color: '#6B7280', padding: 8 }}>{transactions.length === 0 ? 'No transactions yet. Add the first one above.' : 'No transactions match these filters.'}</div>}
        {combinedRows.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, fontSize: 14 }}>
            <span style={{ color: '#6B7280' }}>
              {firstVisible}–{lastVisible} de {combinedRows.length} transacciones — página {page} de {totalPages}
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} style={iconBtn}>Previous</button>
              <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} style={iconBtn}>Next</button>
            </div>
          </div>
        )}
      </Card>

      {splittingId && (() => {
        const original = transactions.find(t => t.id === splittingId);
        if (!original) return null;
        const splitSum = splitLines.reduce((s, l) => s + (Number(l.amount) || 0), 0);
        const remaining = Number((original.amount - splitSum).toFixed(2));
        const balanced = Math.abs(remaining) <= 0.01;
        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60 }}>
            <Card style={{ width: 420 }}>
              <div style={{ fontWeight: 600, marginBottom: 8 }}>Split transaction — {money(original.amount)}</div>
              <div style={{ fontSize: 13, color: '#6B7280', marginBottom: 10 }}>{original.description}</div>
              {splitLines.map((l, i) => (
                <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <select style={{ flex: 1 }} value={l.gl} onChange={e => updateSplitLine(i, 'gl', e.target.value)}>
                    <option value="">Account</option>
                    <AccountOptions accounts={accounts} />
                  </select>
                  <DecimalInput type="number" step="0.01" style={{ width: 100 }} value={l.amount} onChange={e => updateSplitLine(i, 'amount', e.target.value)} />
                  <button onClick={() => removeSplitLine(i)} style={iconBtn}><Trash2 size={14} /></button>
                </div>
              ))}
              <button onClick={addSplitLine} style={{ ...iconBtn, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}><Plus size={13} /> Line</button>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, fontWeight: 600, padding: '6px 0', borderTop: '1px solid #E2E5E9', marginBottom: 10 }}>
                <span>Remaining to allocate</span>
                <span style={{ color: balanced ? '#0F6E56' : '#B00020' }}>{money(remaining)}</span>
              </div>
              {splitError && <div style={{ color: '#B00020', fontSize: 13, marginBottom: 10 }}>{splitError}</div>}
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button onClick={() => setSplittingId(null)} style={iconBtn}>Cancel</button>
                <button onClick={confirmSplit} disabled={!balanced} style={{ background: balanced ? '#17365D' : '#A9B4C2', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: balanced ? 'pointer' : 'default' }}>Confirm split</button>
              </div>
            </Card>
          </div>
        );
      })()}


      {linkingId && (() => {
        const t = transactions.find(x => x.id === linkingId);
        if (!t) return null;

        const existingLinks = getTransactionAllocations(t.id);
        const existingClients = Array.from(new Set([
      ...existingLinks.map(x=>x.inv.client).filter(Boolean),
      t.creditCustomer||'',
    ].filter(Boolean)));
        const customerLocked = existingClients.length === 1;
        const available = transactionRemainingToAllocate(t);

        const customerNames=Array.from(new Set([
          ...customers.map(c=>c.name),
          ...invoices.map(i=>i.client),
          t.creditCustomer||'',
        ].filter(Boolean))).sort((a,b)=>a.localeCompare(b));

        const customerInvoices = allocationCustomer
          ? invoices
              .filter(i => i.client === allocationCustomer && i.status !== 'Paid')
              .map(i => ({
                ...i,
                outstanding: Math.max(0, Number((invoiceTotal(i) - (Number(i.paid) || 0)).toFixed(2))),
              }))
              .filter(i => i.outstanding > 0.005)
              .sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.number.localeCompare(b.number, undefined, { numeric: true }))
          : [];

        const allocationState=customerAllocationAmounts(available,Object.values(invoiceAllocations)
          .filter(v=>v!==''&&v!==null));
        const allocated=allocationState.total;
        const remaining=allocationState.remainder;
        const canAllocate=allocationState.canSave&&!!allocationCustomer
          &&allocationDate>=t.date;

        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60, padding: 16 }}>
            <Card style={{ width: 680, maxWidth: '96vw', maxHeight: '90vh', overflowY: 'auto' }}>
              <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>Allocate payment / Customer credit</div>
              <div style={{ fontSize: 13, color: '#6B7280', marginBottom: 4 }}>{t.description}</div>
              <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 13, marginBottom: 12 }}>
                <span>Bank deposit: <strong>{money(t.amount)}</strong></span>
                {existingLinks.length > 0 && <span>Already allocated: <strong>{money(transactionLinkedAmount(t.id))}</strong></span>}
                <span>Available to allocate: <strong>{money(available)}</strong></span>
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 12, color: '#6B7280', display: 'block', marginBottom: 3 }}>Customer</label>
                <select
                  style={{ width: '100%' }}
                  value={allocationCustomer}
                  disabled={customerLocked}
                  onChange={e => { setAllocationCustomer(e.target.value); setInvoiceAllocations({}); setAllocationError(''); }}
                >
                  <option value="">Select customer</option>
                  {customerNames.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
                {customerLocked && <div style={{ fontSize: 11, color: '#6B7280', marginTop: 3 }}>The deposit and its remaining credit belong to this customer.</div>}
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 12, color: '#6B7280', display: 'block', marginBottom: 3 }}>Invoice application date</label>
                <input type="date" value={allocationDate} min={t.date}
                  onChange={e=>{setAllocationDate(e.target.value);setAllocationError('');}} />
                <div style={{fontSize:11,color:'#6B7280',marginTop:4}}>
                  For future invoices, the application is dated no earlier than the invoice date; the bank deposit retains its original date and amount.
                </div>
              </div>

              {allocationCustomer && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 7 }}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>Open invoices</div>
                    <button type="button" onClick={() => autoAllocateOldest(t, allocationCustomer)} style={iconBtn}>Auto allocate oldest</button>
                  </div>

                  <div style={{ border: '1px solid #E2E5E9', borderRadius: 7, overflow: 'hidden', marginBottom: 12 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 100px 125px 135px', gap: 8, padding: '7px 9px', background: '#F3F4F6', fontSize: 11.5, fontWeight: 700 }}>
                      <div>Invoice</div><div>Date</div><div style={{ textAlign: 'right' }}>Outstanding</div><div style={{ textAlign: 'right' }}>Amount to apply</div>
                    </div>
                    {customerInvoices.map(inv => {
                      const raw = invoiceAllocations[inv.id] ?? '';
                      return (
                        <div key={inv.id} style={{ display: 'grid', gridTemplateColumns: '1fr 100px 125px 135px', gap: 8, alignItems: 'center', padding: '8px 9px', borderTop: '1px solid #EEE', fontSize: 12.5 }}>
                          <div style={{ fontWeight: 600 }}>{inv.number}</div>
                          <div>{inv.date ? new Date(`${inv.date}T00:00:00`).toLocaleDateString('en-US') : '—'}</div>
                          <div style={{ textAlign: 'right' }}>{money(inv.outstanding)}</div>
                          <DecimalInput
                            type="number"
                            min="0"
                            max={inv.outstanding}
                            step="0.01"
                            style={{ width: '100%', textAlign: 'right' }}
                            value={raw}
                            placeholder="0.00"
                            onChange={e => updateInvoiceAllocation(inv.id, e.target.value)}
                          />
                        </div>
                      );
                    })}
                    {customerInvoices.length === 0 && <div style={{ padding: 10, color: '#6B7280', fontSize: 12.5 }}>No open invoices for this customer.</div>}
                  </div>
                </>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginBottom: 10 }}>
                <div style={{ background: '#F7F8FA', borderRadius: 6, padding: 8 }}>
                  <div style={{ fontSize: 11, color: '#6B7280' }}>Available</div>
                  <div style={{ fontWeight: 700 }}>{money(available)}</div>
                </div>
                <div style={{ background: '#F7F8FA', borderRadius: 6, padding: 8 }}>
                  <div style={{ fontSize: 11, color: '#6B7280' }}>Total allocated</div>
                  <div style={{ fontWeight: 700 }}>{money(allocated)}</div>
                </div>
                <div style={{ background: remaining < -0.005 ? '#FCEBEB' : remaining > 0.005 ? '#FFF8E6' : '#EAF3DE', borderRadius: 6, padding: 8 }}>
                  <div style={{ fontSize: 11, color: '#6B7280' }}>Customer credit to retain</div>
                  <div style={{ fontWeight: 700 }}>{money(remaining)}</div>
                </div>
              </div>

              {remaining>0.005 && allocationCustomer && (
                <div role="status" style={{padding:10,borderRadius:6,background:'#EAF3DE',color:'#205B38',fontSize:12.5,marginBottom:10}}>
                  <strong>{money(remaining)} will remain as customer credit for {allocationCustomer}.</strong>
                  {' '}You can apply it to a future invoice from this same bank transaction using <strong>Apply customer credit</strong>.
                  The credit is recorded as a liability, not additional revenue.
                </div>
              )}
              {allocationError && <div role="alert" style={{ color: '#B00020', fontSize: 12.5, marginBottom: 10 }}>{allocationError}</div>}

              <div style={{ fontSize: 11.5, color: '#6B7280', marginBottom: 12 }}>
                One bank deposit is preserved. Only the amount applied reduces invoice A/R; the unused amount stays as an advance assigned to this customer.
              </div>

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button onClick={() => { setLinkingId(null); setAllocationCustomer(''); setInvoiceAllocations({}); setAllocationError(''); }} style={iconBtn}>Cancel</button>
                <button
                  onClick={confirmAllocation}
                  disabled={!canAllocate}
                  style={{ background: canAllocate ? '#17365D' : '#A9B4C2', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: canAllocate ? 'pointer' : 'default' }}
                >
                  {allocated<0.005?'Save customer credit':remaining>0.005?'Allocate & save credit':'Allocate payment'}
                </button>
              </div>
            </Card>
          </div>
        );
      })()}
    </div>
  );
}

const iconBtn = { border: '1px solid #E2E5E9', background: '#fff', borderRadius: 6, padding: 5, cursor: 'pointer' };

function StatusBadge({ status }) {
  const styles = {
    AUTO: { bg: '#EAF3DE', color: '#27500A' },
    MATCH: { bg: '#E6F1FB', color: '#0C447C' },
    REVIEW: { bg: '#FAEEDA', color: '#854F0B' },
    APPROVED: { bg: '#EAF3DE', color: '#27500A' },
    'JOURNAL ENTRY': { bg: '#EFE6FB', color: '#5B2C9E' },
  };
  const s = styles[status] || styles.REVIEW;
  return <span style={{ background: s.bg, color: s.color, fontSize: 12, fontWeight: 600, padding: '3px 8px', borderRadius: 10 }}>{status}</span>;
}

function serviceCalc(s) {
  const tipsNet = (Number(s.tipsRaw) || 0) * (1 - (Number(s.tipsRetentionPct) || 0) / 100);
  const hasManualGross = s.grossOverride !== '' && s.grossOverride !== null && s.grossOverride !== undefined;
  const calculatedGross = (Number(s.hours) || 0) * (Number(s.payRate) || 0) + tipsNet;
  const gross = hasManualGross ? (Number(s.grossOverride) || 0) : calculatedGross;
  const ivuPct = (s.resourceType || 'service_provider') === 'employee' ? 0 : (Number(s.ivuPct) || 0);
  const hasIvuOverride = s.ivuAmountOverride !== '' && s.ivuAmountOverride !== null && s.ivuAmountOverride !== undefined;
  const ivuAmount = (s.resourceType || 'service_provider') === 'employee' ? 0 : Number((hasIvuOverride ? Number(s.ivuAmountOverride) || 0 : gross * ivuPct / 100).toFixed(2));
  const subtotal = gross - (Number(s.retentionAmount) || 0);
  const netPay = subtotal + ivuAmount + (Number(s.reimbursement) || 0);
  return { tipsNet, gross, ivuPct, ivuAmount, subtotal, netPay, hasManualGross, calculatedGross };
}
function resourceTypeLabel(type) {
  return type === 'employee' ? 'Employee' : 'Service Provider / Contractor';
}

// Employee resources can reuse the employee's configured withholding percentages.
// Service Providers remain independent from Payroll and keep the retention entered in Services.
function autoRetentionFor(s, employees) {
  if ((s.resourceType || 'service_provider') !== 'employee') return s.retentionAmount;
  const emp = employees.find(e => e.name === s.employeeName);
  if (!emp) return s.retentionAmount;
  const pct = (Number(emp.prTaxPct) || 0) + (Number(emp.sinotPct) || 0);
  const { gross } = serviceCalc(s);
  return Number((gross * pct / 100).toFixed(2));
}

function ServicesView({ clientId, services, setServices, employees, businessName, logoDataUri, sendingEmail, replyToEmail, accounts, journalEntries, setJournalEntries, canPostJournal = true }) {
  function blankService() {
    return { resourceType: 'service_provider', employeeName: '', email: '', invoiceNumber: '', date: todayStr(), hours: '', payRate: '', tipsRaw: '', tipsRetentionPct: '', grossOverride: '', retentionAmount: '', ivuPct: 0, ivuAmountOverride: '', reimbursement: '', sourceInvoiceId: '', sourceClientId: '', sourceInvoiceTotal: 0 };
  }
  const [form, setForm] = useState(blankService());
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState(blankService());
  const [copiedServiceId, setCopiedServiceId] = useState(null);
  const [sort, setSort] = useState({ column: null, dir: 'asc' });
  const [receiptId, setReceiptId] = useState(null);
  const [checkServiceId, setCheckServiceId] = useState(null);
  const [showConsolidatedCheck, setShowConsolidatedCheck] = useState(false);
  const [showRegister, setShowRegister] = useState(false);
  const [servicePeriodPreset, setServicePeriodPreset] = useState('all');
  const [serviceCustomFrom, setServiceCustomFrom] = useState('');
  const [serviceCustomTo, setServiceCustomTo] = useState('');
  const [servicePeriodError, setServicePeriodError] = useState('');

  const serviceProviderNames = useMemo(() => Array.from(new Set(
    services
      .filter(s => (s.resourceType || 'service_provider') === 'service_provider')
      .map(s => (s.employeeName || '').trim())
      .filter(Boolean)
  )).sort((a, b) => a.localeCompare(b)), [services]);

  function addService() {
    if (!form.employeeName.trim()) { setError('Enter the employee/worker name.'); return; }
    if (!isValidReceiptEmail(form.email)) { setError('Enter a valid email for the payment receipt.'); return; }
    const hasManualGross = form.grossOverride !== '' && form.grossOverride !== null && form.grossOverride !== undefined;
    if (hasManualGross && Number(form.grossOverride) < 0) { setError('Gross cannot be negative.'); return; }
    if (form.hours !== '' && Number(form.hours) < 0) { setError('Hours cannot be negative.'); return; }
    if (form.payRate !== '' && Number(form.payRate) < 0) { setError('Pay rate cannot be negative.'); return; }
    setError('');
    setServices(prev => [...prev, {
      id: uid(), resourceType: form.resourceType || 'service_provider', employeeName: form.employeeName.trim(), email: normalizeReceiptEmail(form.email),
      invoiceNumber: (form.invoiceNumber || '').trim(), date: form.date,
      hours: Number(form.hours) || 0, payRate: Number(form.payRate) || 0,
      tipsRaw: Number(form.tipsRaw) || 0, tipsRetentionPct: Number(form.tipsRetentionPct) || 0,
      grossOverride: hasManualGross ? Number(form.grossOverride) : '',
      retentionAmount: Number(form.retentionAmount) || 0,
      ivuPct: (form.resourceType || 'service_provider') === 'employee' ? 0 : (Number(form.ivuPct) || 0),
      ivuAmountOverride: form.ivuAmountOverride === '' || form.ivuAmountOverride === null || form.ivuAmountOverride === undefined ? '' : Number(form.ivuAmountOverride),
      reimbursement: Number(form.reimbursement) || 0,
      sourceInvoiceId: form.sourceInvoiceId || '',
      sourceClientId: form.sourceClientId || '',
      sourceInvoiceTotal: Number(form.sourceInvoiceTotal) || 0,
    }]);
    setForm(blankService());
    setCopiedServiceId(null);
  }
  function startEdit(s) { setEditingId(s.id); setEditDraft({ ...s }); }

  function copyService(s) {
    setEditingId(null);
    setCopiedServiceId(s.id);
    setError('');
    setForm({
      resourceType: s.resourceType || 'service_provider',
      employeeName: s.employeeName || '',
      email: s.email || '',
      invoiceNumber: s.invoiceNumber || '',
      date: s.date || todayStr(),
      hours: Number(s.hours) || 0,
      payRate: Number(s.payRate) || 0,
      tipsRaw: Number(s.tipsRaw) || 0,
      tipsRetentionPct: Number(s.tipsRetentionPct) || 0,
      grossOverride: s.grossOverride === null || s.grossOverride === undefined ? '' : s.grossOverride,
      retentionAmount: Number(s.retentionAmount) || 0,
      ivuPct: Number(s.ivuPct) || 0,
      ivuAmountOverride: '',
      reimbursement: Number(s.reimbursement) || 0,
      sourceInvoiceId: '',
      sourceClientId: '',
      sourceInvoiceTotal: 0,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function saveEdit(id) {
    if (!isValidReceiptEmail(editDraft.email)) { setError('Enter a valid email for the payment receipt.'); return; }
    setError('');
    setServices(prev => prev.map(s => s.id === id ? {
      ...s, ...editDraft, email: normalizeReceiptEmail(editDraft.email),
      invoiceNumber: (editDraft.invoiceNumber || '').trim(),
      hours: Number(editDraft.hours) || 0, payRate: Number(editDraft.payRate) || 0,
      tipsRaw: Number(editDraft.tipsRaw) || 0, tipsRetentionPct: Number(editDraft.tipsRetentionPct) || 0,
      grossOverride: editDraft.grossOverride === '' || editDraft.grossOverride === null || editDraft.grossOverride === undefined ? '' : Number(editDraft.grossOverride),
      retentionAmount: Number(editDraft.retentionAmount) || 0,
      ivuPct: (editDraft.resourceType || 'service_provider') === 'employee' ? 0 : (Number(editDraft.ivuPct) || 0),
      ivuAmountOverride: editDraft.ivuAmountOverride === '' || editDraft.ivuAmountOverride === null || editDraft.ivuAmountOverride === undefined ? '' : Number(editDraft.ivuAmountOverride),
      reimbursement: Number(editDraft.reimbursement) || 0,
    } : s));
    setEditingId(null);
  }
  function removeService(id) {
    if (!window.confirm('Delete this service entry?')) return;
    setServices(prev => prev.filter(s => s.id !== id));
  }
  function finalizeService(id) {
    setServices(prev => prev.map(s => s.id === id ? { ...s, status: 'FINAL' } : s));
  }
  function reopenService(id) {
    if (!window.confirm('Reopen this entry for editing? It will show as DRAFT again.')) return;
    setServices(prev => prev.map(s => s.id === id ? { ...s, status: 'DRAFT' } : s));
  }
  function postServiceToJournal(s) {
    if (s.postedJeId && journalEntries.some(j => j.id === s.postedJeId)) {
      alert('This entry was already posted to Journal Entries.');
      return;
    }
    const c = serviceCalc(s);
    const findCode = name => accounts.find(a => a.name.toLowerCase() === name.toLowerCase())?.code;
    // Invoice > Send to Client Services and any external provider always use 5010.
    // Employee compensation uses 5000, never the retired 6250 account.
    const expenseCode = serviceExpenseAccountCode(s);
    const reimbursementCode = serviceReimbursementAccountCode(s);
    const findExpenseCode = code => accounts.find(a => a.code === code && a.type === 'Expense')?.code;
    const ACCOUNT_NAMES = {
      wages: expenseCode === '5000' ? 'Wages, Commissions and Employee Bonuses (5000)' : 'Professional Services Expenses (5010)',
      reimbursement: reimbursementCode === '5980' ? 'Employee Reimbursements Expense (5980)' : 'Professional Services Expenses (5010)',
      retentionPayable: 'Income Tax Withheld Payable 10%',
      netPayPayable: 'Professional Service Payable',
      ivuPaid: 'IVU Paid / Input Tax Credit',
    };
    const codes = {
      wages: findExpenseCode(expenseCode),
      reimbursement: Number(s.reimbursement) > 0 ? findExpenseCode(reimbursementCode) : 'NOT_REQUIRED',
      retentionPayable: findCode(ACCOUNT_NAMES.retentionPayable),
      netPayPayable: findCode(ACCOUNT_NAMES.netPayPayable),
      ivuPaid: c.ivuAmount > 0 ? findCode(ACCOUNT_NAMES.ivuPaid) : 'NOT_REQUIRED',
    };
    const missing = Object.entries(codes).filter(([, v]) => !v).map(([k]) => ACCOUNT_NAMES[k]);
    if (missing.length) {
      alert('These accounts are missing from the Chart of Accounts: ' + missing.join(', ') + '.');
      return;
    }
    const jeLines = [{ gl: codes.wages, debit: c.gross.toFixed(2), credit: '', desc: `Service pay — ${s.employeeName}` }];
    if (Number(s.reimbursement) > 0) {
      jeLines.push({ gl: codes.reimbursement, debit: Number(s.reimbursement).toFixed(2), credit: '', desc: 'Reimbursement' });
    }
    if (c.ivuAmount > 0) {
      jeLines.push({ gl: codes.ivuPaid, debit: c.ivuAmount.toFixed(2), credit: '', desc: `IVU paid (${formatPercentage(c.ivuPct)})` });
    }
    if (Number(s.retentionAmount) > 0) {
      jeLines.push({ gl: codes.retentionPayable, debit: '', credit: Number(s.retentionAmount).toFixed(2), desc: 'Retention' });
    }
    jeLines.push({ gl: codes.netPayPayable, debit: '', credit: c.netPay.toFixed(2), desc: 'Net pay payable' });

    const jeId = uid();
    const invoiceRef = s.invoiceNumber ? ` — Invoice ${s.invoiceNumber}` : '';
    const je = { id: jeId, date: s.date, memo: `Services — ${s.employeeName}${invoiceRef} (${s.date})`, lines: jeLines };
    setJournalEntries(prev => [...prev, je]);
    setServices(prev => prev.map(x => x.id === s.id ? { ...x, postedJeId: jeId } : x));
    alert('Posted to Journal Entries.');
  }
  function toggleSort(column) {
    setSort(prev => prev.column === column ? { column, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { column, dir: 'asc' });
  }
  const serviceMonthOptions = useMemo(() => {
    const months = Array.from(new Set(
      services.map(s => (s.date || '').slice(0, 7)).filter(Boolean)
    )).sort().reverse();

    return months.map(m => {
      const [y, mo] = m.split('-');
      const lastDay = new Date(Number(y), Number(mo), 0).getDate();
      return {
        value: m,
        label: new Date(Number(y), Number(mo) - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' }),
        from: `${m}-01`,
        to: `${m}-${String(lastDay).padStart(2, '0')}`,
      };
    });
  }, [services]);

  function servicePeriodRange() {
    if (servicePeriodPreset === 'all') return { from: '', to: '' };
    if (servicePeriodPreset === 'custom') return { from: serviceCustomFrom || '', to: serviceCustomTo || '' };
    return getPeriodRange(servicePeriodPreset, todayStr(), todayStr());
  }

  const { from: serviceFrom, to: serviceTo } = servicePeriodRange();

  const filteredServices = useMemo(() => {
    return services.filter(s => {
      if (serviceFrom && (!s.date || s.date < serviceFrom)) return false;
      if (serviceTo && (!s.date || s.date > serviceTo)) return false;
      return true;
    });
  }, [services, serviceFrom, serviceTo]);

  function applyServiceMonth(value) {
    const opt = serviceMonthOptions.find(o => o.value === value);
    if (!opt) return;
    setServicePeriodPreset('custom');
    setServiceCustomFrom(opt.from);
    setServiceCustomTo(opt.to);
    setServicePeriodError('');
  }

  function validateServiceCustomPeriod() {
    if (!serviceCustomFrom || !serviceCustomTo) {
      setServicePeriodError('Enter From and To dates.');
      return false;
    }
    if (serviceCustomFrom > serviceCustomTo) {
      setServicePeriodError('From date cannot be after To date.');
      return false;
    }
    setServicePeriodError('');
    return true;
  }

  const sortedServices = useMemo(() => {
    const arr = filteredServices.slice();
    if (!sort.column) return arr;
    return arr.sort((a, b) => {
      let cmp = 0;
      if (sort.column === 'employeeName') cmp = a.employeeName.localeCompare(b.employeeName);
      else if (sort.column === 'resourceType') cmp = resourceTypeLabel(a.resourceType).localeCompare(resourceTypeLabel(b.resourceType));
      else if (sort.column === 'date') cmp = a.date.localeCompare(b.date);
      else if (sort.column === 'hours') cmp = a.hours - b.hours;
      else if (sort.column === 'payRate') cmp = a.payRate - b.payRate;
      else if (sort.column === 'tipsNet') cmp = serviceCalc(a).tipsNet - serviceCalc(b).tipsNet;
      else if (sort.column === 'gross') cmp = serviceCalc(a).gross - serviceCalc(b).gross;
      else if (sort.column === 'retentionAmount') cmp = a.retentionAmount - b.retentionAmount;
      else if (sort.column === 'subtotal') cmp = serviceCalc(a).subtotal - serviceCalc(b).subtotal;
      else if (sort.column === 'reimbursement') cmp = a.reimbursement - b.reimbursement;
      else if (sort.column === 'netPay') cmp = serviceCalc(a).netPay - serviceCalc(b).netPay;
      return sort.dir === 'asc' ? cmp : -cmp;
    });
  }, [filteredServices, sort]);

  const totals = sortedServices.reduce((t, s) => {
    const c = serviceCalc(s);
    return {
      hours: t.hours + (Number(s.hours) || 0), tipsNet: t.tipsNet + c.tipsNet, gross: t.gross + c.gross,
      retention: t.retention + (Number(s.retentionAmount) || 0), ivu: t.ivu + c.ivuAmount, subtotal: t.subtotal + c.subtotal,
      reimbursement: t.reimbursement + (Number(s.reimbursement) || 0), netPay: t.netPay + c.netPay,
    };
  }, { hours: 0, tipsNet: 0, gross: 0, retention: 0, ivu: 0, subtotal: 0, reimbursement: 0, netPay: 0 });

  const arrow = col => sort.column === col ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : '';
  const th = (col, label) => (
    <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleSort(col)}>{label}{arrow(col)}</th>
  );

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>Services</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button onClick={() => setShowConsolidatedCheck(true)} style={{ ...iconBtn, display: 'flex', alignItems: 'center', gap: 6 }}><Printer size={14} /> Check for Multiple Invoices</button>
          <button onClick={() => setShowRegister(true)} style={{ ...iconBtn, display: 'flex', alignItems: 'center', gap: 6 }}><Printer size={14} /> Receipt Register</button>
        </div>
      </div>
      <TBSPaymentVerificationPanel key={clientId+'-services-audit'}
        clientId={clientId} businessName={businessName} scope="SERVICES"
        services={services} initiallyOpen={false} />

      <Card style={{ marginBottom: 16 }}>
        <div style={{ fontWeight: 600, marginBottom: 9 }}>Payment Period Filter</div>
        <div style={{ display: 'flex', gap: 9, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Period</label>
            <select value={servicePeriodPreset} onChange={e => {
              setServicePeriodPreset(e.target.value);
              setServicePeriodError('');
              if (e.target.value !== 'custom') {
                setServiceCustomFrom('');
                setServiceCustomTo('');
              }
            }}>
              <option value="all">All periods</option>
              <option value="this_month">This month</option>
              <option value="last_month">Last month</option>
              <option value="this_quarter">This quarter</option>
              <option value="this_year">This year</option>
              <option value="last_year">Last year</option>
              <option value="custom">Custom</option>
            </select>
          </div>

          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Month / Year</label>
            <select defaultValue="" onChange={e => { applyServiceMonth(e.target.value); e.target.value = ''; }}>
              <option value="">Select month</option>
              {serviceMonthOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>

          {servicePeriodPreset === 'custom' && (
            <>
              <div>
                <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>From</label>
                <input type="date" value={serviceCustomFrom} onChange={e => { setServiceCustomFrom(e.target.value); setServicePeriodError(''); }} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>To</label>
                <input type="date" value={serviceCustomTo} onChange={e => { setServiceCustomTo(e.target.value); setServicePeriodError(''); }} />
              </div>
              <button type="button" onClick={validateServiceCustomPeriod} style={iconBtn}>Apply</button>
            </>
          )}

          <button type="button" onClick={() => {
            setServicePeriodPreset('all');
            setServiceCustomFrom('');
            setServiceCustomTo('');
            setServicePeriodError('');
          }} style={iconBtn}>Clear</button>

          <span style={{ fontSize: 12, color: '#6B7280', paddingBottom: 6 }}>
            {sortedServices.length} of {services.length} entries
          </span>
        </div>
        {servicePeriodError && <div style={{ color: '#B00020', fontSize: 12, marginTop: 7 }}>{servicePeriodError}</div>}
        {(serviceFrom || serviceTo) && !servicePeriodError && (
          <div style={{ fontSize: 11.5, color: '#6B7280', marginTop: 7 }}>
            Showing payment period: <strong>{serviceFrom || 'Beginning'}</strong> to <strong>{serviceTo || 'Present'}</strong>
          </div>
        )}
      </Card>

      <Card style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', marginBottom: 10 }}>
          <div style={{ fontWeight: 600 }}>{copiedServiceId ? 'Copy service entry' : 'Add service entry'}</div>
          {copiedServiceId && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 11.5, color: '#6B7280' }}>Copied values loaded — edit date/amounts, then Add.</span>
              <button type="button" onClick={() => { setForm(blankService()); setCopiedServiceId(null); setError(''); }} style={iconBtn}>Cancel copy</button>
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Resource Type</label>
            <select
              value={form.resourceType || 'service_provider'}
              onChange={e => setForm(f => {
                const resourceType = e.target.value;
                const next = { ...f, resourceType, employeeName: '', email: '', ivuPct: resourceType === 'employee' ? 0 : (f.ivuPct || 0) };
                return { ...next, retentionAmount: resourceType === 'employee' ? autoRetentionFor(next, employees) : f.retentionAmount };
              })}
            >
              <option value="service_provider">Service Provider / Contractor</option>
              <option value="employee">Employee</option>
            </select>
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Resource Name</label>
            <input list="services-resource-list" style={{ width: 180 }} value={form.employeeName}
              placeholder={(form.resourceType || 'service_provider') === 'employee' ? 'Select employee' : 'Enter provider name'}
              onChange={e => setForm(f => {
                const emp = (f.resourceType || 'service_provider') === 'employee'
                  ? employees.find(x => x.name === e.target.value)
                  : null;
                const prior = services.slice().reverse().find(s => (s.employeeName || '').trim().toLowerCase() === e.target.value.trim().toLowerCase() && s.email);
                const next = { ...f, employeeName: e.target.value, email: emp?.email || prior?.email || '', payRate: emp ? emp.rate : f.payRate };
                return { ...next, retentionAmount: autoRetentionFor(next, employees) };
              })} />
            <datalist id="services-resource-list">
              {(form.resourceType || 'service_provider') === 'employee'
                ? employees.filter(e => e.active !== false).map(e => <option key={e.id} value={e.name} label="Employee" />)
                : serviceProviderNames.map(n => <option key={n} value={n} label="Service Provider / Contractor" />)}
            </datalist>
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Receipt email (optional)</label>
            <input type="email" autoComplete="email" style={{ width: 210 }}
              value={form.email || ''} placeholder="provider@example.com"
              onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Invoice # (optional)</label>
            <input
              style={{ width: 130 }}
              value={form.invoiceNumber || ''}
              onChange={e => setForm(f => ({ ...f, invoiceNumber: e.target.value }))}
              placeholder="Invoice #"
            />
          </div>
          <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Date</label>
            <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} /></div>
          <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Hours</label>
            <DecimalInput type="number" step="0.01" style={{ width: 70 }} value={form.hours}
              onChange={e => setForm(f => { const next = { ...f, hours: e.target.value }; return { ...next, retentionAmount: autoRetentionFor(next, employees) }; })} /></div>
          <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Pay rate</label>
            <DecimalInput type="number" step="0.01" style={{ width: 80 }} value={form.payRate}
              onChange={e => setForm(f => { const next = { ...f, payRate: e.target.value }; return { ...next, retentionAmount: autoRetentionFor(next, employees) }; })} /></div>
          <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Tips (raw)</label>
            <DecimalInput type="number" step="0.01" style={{ width: 80 }} value={form.tipsRaw}
              onChange={e => setForm(f => { const next = { ...f, tipsRaw: e.target.value }; return { ...next, retentionAmount: autoRetentionFor(next, employees) }; })} /></div>
          <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Tips retention %</label>
            <DecimalInput type="number" step="0.01" style={{ width: 80 }} value={form.tipsRetentionPct}
              onChange={e => setForm(f => { const next = { ...f, tipsRetentionPct: e.target.value }; return { ...next, retentionAmount: autoRetentionFor(next, employees) }; })} /></div>
          <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Gross (manual)</label>
            <DecimalInput type="number" step="0.01" min="0" style={{ width: 90 }} placeholder="Auto" value={form.grossOverride}
              onChange={e => setForm(f => { const next = { ...f, grossOverride: e.target.value }; return { ...next, retentionAmount: autoRetentionFor(next, employees) }; })} />
            <div style={{ fontSize: 10.5, color: '#6B7280' }}>
              {form.grossOverride === ''
                ? (Number(form.tipsRaw) > 0 && !Number(form.hours)
                    ? `Tips-only gross: ${money(serviceCalc(form).gross)}`
                    : `Auto: ${money(serviceCalc(form).gross)}`)
                : 'Manual gross'}
            </div>
          </div>
          <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Retención ($)</label>
            <DecimalInput type="number" step="0.01" style={{ width: 80 }} value={form.retentionAmount} onChange={e => setForm(f => ({ ...f, retentionAmount: e.target.value }))} />
            {(form.resourceType || 'service_provider') === 'employee' && employees.some(e => e.name === form.employeeName) && <div style={{ fontSize: 11, color: '#6B7280' }}>employee auto ({((employees.find(e => e.name === form.employeeName)?.prTaxPct || 0) + (employees.find(e => e.name === form.employeeName)?.sinotPct || 0))}%)</div>}
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>IVU %</label>
            <select
              value={(form.resourceType || 'service_provider') === 'employee' ? 0 : (form.ivuPct || 0)}
              disabled={(form.resourceType || 'service_provider') === 'employee'}
              onChange={e => setForm(f => ({ ...f, ivuPct: Number(e.target.value) }))}
              style={{ width: 88 }}
            >
              <option value={0}>0.00%</option>
              <option value={4}>4.00%</option>
              <option value={6}>6.00%</option>
              <option value={10.5}>10.50%</option>
              <option value={11.5}>11.50%</option>
            </select>
            <div style={{ fontSize: 10.5, color: '#6B7280', marginTop: 2 }}>IVU: {money(serviceCalc(form).ivuAmount)}{form.sourceInvoiceId ? ' · synced exact amount' : ''}</div>
          </div>
          <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Reembolso</label>
            <DecimalInput type="number" step="0.01" style={{ width: 80 }} value={form.reimbursement} onChange={e => setForm(f => ({ ...f, reimbursement: e.target.value }))} /></div>
          <button onClick={addService} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>
            <Plus size={15} /> Add
          </button>
        </div>
        <div style={{ fontSize: 11.5, color: '#6B7280', marginTop: 8 }}>
          Resource Type identifies whether the payment belongs to an Employee or a Service Provider / Contractor. Hours and Pay Rate are optional.
        </div>
        {error && <div style={{ color: '#B00020', fontSize: 13, marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}><AlertCircle size={14} />{error}</div>}
      </Card>

      <Card>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
          <thead><tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
            {th('employeeName', 'Resource')}
            {th('resourceType', 'Resource Type')}
            <th style={{ padding: '6px 4px' }}>Invoice #</th>
            {th('date', 'Date')}
            {th('hours', 'Hours')}
            {th('payRate', 'Pay rate')}
            <th style={{ padding: '6px 4px' }}>Tips retention %</th>
            {th('tipsNet', 'Tips (after retention)')}
            {th('gross', 'Gross')}
            {th('retentionAmount', 'Retención')}
            <th style={{ padding: '6px 4px' }}>IVU</th>
            {th('subtotal', 'Sub-Total')}
            {th('reimbursement', 'Reembolso')}
            {th('netPay', 'Net-Pay')}
            <th style={{ padding: '6px 4px' }}>Status</th>
            <th></th>
          </tr></thead>
          <tbody>
            {sortedServices.map(s => {
              const c = serviceCalc(s);
              return (
                <tr key={s.id} style={{ borderBottom: '1px solid #F0F1F3' }}>
                  {editingId === s.id ? (
                    <>
                      <td style={{ padding: '4px' }}>
                        <input style={{ width: 130 }} value={editDraft.employeeName}
                          onChange={e => setEditDraft(d => {
                            const emp = (d.resourceType || 'service_provider') === 'employee' ? employees.find(x => x.name === e.target.value) : null;
                            const next = { ...d, employeeName: e.target.value, payRate: emp ? emp.rate : d.payRate };
                            return { ...next, retentionAmount: autoRetentionFor(next, employees) };
                          })} />
                        <input type="email" aria-label="Receipt email" style={{ width: 180, display: 'block', marginTop: 4 }}
                          value={editDraft.email || ''} placeholder="Receipt email"
                          onChange={e => setEditDraft(d => ({ ...d, email: e.target.value }))} />
                      </td>
                      <td style={{ padding: '4px' }}>
                        <select value={editDraft.resourceType || 'service_provider'} onChange={e => setEditDraft(d => {
                          const next = { ...d, resourceType: e.target.value };
                          return { ...next, retentionAmount: autoRetentionFor(next, employees) };
                        })} style={{ width: 135 }}>
                          <option value="service_provider">Service Provider</option>
                          <option value="employee">Employee</option>
                        </select>
                      </td>
                      <td style={{ padding: '4px' }}><input style={{ width: 105 }} value={editDraft.invoiceNumber || ''} onChange={e => setEditDraft(d => ({ ...d, invoiceNumber: e.target.value }))} placeholder="Optional" /></td>
                      <td style={{ padding: '4px' }}><input type="date" value={editDraft.date} onChange={e => setEditDraft(d => ({ ...d, date: e.target.value }))} /></td>
                      <td style={{ padding: '4px' }}><DecimalInput type="number" step="0.01" style={{ width: 60 }} value={editDraft.hours}
                        onChange={e => setEditDraft(d => { const next = { ...d, hours: e.target.value }; return { ...next, retentionAmount: autoRetentionFor(next, employees) }; })} /></td>
                      <td style={{ padding: '4px' }}><DecimalInput type="number" step="0.01" style={{ width: 70 }} value={editDraft.payRate}
                        onChange={e => setEditDraft(d => { const next = { ...d, payRate: e.target.value }; return { ...next, retentionAmount: autoRetentionFor(next, employees) }; })} /></td>
                      <td style={{ padding: '4px' }}>
                        <DecimalInput type="number" step="0.01" style={{ width: 70 }} value={editDraft.tipsRaw}
                          onChange={e => setEditDraft(d => { const next = { ...d, tipsRaw: e.target.value }; return { ...next, retentionAmount: autoRetentionFor(next, employees) }; })} placeholder="Tips raw" />
                        <DecimalInput type="number" step="0.01" style={{ width: 60, marginLeft: 4 }} value={editDraft.tipsRetentionPct}
                          onChange={e => setEditDraft(d => { const next = { ...d, tipsRetentionPct: e.target.value }; return { ...next, retentionAmount: autoRetentionFor(next, employees) }; })} placeholder="%" />
                      </td>
                      <td style={{ padding: '4px' }}>{money(serviceCalc(editDraft).tipsNet)}</td>
                      <td style={{ padding: '4px' }}>
                        <DecimalInput type="number" step="0.01" min="0" style={{ width: 80 }} placeholder="Auto" value={editDraft.grossOverride ?? ''}
                          onChange={e => setEditDraft(d => { const next = { ...d, grossOverride: e.target.value }; return { ...next, retentionAmount: autoRetentionFor(next, employees) }; })} />
                        <div style={{ fontSize: 10.5, color: '#6B7280', marginTop: 2 }}>{editDraft.grossOverride === '' || editDraft.grossOverride == null ? `Auto ${money(serviceCalc(editDraft).gross)}` : 'Manual'}</div>
                      </td>
                      <td style={{ padding: '4px' }}><DecimalInput type="number" step="0.01" style={{ width: 70 }} value={editDraft.retentionAmount} onChange={e => setEditDraft(d => ({ ...d, retentionAmount: e.target.value }))} /></td>
                      <td style={{ padding: '4px' }}>
                        <select
                          value={(editDraft.resourceType || 'service_provider') === 'employee' ? 0 : (editDraft.ivuPct || 0)}
                          disabled={(editDraft.resourceType || 'service_provider') === 'employee'}
                          onChange={e => setEditDraft(d => ({ ...d, ivuPct: Number(e.target.value) }))}
                          style={{ width: 72 }}
                        >
                          <option value={0}>0.00%</option><option value={4}>4.00%</option><option value={6}>6.00%</option><option value={10.5}>10.50%</option><option value={11.5}>11.50%</option>
                        </select>
                        <div style={{ fontSize: 10.5, color: '#6B7280' }}>{money(serviceCalc(editDraft).ivuAmount)}</div>
                      </td>
                      <td style={{ padding: '4px' }}>{money(serviceCalc(editDraft).subtotal)}</td>
                      <td style={{ padding: '4px' }}><DecimalInput type="number" step="0.01" style={{ width: 70 }} value={editDraft.reimbursement} onChange={e => setEditDraft(d => ({ ...d, reimbursement: e.target.value }))} /></td>
                      <td style={{ padding: '4px', fontWeight: 700 }}>{money(serviceCalc(editDraft).netPay)}</td>
                      <td style={{ padding: '4px' }}></td>
                      <td style={{ padding: '4px', display: 'flex', gap: 4 }}>
                        <button onClick={() => saveEdit(s.id)} style={iconBtn}><Check size={14} /></button>
                        <button onClick={() => setEditingId(null)} style={iconBtn}><X size={14} /></button>
                      </td>
                    </>
                  ) : (
                    <>
                      <td style={{ padding: '4px' }}>
                        {s.employeeName}
                        {s.email && <div style={{ fontSize: 10.5, color: '#6B7280', marginTop: 2 }}>{s.email}</div>}
                        {s.sourceInvoiceId && <div style={{ fontSize: 10.5, color: '#0F6E56', marginTop: 2 }}>↔ TBS invoice sync</div>}
                      </td>
                      <td style={{ padding: '4px' }}>
                        <span style={{
                          display: 'inline-block',
                          padding: '2px 7px',
                          borderRadius: 10,
                          fontSize: 10.5,
                          fontWeight: 600,
                          background: (s.resourceType || 'service_provider') === 'employee' ? '#E6F1FB' : '#F3E8FF',
                          color: (s.resourceType || 'service_provider') === 'employee' ? '#0C447C' : '#6B21A8'
                        }}>
                          {resourceTypeLabel(s.resourceType)}
                        </span>
                      </td>
                      <td style={{ padding: '4px', color: s.invoiceNumber ? '#1F2933' : '#9CA3AF' }}>{s.invoiceNumber || '—'}</td>
                      <td style={{ padding: '4px' }}>{s.date}</td>
                      <td style={{ padding: '4px' }}>{Number(s.hours || 0).toFixed(2)}</td>
                      <td style={{ padding: '4px' }}>{money(s.payRate)}</td>
                      <td style={{ padding: '4px' }}>{formatPercentage(s.tipsRetentionPct)}</td>
                      <td style={{ padding: '4px' }}>{money(c.tipsNet)}</td>
                      <td style={{ padding: '4px', fontWeight: 600 }}>{money(c.gross)}{c.hasManualGross && <div style={{ fontSize: 10.5, color: '#6B7280', fontWeight: 400 }}>manual</div>}</td>
                      <td style={{ padding: '4px' }}>{money(s.retentionAmount)}</td>
                      <td style={{ padding: '4px' }}>
                        <div>{formatPercentage(c.ivuPct)}</div>
                        <div style={{ fontSize: 10.5, color: '#6B7280' }}>{money(c.ivuAmount)}</div>
                      </td>
                      <td style={{ padding: '4px' }}>{money(c.subtotal)}</td>
                      <td style={{ padding: '4px' }}>{money(s.reimbursement)}</td>
                      <td style={{ padding: '4px', fontWeight: 700 }}>{money(c.netPay)}</td>
                      <td style={{ padding: '4px' }}>
                        <span style={{ color: s.status === 'FINAL' ? '#0F6E56' : '#6B7280', fontWeight: s.status === 'FINAL' ? 600 : 400 }}>{s.status}</span>
                      </td>
                      <td style={{ padding: '4px', display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        <button onClick={() => setReceiptId(s.id)} style={iconBtn}>Receipt</button>
                        <button onClick={() => setCheckServiceId(s.id)} style={iconBtn}>Print Check</button>
                        <button onClick={() => copyService(s)} style={iconBtn}>Copy</button>
                        <button onClick={() => startEdit(s)} style={iconBtn}>Edit</button>
                        {s.status === 'DRAFT'
                          ? <button onClick={() => finalizeService(s.id)} style={{ ...iconBtn, background: '#0F6E56', color: '#fff', border: 'none' }}>Mark as Final</button>
                          : <button onClick={() => reopenService(s.id)} style={iconBtn}>Reopen</button>}
                        {canPostJournal && (s.postedJeId
                          ? <span style={{ fontSize: 12, color: '#0F6E56', alignSelf: 'center' }}>✓ Posted</span>
                          : <button onClick={() => postServiceToJournal(s)} style={iconBtn}>Post to JE</button>)}
                        <button onClick={() => removeService(s.id)} style={iconBtn}><Trash2 size={14} /></button>
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
          {sortedServices.length > 0 && (
            <tfoot>
              <tr style={{ borderTop: '2px solid #E2E5E9', fontWeight: 700 }}>
                <td style={{ padding: '4px' }} colSpan={4}>Total ({sortedServices.length})</td>
                <td style={{ padding: '4px' }}>{totals.hours.toFixed(2)}</td>
                <td></td><td></td>
                <td style={{ padding: '4px' }}>{money(totals.tipsNet)}</td>
                <td style={{ padding: '4px' }}>{money(totals.gross)}</td>
                <td style={{ padding: '4px' }}>{money(totals.retention)}</td>
                <td style={{ padding: '4px' }}>{money(totals.ivu)}</td>
                <td style={{ padding: '4px' }}>{money(totals.subtotal)}</td>
                <td style={{ padding: '4px' }}>{money(totals.reimbursement)}</td>
                <td style={{ padding: '4px' }}>{money(totals.netPay)}</td>
                <td></td>
                <td></td>
              </tr>
            </tfoot>
          )}
        </table>
</div>
        {sortedServices.length === 0 && <div style={{ fontSize: 14, color: '#6B7280', padding: 8 }}>
          {services.length === 0 ? 'No service entries yet.' : 'No service entries match the selected payment period.'}
        </div>}
      </Card>
      {receiptId && (
        <ServiceReceiptModal service={services.find(s => s.id === receiptId)} employees={employees}
          businessName={businessName} logoDataUri={logoDataUri} sendingEmail={sendingEmail} replyToEmail={replyToEmail}
          onClose={() => setReceiptId(null)} />
      )}
      {checkServiceId && (() => {
        const s = services.find(x => x.id === checkServiceId);
        if (!s) return null;
        return (
          <CheckPrintModal
            clientId={clientId}
            businessName={businessName}
            payee={s.employeeName}
            defaultDate={s.date}
            amount={serviceCalc(s).netPay}
            memo={`Services — ${s.date}`}
            voucherDetail={serviceCheckVoucher(s, serviceCalc(s))}
            paymentControl={{scope:'SERVICES',services,keys:['SERVICES|'+s.id]}}
            onClose={() => setCheckServiceId(null)}
          />
        );
      })()}
      {showConsolidatedCheck && (
        <ConsolidatedServiceCheckModal clientId={clientId} services={services} businessName={businessName} onClose={() => setShowConsolidatedCheck(false)} />
      )}
      {showRegister && (
        <ReceiptRegisterModal services={services} businessName={businessName} sendingEmail={sendingEmail} replyToEmail={replyToEmail} onClose={() => setShowRegister(false)} />
      )}
    </div>
  );
}

function ConsolidatedServiceCheckModal({ clientId, services, businessName, onClose }) {
  const available = useMemo(() => eligibleSupplierInvoices(services).map(s=>({
    ...s, netPay:serviceCalc(s).netPay,
  })).filter(s=>s.netPay>0),[services]);
  const suppliers = useMemo(()=>Array.from(new Set(available.map(s=>s.employeeName.trim()))).sort((a,b)=>a.localeCompare(b)),[available]);
  const [supplier, setSupplier] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [checkReady, setCheckReady] = useState(false);
  const [error, setError] = useState('');
  const invoices = available.filter(s=>s.employeeName.trim()===supplier)
    .sort((a,b)=>a.date.localeCompare(b.date) || a.invoiceNumber.localeCompare(b.invoiceNumber));
  const selected = invoices.filter(s=>selectedIds.includes(s.id));
  const selectedTotal = selected.reduce((total,s)=>total+Math.round(s.netPay*100),0)/100;
  const chooseSupplier = value => {setSupplier(value);setSelectedIds([]);setError('');};
  const toggle = id => {setSelectedIds(ids=>ids.includes(id)?ids.filter(v=>v!==id):[...ids,id]);setError('');};
  function prepareCheck() {
    try {
      consolidateSupplierInvoices(selected,supplier);
      setError('');
      setCheckReady(true);
    } catch(e) {setError(e.message);}
  }
  if(checkReady) {
    let check;
    try {check=consolidateSupplierInvoices(selected,supplier);}
    catch(e) {return <div style={{position:'fixed',inset:0,zIndex:65,background:'#fff',padding:30}}><p>{e.message}</p><button onClick={()=>setCheckReady(false)}>Back</button></div>;}
    return <CheckPrintModal
      clientId={clientId}
      businessName={businessName}
      payee={check.payee}
      defaultDate={todayStr()}
      amount={check.amount}
      memo={check.memo}
      voucherDetail={check.voucherDetail}
      paymentControl={{scope:'SERVICES',services,keys:selected.map(s=>'SERVICES|'+s.id)}}
      onClose={()=>setCheckReady(false)}
    />;
  }
  return (
    <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,.45)',zIndex:63,display:'flex',justifyContent:'center',alignItems:'center',padding:16}}>
      <Card style={{width:800,maxWidth:'95vw',maxHeight:'90vh',overflowY:'auto',padding:24}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,marginBottom:16}}>
          <div>
            <div style={{fontSize:19,fontWeight:700}}>One Check for Multiple Invoices</div>
            <div style={{fontSize:12,color:'#64748B',marginTop:4}}>Select FINAL invoices for one supplier. One check will show the combined net amount.</div>
          </div>
          <button type="button" onClick={onClose} style={iconBtn}><X size={16}/></button>
        </div>
        <label style={{display:'block',fontWeight:600,fontSize:13,marginBottom:5}}>Supplier / Contractor</label>
        <select style={{width:'100%',padding:9,marginBottom:16,border:'1px solid #CBD5E1',borderRadius:6}} value={supplier} onChange={e=>chooseSupplier(e.target.value)}>
          <option value="">Select supplier</option>
          {suppliers.map(name=><option key={name} value={name}>{name}</option>)}
        </select>
        {supplier && <>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}}>
            <strong style={{fontSize:13}}>Available invoices</strong>
            <button style={iconBtn} onClick={()=>setSelectedIds(selectedIds.length===invoices.length?[]:invoices.map(s=>s.id))}>{selectedIds.length===invoices.length?'Clear selection':'Select all'}</button>
          </div>
          <div style={{overflowX:'auto',border:'1px solid #E2E8F0',borderRadius:6}}>
            <div className="tbs-table-scroll" tabIndex={0}>
<table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
              <thead><tr style={{background:'#17365D',color:'#fff',textAlign:'left'}}>
                <th style={{padding:9}}>Select</th><th style={{padding:9}}>Invoice #</th><th style={{padding:9}}>Date</th>
                <th style={{padding:9,textAlign:'right'}}>Gross</th><th style={{padding:9,textAlign:'right'}}>Retention</th>
                <th style={{padding:9,textAlign:'right'}}>Net Payment</th>
              </tr></thead>
              <tbody>{invoices.map(s=><tr key={s.id} style={{borderBottom:'1px solid #E2E8F0'}}>
                <td style={{padding:9}}><input type="checkbox" checked={selectedIds.includes(s.id)} onChange={()=>toggle(s.id)}/></td>
                <td style={{padding:9}}>{s.invoiceNumber}</td><td style={{padding:9}}>{s.date}</td>
                <td style={{padding:9,textAlign:'right'}}>{money(serviceCalc(s).gross)}</td>
                <td style={{padding:9,textAlign:'right'}}>{money(s.retentionAmount)}</td>
                <td style={{padding:9,textAlign:'right',fontWeight:600}}>{money(s.netPay)}</td>
              </tr>)}</tbody>
            </table>
</div>
          </div>
          <div style={{background:'#F2F5FA',padding:14,marginTop:14,borderRadius:6,display:'flex',justifyContent:'space-between',alignItems:'center'}}>
            <span>{selected.length} invoices selected</span><strong style={{fontSize:18,color:'#17365D'}}>Check total: {money(selectedTotal)}</strong>
          </div>
        </>}
        {!suppliers.length && <div style={{fontSize:13,color:'#6B7280'}}>There are no FINAL supplier invoices with an invoice number and positive balance to select.</div>}
        <p style={{fontSize:12,color:'#64748B',lineHeight:1.5}}>
          Printing does not mark invoices as paid or create a bank transaction. Record the actual check payment separately to avoid duplicate accounting entries.
        </p>
        {error && <div style={{fontSize:12,color:'#B91C1C',marginBottom:10}}>{error}</div>}
        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <button style={iconBtn} onClick={onClose}>Cancel</button>
          <button style={{padding:'9px 16px',border:0,borderRadius:6,color:'#fff',background:selected.length>=2?'#17365D':'#94A3B8',cursor:selected.length>=2?'pointer':'default'}} disabled={selected.length<2} onClick={prepareCheck}>Create Consolidated Check</button>
        </div>
      </Card>
    </div>
  );
}

function ReceiptRegisterModal({ services, businessName, sendingEmail, replyToEmail, onClose }) {
  const serviceDates = services.map(s => s.date).filter(Boolean).sort();
  const [dateFrom, setDateFrom] = useState(serviceDates[0] || '');
  const [dateTo, setDateTo] = useState(serviceDates[serviceDates.length - 1] || '');
  const [sendTo, setSendTo] = useState('');
  const [sending, setSending] = useState(false);
  const [sendMsg, setSendMsg] = useState('');

  const receiptPeriodOptions = useMemo(() => {
    const uniqueDates = Array.from(new Set(services.map(s => s.date).filter(Boolean))).sort().reverse();
    const months = Array.from(new Set(uniqueDates.map(d => d.slice(0, 7)))).sort().reverse();

    const monthOptions = months.map(m => {
      const [y, mo] = m.split('-');
      const lastDay = new Date(Number(y), Number(mo), 0).getDate();
      return {
        value: `month:${m}`,
        label: new Date(Number(y), Number(mo) - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' }),
        from: `${m}-01`,
        to: `${m}-${String(lastDay).padStart(2, '0')}`,
      };
    });

    const dateOptions = uniqueDates.map(d => ({
      value: `date:${d}`,
      label: d,
      from: d,
      to: d,
    }));

    return { monthOptions, dateOptions };
  }, [services]);

  function applyReceiptPeriod(value) {
    if (!value) return;
    const allOptions = [...receiptPeriodOptions.monthOptions, ...receiptPeriodOptions.dateOptions];
    const opt = allOptions.find(o => o.value === value);
    if (!opt) return;
    setDateFrom(opt.from);
    setDateTo(opt.to);
    setSendMsg('');
  }

  const rows = useMemo(() => {
    return services
      .filter(s => (!dateFrom || s.date >= dateFrom) && (!dateTo || s.date <= dateTo))
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [services, dateFrom, dateTo]);

  const totals = rows.reduce((t, s) => {
    const c = serviceCalc(s);
    return {
      hours: t.hours + (Number(s.hours) || 0), tipsNet: t.tipsNet + c.tipsNet, gross: t.gross + c.gross,
      retention: t.retention + (Number(s.retentionAmount) || 0), ivu: t.ivu + c.ivuAmount, subtotal: t.subtotal + c.subtotal,
      reimbursement: t.reimbursement + (Number(s.reimbursement) || 0), netPay: t.netPay + c.netPay,
    };
  }, { hours: 0, tipsNet: 0, gross: 0, retention: 0, ivu: 0, subtotal: 0, reimbursement: 0, netPay: 0 });

  const periodLabel = dateFrom || dateTo
    ? `${dateFrom || 'Beginning'} to ${dateTo || 'Present'}`
    : 'All dates';

  function clearPeriod() {
    setDateFrom('');
    setDateTo('');
    setSendMsg('');
  }

  async function handleSend() {
    if (!sendTo.trim()) { setSendMsg('Enter a recipient email.'); return; }
    if (rows.length === 0) { setSendMsg('No service entries match the selected period.'); return; }
    setSending(true);
    setSendMsg('');
    try {
      const filePeriod = `${dateFrom || 'all'}_${dateTo || 'all'}`;
      const pdfBase64 = await generatePdfBase64FromElement('invoice-content-only', `Receipt_Register_${filePeriod}.pdf`, { businessName, periodLabel });
      const text = `Hi,\n\nAttached is the Receipt Register for ${periodLabel}.\n\nEntries: ${rows.length}\nTotal Net Pay: ${money(totals.netPay)}\n\nThank you,\n\n${businessName}`;
      const from = sendingEmail ? `${businessName} <${sendingEmail}>` : undefined;
      const replyTo = replyToEmail || undefined;
      await sendInvoiceViaResend({
        to: sendTo.trim(),
        subject: `Receipt Register — ${periodLabel}`,
        text,
        pdfBase64,
        filename: `Receipt_Register_${filePeriod}.pdf`,
        from,
        replyTo
      });
      setSendMsg(`Sent to ${sendTo.trim()}.`);
    } catch (err) {
      setSendMsg('Could not send: ' + err.message);
    } finally {
      setSending(false);
    }
  }

  function exportCSV() {
    if (rows.length === 0) { setSendMsg('No service entries match the selected period.'); return; }
    let csv = 'Resource,Resource Type,Invoice #,Date,Hours,Pay Rate,Tips,Gross,Retention,IVU %,IVU Amount,Sub-Total,Reimbursement,Net Pay,Status\n';
    const esc = v => `"${String(v).replace(/"/g, '""')}"`;
    rows.forEach(s => {
      const c = serviceCalc(s);
      csv += [esc(s.employeeName), esc(resourceTypeLabel(s.resourceType)), esc(s.invoiceNumber || ''), s.date, Number(s.hours || 0).toFixed(2), Number(s.payRate || 0).toFixed(2), c.tipsNet.toFixed(2), c.gross.toFixed(2),
        Number(s.retentionAmount || 0).toFixed(2), c.ivuPct.toFixed(2), c.ivuAmount.toFixed(2), c.subtotal.toFixed(2), Number(s.reimbursement || 0).toFixed(2), c.netPay.toFixed(2), s.status].join(',') + '\n';
    });
    csv += `TOTAL,,,,${totals.hours.toFixed(2)},,${totals.tipsNet.toFixed(2)},${totals.gross.toFixed(2)},${totals.retention.toFixed(2)},,${totals.ivu.toFixed(2)},${totals.subtotal.toFixed(2)},${totals.reimbursement.toFixed(2)},${totals.netPay.toFixed(2)},\n`;
    exportLegacyReportCsv(csv,`Receipt_Register_${dateFrom || 'all'}_${dateTo || 'all'}`,'xlsx',businessName+' — Receipt Register');
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }} className="no-print-overlay">
      <div style={{ background: '#fff', width: 980, maxHeight: '88vh', overflow: 'auto', borderRadius: 8, padding: 28 }} id="invoice-print-area">
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 8 }} className="print-hide">
          <div style={{ fontWeight: 700, fontSize: 18 }}>Receipt Register</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={exportCSV} style={iconBtn}>Export Excel</button>
            <button onClick={() => rows.length ? previewNativePdf(() => registerPdfFromElement('invoice-content-only', 'Receipt_Register.pdf', { businessName, periodLabel }), 'Receipt_Register.pdf', setSendMsg) : setSendMsg('No service entries match the selected period.')} style={{ ...iconBtn, display: 'flex', gap: 6 }}><Printer size={14} /> Print / PDF</button>
            <button onClick={onClose} style={iconBtn}><X size={14} /></button>
          </div>
        </div>

        <div className="print-hide" style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap', padding: 10, background: '#F7F8FA', borderRadius: 6, marginBottom: 12 }}>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block', marginBottom: 3 }}>Available period</label>
            <select defaultValue="" onChange={e => applyReceiptPeriod(e.target.value)}>
              <option value="">Custom range...</option>
              {receiptPeriodOptions.monthOptions.length > 0 && (
                <optgroup label="Months">
                  {receiptPeriodOptions.monthOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </optgroup>
              )}
              {receiptPeriodOptions.dateOptions.length > 0 && (
                <optgroup label="Available dates">
                  {receiptPeriodOptions.dateOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </optgroup>
              )}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block', marginBottom: 3 }}>From</label>
            <input type="date" value={dateFrom} onChange={e => { setDateFrom(e.target.value); setSendMsg(''); }} />
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block', marginBottom: 3 }}>To</label>
            <input type="date" value={dateTo} onChange={e => { setDateTo(e.target.value); setSendMsg(''); }} />
          </div>
          <button onClick={clearPeriod} style={iconBtn}>All dates</button>
          <span style={{ fontSize: 12, color: '#6B7280', paddingBottom: 6 }}>{rows.length} entr{rows.length === 1 ? 'y' : 'ies'} selected</span>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 20 }} className="print-hide">
          <input placeholder="Send to email…" style={{ width: 220 }} value={sendTo} onChange={e => setSendTo(e.target.value)} />
          <button onClick={handleSend} disabled={sending || rows.length === 0} style={{ background: rows.length ? '#17365D' : '#A9B4C2', color: '#fff', border: 'none', borderRadius: 6, padding: '6px 12px', cursor: sending || !rows.length ? 'default' : 'pointer', fontSize: 13 }}>
            {sending ? 'Sending…' : 'Send Register'}
          </button>
          {sendMsg && <span style={{ fontSize: 12, color: (sendMsg.startsWith('Sent') || sendMsg.startsWith('Accepted')) ? '#0F6E56' : '#B00020' }}>{sendMsg}</span>}
        </div>

        <div id="invoice-content-only" className="tbs-register-document">
        <ReportHeader businessName={businessName} reportName="Receipt Register" periodStart={dateFrom || rows[0]?.date} periodEnd={dateTo || rows[rows.length - 1]?.date} logoUrl={null} />
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 11.5, borderCollapse: 'collapse', marginBottom: 16 }}>
          <thead><tr style={{ borderBottom: '1px solid #999', textAlign: 'left' }}>
            <th style={{ padding: '4px 4px' }}>Resource</th>
            <th style={{ padding: '4px' }}>Resource Type</th>
            <th style={{ padding: '4px' }}>Invoice #</th>
            <th style={{ padding: '4px' }}>Date</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Hours</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Pay Rate</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Tips</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Gross</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Retention</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>IVU</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Sub-Total</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Reimb.</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Net Pay</th>
            <th style={{ padding: '4px' }}>Status</th>
          </tr></thead>
          <tbody>
            {rows.map(s => {
              const c = serviceCalc(s);
              return (
                <tr key={s.id} style={{ borderBottom: '1px solid #eee' }}>
                  <td style={{ padding: '4px 4px' }}>{s.employeeName}</td>
                  <td style={{ padding: '4px' }}>{resourceTypeLabel(s.resourceType)}</td>
                  <td style={{ padding: '4px' }}>{s.invoiceNumber || '—'}</td>
                  <td style={{ padding: '4px' }}>{s.date}</td>
                  <td style={{ padding: '4px', textAlign: 'right' }}>{Number(s.hours || 0).toFixed(2)}</td>
                  <td style={{ padding: '4px', textAlign: 'right' }}>{money(s.payRate)}</td>
                  <td style={{ padding: '4px', textAlign: 'right' }}>{money(c.tipsNet)}</td>
                  <td style={{ padding: '4px', textAlign: 'right' }}>{money(c.gross)}</td>
                  <td style={{ padding: '4px', textAlign: 'right' }}>{money(s.retentionAmount)}</td>
                  <td style={{ padding: '4px', textAlign: 'right' }}>{formatPercentage(c.ivuPct)} / {money(c.ivuAmount)}</td>
                  <td style={{ padding: '4px', textAlign: 'right' }}>{money(c.subtotal)}</td>
                  <td style={{ padding: '4px', textAlign: 'right' }}>{money(s.reimbursement)}</td>
                  <td style={{ padding: '4px', textAlign: 'right', fontWeight: 700 }}>{money(c.netPay)}</td>
                  <td style={{ padding: '4px' }}>{s.status}</td>
                </tr>
              );
            })}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr style={{ borderTop: '2px solid #333', fontWeight: 700 }}>
                <td style={{ padding: '4px 4px' }}>Total ({rows.length})</td>
                <td></td>
                <td></td>
                <td></td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{totals.hours.toFixed(2)}</td>
                <td></td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.tipsNet)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.gross)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.retention)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.ivu)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.subtotal)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.reimbursement)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.netPay)}</td>
                <td></td>
              </tr>
            </tfoot>
          )}
        </table>
</div>
        {rows.length === 0 && <div style={{ padding: 14, color: '#6B7280', fontSize: 13 }}>No service entries match the selected period.</div>}
        </div>
      </div>
      <style>{`.tbs-register-document table { border-collapse: collapse; width: 100%; } .tbs-register-document table thead tr { background: #3B3F45; color: #fff; border-bottom: 0 !important; } .tbs-register-document table thead th { padding: 10px 6px !important; font-weight: 700; } .tbs-register-document table tbody tr:nth-child(even) { background: #F7F9FB; } .tbs-register-document table tbody td { padding: 7px 6px !important; border-bottom: 1px solid #E6EAF0; } .tbs-register-document table tfoot tr { background: #E8EEF5; color: #17365D; } .tbs-register-document table tfoot td { padding: 10px 6px !important; font-weight: 700; } @media print { .no-print-overlay { position: static !important; background: none !important; } .print-hide { display: none !important; } body * { visibility: hidden; } #invoice-print-area, #invoice-print-area * { visibility: visible; } #invoice-print-area { position: absolute; left: 0; top: 0; width: 100%; } }`}</style>
    </div>
  );
}

function ServiceReceiptModal({ service, employees, businessName, logoDataUri, sendingEmail, replyToEmail, onClose }) {
  const c = serviceCalc(service);
  const emp = employees.find(e => e.name === service.employeeName);
  const recipientEmail = resolveReceiptEmail(service, emp);
  const showHours = Number(service.hours) > 0;
  const [sending, setSending] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [sendMsg, setSendMsg] = useState('');

  async function handlePrint() {
    // Open the print preview synchronously with the user's click so popup
    // blockers do not break PDF printing after jsPDF finishes loading.
    const preview = window.open('about:blank', '_blank');
    if (preview) {
      preview.opener = null;
      preview.document.title = 'Preparing payment receipt';
      preview.document.body.textContent = 'Preparing the payment receipt PDF…';
    }
    setPrinting(true);
    setSendMsg('');
    try {
      // Reuse the SAME one-page data-driven PDF used for the emailed receipt.
      // Never print the fixed / scrollable Services dialog: it can cause
      // extra empty pages and blank content in Chrome's print layout.
      const JsPdf = await loadJsPdf();
      const doc = drawSinglePagePaymentPdf(JsPdf, serviceReceiptPdfModel({
        service, calculations: c, businessName, logoDataUri,
      }));
      if (doc.getNumberOfPages() !== 1) {
        throw new Error('The receipt PDF did not fit on one page.');
      }
      const blob = doc.output('blob');
      if (!blob || blob.size < 950) {
        throw new Error('The receipt PDF was empty; printing was cancelled.');
      }
      const url = URL.createObjectURL(blob);
      if (preview && !preview.closed) {
        // Browser-native PDF viewer supports Print or Save as PDF on one sheet.
        preview.location.replace(url);
      } else {
        // Popup-blocker fallback: download the actual PDF rather than
        // falling back to printing the scrollable Services dialog.
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = 'Receipt_' + String(service.employeeName || 'Services').replace(/[^a-z0-9_-]/gi, '_') + '_' + service.date + '.pdf';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setSendMsg('The browser blocked the print preview; the one-page PDF was downloaded instead.');
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 120000);
    } catch (err) {
      if (preview && !preview.closed) preview.close();
      setSendMsg('Could not prepare receipt PDF: ' + err.message);
    } finally {
      setPrinting(false);
    }
  }

  async function handleSend() {
    if (!recipientEmail || !isValidReceiptEmail(recipientEmail)) {
      setSendMsg('Add a valid Receipt email to this entry in Services (Edit), then retry.');
      return;
    }
    setSending(true);
    setSendMsg('');
    try {
      const pdfBase64 = await generatePersonalPaymentPdfBase64(serviceReceiptPdfModel({
        service, calculations: c, businessName, logoDataUri,
      }));
      const result = await sendServiceReceipt({ serviceId: service.id, pdfBase64 });
      setSendMsg(`Accepted for delivery to ${result.to}.`);
    } catch (err) {
      setSendMsg('Could not send: ' + err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }} className="no-print-overlay">
      <div style={{ background: '#fff', width: 480, maxHeight: '90vh', overflow: 'auto', borderRadius: 8, padding: 32 }} id="invoice-print-area">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }} className="print-hide">
          <div style={{ fontWeight: 700, fontSize: 18 }}>Receipt — {service.employeeName}</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {sendMsg && <span style={{ fontSize: 12, color: (sendMsg.startsWith('Sent') || sendMsg.startsWith('Accepted')) ? '#0F6E56' : '#B00020', maxWidth: 180 }}>{sendMsg}</span>}
            <button onClick={handleSend} disabled={sending} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '6px 12px', cursor: sending ? 'default' : 'pointer', fontSize: 13 }}>
              {sending ? 'Sending…' : 'Send Receipt'}
            </button>
            <button onClick={handlePrint} disabled={printing || sending} style={{ ...iconBtn, display: 'flex', gap: 6 }}><Printer size={14} /> {printing ? 'Preparing PDF…' : 'Print / Save PDF'}</button>
            <button onClick={onClose} style={iconBtn}><X size={14} /></button>
          </div>
        </div>

        <div id="invoice-content-only">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
            <div>{logoDataUri && <img src={logoDataUri} alt={businessName} style={{ height: 56 }} />}</div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 20, letterSpacing: 1, color: '#1F2933' }}>PAYMENT RECEIPT</div>
              <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>{businessName}</div>
            </div>
          </div>
          <div style={{ borderTop: '1px solid #D8DCE1', marginBottom: 16 }} />

          <div style={{ fontSize: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span style={{ color: '#6B7280' }}>Nombre</span><span style={{ fontWeight: 700 }}>{service.employeeName}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span style={{ color: '#6B7280' }}>Tipo de recurso</span><span style={{ fontWeight: 700 }}>{resourceTypeLabel(service.resourceType)}</span></div>
            {service.invoiceNumber && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span style={{ color: '#6B7280' }}>Número de factura</span><span style={{ fontWeight: 700 }}>{service.invoiceNumber}</span></div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span style={{ color: '#6B7280' }}>Fecha de pago</span><span style={{ fontWeight: 700 }}>{service.date}</span></div>
            {showHours && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span style={{ color: '#6B7280' }}>Horas</span><span>{formatDecimal(service.hours)}</span></div>}
            {showHours && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span style={{ color: '#6B7280' }}>Pay rate</span><span>{money(service.payRate)}</span></div>}
            {c.tipsNet > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span style={{ color: '#6B7280' }}>Tips</span><span>{money(c.tipsNet)}</span></div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid #E2E5E9', marginTop: 6, fontWeight: 700 }}><span>Gross</span><span>{money(c.gross)}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span style={{ color: '#6B7280' }}>Retention</span><span>-{money(service.retentionAmount)}</span></div>
            {c.ivuAmount > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span style={{ color: '#6B7280' }}>IVU ({formatPercentage(c.ivuPct)})</span><span>+{money(c.ivuAmount)}</span></div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span style={{ color: '#6B7280' }}>Sub-Total</span><span>{money(c.subtotal)}</span></div>
            {Number(service.reimbursement) > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}><span style={{ color: '#6B7280' }}>Reembolso</span><span>+{money(service.reimbursement)}</span></div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '2px solid #1F2933', marginTop: 10, paddingTop: 10, fontWeight: 700, fontSize: 16 }}><span>Net-Pay</span><span>{money(c.netPay)}</span></div>
          </div>
        </div>
      </div>
      <style>{`@media print {
        @page { size: letter portrait; margin: 0.5in; }
        .no-print-overlay { position: static !important; background: transparent !important; display: block !important; }
        .print-hide { display: none !important; }
        body * { visibility: hidden !important; }
        #invoice-print-area, #invoice-print-area * { visibility: visible !important; }
        #invoice-print-area { position: absolute !important; left: 0 !important; top: 0 !important;
          max-height: none !important; height: auto !important; overflow: visible !important;
          width: 100% !important; max-width: 100% !important; box-sizing: border-box !important; padding: 0 !important; }
        #invoice-content-only { break-inside: avoid !important; page-break-inside: avoid !important; }
      }`}</style>
    </div>
  );
}

function ProductsView({ products, setProducts, invoices = [] }) {
  const [form, setForm] = useState({ name: '', description: '', price: '' });
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({ name: '', description: '', price: '' });

  function addProduct() {
    if (!form.name.trim()) { setError('Enter a name.'); return; }
    if (!form.price || Number(form.price) < 0) { setError('Enter a price.'); return; }
    setError('');
    setProducts(prev => [...prev, { id: uid(), name: form.name.trim(), description: form.description.trim(), price: Number(form.price), active: true }]);
    setForm({ name: '', description: '', price: '' });
  }
  function startEdit(p) { setEditingId(p.id); setEditDraft({ name: p.name, description: p.description || '', price: p.price }); }
  function saveEdit(id) {
    setProducts(prev => prev.map(p => p.id === id ? { ...p, ...editDraft, price: Number(editDraft.price) } : p));
    setEditingId(null);
  }
  function toggleActive(p) { setProducts(prev => prev.map(x => x.id === p.id ? { ...x, active: !x.active } : x)); }
  const [prodSort, setProdSort] = useState({ column: null, dir: 'asc' });
  function toggleProdSort(column) {
    setProdSort(prev => prev.column === column ? { column, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { column, dir: 'asc' });
  }
  const sortedProducts = useMemo(() => {
    if (!prodSort.column) return products;
    return products.slice().sort((a, b) => {
      let cmp = 0;
      if (prodSort.column === 'name') cmp = a.name.localeCompare(b.name);
      else if (prodSort.column === 'description') cmp = (a.description || '').localeCompare(b.description || '');
      else if (prodSort.column === 'price') cmp = a.price - b.price;
      else if (prodSort.column === 'active') cmp = (a.active === b.active) ? 0 : (a.active ? -1 : 1);
      return prodSort.dir === 'asc' ? cmp : -cmp;
    });
  }, [products, prodSort]);
  function removeProduct(id) {
    if (!window.confirm('Delete this product/service? This will not change past invoices.')) return;
    setProducts(prev => prev.filter(p => p.id !== id));
  }

  return (
    <div>
      <h2 style={{ margin: '0 0 16px' }}>Products & Services</h2>
      <ProductsBillingPanel products={products} invoices={invoices} />
      <Card style={{ marginBottom: 20 }}>
        <div style={{ fontWeight: 600, marginBottom: 10 }}>Add product or service</div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Name</label>
            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></div>
          <div style={{ flex: 1, minWidth: 200 }}><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Description (optional)</label>
            <input style={{ width: '100%' }} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} /></div>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Default price</label>
            <DecimalInput type="number" step="0.01" style={{ width: 120 }} value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} /></div>
          <button onClick={addProduct} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>
            <Plus size={15} /> Add
          </button>
        </div>
        {error && <div style={{ color: '#B00020', fontSize: 13, marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}><AlertCircle size={14} />{error}</div>}
      </Card>

      <Card>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
          <thead><tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
            <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleProdSort('name')}>Name {prodSort.column === 'name' ? (prodSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
            <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleProdSort('description')}>Description {prodSort.column === 'description' ? (prodSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
            <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleProdSort('price')}>Default price {prodSort.column === 'price' ? (prodSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
            <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleProdSort('active')}>Status {prodSort.column === 'active' ? (prodSort.dir === 'asc' ? '▲' : '▼') : ''}</th><th></th>
          </tr></thead>
          <tbody>
            {sortedProducts.map(p => (
              <tr key={p.id} style={{ borderBottom: '1px solid #F0F1F3' }}>
                {editingId === p.id ? (
                  <>
                    <td style={{ padding: '6px 4px' }}><input value={editDraft.name} onChange={e => setEditDraft(d => ({ ...d, name: e.target.value }))} /></td>
                    <td style={{ padding: '6px 4px' }}><input style={{ width: '100%' }} value={editDraft.description} onChange={e => setEditDraft(d => ({ ...d, description: e.target.value }))} /></td>
                    <td style={{ padding: '6px 4px' }}><DecimalInput type="number" step="0.01" style={{ width: 100 }} value={editDraft.price} onChange={e => setEditDraft(d => ({ ...d, price: e.target.value }))} /></td>
                    <td style={{ padding: '6px 4px' }}>{p.active ? 'Active' : 'Inactive'}</td>
                    <td style={{ padding: '6px 4px', display: 'flex', gap: 4 }}>
                      <button onClick={() => saveEdit(p.id)} style={iconBtn}><Check size={14} /></button>
                      <button onClick={() => setEditingId(null)} style={iconBtn}><X size={14} /></button>
                    </td>
                  </>
                ) : (
                  <>
                    <td style={{ padding: '6px 4px' }}>{p.name}</td>
                    <td style={{ padding: '6px 4px', color: '#6B7280' }}>{p.description}</td>
                    <td style={{ padding: '6px 4px' }}>{money(p.price)}</td>
                    <td style={{ padding: '6px 4px' }}>{p.active ? 'Active' : 'Inactive'}</td>
                    <td style={{ padding: '6px 4px', display: 'flex', gap: 4 }}>
                      <button onClick={() => startEdit(p)} style={iconBtn}>Edit</button>
                      <button onClick={() => toggleActive(p)} style={iconBtn}>{p.active ? 'Deactivate' : 'Activate'}</button>
                      <button onClick={() => removeProduct(p.id)} style={iconBtn}><Trash2 size={14} /></button>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
</div>
        {products.length === 0 && <div style={{ fontSize: 14, color: '#6B7280', padding: 8 }}>No products or services yet.</div>}
      </Card>
    </div>
  );
}

function InvoiceSettingsPanel({ businessName, sendingEmail, logoDataUri, replyToEmail, invoiceLanguage, businessPhone, invoicePrefix, invoiceNumberPadding, onSave, saving, onClose }) {
  const [email, setEmail] = useState(sendingEmail || '');
  const [logo, setLogo] = useState(logoDataUri || '');
  const [replyTo, setReplyTo] = useState(replyToEmail || '');
  const [language, setLanguage] = useState(invoiceLanguage || 'en');
  const [phone, setPhone] = useState(businessPhone || '');
  const [prefix, setPrefix] = useState(invoicePrefix || 'TBS');
  const [padding, setPadding] = useState(invoiceNumberPadding || 4);
  const [error, setError] = useState('');

  function handleLogoFile(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Please choose an image file.'); return; }
    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const targetW = 420;
        const ratio = Math.min(1, targetW / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = img.width * ratio;
        canvas.height = img.height * ratio;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setLogo(canvas.toDataURL('image/png'));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  return (
    <Card style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ fontWeight: 600 }}>Invoice Settings for {businessName}</div>
        <button onClick={onClose} style={iconBtn}><X size={14} /></button>
      </div>
      <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
        <div>
          <label style={{ fontSize: 13, color: '#6B7280', display: 'block', marginBottom: 4 }}>Sending email (for "Send Invoice")</label>
          <input style={{ width: 260 }} placeholder="invoices@thisclient.com" value={email} onChange={e => setEmail(e.target.value)} />
          <div style={{ fontSize: 12, color: '#6B7280', marginTop: 4, maxWidth: 300 }}>
            Only works once this domain is verified in Resend — otherwise sends fall back to the default address. Leave blank for Gmail/Outlook clients (use Reply-To instead).
          </div>
        </div>
        <div>
          <label style={{ fontSize: 13, color: '#6B7280', display: 'block', marginBottom: 4 }}>Reply-To (optional)</label>
          <input style={{ width: 260 }} placeholder="e.g. brunoairservices@gmail.com" value={replyTo} onChange={e => setReplyTo(e.target.value)} />
          <div style={{ fontSize: 12, color: '#6B7280', marginTop: 4, maxWidth: 300 }}>
            Any address works here, including Gmail/Outlook — replies go here even though the email is sent from the address above.
          </div>
        </div>
        <div>
          <label style={{ fontSize: 13, color: '#6B7280', display: 'block', marginBottom: 4 }}>Invoice language</label>
          <select value={language} onChange={e => setLanguage(e.target.value)}>
            <option value="en">English</option>
            <option value="es">Español</option>
          </select>
        </div>
        <div>
          <label style={{ fontSize: 13, color: '#6B7280', display: 'block', marginBottom: 4 }}>Business phone (optional)</label>
          <input style={{ width: 160 }} placeholder="787-613-7994" value={phone} onChange={e => setPhone(e.target.value)} />
        </div>
        <div>
          <label style={{ fontSize: 13, color: '#6B7280', display: 'block', marginBottom: 4 }}>Invoice number prefix</label>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input style={{ width: 80 }} placeholder="TBS" value={prefix} onChange={e => setPrefix(e.target.value.toUpperCase())} />
            <span style={{ fontSize: 13, color: '#6B7280' }}>-</span>
            <select value={padding} onChange={e => setPadding(Number(e.target.value))}>
              <option value={3}>001</option>
              <option value={4}>0001</option>
              <option value={5}>00001</option>
            </select>
          </div>
        </div>
        <div>
          <label style={{ fontSize: 13, color: '#6B7280', display: 'block', marginBottom: 4 }}>Logo (shown on invoices)</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {logo && <img src={logo} alt="Logo preview" style={{ height: 48, border: '1px solid #E2E5E9', borderRadius: 4, padding: 4 }} />}
            <input type="file" accept="image/*" onChange={handleLogoFile} />
            {logo && <button onClick={() => setLogo('')} style={iconBtn}>Remove</button>}
          </div>
        </div>
      </div>
      {error && <div style={{ color: '#B00020', fontSize: 13, marginTop: 8 }}>{error}</div>}
      <div style={{ marginTop: 14 }}>
        <button onClick={() => onSave({ sendingEmail: email.trim(), logoDataUri: logo, replyToEmail: replyTo.trim(), invoiceLanguage: language, businessPhone: phone.trim(), invoicePrefix: prefix.trim() || 'TBS', invoiceNumberPadding: padding })} disabled={saving}
          style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 16px', cursor: saving ? 'default' : 'pointer' }}>
          {saving ? 'Saving…' : 'Save settings'}
        </button>
      </div>
    </Card>
  );
}


function InvoicesView({ invoices, setInvoices, customers, transactions, setTransactions, confirmTransactionImpact, accounts, reconciliations, invoiceTotal, invoiceSubtotal, invoiceRevenueSubtotal, invoiceReimbursableSubtotal, invoiceRetentionBase, invoiceIvuBase, onPrint, businessName, products, sendingEmail, logoDataUri, replyToEmail, invoiceLanguage, businessPhone, invoicePrefix, invoiceNumberPadding, onSaveInvoiceSettings, savingInvoiceSettings, clients = [], isStaff = false }) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(blankInvoice());
  const [error, setError] = useState('');
  const [payingId, setPayingId] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayStr());
  const [payMethod, setPayMethod] = useState('');
  const [paySourceGL, setPaySourceGL] = useState('');
  const [editingPaymentId, setEditingPaymentId] = useState(null);
  const [payError, setPayError] = useState('');
  const [filters, setFilters] = useState({ search: '', amount: '', dateFrom: '', dateTo: '', status: '' });
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState([]);
  const [syncingInvoiceId, setSyncingInvoiceId] = useState(null);

  const filteredInvoices = useMemo(() => {
    return invoices.filter(inv => {
      if (filters.search.trim()) {
        const q = filters.search.trim().toUpperCase();
        if (!inv.number.toUpperCase().includes(q) && !inv.client.toUpperCase().includes(q)) return false;
      }
      if (filters.amount.trim()) {
        const amountText = filters.amount.trim().replace(/[$,\s]/g, '');
        const wanted = Number(amountText);
        if (!amountText || !Number.isFinite(wanted) || !/^\d+(?:\.\d{0,2})?$/.test(amountText) || Math.round(invoiceTotal(inv) * 100) !== Math.round(wanted * 100)) return false;
      }
      if (filters.dateFrom && inv.date < filters.dateFrom) return false;
      if (filters.dateTo && inv.date > filters.dateTo) return false;
      if (filters.status && inv.status !== filters.status) return false;
      return true;
    });
  }, [invoices, filters, invoiceTotal]);
  const filtersActive = filters.search.trim() || filters.amount.trim() || filters.dateFrom || filters.dateTo || filters.status;
  const monthYearOptions = useMemo(() => {
    const months = new Set();
    invoices.forEach(inv => months.add(inv.date.slice(0, 7)));
    return Array.from(months).sort().reverse().map(m => {
      const [y, mo] = m.split('-');
      const label = new Date(Number(y), Number(mo) - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
      const first = `${m}-01`;
      const lastDay = new Date(Number(y), Number(mo), 0).getDate();
      const last = `${m}-${String(lastDay).padStart(2, '0')}`;
      return { value: m, label, first, last };
    });
  }, [invoices]);
  function applyMonthYear(value) {
    if (!value) return;
    const opt = monthYearOptions.find(o => o.value === value);
    if (opt) setFilters(f => ({ ...f, dateFrom: opt.first, dateTo: opt.last }));
  }
  const filteredTotal = filteredInvoices.reduce((s, inv) => s + invoiceTotal(inv), 0);
  const [invSort, setInvSort] = useState({ column: null, dir: 'asc' });
  function toggleInvSort(column) {
    setInvSort(prev => prev.column === column ? { column, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { column, dir: 'asc' });
  }
  const sortedInvoices = useMemo(() => {
    const arr = filteredInvoices.slice().reverse();
    if (!invSort.column) return arr;
    const sorted = arr.slice().sort((a, b) => {
      let cmp = 0;
      if (invSort.column === 'number') cmp = a.number.localeCompare(b.number);
      else if (invSort.column === 'client') cmp = a.client.localeCompare(b.client);
      else if (invSort.column === 'date') cmp = a.date.localeCompare(b.date);
      else if (invSort.column === 'subtotal') cmp = invoiceSubtotal(a) - invoiceSubtotal(b);
      else if (invSort.column === 'total') cmp = invoiceTotal(a) - invoiceTotal(b);
      else if (invSort.column === 'status') cmp = a.status.localeCompare(b.status);
      return invSort.dir === 'asc' ? cmp : -cmp;
    });
    return sorted;
  }, [filteredInvoices, invSort]);
  const filteredSubtotal = filteredInvoices.reduce((s, inv) => s + invoiceSubtotal(inv), 0);
  const filteredBalance = filteredInvoices.reduce((s, inv) => s + invoiceTotal(inv) - (inv.paid || 0), 0);

  const [agingAsOf, setAgingAsOf] = useState(todayStr());
  function invoiceOutstandingAsOf(inv, cutoff) {
    if (!inv.date || inv.date > cutoff) return null;
    return Math.max(0, Math.round((invoiceTotal(inv) - invoicePaidAsOfDate(inv, cutoff)) * 100) / 100);
  }
  const filteredBalanceAsOf = filteredInvoices.reduce(
    (sum, inv) => sum + (invoiceOutstandingAsOf(inv, agingAsOf) || 0), 0
  );
  function invoiceAgeDays(inv, asOfDate = todayStr()) {
    if (!inv?.date) return 0;
    const invoiceDate = new Date(`${inv.date}T00:00:00Z`);
    const cutoff = new Date(`${asOfDate}T00:00:00Z`);
    return Math.max(0, Math.round((cutoff - invoiceDate) / 86400000));
  }

  function agingBucket(inv, asOfDate = todayStr()) {
    const days = invoiceAgeDays(inv, asOfDate);
    if (days <= 30) return '30 days or less';
    if (days <= 60) return '31–60 days';
    if (days <= 90) return '61–90 days';
    return '91+ days';
  }

  // Aging is a historical snapshot: later payments cannot reduce a prior period.
  const agingRows = useMemo(() => invoices
    .filter(inv => inv.date && inv.date <= agingAsOf)
    .map(inv => {
      const total = invoiceTotal(inv);
      const paidAtCutoff = invoicePaidAsOfDate(inv, agingAsOf);
      const balance = invoiceOutstandingAsOf(inv, agingAsOf);
      return { inv, total, paidAtCutoff, balance, days: invoiceAgeDays(inv, agingAsOf), bucket: agingBucket(inv, agingAsOf) };
    })
    .filter(row => row.balance >= 0.01)
    .sort((a, b) => a.inv.date.localeCompare(b.inv.date) || a.inv.number.localeCompare(b.inv.number)),
    [invoices, invoiceTotal, agingAsOf]);
  const agingSummary = useMemo(() => {
    const buckets = {
      '30 days or less': { count: 0, balance: 0 },
      '31–60 days': { count: 0, balance: 0 },
      '61–90 days': { count: 0, balance: 0 },
      '91+ days': { count: 0, balance: 0 },
    };
    agingRows.forEach(row => {
      buckets[row.bucket].count += 1;
      buckets[row.bucket].balance += row.balance;
    });
    return buckets;
  }, [agingRows]);

  function lastPaymentDate(inv) {
    const payments = Array.isArray(inv.payments) ? inv.payments : [];
    if (!payments.length) return '';
    return payments
      .map(p => p.date || '')
      .filter(Boolean)
      .sort()
      .reverse()[0] || '';
  }

  const visibleUnpaidInvoices = useMemo(
    () => sortedInvoices.filter(inv => inv.status !== 'Paid'),
    [sortedInvoices]
  );

  const selectedUnpaidInvoices = useMemo(
    () => invoices.filter(inv => inv.status !== 'Paid' && selectedInvoiceIds.includes(inv.id)),
    [invoices, selectedInvoiceIds]
  );

  const selectedOutstanding = selectedUnpaidInvoices.reduce(
    (sum, inv) => sum + Math.max(0, invoiceTotal(inv) - (Number(inv.paid) || 0)),
    0
  );

  function toggleInvoiceSelection(id) {
    setSelectedInvoiceIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  }

  function toggleAllVisibleUnpaid() {
    const visibleIds = visibleUnpaidInvoices.map(inv => inv.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every(id => selectedInvoiceIds.includes(id));

    setSelectedInvoiceIds(prev => {
      if (allSelected) return prev.filter(id => !visibleIds.includes(id));
      return Array.from(new Set([...prev, ...visibleIds]));
    });
  }

  function startEditPayment(inv, payment) {
    setPayingId(inv.id);
    setEditingPaymentId(payment.id);
    setPayAmount(String(payment.amount ?? ''));
    setPayDate(payment.date || todayStr());
    setPayMethod(payment.method || '');
    setPaySourceGL(payment.sourceGL || '');
    setPayError('');
  }

  function closePaymentModal() {
    setPayingId(null);
    setEditingPaymentId(null);
    setPayAmount('');
    setPayDate(todayStr());
    setPayMethod('');
    setPaySourceGL('');
    setPayError('');
  }

  function applyPayment(inv) {
    const amt = Number(payAmount);
    const total = invoiceTotal(inv);
    const previousPayments = Array.isArray(inv.payments) ? inv.payments : [];
    const editingPayment = editingPaymentId
      ? previousPayments.find(p => p.id === editingPaymentId)
      : null;

    const previousPaymentsTotal = previousPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const legacyPaid = Math.max(0, (Number(inv.paid) || 0) - previousPaymentsTotal);
    const otherPaymentsTotal = previousPayments
      .filter(p => p.id !== editingPaymentId)
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const maxAllowed = Math.max(0, total - legacyPaid - otherPaymentsTotal);

    if (!payDate) { setPayError('Select the payment date.'); return; }
    if (!amt || amt <= 0) { setPayError('Enter a valid amount.'); return; }
    if (!payMethod.trim()) { setPayError('Enter the payment method.'); return; }
    if (!paySourceGL) { setPayError('Select the account where the payment was deposited.'); return; }
    if (amt > maxAllowed + 0.005) {
      setPayError(`Payment cannot exceed the available balance of ${money(maxAllowed)}.`);
      return;
    }

    const arGL = matchAccountByName('Accounts Receivable', accounts) || '';

    const linkedTransactionIds = new Set(
      invoices.flatMap(i => (i.payments || []).map(p => p.transactionId).filter(Boolean))
    );

    let matchedImportedTransaction = null;
    if (!editingPayment) {
      const candidates = transactions.filter(t =>
        !linkedTransactionIds.has(t.id) &&
        t.date === payDate &&
        t.sourceGL === paySourceGL &&
        Number(t.amount) > 0 &&
        Math.abs(Number(t.amount) - amt) <= 0.005
      );

      if (candidates.length > 1) {
        setPayError('Multiple imported bank transactions match this date, amount and account. Use Match to invoice from Transactions so you can select the correct deposit.');
        return;
      }

      if (candidates.length === 1) {
        matchedImportedTransaction = candidates[0];
      }
    }

    const transactionId = editingPayment?.transactionId || matchedImportedTransaction?.id || uid();

    const payment = {
      id: editingPayment?.id || uid(),
      date: payDate,
      amount: Number(amt.toFixed(2)),
      method: payMethod.trim(),
      sourceGL: paySourceGL,
      transactionId,
      source: matchedImportedTransaction ? 'bank_match' : (editingPayment?.source || 'invoice_payment'),
    };

    const updatedPayments = editingPayment
      ? previousPayments.map(p => p.id === editingPayment.id ? payment : p)
      : [...previousPayments, payment];

    const paid = Number((
      legacyPaid + updatedPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
    ).toFixed(2));

    // Reassigning the payment's bank account or moving a bank payment into a
    // completed period invalidates that period's reconciliation.
    const oldPaymentTx = transactions.find(t => t.id === transactionId);
    if (!confirmTransactionImpact(oldPaymentTx, {
      ...(oldPaymentTx || {}), id: transactionId, date: payDate,
      amount: Number(amt.toFixed(2)), sourceGL: paySourceGL,
    })) return;

    setInvoices(prev => prev.map(i => {
      if (i.id !== inv.id) return i;
      return {
        ...i,
        payments: updatedPayments,
        paid,
        status: paid >= invoiceTotal(i) - 0.005 ? 'Paid' : (paid > 0 ? 'Partial' : 'Pending'),
      };
    }));

    const txRow = {
      id: transactionId,
      date: payDate,
      description: matchedImportedTransaction
        ? `${matchedImportedTransaction.description.replace(/\s*\[Matched to invoice [^\]]+\]\s*/gi, '').trim()} [Matched to invoice ${inv.number}]`
        : `Invoice payment — ${inv.number} — ${inv.client} — ${payMethod.trim()}`,
      amount: Number(amt.toFixed(2)),
      gl: arGL,
      sourceGL: paySourceGL,
      status: matchedImportedTransaction ? 'MATCH' : (arGL ? 'AUTO' : 'REVIEW'),
    };

    setTransactions(prev => {
      const exists = prev.some(t => t.id === transactionId);
      if (exists) {
        return prev.map(t => t.id === transactionId
          ? {
              ...t,
              ...txRow,
              // Preserve the bank's original description unless this is a newly-created invoice payment.
              description: matchedImportedTransaction
                ? txRow.description
                : (editingPayment?.source === 'bank_match' ? t.description : txRow.description),
            }
          : t
        );
      }
      return [...prev, txRow];
    });

    setSelectedInvoiceIds(prev => prev.filter(id => id !== inv.id));
    closePaymentModal();
  }

  function blankInvoice() {
    return { client: '', date: todayStr(), lines: [{ desc: '', qty: 1, rate: '', lineType: 'service', applyRetention: true, applyIvu: true }], retention: false, retentionPct: 10, retentionMode: 'percent', retentionAmount: 0, status: 'Pending', paid: 0, payments: [], ivuPct: 0, paymentMethod: '', notes: '' };
  }

  function updateLine(i, field, val) {
    setForm(f => {
      const lines = f.lines.slice();
      lines[i] = { ...lines[i], [field]: val };
      if (field === 'desc') delete lines[i].productId; // A manually changed label is no longer a confirmed catalog selection.
      return { ...f, lines };
    });
  }
  function updateLineType(i, lineType) {
    setForm(f => {
      const lines = f.lines.slice();
      lines[i] = {
        ...lines[i],
        lineType,
        ...(lineType === 'reimbursable' ? { productId: null } : {}),
        applyRetention: lineType === 'reimbursable' ? false : true,
        applyIvu: lineType === 'reimbursable' ? false : true,
      };
      return { ...f, lines };
    });
  }
  function addLine() { setForm(f => ({ ...f, lines: [...f.lines, { desc: '', qty: 1, rate: '', lineType: 'service', applyRetention: true, applyIvu: true }] })); }
  function removeLine(i) { setForm(f => ({ ...f, lines: f.lines.filter((_, idx) => idx !== i) })); }

  function invoiceWithholdingAmount(inv) {
    if (!inv.retention) return 0;
    return (inv.retentionMode || 'percent') === 'amount'
      ? (Number(inv.retentionAmount) || 0)
      : invoiceRetentionBase(inv) * (Number(inv.retentionPct) || 0) / 100;
  }

  function invoiceIvuAmount(inv) {
    return Number((invoiceIvuBase(inv) * (Number(inv.ivuPct) || 0) / 100).toFixed(2));
  }

  async function syncInvoiceToClientServices(inv) {
    const customer = customers.find(c => c.name === inv.client);
    if (!customer?.linkedClientId) {
      alert(`Link ${inv.client} to a Client Workspace in Customers first.`);
      return;
    }
    const target = clients.find(c => c.id === customer.linkedClientId);
    if (!target) {
      alert('The linked Client Workspace could not be found.');
      return;
    }
    if (!window.confirm(`${inv.syncServiceId ? 'Re-sync' : 'Send'} invoice ${inv.number} to Services for ${target.name}?`)) return;

    setSyncingInvoiceId(inv.id);
    try {
      const { data, error } = await supabase.rpc('sync_tbs_invoice_to_client_service', {
        p_source_invoice_id: inv.id,
        p_target_client_id: customer.linkedClientId,
        p_service_date: inv.date,
        p_gross: Number(invoiceRevenueSubtotal(inv).toFixed(2)),
        p_retention: Number(invoiceWithholdingAmount(inv).toFixed(2)),
        p_ivu_pct: Number(inv.ivuPct) || 0,
        p_ivu_amount: invoiceIvuAmount(inv),
        p_reimbursement: Number(invoiceReimbursableSubtotal(inv).toFixed(2)),
        p_total: Number(invoiceTotal(inv).toFixed(2)),
      });
      if (error) throw error;
      if (data?.status === 'locked') {
        alert(`The linked Service is already FINAL or posted to Journal Entries in ${target.name}. It was not overwritten.`);
        return;
      }
      const syncedAt = data?.synced_at || new Date().toISOString();
      setInvoices(prev => prev.map(x => x.id === inv.id ? {
        ...x,
        syncClientId: customer.linkedClientId,
        syncServiceId: data?.service_id || x.syncServiceId || '',
        syncedAt,
      } : x));
      alert(`Invoice ${inv.number} synced to Services for ${target.name}.`);
    } catch (err) {
      alert('Could not sync invoice to Client Services: ' + (err.message || err));
    } finally {
      setSyncingInvoiceId(null);
    }
  }

  function sendInvoiceEmail(inv) {
    const customer = customers.find(c => c.name === inv.client);
    const email = customer?.email || '';
    if (!email) {
      if (!window.confirm(`No email on file for ${inv.client} (add one in the Customers tab for next time). Open Gmail anyway so you can type the address?`)) return;
    }
    const subject = encodeURIComponent(`Invoice ${inv.number}`);
    const body = encodeURIComponent(
      `Hi ${inv.client},\n\nHere's Invoice ${inv.number} for the amount of ${money(invoiceTotal(inv))}.\n\nIf you have any questions, feel free to reach out.\n\nThank you,\n\n${businessName}`
    );
    const gmailUrl = isStaff?`https://mail.google.com/mail/?view=cm&fs=1&tf=1&to=${encodeURIComponent(email)}&su=${subject}&body=${body}&authuser=asemprit%40twelvestrategies.com`:`mailto:${encodeURIComponent(email)}?subject=${subject}&body=${body}`;
    window.open(gmailUrl, '_blank');
  }
  function saveInvoice() {
    if (!form.client.trim()) { setError("Enter the customer's name."); return; }
    if (form.lines.some(l => !l.desc.trim() || !l.rate)) { setError('Each line needs a description and price.'); return; }
    if (form.retention && form.retentionMode === 'amount' && (Number(form.retentionAmount) || 0) > invoiceRetentionBase(form)) {
      setError('Withholding amount cannot exceed the withholding-eligible invoice lines.');
      return;
    }
    setError('');
    const prefix = invoicePrefix || 'TBS';
    const padding = invoiceNumberPadding || 4;
    const existingCount = invoices.filter(i => i.number && i.number.startsWith(prefix + '-')).length;
    const number = prefix + '-' + String(existingCount + 1).padStart(padding, '0');
    const inv = { ...form, id: uid(), number };
    setInvoices(prev => [...prev, inv]);
    setForm(blankInvoice());
    setCopiedFromId(null);
    setShowForm(false);
  }
  function startEditInvoice(inv) {
    if(!isStaff&&(Number(inv.paid||0)>0||(inv.payments||[]).length||inv.syncServiceId))return;
    setForm({ ...inv, lines: inv.lines.map(l => ({
      ...l,
      lineType: l.lineType || 'service',
      applyRetention: l.applyRetention !== false,
      applyIvu: l.applyIvu !== false,
    })) });
    setEditingId(inv.id);
    setCopiedFromId(null);
    setRemovedInvoicePayments([]);
    setShowForm(true);
    setError('');
  }

  function copyInvoice(inv) {
    setForm({
      client: inv.client || '',
      date: todayStr(),
      lines: (inv.lines || []).map(l => ({
        ...l,
        lineType: l.lineType || 'service',
        applyRetention: l.applyRetention !== false,
        applyIvu: l.applyIvu !== false,
      })),
      retention: !!inv.retention,
      retentionPct: inv.retentionPct ?? 10,
      retentionMode: inv.retentionMode || 'percent',
      retentionAmount: Number(inv.retentionAmount) || 0,
      status: 'Pending',
      paid: 0,
      payments: [],
      ivuPct: inv.ivuPct ?? 0,
      paymentMethod: inv.paymentMethod || '',
      notes: inv.notes || '',
    });
    setEditingId(null);
    setCopiedFromId(inv.id);
    setRemovedInvoicePayments([]);
    setShowForm(true);
    setError('');
  }
  function removePaymentWhileEditing(payment) {
    if (!isStaff||!editingId) return;

    if (!window.confirm(`Unapply this payment of ${money(payment.amount)} dated ${payment.date || '—'} from this invoice?\n\nThe bank transaction will NOT be deleted. After you click Update invoice, it will be available to match to another invoice.`)) return;

    setForm(f => {
      const currentPayments = Array.isArray(f.payments) ? f.payments : [];
      const currentPaymentsTotal = currentPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const legacyPaid = Math.max(0, (Number(f.paid) || 0) - currentPaymentsTotal);
      const updatedPayments = currentPayments.filter(p => p.id !== payment.id);
      const paid = Number((legacyPaid + updatedPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0)).toFixed(2));
      const next = { ...f, payments: updatedPayments, paid };
      const total = invoiceTotal(next);
      next.status = paid >= total - 0.005 ? 'Paid' : paid > 0 ? 'Partial' : 'Pending';
      return next;
    });

    setRemovedInvoicePayments(prev => [
      ...prev.filter(p => p.id !== payment.id),
      { ...payment }
    ]);
  }

  function saveEditedInvoice() {
    if (!form.client.trim()) { setError("Enter the customer's name."); return; }
    if (form.lines.some(l => !l.desc.trim() || !l.rate)) { setError('Each line needs a description and price.'); return; }
    if (form.retention && form.retentionMode === 'amount' && (Number(form.retentionAmount) || 0) > invoiceRetentionBase(form)) {
      setError('Withholding amount cannot exceed the withholding-eligible invoice lines.');
      return;
    }
    setError('');

    const finalForm = { ...form };
    const finalTotal = invoiceTotal(finalForm);
    finalForm.status = !isStaff?'Pending':(Number(finalForm.paid) || 0) >= finalTotal - 0.005
      ? 'Paid'
      : (Number(finalForm.paid) || 0) > 0 ? 'Partial' : 'Pending';

    setInvoices(prev => prev.map(i => i.id === editingId ? { ...finalForm, id: editingId, number: i.number } : i));

    if (removedInvoicePayments.length > 0) {
      const unappliedTransactionIds = new Set(
        removedInvoicePayments.map(p => p.transactionId).filter(Boolean)
      );

      // Build the post-save invoice picture so a payment that was allocated across
      // several invoices remains MATCHED to the invoices that still use it.
      const invoicesAfterSave = invoices.map(i =>
        i.id === editingId ? { ...finalForm, id: editingId, number: i.number } : i
      );

      setTransactions(prev => prev.map(t => {
        if (!unappliedTransactionIds.has(t.id)) return t;

        const remainingLinkedInvoices = invoicesAfterSave.filter(inv =>
          (inv.payments || []).some(p => p.transactionId === t.id)
        );

        let cleanDescription = (t.description || '')
          .replace(/\s*\[Matched to invoice [^\]]+\]\s*/gi, '')
          .replace(/\s*\[Allocated to invoices [^\]]+\]\s*/gi, '')
          .trim()
          .replace(/^Invoice payment\s*—\s*[^—]+\s*—\s*/i, 'Customer payment — ');

        if (remainingLinkedInvoices.length > 0) {
          const numbers = Array.from(new Set(remainingLinkedInvoices.map(inv => inv.number)));
          return {
            ...t,
            description: numbers.length > 1
              ? `${cleanDescription} [Allocated to invoices ${numbers.join(', ')}]`
              : `${cleanDescription} [Matched to invoice ${numbers[0]}]`,
            gl: matchAccountByName('Accounts Receivable', accounts) || t.gl || '1100',
            status: 'MATCH',
          };
        }

        return {
          ...t,
          description: cleanDescription,
          gl: t.creditCustomer ? (matchAccountByName('Accounts Receivable', accounts) || '1100') : '',
          status: t.creditCustomer ? 'MATCH' : 'REVIEW',
        };
      }));
    }

    setRemovedInvoicePayments([]);
    setForm(blankInvoice());
    setEditingId(null);
    setCopiedFromId(null);
    setShowForm(false);
  }
  function cancelInvoiceForm() {
    setForm(blankInvoice());
    setEditingId(null);
    setCopiedFromId(null);
    setRemovedInvoicePayments([]);
    setShowForm(false);
    setError('');
  }
  function removeInvoice(inv) {
    if (!window.confirm(`Delete invoice ${inv.number} for ${inv.client}? This cannot be undone.${inv.paid ? ' Its invoice payments will be released back to their original bank deposit or customer credit.' : ''}`)) return;
    const linkedIds=new Set((inv.payments||[]).map(p=>p.transactionId).filter(Boolean));
    const invoicesAfterDelete=invoices.filter(i=>i.id!==inv.id);
    setInvoices(prev=>prev.filter(i=>i.id!==inv.id));
    setSelectedInvoiceIds(prev=>prev.filter(id=>id!==inv.id));
    if(linkedIds.size){
      setTransactions(prev=>prev.map(t=>{
        if(!linkedIds.has(t.id))return t;
        const remaining=invoicesAfterDelete.filter(i=>(i.payments||[]).some(p=>p.transactionId===t.id));
        const nums=Array.from(new Set(remaining.map(i=>i.number)));
        const clean=(t.description||'')
          .replace(/\s*\[Matched to invoice [^\]]+\]\s*/gi,'')
          .replace(/\s*\[Allocated to invoices [^\]]+\]\s*/gi,'').trim();
        if(nums.length||t.creditCustomer)return {
          ...t,gl:matchAccountByName('Accounts Receivable',accounts)||'1100',
          status:'MATCH',description:nums.length>1
            ?clean+' [Allocated to invoices '+nums.join(', ')+']'
            :nums.length===1?clean+' [Matched to invoice '+nums[0]+']':clean,
        };
        return {...t,description:clean,gl:'',status:'REVIEW'};
      }));
    }
  }

  const [showSettings, setShowSettings] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [copiedFromId, setCopiedFromId] = useState(null);
  const [removedInvoicePayments, setRemovedInvoicePayments] = useState([]);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>Invoices</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          {isStaff&&<><TestInvoiceEmailButton />
          <button onClick={() => setShowSettings(s => !s)} style={iconBtn}>Invoice Settings</button></>}
          <button onClick={() => { if (showForm) { cancelInvoiceForm(); } else { setForm(blankInvoice()); setEditingId(null); setCopiedFromId(null); setRemovedInvoicePayments([]); setShowForm(true); } }} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>
            <Plus size={15} /> New invoice
          </button>
        </div>
      </div>

      {isStaff && showSettings && (
        <InvoiceSettingsPanel businessName={businessName} sendingEmail={sendingEmail} logoDataUri={logoDataUri} replyToEmail={replyToEmail}
          invoiceLanguage={invoiceLanguage} businessPhone={businessPhone} invoicePrefix={invoicePrefix} invoiceNumberPadding={invoiceNumberPadding}
          onSave={onSaveInvoiceSettings} saving={savingInvoiceSettings} onClose={() => setShowSettings(false)} />
      )}

      {showForm && (
        <Card style={{ marginBottom: 20 }}>
          {editingId && <div style={{ fontWeight: 600, marginBottom: 10 }}>Editing invoice {form.number}</div>}
          {copiedFromId && !editingId && <div style={{ fontWeight: 600, marginBottom: 10 }}>Copied invoice — review before saving</div>}
          <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: 14, color: '#6B7280', display: 'block' }}>Customer</label>
              <CustomerSearchSelect value={form.client} onChange={v => setForm(f => ({ ...f, client: v }))} customers={customers} />
            </div>
            <div>
              <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Date</label>
              <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
            </div>
          </div>

          {form.lines.map((l, i) => (
            <div key={i} style={{ border: '1px solid #E2E5E9', borderRadius: 7, padding: 9, marginBottom: 8, background: (l.lineType || 'service') === 'reimbursable' ? '#FFFDF5' : '#fff' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ width: 180 }}>
                  <label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>Line Type</label>
                  <select value={l.lineType || 'service'} onChange={e => updateLineType(i, e.target.value)} style={{ width: '100%' }}>
                    <option value="service">Service / Product</option>
                    <option value="reimbursable">Reimbursable Expense</option>
                  </select>
                </div>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>Description</label>
                  <ProductSearchSelect value={l.desc} onChange={v => updateLine(i, 'desc', v)}
                    onPick={p => setForm(f => { const lines = f.lines.slice(); lines[i] = { ...lines[i], productId: p.id, desc: p.description ? `${p.name} — ${p.description}` : p.name, rate: p.price }; return { ...f, lines }; })}
                    products={products} />
                </div>
                <div><label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>Qty.</label>
                  <input type="number" style={{ width: 65 }} value={l.qty} onChange={e => updateLine(i, 'qty', e.target.value)} /></div>
                <div><label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>Price</label>
                  <DecimalInput type="number" step="0.01" style={{ width: 100 }} value={l.rate} onChange={e => updateLine(i, 'rate', e.target.value)} /></div>
                <span style={{ width: 90, fontSize: 14, textAlign: 'right', fontWeight: 600 }}>{money((Number(l.qty) || 0) * (Number(l.rate) || 0))}</span>
                <button onClick={() => removeLine(i)} style={iconBtn}><Trash2 size={14} /></button>
              </div>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginTop: 7, paddingLeft: 2, flexWrap: 'wrap' }}>
                {(l.lineType || 'service') === 'reimbursable' && <span style={{ fontSize: 11.5, color: '#7A5B00', fontWeight: 600 }}>1150 — Reimbursable Expenses Receivable · excluded from Income</span>}
                <label style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <input type="checkbox" checked={l.applyRetention !== false} onChange={e => updateLine(i, 'applyRetention', e.target.checked)} /> Subject to withholding
                </label>
                <label style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <input type="checkbox" checked={l.applyIvu !== false} onChange={e => updateLine(i, 'applyIvu', e.target.checked)} /> Subject to IVU
                </label>
              </div>
            </div>
          ))}
          <button onClick={addLine} style={{ ...iconBtn, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}><Plus size={13} /> Line</button>

          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', padding: '8px 10px', background: '#F7F8FA', borderRadius: 6, marginBottom: 12, fontSize: 12.5 }}>
            <span>Service/Product Revenue: <strong>{money(invoiceRevenueSubtotal(form))}</strong></span>
            <span>Reimbursable Expenses: <strong>{money(invoiceReimbursableSubtotal(form))}</strong></span>
            <span>Invoice Subtotal: <strong>{money(invoiceSubtotal(form))}</strong></span>
          </div>

          {!accounts.some(a => a.code === '1150' || /reimbursable expenses receivable/i.test(a.name)) && invoiceReimbursableSubtotal(form) > 0 && (
            <div style={{ background: '#FCEBEB', color: '#791F1F', borderRadius: 6, padding: 8, fontSize: 12, marginBottom: 10 }}>
              Account 1150 — Reimbursable Expenses Receivable is missing. Run the included Supabase SQL before using reimbursable invoice lines.
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
            <label style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="checkbox" checked={form.retention} onChange={e => setForm(f => ({ ...f, retention: e.target.checked }))} />
              Apply withholding
            </label>
            {form.retention && <span style={{ fontSize: 11.5, color: '#6B7280' }}>Eligible base: {money(invoiceRetentionBase(form))} · Withholding recognized as Asset 1350 – Prepaid Income Tax</span>}
            {form.retention && (
              <>
                <select
                  value={form.retentionMode || 'percent'}
                  onChange={e => setForm(f => ({ ...f, retentionMode: e.target.value }))}
                  style={{ minWidth: 120 }}
                >
                  <option value="percent">Percentage (%)</option>
                  <option value="amount">Fixed amount ($)</option>
                </select>

                {(form.retentionMode || 'percent') === 'percent' ? (
                  <>
                    <DecimalInput
                      type="number"
                      min="0"
                      step="0.01"
                      style={{ width: 80 }}
                      value={form.retentionPct}
                      onChange={e => setForm(f => ({ ...f, retentionPct: e.target.value }))}
                    />
                    <span style={{ fontSize: 14 }}>%</span>
                  </>
                ) : (
                  <>
                    <span style={{ fontSize: 14 }}>$</span>
                    <DecimalInput
                      type="number"
                      min="0"
                      step="0.01"
                      style={{ width: 110 }}
                      value={form.retentionAmount}
                      onChange={e => setForm(f => ({ ...f, retentionAmount: e.target.value }))}
                      placeholder="0.00"
                    />
                  </>
                )}
              </>
            )}
            <label style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6, marginLeft: 16 }}>
              IVU/Sales tax
              <DecimalInput type="number" step="0.01" style={{ width: 60 }} value={form.ivuPct} onChange={e => setForm(f => ({ ...f, ivuPct: e.target.value }))} />
              %
            </label>
            {Number(form.ivuPct) > 0 && <span style={{ fontSize: 11.5, color: '#6B7280' }}>IVU base: {money(invoiceIvuBase(form))}</span>}
          </div>
          <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Payment method (optional)</label>
              <input style={{ width: '100%' }} placeholder="e.g. ATH Móvil, transfer, check, cash" value={form.paymentMethod} onChange={e => setForm(f => ({ ...f, paymentMethod: e.target.value }))} />
            </div>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Notes (optional)</label>
              <input style={{ width: '100%' }} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
            </div>
          </div>

          {editingId && (
            <div style={{ marginBottom: 14, border: '1px solid #D8DCE1', borderRadius: 7, overflow: 'hidden' }}>
              <div style={{ background: '#F3F4F6', padding: '8px 10px' }}>
                <div style={{ fontWeight: 700, fontSize: 13 }}>Payments Applied</div>
                <div style={{ fontSize: 11.5, color: '#6B7280', marginTop: 2 }}>
                  Unapply removes only the match to this invoice. It does not delete the bank transaction.
                </div>
              </div>
              {(form.payments || []).length > 0 ? (
                <div>
                  {(form.payments || []).slice().sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(p => (
                    <div key={p.id || `${p.date}-${p.amount}`} style={{ display: 'grid', gridTemplateColumns: '100px 1fr 110px auto', gap: 8, alignItems: 'center', padding: '8px 10px', borderTop: '1px solid #EEE', fontSize: 12.5 }}>
                      <div>{p.date || '—'}</div>
                      <div>
                        <div>{p.method || '—'}</div>
                        <div style={{ color: '#6B7280', fontSize: 11 }}>{p.sourceGL ? `Deposit: ${p.sourceGL}` : 'No deposit account'}</div>
                      </div>
                      <div style={{ textAlign: 'right', fontWeight: 600 }}>{money(p.amount)}</div>
                      {isStaff&&<button type="button" onClick={() => removePaymentWhileEditing(p)} style={{ ...iconBtn, color: '#B00020' }}>Unapply / Remove Match</button>}
                    </div>
                  ))}
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 10px', borderTop: '1px solid #D8DCE1', fontSize: 12.5, fontWeight: 700 }}>
                    <span>Total paid</span>
                    <span>{money(form.paid || 0)}</span>
                  </div>
                </div>
              ) : (
                <div style={{ padding: '10px', fontSize: 12.5, color: '#6B7280' }}>No payments are currently applied to this invoice.</div>
              )}
              {removedInvoicePayments.length > 0 && (
                <div style={{ padding: '8px 10px', background: '#FFF8E6', color: '#7A5B00', fontSize: 11.5, borderTop: '1px solid #F0D896' }}>
                  {removedInvoicePayments.length} payment match{removedInvoicePayments.length === 1 ? '' : 'es'} marked to be unapplied. The transaction will remain available for another invoice. Click <strong>Update invoice</strong> to save, or Cancel to keep the current match.
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
            <div style={{ fontWeight: 700 }}>Total: {money(invoiceTotal(form))}</div>
            {editingId && <div style={{ fontSize: 12.5, color: '#6B7280' }}>Paid: {money(form.paid || 0)} · Balance: {money(Math.max(0, invoiceTotal(form) - (Number(form.paid) || 0)))}</div>}
          </div>
          {error && <div style={{ color: '#B00020', fontSize: 13, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}><AlertCircle size={14} />{error}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={editingId ? saveEditedInvoice : saveInvoice} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 16px', cursor: 'pointer' }}>
              {editingId ? 'Update invoice' : copiedFromId ? 'Save copy' : 'Save invoice'}
            </button>
            {(editingId || copiedFromId) && <button onClick={cancelInvoiceForm} style={iconBtn}>Cancel</button>}
          </div>
        </Card>
      )}

      <Card style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Search (invoice # or customer)</label>
            <input style={{ width: '100%' }} placeholder="E.g. 3133, Bivona's..." value={filters.search} onChange={e => setFilters(f => ({ ...f, search: e.target.value }))} />
          </div>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Amount (invoice total)</label>
            <input type="text" inputMode="decimal" style={{ width: 145 }} placeholder="E.g. 125.50" value={filters.amount} onChange={e => setFilters(f => ({ ...f, amount: e.target.value }))} /></div>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>From</label>
            <input type="date" value={filters.dateFrom} onChange={e => setFilters(f => ({ ...f, dateFrom: e.target.value }))} /></div>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>To</label>
            <input type="date" value={filters.dateTo} onChange={e => setFilters(f => ({ ...f, dateTo: e.target.value }))} /></div>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Status</label>
            <select value={filters.status} onChange={e => setFilters(f => ({ ...f, status: e.target.value }))}>
              <option value="">All</option>
              <option value="Pending">Pending</option>
              <option value="Partial">Partial</option>
              <option value="Paid">Paid</option>
            </select></div>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Month/Year</label>
            <select onChange={e => applyMonthYear(e.target.value)} defaultValue="">
              <option value="">Select…</option>
              {monthYearOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select></div>
          {filtersActive && (
            <button onClick={() => setFilters({ search: '', amount: '', dateFrom: '', dateTo: '', status: '' })} style={iconBtn}>Clear filters</button>
          )}
        </div>
        {filtersActive && (
          <div style={{ fontSize: 13, color: '#6B7280', marginTop: 10, display: 'flex', gap: 16 }}>
            <span>{filteredInvoices.length} of {invoices.length} invoices</span>
            <span>Total: <strong>{money(filteredTotal)}</strong></span>
            <span>Outstanding now: <strong>{money(filteredBalance)}</strong></span>
            <span>Outstanding as of {agingAsOf}: <strong>{money(filteredBalanceAsOf)}</strong></span>
          </div>
        )}
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
          <div>
            <div style={{ fontWeight: 700 }}>Accounts Receivable Aging</div>
            <div style={{ fontSize: 12, color: '#6B7280' }}>Outstanding invoices as of the selected date, based on payments received by that date.</div>
          </div>
          <div>
            <label htmlFor="aging-as-of" style={{ fontSize: 12, display: 'block', color: '#6B7280' }}>As of date</label>
            <input id="aging-as-of" type="date" value={agingAsOf} onChange={e => setAgingAsOf(e.target.value)} />
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(150px, 1fr))', gap: 10 }}>
          {['30 days or less', '31–60 days', '61–90 days', '91+ days'].map(bucket => (
            <div key={bucket} style={{ border: '1px solid #E2E5E9', borderRadius: 8, padding: 12, background: '#FAFBFC' }}>
              <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 4 }}>{bucket}</div>
              <div style={{ fontSize: 18, fontWeight: 700 }}>{money(agingSummary[bucket].balance)}</div>
              <div style={{ fontSize: 12, color: '#6B7280' }}>{agingSummary[bucket].count} invoice{agingSummary[bucket].count === 1 ? '' : 's'}</div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 12, fontSize: 13, fontWeight: 700 }}>Open at {agingAsOf}: {agingRows.length} invoices · {money(agingRows.reduce((sum, row) => sum + row.balance, 0))}</div>
        <div style={{ overflowX: 'auto', marginTop: 8 }}>
          <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead><tr style={{ borderBottom: '1px solid #E2E5E9', textAlign: 'left', color: '#6B7280' }}>
              <th style={{ padding: 7 }}>Invoice</th><th style={{ padding: 7 }}>Customer</th><th style={{ padding: 7 }}>Invoice date</th>
              <th style={{ padding: 7, textAlign: 'right' }}>Total</th><th style={{ padding: 7, textAlign: 'right' }}>Paid by cutoff</th>
              <th style={{ padding: 7, textAlign: 'right' }}>Outstanding as of</th><th style={{ padding: 7 }}>Aging</th>
            </tr></thead>
            <tbody>
              {agingRows.map(({inv,total,paidAtCutoff,balance,bucket}) => (
                <tr key={inv.id} style={{ borderBottom: '1px solid #F0F1F3' }}>
                  <td style={{ padding: 7 }}>{inv.number}</td><td style={{ padding: 7 }}>{inv.client}</td><td style={{ padding: 7 }}>{inv.date}</td>
                  <td style={{ padding: 7, textAlign: 'right' }}>{money(total)}</td>
                  <td style={{ padding: 7, textAlign: 'right' }}>{money(paidAtCutoff)}</td>
                  <td style={{ padding: 7, textAlign: 'right', fontWeight: 600 }}>{money(balance)}</td><td style={{ padding: 7 }}>{bucket}</td>
                </tr>
              ))}
            </tbody>
          </table>
</div>
          {agingRows.length === 0 && <div style={{ padding: 10, fontSize: 13, color: '#6B7280' }}>No outstanding invoices as of this date.</div>}
        </div>
        <div style={{ fontSize: 11, color: '#64748B', marginTop: 8 }}>Undated legacy payments, if any, are treated as previously paid because their payment dates are unavailable.</div>
      </Card>

      {selectedUnpaidInvoices.length > 0 && (
        <Card style={{ marginBottom: 12, borderColor: '#17365D', background: '#F7FAFC' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 700 }}>
              {selectedUnpaidInvoices.length} unpaid invoice{selectedUnpaidInvoices.length === 1 ? '' : 's'} selected
            </span>
            <span style={{ fontSize: 14 }}>
              Selected outstanding: <strong>{money(selectedOutstanding)}</strong>
            </span>
            <button onClick={() => setSelectedInvoiceIds([])} style={iconBtn}>Clear selection</button>
          </div>
        </Card>
      )}

      <Card>
        <div style={{fontSize:12,color:'#52647B',marginBottom:10}}>
          {isStaff?'The invoice Status and payment controls reflect today.':'Payments, reconciliation and editing of paid or closed-period invoices are managed by TBS.'} The historical balance and Aging columns use the selected Accounts Receivable Aging date ({agingAsOf}).
        </div>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
              <th style={{ padding: '6px 4px', width: 34 }}>
                <input
                  type="checkbox"
                  aria-label="Select all visible unpaid invoices"
                  checked={visibleUnpaidInvoices.length > 0 && visibleUnpaidInvoices.every(inv => selectedInvoiceIds.includes(inv.id))}
                  onChange={toggleAllVisibleUnpaid}
                  title="Select all visible unpaid invoices"
                />
              </th>
              <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleInvSort('number')}>No. {invSort.column === 'number' ? (invSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
              <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleInvSort('client')}>Customer {invSort.column === 'client' ? (invSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
              <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleInvSort('date')}>Date {invSort.column === 'date' ? (invSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
              <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleInvSort('subtotal')}>Amount (before withholding) {invSort.column === 'subtotal' ? (invSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
              <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleInvSort('total')}>Total {invSort.column === 'total' ? (invSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
              <th style={{ padding: '6px 4px', textAlign: 'right' }}>Balance as of {agingAsOf}</th>
              <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleInvSort('status')}>Status (current) {invSort.column === 'status' ? (invSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
              <th style={{ padding: '6px 4px' }}>Aging</th>
              <th style={{ padding: '6px 4px' }}>Last payment</th>
              <th style={{ padding: '6px 4px' }}></th>
            </tr>
          </thead>
          <tbody>
            {sortedInvoices.map(inv => (
              <tr key={inv.id} style={{ borderBottom: '1px solid #F0F1F3', background: selectedInvoiceIds.includes(inv.id) ? '#EEF4FA' : 'transparent' }}>
                <td style={{ padding: '6px 4px' }}>
                  {inv.status !== 'Paid' ? (
                    <input
                      type="checkbox"
                      checked={selectedInvoiceIds.includes(inv.id)}
                      onChange={() => toggleInvoiceSelection(inv.id)}
                      aria-label={`Select invoice ${inv.number}`}
                    />
                  ) : (
                    <span style={{ color: '#CBD2D9' }}>—</span>
                  )}
                </td>
                <td style={{ padding: '6px 4px' }}>{inv.number}</td>
                <td style={{ padding: '6px 4px' }}>{inv.client}</td>
                <td style={{ padding: '6px 4px' }}>{inv.date}</td>
                <td style={{ padding: '6px 4px' }}>{money(invoiceSubtotal(inv))}</td>
                <td style={{ padding: '6px 4px' }}>{money(invoiceTotal(inv))}</td>
                <td style={{ padding: '6px 4px', textAlign: 'right', fontWeight: 600 }}>
                  {inv.date <= agingAsOf ? money(invoiceOutstandingAsOf(inv, agingAsOf)) : '—'}
                </td>
                <td style={{ padding: '6px 4px' }}>
                  {inv.status}{inv.paid ? ` (${money(inv.paid)} paid)` : ''}
                  {inv.status !== 'Paid' && <div style={{ fontSize: 11, color: '#6B7280' }}>Balance: {money(Math.max(0, invoiceTotal(inv) - (Number(inv.paid) || 0)))}</div>}
                </td>
                <td style={{ padding: '6px 4px', fontSize: 13 }}>{(invoiceOutstandingAsOf(inv, agingAsOf) || 0) > 0.005 ? agingBucket(inv, agingAsOf) : '—'}</td>
                <td style={{ padding: '6px 4px', fontSize: 13 }}>{lastPaymentDate(inv) || '—'}</td>
                <td style={{ padding: '6px 4px', display: 'flex', gap: 6 }}>
                  <button onClick={() => onPrint(inv)} style={{ ...iconBtn, display: 'flex', alignItems: 'center', gap: 6 }}><Printer size={14} /> PDF</button>
                  <button onClick={() => sendInvoiceEmail(inv)} style={iconBtn}>Email</button>
                  {(isStaff||(!Number(inv.paid||0)&&!(inv.payments||[]).length&&!inv.syncServiceId))&&<button onClick={() => startEditInvoice(inv)} style={iconBtn}>Edit</button>}
                  <button onClick={() => copyInvoice(inv)} style={iconBtn}>Copy</button>
                  {isStaff && businessName === 'Twelve Business Strategies' && customers.find(c => c.name === inv.client)?.linkedClientId && (
                    <button onClick={() => syncInvoiceToClientServices(inv)} disabled={syncingInvoiceId === inv.id} style={{ ...iconBtn, color: '#0F6E56', fontWeight: 600 }}>
                      {syncingInvoiceId === inv.id ? 'Syncing…' : (inv.syncServiceId ? 'Re-sync Services' : 'Send to Client Services')}
                    </button>
                  )}
                  {isStaff && businessName === 'Twelve Business Strategies' && inv.syncServiceId && (
                    <span style={{ fontSize: 10.5, color: '#0F6E56', alignSelf: 'center' }}>✓ Services linked</span>
                  )}
                  {isStaff && inv.status !== 'Paid' && (
                    <button onClick={() => { setPayingId(inv.id); setEditingPaymentId(null); setPayAmount(''); setPayDate(todayStr()); setPayMethod(''); setPaySourceGL(''); setPayError(''); }} style={iconBtn}>Apply payment</button>
                  )}
                  {isStaff&&<button onClick={() => removeInvoice(inv)} style={iconBtn}><Trash2 size={14} /></button>}
                </td>
              </tr>
            ))}
          </tbody>
          {filteredInvoices.length > 0 && (
            <tfoot>
              <tr style={{ borderTop: '2px solid #E2E5E9', fontWeight: 700 }}>
                <td></td>
                <td colSpan={3} style={{ padding: '6px 4px' }}>Total ({filteredInvoices.length})</td>
                <td style={{ padding: '6px 4px' }}>{money(filteredSubtotal)}</td>
                <td style={{ padding: '6px 4px' }}>{money(filteredTotal)}</td>
                <td style={{ padding: '6px 4px', textAlign: 'right' }}>{money(filteredBalanceAsOf)}</td>
                <td colSpan={4} style={{ padding: '6px 4px' }}>Outstanding now: {money(filteredBalance)}</td>
              </tr>
            </tfoot>
          )}
        </table>
</div>
        {filteredInvoices.length === 0 && <div style={{ fontSize: 14, color: '#6B7280', padding: 8 }}>{invoices.length === 0 ? 'No invoices yet.' : 'No invoices match these filters.'}</div>}
      </Card>

      {payingId && (() => {
        const inv = invoices.find(i => i.id === payingId);
        if (!inv) return null;
        const balance = invoiceTotal(inv) - (inv.paid || 0);
        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60 }}>
            <Card style={{ width: 320 }}>
              <div style={{ fontWeight: 600, marginBottom: 8 }}>{editingPaymentId ? 'Edit payment' : 'Apply payment'} — {inv.number}</div>
              <div style={{ fontSize: 14, color: '#6B7280', marginBottom: 12 }}>Outstanding balance: <strong>{money(balance)}</strong></div>

              <div style={{ marginBottom: 10 }}>
                <label style={{ fontSize: 13, color: '#6B7280', display: 'block', marginBottom: 4 }}>Payment date</label>
                <input type="date" style={{ width: '100%' }} value={payDate} onChange={e => setPayDate(e.target.value)} />
              </div>

              <div style={{ marginBottom: 10 }}>
                <label style={{ fontSize: 13, color: '#6B7280', display: 'block', marginBottom: 4 }}>Payment amount</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <DecimalInput type="number" step="0.01" style={{ flex: 1 }} placeholder="Payment amount"
                    value={payAmount} onChange={e => setPayAmount(e.target.value)} />
                  <button onClick={() => setPayAmount(balance.toFixed(2))} style={iconBtn}>Pay full</button>
                </div>
              </div>

              <div style={{ marginBottom: 10 }}>
                <label style={{ fontSize: 13, color: '#6B7280', display: 'block', marginBottom: 4 }}>Payment method</label>
                <input
                  style={{ width: '100%' }}
                  placeholder="e.g. ATH Móvil, bank transfer, check, cash, card"
                  value={payMethod}
                  onChange={e => setPayMethod(e.target.value)}
                />
              </div>

              <div style={{ marginBottom: 10 }}>
                <label style={{ fontSize: 13, color: '#6B7280', display: 'block', marginBottom: 4 }}>Deposit account</label>
                <select style={{ width: '100%' }} value={paySourceGL} onChange={e => setPaySourceGL(e.target.value)}>
                  <option value="">Select bank / cash account</option>
                  {accounts.filter(a => a.type === 'Asset').map(a => (
                    <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
                  ))}
                </select>
                <div style={{ fontSize: 11, color: '#6B7280', marginTop: 3 }}>
                  If an imported bank deposit already exists with the same date, amount and account, the Engine will reuse it instead of creating a duplicate transaction.
                </div>
              </div>

              {(inv.payments || []).length > 0 && (
                <div style={{ marginBottom: 12, padding: 8, background: '#F7F8FA', borderRadius: 6 }}>
                  <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 5 }}>Payment history</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '82px 1fr 1fr 80px 44px', gap: 6, fontSize: 11, color: '#6B7280', paddingBottom: 4, borderBottom: '1px solid #E2E5E9' }}>
                    <span>Date</span><span>Method</span><span>Account</span><span style={{ textAlign: 'right' }}>Amount</span><span></span>
                  </div>
                  {(inv.payments || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(p => (
                    <div key={p.id || `${p.date}-${p.amount}`} style={{ display: 'grid', gridTemplateColumns: '82px 1fr 1fr 80px 44px', gap: 6, alignItems: 'center', fontSize: 12, padding: '4px 0', borderBottom: '1px solid #EEF0F2' }}>
                      <span>{p.date || '—'}</span>
                      <span>{p.method || '—'}</span>
                      <span>{accounts.find(a => a.code === p.sourceGL)?.name || (p.sourceGL ? p.sourceGL : 'Not linked')}</span>
                      <strong style={{ textAlign: 'right' }}>{money(p.amount)}</strong>
                      <button onClick={() => startEditPayment(inv, p)} style={{ ...iconBtn, padding: '3px 5px' }}>Edit</button>
                    </div>
                  ))}
                </div>
              )}

              {payError && <div style={{ color: '#B00020', fontSize: 13, marginBottom: 8 }}>{payError}</div>}
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button onClick={closePaymentModal} style={iconBtn}>Cancel</button>
                <button onClick={() => applyPayment(inv)} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>{editingPaymentId ? 'Save changes' : 'Apply payment'}</button>
              </div>
            </Card>
          </div>
        );
      })()}
    </div>
  );
}

function InvoicePrintModal({ isStaff=true, inv, total, onClose, businessName, customers, sendingEmail, logoDataUri, replyToEmail, invoiceLanguage, businessPhone }) {
  const lineAmount = l => (Number(l.qty) || 0) * (Number(l.rate) || 0);
  const subtotal = inv.lines.reduce((s, l) => s + lineAmount(l), 0);
  const reimbursableSubtotal = inv.lines.filter(l => (l.lineType || 'service') === 'reimbursable').reduce((s, l) => s + lineAmount(l), 0);
  const retentionBase = inv.lines.filter(l => l.applyRetention !== false).reduce((s, l) => s + lineAmount(l), 0);
  const ivuBase = inv.lines.filter(l => l.applyIvu !== false).reduce((s, l) => s + lineAmount(l), 0);
  const withholding = inv.retention
    ? ((inv.retentionMode || 'percent') === 'amount'
        ? (Number(inv.retentionAmount) || 0)
        : retentionBase * (Number(inv.retentionPct) || 0) / 100)
    : 0;
  const ivu = ivuBase * (Number(inv.ivuPct) || 0) / 100;
  const payments = Array.isArray(inv.payments) ? inv.payments : [];
  const totalPaid = Number(inv.paid) || 0;
  const balanceDue = Math.max(0, total - totalPaid);
  const showLogo = !!logoDataUri;
  const isEs = invoiceLanguage === 'es';
  const [sending, setSending] = useState(false);
  const [sendMsg, setSendMsg] = useState('');

  const t = isEs ? {
    title: 'FACTURA', billTo: 'FACTURAR A', invNumber: 'NÚMERO DE FACTURA', invDate: 'FECHA DE EMISIÓN',
    items: 'SERVICIO O DESCRIPCIÓN', qty: 'CANT.', price: 'PRECIO', amount: 'IMPORTE', reimbursement: 'RECOBRO DE GASTO',
    subtotal: 'Subtotal', withholding: 'Retención', ivu: 'IVU', total: 'TOTAL',
    paymentMethod: 'Método de pago', notes: 'Notas',
    payments: 'PAGOS RECIBIDOS', paymentDate: 'Fecha', paymentAmount: 'Cantidad', paymentMethodCol: 'Método', paymentAccount: 'Cuenta',
    amountPaid: 'Total pagado', balanceDue: 'Balance pendiente',
  } : {
    title: 'INVOICE', billTo: 'Bill to', invNumber: 'Invoice Number:', invDate: 'Invoice Date:',
    items: 'Items', qty: 'Quantity', price: 'Price', amount: 'Amount', reimbursement: 'EXPENSE REIMBURSEMENT',
    subtotal: 'Total:', withholding: 'Withholding', ivu: 'Sales tax', total: 'Invoice total:',
    paymentMethod: 'Payment method', notes: 'Notes',
    payments: 'PAYMENTS RECEIVED', paymentDate: 'Date', paymentAmount: 'Amount', paymentMethodCol: 'Method', paymentAccount: 'Account',
    amountPaid: 'Total paid', balanceDue: 'Balance due',
  };

  async function handleSendInvoice() {
    const customer = customers.find(c => c.name === inv.client);
    const email = customer?.email || '';
    if (!email) { setSendMsg('No email on file for this customer — add one in the Customers tab first.'); return; }
    setSending(true);
    setSendMsg('');
    try {
      const invoicePdf = drawInvoiceEmailPdf(await loadJsPdf(), { inv, total, businessName, businessPhone, logoDataUri, labels: t });
      const pdfBase64 = await blobToBase64(assertNonblankPdfPages(invoicePdf).output('blob'));
      const text = `Hi ${inv.client},\n\nHere's Invoice ${inv.number} for the amount of ${money(total)}.\n\nIf you have any questions, feel free to reach out.\n\nThank you,\n\n${businessName}`;
      const from = sendingEmail ? `${businessName} <${sendingEmail}>` : undefined;
      const replyTo = replyToEmail || undefined;
      await sendInvoiceViaResend({ to: email, subject: `Invoice ${inv.number}`, text, pdfBase64, filename: `Invoice_${inv.number}.pdf`, from, replyTo });
      setSendMsg(`Sent to ${email}.`);
    } catch (err) {
      setSendMsg('Could not send: ' + err.message);
    } finally {
      setSending(false);
    }
  }

  const logoEl = showLogo && <img src={logoDataUri} alt={businessName} style={{ height: 64 }} />;
  const titleBlock = isEs ? (
    <div>
      <div style={{ fontSize: 24, fontWeight: 700, color: '#1F2933' }}>{t.title}</div>
      <div style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>{businessName}</div>
      {businessPhone && <div style={{ fontSize: 12, color: '#6B7280', marginTop: 2 }}>{businessPhone}</div>}
    </div>
  ) : (
    <div style={{ textAlign: 'right' }}>
      <div style={{ fontSize: 28, letterSpacing: 2, color: '#1F2933' }}>{t.title}</div>
      <div style={{ fontSize: 13, fontWeight: 700, marginTop: 6 }}>{businessName}</div>
    </div>
  );

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }}
      className="no-print-overlay">
      <div style={{ background: '#fff', width: 620, maxHeight: '90vh', overflow: 'auto', borderRadius: 8, padding: 40 }} id="invoice-print-area">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }} className="print-hide">
          <div style={{ fontWeight: 700, fontSize: 18 }}>Invoice {inv.number}</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {sendMsg && <span style={{ fontSize: 12, color: (sendMsg.startsWith('Sent') || sendMsg.startsWith('Accepted')) ? '#0F6E56' : '#B00020', maxWidth: 220 }}>{sendMsg}</span>}
            {isStaff&&<button onClick={handleSendInvoice} disabled={sending} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '6px 12px', cursor: sending ? 'default' : 'pointer', fontSize: 13 }}>
              {sending ? 'Sending…' : 'Send Invoice'}
            </button>}
            <button onClick={() => previewNativePdf(() => drawInvoiceEmailPdf(jsPDF, { inv, total, businessName, businessPhone, logoDataUri, labels: t }), `Invoice_${inv.number}.pdf`, setSendMsg)} style={{ ...iconBtn, display: 'flex', gap: 6 }}><Printer size={14} /> Save as PDF</button>
            <button onClick={onClose} style={iconBtn}><X size={14} /></button>
          </div>
        </div>

        <div id="invoice-content-only">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
          {isEs ? (<>{titleBlock}<div>{logoEl}</div></>) : (<><div>{logoEl}</div>{titleBlock}</>)}
        </div>
        <div style={{ borderTop: '1px solid #D8DCE1', marginBottom: 18 }} />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
          <div>
            <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 4 }}>{t.billTo}</div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>{inv.client}</div>
          </div>
          <div style={{ fontSize: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 20, marginBottom: 3 }}>
              <span style={{ color: '#6B7280' }}>{t.invNumber}</span><span style={{ fontWeight: 700 }}>{inv.number}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 20, marginBottom: 3 }}>
              <span style={{ color: '#6B7280' }}>{t.invDate}</span><span style={{ fontWeight: 700 }}>{inv.date}</span>
            </div>
            {!isEs && (
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 20, marginBottom: 8 }}>
                <span style={{ color: '#6B7280' }}>Payment Due:</span><span style={{ fontWeight: 700 }}>{inv.date}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 20, background: '#F3F4F6', padding: '6px 10px', borderRadius: 4, marginTop: isEs ? 8 : 0 }}>
              <span style={{ color: '#6B7280' }}>{isEs ? 'BALANCE PENDIENTE:' : 'Amount Due (USD):'}</span><span style={{ fontWeight: 700 }}>{money(balanceDue)}</span>
            </div>
          </div>
        </div>

        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse', marginBottom: 16 }}>
          <thead><tr style={{ background: '#3B3F45', color: '#fff', textAlign: 'left' }}>
            <th style={{ padding: '8px 10px' }}>{t.items}</th>
            {isEs ? (
              <>
                <th style={{ padding: '8px 10px', textAlign: 'right' }}>{t.price}</th>
                <th style={{ padding: '8px 10px', textAlign: 'center' }}>{t.qty}</th>
              </>
            ) : (
              <>
                <th style={{ padding: '8px 10px', textAlign: 'center' }}>{t.qty}</th>
                <th style={{ padding: '8px 10px', textAlign: 'right' }}>{t.price}</th>
              </>
            )}
            <th style={{ padding: '8px 10px', textAlign: 'right' }}>{t.amount}</th>
          </tr></thead>
          <tbody>
            {inv.lines.map((l, i) => (
              <tr key={i} style={{ borderBottom: '1px solid #EEE' }}>
                <td style={{ padding: '8px 10px', fontWeight: 600 }}>
                  <div>{l.desc}</div>
                  {(l.lineType || 'service') === 'reimbursable' && <div style={{ fontSize: 9.5, fontWeight: 500, color: '#6B7280', marginTop: 2 }}>{t.reimbursement}</div>}
                </td>
                {isEs ? (
                  <>
                    <td style={{ padding: '8px 10px', textAlign: 'right' }}>{money(l.rate)}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'center' }}>{formatDecimal(l.qty)}</td>
                  </>
                ) : (
                  <>
                    <td style={{ padding: '8px 10px', textAlign: 'center' }}>{formatDecimal(l.qty)}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right' }}>{money(l.rate)}</td>
                  </>
                )}
                <td style={{ padding: '8px 10px', textAlign: 'right' }}>{money((Number(l.qty) || 0) * (Number(l.rate) || 0))}</td>
              </tr>
            ))}
          </tbody>
        </table>
</div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <div style={{ width: 240 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid #D8DCE1' }}>
              <span style={{ color: '#6B7280' }}>{t.subtotal}</span><span>{money(subtotal)}</span>
            </div>
            {reimbursableSubtotal > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 10.5 }}>
                <span style={{ color: '#6B7280' }}>{t.reimbursement}</span><span>{money(reimbursableSubtotal)}</span>
              </div>
            )}
            {inv.retention && (
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0' }}>
                <span style={{ color: '#6B7280' }}>{t.withholding}{(inv.retentionMode || 'percent') === 'percent' ? ` (${formatPercentage(inv.retentionPct)})` : ''}:</span><span>-{money(withholding)}</span>
              </div>
            )}
            {Number(inv.ivuPct) > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0' }}>
                <span style={{ color: '#6B7280' }}>{t.ivu} ({formatPercentage(inv.ivuPct)}):</span><span>{money(ivu)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid #D8DCE1', fontWeight: 700 }}>
              <span>{t.total}</span><span>{money(total)}</span>
            </div>
            {totalPaid > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
                <span style={{ color: '#6B7280' }}>{t.amountPaid}</span><span>-{money(totalPaid)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: '2px solid #1F2933', fontWeight: 700 }}>
              <span>{t.balanceDue}</span><span>{money(balanceDue)}</span>
            </div>
          </div>
        </div>

        {payments.length > 0 && (
          <div style={{ marginTop: 18 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#1F2933', marginBottom: 6 }}>{t.payments}</div>
            <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 11.5, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#F3F4F6', color: '#4B5563', textAlign: 'left' }}>
                  <th style={{ padding: '6px 8px' }}>{t.paymentDate}</th>
                  <th style={{ padding: '6px 8px' }}>{t.paymentMethodCol}</th>
                  <th style={{ padding: '6px 8px' }}>{t.paymentAccount}</th>
                  <th style={{ padding: '6px 8px', textAlign: 'right' }}>{t.paymentAmount}</th>
                </tr>
              </thead>
              <tbody>
                {payments.slice().sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(p => (
                  <tr key={p.id || `${p.date}-${p.amount}`} style={{ borderBottom: '1px solid #E5E7EB' }}>
                    <td style={{ padding: '6px 8px' }}>{p.date || '—'}</td>
                    <td style={{ padding: '6px 8px' }}>{p.method || '—'}</td>
                    <td style={{ padding: '6px 8px' }}>{p.sourceGL || '—'}</td>
                    <td style={{ padding: '6px 8px', textAlign: 'right' }}>{money(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
</div>
          </div>
        )}

        {(inv.paymentMethod || inv.notes) && (
          <div style={{ marginTop: 20, fontSize: 12, color: '#4B5563' }}>
            {inv.paymentMethod && <div style={{ marginBottom: 4 }}><strong>{t.paymentMethod}:</strong> {inv.paymentMethod}</div>}
            {inv.notes && <div><strong>{t.notes}:</strong> {inv.notes}</div>}
          </div>
        )}
        </div>
      </div>
      <style>{`@media print { .no-print-overlay { position: static !important; background: none !important; } .print-hide { display: none !important; } body * { visibility: hidden; } #invoice-print-area, #invoice-print-area * { visibility: visible; } #invoice-print-area { position: absolute; left: 0; top: 0; width: 100%; } }`}</style>
    </div>
  );
}

function CustomersView({ customers, setCustomers, invoices, setInvoices, transactions=[], setTransactions, invoiceTotal, invoiceSubtotal, onPrintStatement, clients = [], isStaff = false, businessName = '' }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [linkedClientId, setLinkedClientId] = useState('');
  const [editingName, setEditingName] = useState(null);
  const [editEmail, setEditEmail] = useState('');
  const [editLinkedClientId, setEditLinkedClientId] = useState('');
  const [editNameDraft, setEditNameDraft] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');

  // Same master-period behavior used by Reports.
  const [preset, setPreset] = useState('this_month');
  const [customFrom, setCustomFrom] = useState(todayStr());
  const [customTo, setCustomTo] = useState(todayStr());
  const [appliedCustomFrom, setAppliedCustomFrom] = useState(todayStr());
  const [appliedCustomTo, setAppliedCustomTo] = useState(todayStr());
  const [customDateError, setCustomDateError] = useState('');
  const { from, to } = getPeriodRange(preset, appliedCustomFrom, appliedCustomTo);

  const monthYearOptions = useMemo(() => {
    const months = new Set();
    invoices.forEach(inv => {
      if (inv.date && inv.date.length >= 7) months.add(inv.date.slice(0, 7));
    });
    return Array.from(months).sort().reverse().map(m => {
      const [y, mo] = m.split('-');
      const first = `${m}-01`;
      const lastDay = new Date(Number(y), Number(mo), 0).getDate();
      const last = `${m}-${String(lastDay).padStart(2, '0')}`;
      const label = new Date(Number(y), Number(mo) - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
      return { value: m, label, first, last };
    });
  }, [invoices]);

  function applyMonthYear(value) {
    if (!value) return;
    const opt = monthYearOptions.find(o => o.value === value);
    if (!opt) return;
    setCustomFrom(opt.first);
    setCustomTo(opt.last);
    setAppliedCustomFrom(opt.first);
    setAppliedCustomTo(opt.last);
    setCustomDateError('');
    setPreset('custom');
  }

  function applyCustomPeriod() {
    if (!isValidIsoDate(customFrom) || !isValidIsoDate(customTo)) {
      setCustomDateError('Enter a complete From and To date.');
      return;
    }
    if (customFrom > customTo) {
      setCustomDateError('From date cannot be after To date.');
      return;
    }
    setAppliedCustomFrom(customFrom);
    setAppliedCustomTo(customTo);
    setCustomDateError('');
  }

  function invoicePaidAsOf(inv, asOfDate) {
    const payments = Array.isArray(inv.payments) ? inv.payments : [];
    if (payments.length > 0) {
      return payments
        .filter(p => !p.date || p.date <= asOfDate)
        .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    }
    // Legacy invoices may only have aggregate paid without payment dates.
    return Number(inv.paid) || 0;
  }

  function addCustomer() {
    if (!name.trim()) return;
    setCustomers(prev => [...prev, { id: uid(), name: name.trim(), email: email.trim(), linkedClientId: linkedClientId || '' }]);
    setName('');
    setEmail('');
    setLinkedClientId('');
  }

  function startEditEmail(c) {
    setEditingName(c.name);
    setEditEmail(c.email || '');
    setEditLinkedClientId(c.linkedClientId || '');
    setEditNameDraft(c.name);
  }

  function saveEditEmail(c) {
    const newName = editNameDraft.trim();
    if (!newName) { setEditingName(null); return; }
    const renamed = newName !== c.name;
    if(!isStaff&&renamed&&invoices.some(inv=>inv.client===c.name)){window.alert('Ask TBS to rename a customer with existing invoices.');return;}
    if (customers.some(x => x.name === c.name)) {
      setCustomers(prev => prev.map(x => x.name === c.name ? { ...x, name: newName, email: editEmail.trim(), linkedClientId: editLinkedClientId || '' } : x));
    } else {
      setCustomers(prev => [...prev, { id: uid(), name: newName, email: editEmail.trim(), linkedClientId: editLinkedClientId || '' }]);
    }
    if (renamed) {
      setInvoices(prev => prev.map(inv => inv.client === c.name ? { ...inv, client: newName } : inv));
      // Credit ownership follows a customer rename as well.
      setTransactions(prev=>prev.map(t=>t.creditCustomer===c.name?
        {...t,creditCustomer:newName}:t));
    }
    setEditingName(null);
  }

  function removeCustomer(c) {
    const hasInvoices = invoices.some(inv => inv.client === c.name);
    const msg = hasInvoices
      ? `Delete ${c.name} from Customers? They still have invoices on file, so they'll keep showing in this list (without an email) until those invoices are gone.`
      : `Delete ${c.name} from Customers?`;
    if (!window.confirm(msg)) return;
    setCustomers(prev => prev.filter(x => x.name !== c.name));
  }

  // Billed = invoice activity within the selected period.
  const billedBeforeWithholding = useMemo(() => {
    const map = {};
    invoices.forEach(inv => {
      if (!inv.date || inv.date < from || inv.date > to) return;
      map[inv.client] = (map[inv.client] || 0) + invoiceSubtotal(inv);
    });
    return map;
  }, [invoices, invoiceSubtotal, from, to]);

  // A/R follows the same "as of ending date" convention used in Reports.
  const balances = useMemo(() => {
    const map = {};
    invoices.forEach(inv => {
      if (!inv.date || inv.date > to) return;
      const outstanding = Math.max(0, invoiceTotal(inv) - invoicePaidAsOf(inv, to));
      map[inv.client] = (map[inv.client] || 0) + outstanding;
    });
    return map;
  }, [invoices, invoiceTotal, to]);

  const credits=useMemo(()=>customerCreditBalances(transactions,invoices,to),[transactions,invoices,to]);
  const allNames=Array.from(new Set([
    ...customers.map(c=>c.name),...invoices.map(i=>i.client),...Object.keys(credits),
  ])).filter(Boolean);
  const searchedNames = allNames.filter(n => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return true;
    const customer = customers.find(c => c.name === n);
    return n.toLowerCase().includes(q) || (customer?.email || '').toLowerCase().includes(q);
  });

  const totalBilledBeforeWithholding = searchedNames.reduce((s, n) => s + (billedBeforeWithholding[n] || 0), 0);
  const totalOpenBalance = searchedNames.reduce((s, n) => s + (balances[n] || 0), 0);
  const totalCustomerCredit=searchedNames.reduce((s,n)=>s+(credits[n]||0),0);

  const [custSort, setCustSort] = useState({ column: null, dir: 'asc' });
  function toggleCustSort(column) {
    setCustSort(prev => prev.column === column ? { column, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { column, dir: 'asc' });
  }

  const sortedNames = useMemo(() => {
    const base = searchedNames.slice();
    if (!custSort.column) return base.sort((a, b) => a.localeCompare(b));
    return base.sort((a, b) => {
      let cmp = 0;
      if (custSort.column === 'name') cmp = a.localeCompare(b);
      else if (custSort.column === 'email') cmp = (customers.find(c => c.name === a)?.email || '').localeCompare(customers.find(c => c.name === b)?.email || '');
      else if (custSort.column === 'billed') cmp = (billedBeforeWithholding[a] || 0) - (billedBeforeWithholding[b] || 0);
      else if (custSort.column === 'balance') cmp = (balances[a] || 0) - (balances[b] || 0);
      else if (custSort.column === 'credits') cmp = (credits[a] || 0) - (credits[b] || 0);
      return custSort.dir === 'asc' ? cmp : -cmp;
    });
  }, [searchedNames, custSort, customers, billedBeforeWithholding, balances, credits]);

  function openStatement(customerName) {
    onPrintStatement({ name: customerName, from, to });
  }

  return (
    <div>
      <h2 style={{ margin: '0 0 16px' }}>Customers</h2>

      <Card style={{ marginBottom: 16 }}>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>Customer period</div>
        <div style={{ fontSize: 12.5, color: '#6B7280', marginBottom: 10 }}>
          The selected period applies to billed amounts and customer statements. Open A/R and unapplied customer credits are calculated as of the ending date. To apply a credit later, go to Transactions and choose Apply customer credit on its original deposit.
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Period</label>
            <select value={preset} onChange={e => { setPreset(e.target.value); setCustomDateError(''); }}>
              <option value="this_month">This month</option>
              <option value="last_month">Last month</option>
              <option value="this_quarter">This quarter</option>
              <option value="this_year">This year</option>
              <option value="last_year">Last year</option>
              <option value="custom">Custom</option>
            </select>
          </div>

          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Month / Year</label>
            <select defaultValue="" onChange={e => { applyMonthYear(e.target.value); e.target.value = ''; }}>
              <option value="">Select month</option>
              {monthYearOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>

          {preset === 'custom' && (
            <>
              <div>
                <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>From</label>
                <input type="date" value={customFrom} onChange={e => { setCustomFrom(e.target.value); setCustomDateError(''); }} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>To</label>
                <input type="date" value={customTo} onChange={e => { setCustomTo(e.target.value); setCustomDateError(''); }} />
              </div>
              <button type="button" onClick={applyCustomPeriod} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '7px 13px', cursor: 'pointer' }}>
                Apply period
              </button>
            </>
          )}

          <div style={{ flex: 1, minWidth: 190 }}>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Search customer</label>
            <input style={{ width: '100%' }} value={customerSearch} onChange={e => setCustomerSearch(e.target.value)} placeholder="Name or email" />
          </div>
        </div>

        {customDateError && <div style={{ color: '#B00020', fontSize: 12, marginTop: 7 }}>{customDateError}</div>}
        <div style={{ fontSize: 12.5, color: '#6B7280', marginTop: 8 }}>
          Applied period: <strong>{from}</strong> to <strong>{to}</strong>
          {preset === 'custom' && (customFrom !== appliedCustomFrom || customTo !== appliedCustomTo) && (
            <span style={{ marginLeft: 8, color: '#854F0B' }}>Unsaved date change — click Apply period.</span>
          )}
        </div>
      </Card>

      <Card style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <input style={{ flex: 1 }} placeholder="New customer name" value={name} onChange={e => setName(e.target.value)} />
          <input style={{ flex: 1 }} placeholder="Email (for sending invoices/statements)" value={email} onChange={e => setEmail(e.target.value)} />
          {isStaff && businessName === 'Twelve Business Strategies' && (
            <select value={linkedClientId} onChange={e => setLinkedClientId(e.target.value)} style={{ minWidth: 210 }}>
              <option value="">Link to Client Workspace (optional)</option>
              {clients.filter(cl => cl.name !== 'Twelve Business Strategies').map(cl => <option key={cl.id} value={cl.id}>{cl.name}</option>)}
            </select>
          )}
          <button onClick={addCustomer} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>Add</button>
        </div>
      </Card>

      <Card>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
          <thead><tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
            <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleCustSort('name')}>Customer {custSort.column === 'name' ? (custSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
            <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleCustSort('email')}>Email {custSort.column === 'email' ? (custSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
            {isStaff && businessName === 'Twelve Business Strategies' && <th style={{ padding: '6px 4px' }}>Client Workspace</th>}
            <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleCustSort('billed')}>Billed in period {custSort.column === 'billed' ? (custSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
            <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleCustSort('balance')}>Open A/R as of {to} {custSort.column === 'balance' ? (custSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
            <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleCustSort('credits')}>Customer credit as of {to} {custSort.column === 'credits' ? (custSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
            <th></th>
          </tr></thead>
          <tbody>
            {sortedNames.map(n => {
              const c = customers.find(x => x.name === n);
              return (
                <tr key={n} style={{ borderBottom: '1px solid #F0F1F3' }}>
                  {editingName === n ? (
                    <>
                      <td style={{ padding: '6px 4px' }}>
                        <input disabled={!isStaff&&invoices.some(inv=>inv.client===n)} style={{ width: 140 }} value={editNameDraft} onChange={e => setEditNameDraft(e.target.value)} />
                      </td>
                      <td style={{ padding: '6px 4px' }}>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <input style={{ width: 180 }} value={editEmail} onChange={e => setEditEmail(e.target.value)} placeholder="Email" />
                          <button onClick={() => saveEditEmail({ name: n, email: c?.email, linkedClientId: c?.linkedClientId })} style={iconBtn}><Check size={14} /></button>
                          <button onClick={() => setEditingName(null)} style={iconBtn}><X size={14} /></button>
                        </div>
                      </td>
                      {isStaff && businessName === 'Twelve Business Strategies' && (
                        <td style={{ padding: '6px 4px' }}>
                          <select value={editLinkedClientId} onChange={e => setEditLinkedClientId(e.target.value)} style={{ width: 190 }}>
                            <option value="">Not linked</option>
                            {clients.filter(cl => cl.name !== 'Twelve Business Strategies').map(cl => <option key={cl.id} value={cl.id}>{cl.name}</option>)}
                          </select>
                        </td>
                      )}
                      <td style={{ padding: '6px 4px' }}>{money(billedBeforeWithholding[n] || 0)}</td>
                      <td style={{ padding: '6px 4px' }}>{money(balances[n] || 0)}</td>
                      <td style={{ padding: '6px 4px' }}>{money(credits[n] || 0)}</td>
                      <td></td>
                    </>
                  ) : (
                    <>
                      <td style={{ padding: '6px 4px' }}>{n}</td>
                      <td style={{ padding: '6px 4px' }}>
                        <span style={{ color: c?.email ? '#1F2933' : '#9CA3AF' }}>{c?.email || 'No email'}</span>
                      </td>
                      {isStaff && businessName === 'Twelve Business Strategies' && (
                        <td style={{ padding: '6px 4px', fontSize: 12.5 }}>
                          {c?.linkedClientId
                            ? <span style={{ color: '#0F6E56', fontWeight: 600 }}>✓ {clients.find(cl => cl.id === c.linkedClientId)?.name || 'Linked client'}</span>
                            : <span style={{ color: '#9CA3AF' }}>Not linked</span>}
                        </td>
                      )}
                      <td style={{ padding: '6px 4px' }}>{money(billedBeforeWithholding[n] || 0)}</td>
                      <td style={{ padding: '6px 4px', fontWeight: (balances[n] || 0) > 0 ? 600 : 400 }}>{money(balances[n] || 0)}</td>
                      <td style={{ padding: '6px 4px', fontWeight: (credits[n]||0)>0?700:400,color:(credits[n]||0)>0?'#0F6E56':'inherit' }}>{money(credits[n]||0)}</td>
                      <td style={{ padding: '6px 4px', display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        <button onClick={() => openStatement(n)} style={iconBtn}>{isStaff?'Statement / Email':'Statement / PDF'}</button>
                        <button onClick={() => startEditEmail({ name: n, email: c?.email, linkedClientId: c?.linkedClientId })} style={iconBtn}>Edit</button>
                        {(isStaff||!invoices.some(inv=>inv.client===n))&&<button onClick={() => removeCustomer({ name: n })} style={iconBtn}><Trash2 size={14} /></button>}
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
          {sortedNames.length > 0 && (
            <tfoot>
              <tr style={{ borderTop: '2px solid #E2E5E9', fontWeight: 700 }}>
                <td style={{ padding: '6px 4px' }}>Total ({sortedNames.length})</td>
                <td></td>
                {isStaff && businessName === 'Twelve Business Strategies' && <td></td>}
                <td style={{ padding: '6px 4px' }}>{money(totalBilledBeforeWithholding)}</td>
                <td style={{ padding: '6px 4px' }}>{money(totalOpenBalance)}</td>
                <td style={{ padding: '6px 4px' }}>{money(totalCustomerCredit)}</td>
                <td></td>
              </tr>
            </tfoot>
          )}
        </table>
</div>
        {sortedNames.length === 0 && <div style={{ fontSize: 14, color: '#6B7280', padding: 8 }}>No customers match the current filter.</div>}
      </Card>
    </div>
  );
}

function CustomerStatementModal({ isStaff=true, statement, customers, invoices, invoiceTotal, onClose, businessName, sendingEmail, replyToEmail }) {
  const client = typeof statement === 'string' ? statement : statement?.name;
  const from = typeof statement === 'object' && statement?.from ? statement.from : '1900-01-01';
  const to = typeof statement === 'object' && statement?.to ? statement.to : todayStr();
  const customer = customers.find(c => c.name === client);
  const customerEmail = customer?.email || '';

  const [sending, setSending] = useState(false);
  const [sendMsg, setSendMsg] = useState('');

  function dayBeforeStatement(dateStr) {
    if (!isValidIsoDate(dateStr)) return dateStr;
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }

  function invoicePaidAsOf(inv, asOfDate) {
    const payments = Array.isArray(inv.payments) ? inv.payments : [];
    if (payments.length > 0) {
      return payments
        .filter(p => !p.date || p.date <= asOfDate)
        .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    }
    return Number(inv.paid) || 0;
  }

  const clientInvoices = invoices
    .filter(i => i.client === client)
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  const beforeFrom = dayBeforeStatement(from);
  const openingBalance = clientInvoices
    .filter(inv => inv.date && inv.date <= beforeFrom)
    .reduce((s, inv) => s + Math.max(0, invoiceTotal(inv) - invoicePaidAsOf(inv, beforeFrom)), 0);

  const activities = [];
  clientInvoices.forEach(inv => {
    if (inv.date && inv.date >= from && inv.date <= to) {
      activities.push({
        key: `inv-${inv.id}`,
        date: inv.date,
        order: 1,
        type: 'Invoice',
        reference: inv.number,
        charge: invoiceTotal(inv),
        payment: 0,
      });
    }

    const payments = Array.isArray(inv.payments) ? inv.payments : [];
    payments.forEach(p => {
      if (p.date && p.date >= from && p.date <= to) {
        activities.push({
          key: `pay-${inv.id}-${p.id || `${p.date}-${p.amount}`}`,
          date: p.date,
          order: 2,
          type: 'Payment',
          reference: `${inv.number}${p.method ? ` — ${p.method}` : ''}`,
          charge: 0,
          payment: Number(p.amount) || 0,
        });
      }
    });
  });

  activities.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order || a.reference.localeCompare(b.reference));

  let running = openingBalance;
  const statementRows = activities.map(row => {
    running += (Number(row.charge) || 0) - (Number(row.payment) || 0);
    return { ...row, runningBalance: running };
  });

  const totalCharges = activities.reduce((s, r) => s + (Number(r.charge) || 0), 0);
  const totalPayments = activities.reduce((s, r) => s + (Number(r.payment) || 0), 0);

  const closingBalance = clientInvoices
    .filter(inv => inv.date && inv.date <= to)
    .reduce((s, inv) => s + Math.max(0, invoiceTotal(inv) - invoicePaidAsOf(inv, to)), 0);

  const legacyUndatedPayments = clientInvoices.some(inv =>
    (!Array.isArray(inv.payments) || inv.payments.length === 0) && (Number(inv.paid) || 0) > 0
  );

  async function handleSendStatement() {
    if (!customerEmail) {
      setSendMsg('No email is saved for this customer. Add one in Customers first.');
      return;
    }
    setSending(true);
    setSendMsg('');
    try {
      const safeClient = String(client || 'Customer').replace(/[^a-z0-9_-]+/gi, '_');
      const filename = `Statement_${safeClient}_${from}_to_${to}.pdf`;
      const pdfBase64 = await generateCustomerStatementPdfBase64({
        businessName,
        client,
        customerEmail,
        from,
        to,
        openingBalance,
        totalCharges,
        totalPayments,
        closingBalance,
        statementRows,
        legacyUndatedPayments,
        filename,
      });
      if (!pdfBase64 || pdfBase64.length < 1500) {
        throw new Error('The statement PDF could not be generated correctly. Please try again.');
      }
      const text =
        `Hello ${client},\n\nAttached is your customer statement for ${from} through ${to}.\n` +
        `Balance as of ${to}: ${money(closingBalance)}.\n\n` +
        `If you have any questions, please contact us.\n\nThank you,\n${businessName}`;
      const fromEmail = sendingEmail ? `${businessName} <${sendingEmail}>` : undefined;
      await sendInvoiceViaResend({
        to: customerEmail,
        subject: `Customer Statement — ${businessName} — ${from} to ${to}`,
        text,
        pdfBase64,
        filename,
        from: fromEmail,
        replyTo: replyToEmail || undefined,
      });
      setSendMsg(`Statement sent to ${customerEmail}.`);
    } catch (err) {
      setSendMsg('Could not send statement: ' + err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 16 }} className="no-print-overlay">
      <div style={{ background: '#fff', width: 720, maxWidth: '96vw', maxHeight: '90vh', overflow: 'auto', borderRadius: 8, padding: 28 }} id="customer-statement-print-area">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', marginBottom: 20, flexWrap: 'wrap' }} className="print-hide">
          <div>
            <div style={{ fontWeight: 700, fontSize: 18 }}>Statement — {client}</div>
            <div style={{ fontSize: 12, color: '#6B7280', marginTop: 2 }}>{from} to {to}</div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {sendMsg && <span style={{ fontSize: 11.5, color: sendMsg.startsWith('Statement sent') ? '#0F6E56' : '#B00020', maxWidth: 250 }}>{sendMsg}</span>}
            {isStaff&&<button onClick={handleSendStatement} disabled={sending} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '7px 12px', cursor: sending ? 'default' : 'pointer' }}>
              {sending ? 'Sending…' : 'Send Statement'}
            </button>}
            <button onClick={() => window.print()} style={{ ...iconBtn, display: 'flex', gap: 6 }}><Printer size={14} /> Print / PDF</button>
            <button onClick={onClose} style={iconBtn}><X size={14} /></button>
          </div>
        </div>

        <div id="customer-statement-content" style={{ background: '#fff', width: '100%', maxWidth: '100%', boxSizing: 'border-box', padding: 2, overflow: 'visible' }}>
          <ReportHeader businessName={businessName} reportName={`Customer Statement — ${client}`} />

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 18, flexWrap: 'wrap', fontSize: 13, marginBottom: 16 }}>
            <div>
              <div style={{ color: '#6B7280', fontSize: 11 }}>CUSTOMER</div>
              <div style={{ fontWeight: 700 }}>{client}</div>
              {customerEmail && <div style={{ color: '#6B7280' }}>{customerEmail}</div>}
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ color: '#6B7280', fontSize: 11 }}>STATEMENT PERIOD</div>
              <div style={{ fontWeight: 700 }}>{from} to {to}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, marginBottom: 16 }}>
            <div style={{ background: '#F7F8FA', borderRadius: 6, padding: 9 }}>
              <div style={{ fontSize: 10.5, color: '#6B7280' }}>Opening Balance</div>
              <div style={{ fontWeight: 700 }}>{money(openingBalance)}</div>
            </div>
            <div style={{ background: '#F7F8FA', borderRadius: 6, padding: 9 }}>
              <div style={{ fontSize: 10.5, color: '#6B7280' }}>Charges</div>
              <div style={{ fontWeight: 700 }}>{money(totalCharges)}</div>
            </div>
            <div style={{ background: '#F7F8FA', borderRadius: 6, padding: 9 }}>
              <div style={{ fontSize: 10.5, color: '#6B7280' }}>Payments</div>
              <div style={{ fontWeight: 700 }}>{money(totalPayments)}</div>
            </div>
            <div style={{ background: '#EAF3DE', borderRadius: 6, padding: 9 }}>
              <div style={{ fontSize: 10.5, color: '#6B7280' }}>Balance as of {to}</div>
              <div style={{ fontWeight: 700 }}>{money(closingBalance)}</div>
            </div>
          </div>

          <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 12.5, borderCollapse: 'collapse', marginBottom: 16 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #ccc', textAlign: 'left', color: '#4B5563' }}>
                <th style={{ padding: '6px 4px' }}>Date</th>
                <th style={{ padding: '6px 4px' }}>Type</th>
                <th style={{ padding: '6px 4px' }}>Reference</th>
                <th style={{ padding: '6px 4px', textAlign: 'right' }}>Charges</th>
                <th style={{ padding: '6px 4px', textAlign: 'right' }}>Payments</th>
                <th style={{ padding: '6px 4px', textAlign: 'right' }}>Balance</th>
              </tr>
            </thead>
            <tbody>
              {openingBalance !== 0 && (
                <tr style={{ borderBottom: '1px solid #EEE' }}>
                  <td style={{ padding: '6px 4px' }}>{from}</td>
                  <td style={{ padding: '6px 4px' }}>Opening</td>
                  <td style={{ padding: '6px 4px' }}>Balance forward</td>
                  <td></td><td></td>
                  <td style={{ padding: '6px 4px', textAlign: 'right' }}>{money(openingBalance)}</td>
                </tr>
              )}
              {statementRows.map(r => (
                <tr key={r.key} style={{ borderBottom: '1px solid #EEE' }}>
                  <td style={{ padding: '6px 4px' }}>{r.date}</td>
                  <td style={{ padding: '6px 4px' }}>{r.type}</td>
                  <td style={{ padding: '6px 4px' }}>{r.reference}</td>
                  <td style={{ padding: '6px 4px', textAlign: 'right' }}>{r.charge ? money(r.charge) : ''}</td>
                  <td style={{ padding: '6px 4px', textAlign: 'right' }}>{r.payment ? `-${money(r.payment)}` : ''}</td>
                  <td style={{ padding: '6px 4px', textAlign: 'right', fontWeight: 600 }}>{money(r.runningBalance)}</td>
                </tr>
              ))}
              {statementRows.length === 0 && openingBalance === 0 && (
                <tr><td colSpan={6} style={{ padding: 10, color: '#6B7280' }}>No statement activity for this period.</td></tr>
              )}
            </tbody>
          </table>
</div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <div style={{ width: 280, borderTop: '2px solid #1F2933', paddingTop: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, fontWeight: 700 }}>
                <span>Balance as of {to}</span>
                <span>{money(closingBalance)}</span>
              </div>
            </div>
          </div>

          {legacyUndatedPayments && (
            <div style={{ fontSize: 10.5, color: '#6B7280', marginTop: 14 }}>
              Note: some older invoices contain aggregate payments without individual payment dates. Those amounts are included in the balance, but may not appear as separate payment activity within the selected period.
            </div>
          )}
        </div>
      </div>

      <style>{`
        @media print {
          .no-print-overlay { position: static !important; background: none !important; padding: 0 !important; }
          .print-hide { display: none !important; }
          body * { visibility: hidden; }
          #customer-statement-print-area, #customer-statement-print-area * { visibility: visible; }
          #customer-statement-print-area { position: absolute; left: 0; top: 0; width: 100%; max-width: none; padding: 24px; box-sizing: border-box; }
        }
      `}</style>
    </div>
  );
}

function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function getPeriodRange(preset, customFrom, customTo) {
  const today = new Date();
  const y = today.getFullYear(), m = today.getMonth();
  const iso = (d) => d.toISOString().slice(0, 10);
  if (preset === 'this_month') return { from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) };
  if (preset === 'last_month') return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
  if (preset === 'this_quarter') { const q = Math.floor(m / 3); return { from: iso(new Date(y, q * 3, 1)), to: iso(new Date(y, q * 3 + 3, 0)) }; }
  if (preset === 'this_year') return { from: iso(new Date(y, 0, 1)), to: iso(new Date(y, 11, 31)) };
  if (preset === 'last_year') return { from: iso(new Date(y - 1, 0, 1)), to: iso(new Date(y - 1, 11, 31)) };
  const fallback = todayStr();
  const safeFrom = isValidIsoDate(customFrom) ? customFrom : fallback;
  const safeTo = isValidIsoDate(customTo) ? customTo : safeFrom;
  return safeFrom <= safeTo ? { from: safeFrom, to: safeTo } : { from: safeTo, to: safeFrom };
}

function naturalAmount(gl, amount, accounts) {
  const acct = accounts.find(a => a.code === gl);
  return { amount, type: acct?.type || 'Expense' };
}

function ReportsView({ isStaff, canExecutive = false, clientId, clientIndustry = 'general', transactions, invoices, glName, invoiceTotal, invoiceSubtotal, invoiceRevenueSubtotal, invoiceReimbursableSubtotal, accounts, journalEntries, businessName, reconciliations }) {
  const cardSourceSigns = useMemo(() => inferCreditCardSourceSigns(accounts,transactions,journalEntries,reconciliations),[accounts,transactions,journalEntries,reconciliations]);
  const [preset, setPreset] = useState('this_month');
  const [selectedReport, setSelectedReport] = useState('pnl');
  const [visibleReports, setVisibleReports] = useState(['pnl', 'balance_sheet', 'cash_flow', 'ar_aging', 'ap', 'trial_balance', 'open_invoices']);
  const [breakdown, setBreakdown] = useState('none');
  const [showExportPreview, setShowExportPreview] = useState(false);
  const [showExecutiveReport, setShowExecutiveReport] = useState(false);
  // customFrom/customTo are editable drafts. The report only recalculates after
  // both dates are valid and the user applies the custom period.
  const [customFrom, setCustomFrom] = useState(todayStr());
  const [customTo, setCustomTo] = useState(todayStr());
  const [appliedCustomFrom, setAppliedCustomFrom] = useState(todayStr());
  const [appliedCustomTo, setAppliedCustomTo] = useState(todayStr());
  const [customDateError, setCustomDateError] = useState('');
  const { from, to } = getPeriodRange(preset, appliedCustomFrom, appliedCustomTo);

  function openExecutiveSavedPeriod(periodFrom,periodTo){
    if(!isValidIsoDate(periodFrom)||!isValidIsoDate(periodTo)||periodFrom>periodTo)return;
    setCustomFrom(periodFrom);
    setCustomTo(periodTo);
    setAppliedCustomFrom(periodFrom);
    setAppliedCustomTo(periodTo);
    setCustomDateError('');
    setPreset('custom');
    setShowExecutiveReport(true);
  }

  function applyCustomPeriod() {
    if (!isValidIsoDate(customFrom) || !isValidIsoDate(customTo)) {
      setCustomDateError('Enter a complete From and To date.');
      return;
    }
    if (customFrom > customTo) {
      setCustomDateError('From date cannot be after To date.');
      return;
    }
    setAppliedCustomFrom(customFrom);
    setAppliedCustomTo(customTo);
    setCustomDateError('');
  }

  // All unified accounting lines: transactions (one category each) + their source bank/card account +
  // manual journal entry lines. A single bank transaction affects TWO accounts: the category it was
  // coded to (Meals, Office Supplies...) AND the bank/card it moved through (sourceGL) — both need to
  // count, or a bank/card's own balance would miss almost everything categorized to an expense.
  const tradeReceivableGL = findTradeReceivableCode(accounts);
  // Normalize bank and credit-card postings using the same natural balance
  // sign as Bank Reconciliation. If two feeds describe one card payoff, post
  // only the bank outflow and liability decrease, never double the transfer.
  // All client records remain unchanged in Supabase.
  const { transactionPostings, mirroredCardPayments, cardTransferReviewCandidates } = useMemo(() => {
    const { postings: txPostings, matches } = cardAwareTransactionPostings(transactions, accounts, cardSourceSigns);
    const pending = potentiallyUnmatchedCardTransfers(transactions, accounts, cardSourceSigns);
    return { transactionPostings: txPostings, mirroredCardPayments: matches, cardTransferReviewCandidates: pending };
  }, [transactions, accounts, cardSourceSigns]);

  const creditLiabilityPostings=useMemo(()=>
    customerCreditLiabilityPostings(transactions,invoices),[transactions,invoices]);
  const withholdingPostings=useMemo(()=>
    invoiceWithholdingEntries(invoices),[invoices]);
  const invoicedReimbursementPostings=useMemo(()=>
    invoiceReimbursableEntries(invoices),[invoices]);
  // Missing default account codes must not cause the tax-credit asset to
  // disappear from the Balance Sheet. Existing Chart of Accounts rows win.
  const reportAccounts=useMemo(()=>[
    ...accounts,
    ...(creditLiabilityPostings.length && !accounts.some(a=>a.code===CUSTOMER_CREDITS_GL)
      ? [CUSTOMER_CREDITS_ACCOUNT] : []),
    ...(withholdingPostings.length && !accounts.some(a=>a.code===INVOICE_WITHHOLDING_GL)
      ? [INVOICE_WITHHOLDING_ACCOUNT] : []),
    ...(invoicedReimbursementPostings.length && !accounts.some(a=>a.code===INVOICE_REIMBURSEMENT_GL)
      ? [INVOICE_REIMBURSEMENT_ACCOUNT] : []),
  ],[accounts,creditLiabilityPostings.length,withholdingPostings.length,invoicedReimbursementPostings.length]);

  const postings = useMemo(() => {
    const list = transactionPostings
      .filter(p => !(p.category && p.gl === tradeReceivableGL && tradeReceivableGL));
    const linkedIds = linkedInvoiceTransactionIds(invoices);
    transactions.forEach(t => {
      if (t.gl !== tradeReceivableGL || !tradeReceivableGL || t.gl === t.sourceGL) return;
      // The invoice ledger already contains credits from linked deposits.
      const amount = arBankCategoryPosting(t, tradeReceivableGL, linkedIds);
      if (amount !== null) list.push({ id: `${t.id}-ar`, date: t.date, gl: t.gl, amount,
        source: 'Transaction', description: t.description, transactionId: t.id });
    });
    // Issued invoices debit A/R. Payments credit A/R, including those allocated
    // to several invoices from a SINGLE bank deposit. Do not manufacture bank rows.
    list.push(...invoiceReceivableEntries(invoices, invoiceTotal, tradeReceivableGL));
    // The amount withheld is a tax-credit asset, not an expense or a reduction
    // in gross sales. One dated 1350 debit per invoice, with no duplicate JE.
    list.push(...withholdingPostings);
    // An invoiced reimbursement is recovery of an advance, not sales revenue.
    // Its A/R debit is already in invoiceReceivableEntries; credit asset 1150.
    list.push(...invoicedReimbursementPostings);
    // Customer advances are liabilities until applied to invoices. The bank
    // source entry already contains the full original deposit.
    list.push(...creditLiabilityPostings);
    journalEntries.forEach(je => {
      je.lines.forEach(l => {
        if (!l.gl) return;
        const acct = accounts.find(a => a.code === l.gl);
        const isDebitSide = acct && (acct.type === 'Asset' || acct.type === 'Expense');
        const debit = Number(l.debit) || 0, credit = Number(l.credit) || 0;
        const amt = isDebitSide ? (debit - credit) : (credit - debit);
        list.push({ date: je.date, gl: l.gl, amount: amt, source: 'Journal Entry', description: `Journal Entry — ${je.memo || l.desc || 'no memo'}` });
      });
    });
    return list;
  }, [transactionPostings, transactions, journalEntries, accounts, invoices, invoiceTotal, tradeReceivableGL, creditLiabilityPostings, withholdingPostings, invoicedReimbursementPostings]);

  function balanceAsOf(gl, asOfDate) {
    return postings.filter(p => p.gl === gl && p.date <= asOfDate).reduce((s, p) => s + p.amount, 0);
  }
  function activityInPeriod(gl, fromD, toD) {
    return postings.filter(p => p.gl === gl && p.date >= fromD && p.date <= toD).reduce((s, p) => s + p.amount, 0);
  }

  const revenueAccts = accounts.filter(a => a.type === 'Revenue');
  const otherIncomeAccts = accounts.filter(a => a.type === OTHER_INCOME_TYPE);
  const expenseAccts = accounts.filter(a => a.type === 'Expense');
  const assetAccts = reportAccounts.filter(a => a.type === 'Asset');
  const liabilityAccts = reportAccounts.filter(a => a.type === 'Liability');
  const equityAccts = accounts.filter(a => a.type === 'Equity');
  const cashAccts = assetAccts.filter(a => /banc|bppr|cash|efectivo|caja/i.test(a.name));

  // Invoice revenue is the billed service/product amount before withholding.
  // Withholding affects A/R / amount due, not revenue. IVU is excluded from revenue.
  const invoiceRevenueInPeriod = invoices.filter(inv => inv.date >= from && inv.date <= to).reduce((s, inv) => s + invoiceRevenueSubtotal(inv), 0);
  const invoiceReimbursableInPeriod = invoices.filter(inv => inv.date >= from && inv.date <= to).reduce((s, inv) => s + invoiceReimbursableSubtotal(inv), 0);

  const revenueRows = revenueAccts.map(a => ({ ...a, value: activityInPeriod(a.code, from, to) }));
  const totalRevenue = revenueRows.reduce((s, r) => s + r.value, 0) + invoiceRevenueInPeriod;
  const otherIncomeRows = otherIncomeAccts.map(a => ({ ...a, value: activityInPeriod(a.code, from, to) }));
  const totalOtherIncome = otherIncomeRows.reduce((s, r) => s + r.value, 0);
  const expenseRows = expenseAccts.map(a => ({ ...a, value: activityInPeriod(a.code, from, to) }));
  const cogsRows = expenseRows.filter(r => r.isCogs);
  const otherExpenseRows = expenseRows.filter(r => !r.isCogs);
  const totalCogs = cogsRows.reduce((s, r) => s + r.value, 0);
  const totalOtherExpense = otherExpenseRows.reduce((s, r) => s + r.value, 0);
  const totalExpense = totalCogs + totalOtherExpense;
  const {grossProfit,operatingIncome,netIncome}=pnlWithOtherIncome({
    sales:totalRevenue,cogs:totalCogs,operatingExpenses:totalOtherExpense,
    otherIncome:totalOtherIncome,
  });

  const assetRows = assetAccts.map(a => ({ ...a, value: balanceAsOf(a.code, to) }));
  const totalAssets = assetRows.reduce((s, r) => s + r.value, 0);
  const liabilityRows = liabilityAccts.map(a => ({ ...a, value: balanceAsOf(a.code, to) }));
  const totalLiabilities = liabilityRows.reduce((s, r) => s + r.value, 0);
  const equityRows = equityAccts.map(a => ({ ...a, value: balanceAsOf(a.code, to) }));
  const accumulatedIncome = incomeThroughDate(postings, accounts, invoices, invoiceRevenueSubtotal, to);
  const totalEquity = equityRows.reduce((s, r) => s + r.value, 0) + accumulatedIncome;
  const balanceSheetDifference = Number((totalAssets - totalLiabilities - totalEquity).toFixed(2));
  const reconciliationDrift = bankReconciliationDrift(reconciliations, postings, accounts, to);
  const receivableBridge = receivableLedgerBridge({ invoices, invoiceTotal, postings, transactions, arCode: tradeReceivableGL, asOf: to });
  const receivableMismatch = receivableBridge && Math.abs(receivableBridge.variance) >= .01;


  const cashRows = cashAccts.map(a => ({ ...a, change: activityInPeriod(a.code, from, to) }));
  const netCashChange = cashRows.reduce((s, r) => s + r.change, 0);

  // ---- Full Cash Flow Statement (approximates the Sales/Purchases/Payroll/Owners grouping used by Wave) ----
  function dayBefore(dateStr) {
    if (!isValidIsoDate(dateStr)) return todayStr();
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }
  const isPayrollLiability = a => a.type === 'Liability' && /payroll|s&w|fica|sinot|income tax/i.test(a.name);
  const otherLiabilityAccts = liabilityAccts.filter(a => !isPayrollLiability(a));
  const payrollLiabilityAccts = liabilityAccts.filter(isPayrollLiability);
  const otherAssetAccts = assetAccts.filter(a => !cashAccts.includes(a) && !/receivable/i.test(a.name));

  const cfSalesRows = revenueAccts.map(a => ({ ...a, value: activityInPeriod(a.code, from, to) }));
  const cfTotalSales = cfSalesRows.reduce((s, r) => s + r.value, 0) + invoiceRevenueInPeriod;
  const cfPurchaseRows = [
    ...expenseAccts.filter(a => !/wages|s&w|payroll/i.test(a.name)).map(a => ({ ...a, value: -activityInPeriod(a.code, from, to) })),
    ...otherLiabilityAccts.map(a => ({ ...a, value: activityInPeriod(a.code, from, to) })),
  ];
  const cfTotalPurchases = cfPurchaseRows.reduce((s, r) => s + r.value, 0);
  const cfPayrollRows = [
    ...expenseAccts.filter(a => /wages|s&w|payroll/i.test(a.name)).map(a => ({ ...a, value: -activityInPeriod(a.code, from, to) })),
    ...payrollLiabilityAccts.map(a => ({ ...a, value: activityInPeriod(a.code, from, to) })),
  ];
  const cfTotalPayroll = cfPayrollRows.reduce((s, r) => s + r.value, 0);
  const cfOperating = cfTotalSales + cfTotalPurchases + cfTotalPayroll;

  const cfInvestingRows = otherAssetAccts.map(a => ({ ...a, value: -activityInPeriod(a.code, from, to) }));
  const cfInvesting = cfInvestingRows.reduce((s, r) => s + r.value, 0);

  const cfFinancingRows = equityAccts.map(a => ({ ...a, value: activityInPeriod(a.code, from, to) }));
  const cfFinancing = cfFinancingRows.reduce((s, r) => s + r.value, 0);

  const cfStartingRows = cashAccts.map(a => ({ ...a, value: balanceAsOf(a.code, dayBefore(from)) }));
  const cfTotalStarting = cfStartingRows.reduce((s, r) => s + r.value, 0);
  const cfEndingRows = cashAccts.map(a => ({ ...a, value: balanceAsOf(a.code, to) }));
  const cfTotalEnding = cfEndingRows.reduce((s, r) => s + r.value, 0);
  const cfGrossInflow = postings.filter(p => cashAccts.some(a => a.code === p.gl) && p.date >= from && p.date <= to && p.amount > 0).reduce((s, p) => s + p.amount, 0);
  const cfGrossOutflow = postings.filter(p => cashAccts.some(a => a.code === p.gl) && p.date >= from && p.date <= to && p.amount < 0).reduce((s, p) => s + p.amount, 0);

  function invoicePaidAsOf(inv, asOfDate) {
    return invoicePaidAsOfDate(inv, asOfDate);
  }

  const openInvoicesForExport = invoices
    .filter(i => {
      if (i.date > to) return false;
      return invoiceTotal(i) - invoicePaidAsOf(i, to) > 0.005;
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const uncategorizedTransactions = useMemo(() => {
    return transactions
      .filter(t => !t.gl && t.date >= from && t.date <= to)
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [transactions, from, to]);
  const uncategorizedNet = uncategorizedTransactions.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  // Same signed postings, invoice recognition and end date as the existing P&L and BS.
  // Previous period uses an equal count of days; no yearly market benchmark is assumed.
  const priorExecutivePeriod=previousComparablePeriod(from,to);
  const pnlCodes=new Set([...revenueAccts,...expenseAccts,...otherIncomeAccts].map(a=>a.code));
  const periodRecordCount=postings.filter(p=>p.date>=from&&p.date<=to&&pnlCodes.has(p.gl)).length
    +invoices.filter(inv=>inv.date>=from&&inv.date<=to).length;
  const priorPostings=priorExecutivePeriod?postings.filter(p=>
    p.date>=priorExecutivePeriod.from&&p.date<=priorExecutivePeriod.to):[];
  const priorInvoices=priorExecutivePeriod?invoices.filter(inv=>
    inv.date>=priorExecutivePeriod.from&&inv.date<=priorExecutivePeriod.to):[];
  const priorRevenue=priorPostings.filter(p=>revenueAccts.some(a=>a.code===p.gl))
    .reduce((sum,p)=>sum+(Number(p.amount)||0),0)
    +priorInvoices.reduce((sum,inv)=>sum+(Number(invoiceRevenueSubtotal(inv))||0),0);
  const priorExpenses=priorPostings.filter(p=>expenseAccts.some(a=>a.code===p.gl))
    .reduce((sum,p)=>sum+(Number(p.amount)||0),0);
  const priorOtherIncome=priorPostings.filter(p=>otherIncomeAccts.some(a=>a.code===p.gl))
    .reduce((sum,p)=>sum+(Number(p.amount)||0),0);
  const priorFinancial={
    from:priorExecutivePeriod?.from||'',to:priorExecutivePeriod?.to||'',
    revenue:priorRevenue,expenses:priorExpenses,otherIncome:priorOtherIncome,
    netIncome:priorRevenue+priorOtherIncome-priorExpenses,
    hasActivity:priorPostings.some(p=>pnlCodes.has(p.gl))||priorInvoices.length>0,
  };
  // Reconstruct each selected comparison range with the exact signed
  // postings and invoice recognition used in the current report.
  function financialsForExecutiveRange(rangeFrom,rangeTo){
    const windowPostings=postings.filter(p=>p.date>=rangeFrom&&p.date<=rangeTo);
    const activity=(codes)=>windowPostings.filter(p=>codes.has(p.gl))
      .reduce((sum,p)=>sum+(Number(p.amount)||0),0);
    const revenueCodes=new Set(revenueAccts.map(a=>a.code));
    const otherIncomeCodes=new Set(otherIncomeAccts.map(a=>a.code));
    const expenseCodes=new Set(expenseAccts.map(a=>a.code));
    const cogsCodes=new Set(cogsRows.map(a=>a.code));
    const invoiceRecords=invoices.filter(i=>i.date>=rangeFrom&&i.date<=rangeTo);
    const revenue=activity(revenueCodes)+invoiceRecords.reduce((sum,i)=>sum+(Number(invoiceRevenueSubtotal(i))||0),0);
    const otherIncome=activity(otherIncomeCodes);
    const expenses=activity(expenseCodes);
    const endingCash=cashAccts.reduce((sum,a)=>sum+balanceAsOf(a.code,rangeTo),0);
    const beforeStart=new Date(Date.parse(rangeFrom+'T00:00:00Z')-86400000).toISOString().slice(0,10);
    const startingCash=cashAccts.reduce((sum,a)=>sum+balanceAsOf(a.code,beforeStart),0);
    return {
      revenue,otherIncome,expenses,netIncome:revenue+otherIncome-expenses,
      cogs:activity(cogsCodes),hasCogs:cogsRows.length>0,
      cash:endingCash,cashMovement:endingCash-startingCash,
      receivables:tradeReceivableGL?balanceAsOf(tradeReceivableGL,rangeTo):null,
      assets:assetAccts.reduce((sum,a)=>sum+balanceAsOf(a.code,rangeTo),0),
      liabilities:liabilityAccts.reduce((sum,a)=>sum+balanceAsOf(a.code,rangeTo),0),
      periodRecords:windowPostings.some(p=>revenueCodes.has(p.gl)||expenseCodes.has(p.gl)||otherIncomeCodes.has(p.gl))||invoiceRecords.length>0,
    };
  }
  const executiveFinancials={
    revenue:totalRevenue,otherIncome:totalOtherIncome,cogs:totalCogs,hasCogs:cogsRows.length>0,
    expenses:totalExpense,netIncome,cash:cfTotalEnding,cashMovement:netCashChange,
    receivables:tradeReceivableGL?balanceAsOf(tradeReceivableGL,to):null,
    liabilities:totalLiabilities,assets:totalAssets,balanceDifference:balanceSheetDifference,
    expenseRows,periodRecords:periodRecordCount,
    reconciliationAlerts:reconciliationDrift.length,
    arMismatch:Boolean(receivableMismatch),
    uncategorizedCount:uncategorizedTransactions.length,
  };


  const REPORT_OPTIONS = [
    ['pnl', 'P&L (Income Statement)'],
    ['balance_sheet', 'Balance Sheet'],
    ['cash_flow', 'Cash Flow'],
    ['ar_aging', 'A/R Aging'],
    ['trial_balance', 'Trial Balance'],
    ['ap', 'A/P (Accounts Payable)'],
    ['open_invoices', 'Open Invoices'],
    ['uncategorized', 'Uncategorized Transactions'],
    ['unreconciled', 'Unreconciled Transactions'],
  ];

  function toggleVisibleReport(key) {
    setVisibleReports(prev => prev.includes(key) ? prev.filter(x => x !== key) : [...prev, key]);
  }
  function selectAllReports() {
    setVisibleReports(REPORT_OPTIONS.map(([id]) => id));
  }
  function clearReportSelection() {
    setVisibleReports([]);
  }

  function getReportData(key) {
    if (key === 'pnl') {
      const rows = [
        ...revenueRows.filter(r => r.value !== 0).map(r => [r.code, r.name, r.value]),
        ...(invoiceRevenueInPeriod !== 0 ? [['', 'Invoicing (Service Revenue)', invoiceRevenueInPeriod]] : []),
        ['', 'Total Sales', totalRevenue],
        ...(cogsRows.length > 0 ? [
          ...cogsRows.filter(r => r.value !== 0).map(r => [r.code, r.name, r.value]),
          ['', 'Total COGS', totalCogs],
          ['', 'Gross Profit', grossProfit],
        ] : []),
        ...otherExpenseRows.filter(r => r.value !== 0).map(r => [r.code, r.name, r.value]),
        ['', 'Operating Expenses', totalOtherExpense],
        ...(totalCogs !== 0 ? [['', 'Total Expenses incl. COGS', totalExpense]] : []),
        ['', 'Operating Income', operatingIncome],
        ...(otherIncomeRows.some(r=>r.value!==0) ? [
          ...otherIncomeRows.filter(r=>r.value!==0).map(r=>[r.code,r.name,r.value]),
          ['', 'Total Non-Operating Income',totalOtherIncome],
        ] : []),
        ['', 'Net Income', netIncome],
      ];
      return { title: `P&L — ${from} to ${to}`, header: ['Code', 'Account', 'Amount'], rows };
    }
    if (key === 'balance_sheet') {
      const rows = [
        ...assetRows.filter(r => r.value !== 0).map(r => [r.code, r.name, r.value]),
        ['', 'Total Assets', totalAssets],
        ...liabilityRows.filter(r => r.value !== 0).map(r => [r.code, r.name, r.value]),
        ['', 'Total Liabilities', totalLiabilities],
        ...equityRows.filter(r => r.value !== 0).map(r => [r.code, r.name, r.value]),
        ['', 'Accumulated income through ending date', accumulatedIncome],
        ['', 'Total Equity', totalEquity],
        ['', 'Liabilities + Equity', totalLiabilities + totalEquity],
        ['', 'Balance Check (Assets - Liabilities - Equity)', balanceSheetDifference],
        ...(reconciliationDrift.length || receivableMismatch ? [['', 'ACCOUNTING VALIDATION REQUIRED — see differences below', '']] : []),
        ...reconciliationDrift.map(r => [r.gl, `UNRESOLVED — ${r.name}: current ledger less approved statement`, r.variance]),
        ...(receivableMismatch ? [[tradeReceivableGL, 'UNRESOLVED — A/R general ledger less invoice subledger', receivableBridge.variance]] : []),
      ];
      return { title: `Balance Sheet — as of ${to}`, header: ['Code', 'Account', 'Amount'], rows };
    }
    if (key === 'cash_flow') {
      const rows = [
        ['', 'OPERATING ACTIVITIES', ''],
        ...cfSalesRows.filter(r => r.value !== 0).map(r => [r.code, r.name, r.value]),
        ['', 'Total Sales', cfTotalSales],
        ...cfPurchaseRows.filter(r => r.value !== 0).map(r => [r.code, r.name, r.value]),
        ['', 'Total Purchases', cfTotalPurchases],
        ...cfPayrollRows.filter(r => r.value !== 0).map(r => [r.code, r.name, r.value]),
        ['', 'Total Payroll', cfTotalPayroll],
        ['', 'Net Cash from Operating Activities', cfOperating],
        ['', 'INVESTING ACTIVITIES', ''],
        ...cfInvestingRows.filter(r => r.value !== 0).map(r => [r.code, r.name, r.value]),
        ['', 'Net Cash from Investing Activities', cfInvesting],
        ['', 'FINANCING ACTIVITIES', ''],
        ...cfFinancingRows.filter(r => r.value !== 0).map(r => [r.code, r.name, r.value]),
        ['', 'Net Cash from Financing Activities', cfFinancing],
        ['', 'OVERVIEW', ''],
        ...cfStartingRows.map(r => [r.code, r.name, r.value]),
        ['', 'Total Starting Balance', cfTotalStarting],
        ...cfEndingRows.map(r => [r.code, r.name, r.value]),
        ['', 'Total Ending Balance', cfTotalEnding],
        ['', 'Gross Cash Inflow', cfGrossInflow],
        ['', 'Gross Cash Outflow', cfGrossOutflow],
        ['', 'Net Cash Change', netCashChange],
      ];
      return { title: `Cash Flow — ${from} to ${to}`, header: ['Code', 'Line', 'Amount'], rows };
    }
    if (key === 'ar_aging') {
      const buckets = ['Current', '1-30', '31-60', '61-90', '90+'];
      const asOfDate = new Date(`${to}T00:00:00`);
      const byClient = {};
      openInvoicesForExport.forEach(inv => {
        const paidAsOf = invoicePaidAsOf(inv, to);
        const bal = invoiceTotal(inv) - paidAsOf;
        if (bal <= 0.005) return;
        const invoiceDate = new Date(`${inv.date}T00:00:00`);
        const days = Math.max(0, Math.floor((asOfDate - invoiceDate) / 86400000));
        const bucket = days <= 0 ? 'Current' : days <= 30 ? '1-30' : days <= 60 ? '31-60' : days <= 90 ? '61-90' : '90+';
        byClient[inv.client] = byClient[inv.client] || { Current: 0, '1-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
        byClient[inv.client][bucket] += bal;
      });
      const rows = Object.keys(byClient).sort().map(client => {
        const bucketValues = buckets.map(b => byClient[client][b] || 0);
        return [client, ...bucketValues, bucketValues.reduce((s, v) => s + v, 0)];
      });
      const totals = buckets.map(b => Object.values(byClient).reduce((s, row) => s + (row[b] || 0), 0));
      const grandTotal = totals.reduce((s, v) => s + v, 0);
      if (rows.length) rows.push(['Total', ...totals, grandTotal]);
      return { title: `A/R Aging — as of ${to}`, header: ['Customer', ...buckets, 'Total'], rows };
    }
    if (key === 'trial_balance') {
      const trialRows = reportAccounts.map(a => {
        const bal = balanceAsOf(a.code, to);
        const isDebitNormal = a.type === 'Asset' || a.type === 'Expense';
        let debit = 0, credit = 0;
        if (isDebitNormal) { if (bal >= 0) debit = bal; else credit = -bal; }
        else { if (bal >= 0) credit = bal; else debit = -bal; }
        return { code: a.code, name: a.name, type: a.type, debit, credit };
      }).filter(r => r.debit !== 0 || r.credit !== 0);
      const totalDebit = trialRows.reduce((s, r) => s + r.debit, 0);
      const totalCredit = trialRows.reduce((s, r) => s + r.credit, 0);
      const rows = [
        ...trialRows.map(r => [r.code, r.name, r.type, r.debit || '', r.credit || '']),
        ['', 'Total', '', totalDebit, totalCredit],
        ...(reconciliationDrift.length || receivableMismatch ? [['', 'ACCOUNTING VALIDATION REQUIRED — review bank/A/R discrepancies', '', '', '']] : []),
      ];
      return { title: `Trial Balance — as of ${to}`, header: ['Code', 'Account', 'Type', 'Debit', 'Credit'], rows };
    }
    if (key === 'ap') {
      const rows = [
        ...liabilityRows.filter(r => r.value !== 0).map(r => [r.code, r.name, -r.value]),
        ['', 'Total A/P', -totalLiabilities],
      ];
      return { title: `A/P — as of ${to}`, header: ['Code', 'Account', 'Amount'], rows };
    }
    if (key === 'open_invoices') {
      const rows = openInvoicesForExport.map(i => {
        const paidAsOf = invoicePaidAsOf(i, to);
        const balanceAsOf = invoiceTotal(i) - paidAsOf;
        return [i.number, i.client, i.date, invoiceTotal(i), balanceAsOf, paidAsOf > 0 ? 'Partial' : 'Pending'];
      });
      return { title: `Open Invoices — as of ${to}`, header: ['Invoice #', 'Customer', 'Date', 'Total', 'Balance', 'Status'], rows };
    }
    if (key === 'uncategorized') {
      const rows = uncategorizedTransactions.map(t => [
        t.date,
        t.description,
        Number(t.amount) >= 0 ? 'Income' : 'Expense',
        Number(t.amount) || 0,
        t.sourceGL ? `${t.sourceGL} — ${accounts.find(a => a.code === t.sourceGL)?.name || ''}` : 'Unassigned',
        t.status || 'REVIEW',
      ]);
      return { title: `Uncategorized Transactions — ${from} to ${to}`, header: ['Date', 'Description', 'Type', 'Amount', 'Source Account', 'Status'], rows };
    }
    if (key === 'unreconciled') {
      const latestApproved = {};
      const cumulativeVerifiedByGl = {};
      (reconciliations || []).filter(r => r.status === 'PASS').forEach(r => {
        const cur = latestApproved[r.gl];
        if (!cur || r.periodEnd > cur.periodEnd) latestApproved[r.gl] = r;
        cumulativeVerifiedByGl[r.gl] = cumulativeVerifiedByGl[r.gl] || new Set();
        (r.verifiedIds || []).forEach(id => cumulativeVerifiedByGl[r.gl].add(id));
      });
      const rows = [];
      Object.values(latestApproved).forEach(r => {
        const verifiedSet = cumulativeVerifiedByGl[r.gl] || new Set();
        transactions.forEach(t => {
          if (t.sourceGL !== r.gl || t.date > r.periodEnd || t.date < from || t.date > to || verifiedSet.has(t.id)) return;
          rows.push([t.date, t.description, t.amount, `${r.gl} — ${accounts.find(a => a.code === r.gl)?.name || ''}`, `Approved through ${r.periodEnd}`]);
        });
      });
      rows.sort((a, b) => a[0].localeCompare(b[0]));
      return { title: `Unreconciled Transactions — ${from} to ${to}`, header: ['Date', 'Description', 'Amount', 'Account', 'Last approved period'], rows };
    }
    return { title: '', header: [], rows: [] };
  }

  function parseLocalDate(iso) {
    if (!isValidIsoDate(iso)) {
      const safe = todayStr().split('-').map(Number);
      return new Date(safe[0], safe[1] - 1, safe[2]);
    }
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function formatLocalDate(d) {
    const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  function toNumeralDate(iso) {
    const [y, m, d] = iso.split('-');
    return `${m}-${d}-${y}`;
  }
  function getSubPeriods(fromD, toD, kind) {
    const periods = [];
    let cursor = parseLocalDate(fromD);
    const end = parseLocalDate(toD);
    while (cursor <= end) {
      let periodFrom, periodTo, label;
      if (kind === 'monthly') {
        periodFrom = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
        periodTo = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
        label = periodFrom.toLocaleString('en-US', { month: 'short', year: 'numeric' });
        cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
      } else if (kind === 'quarterly') {
        const q = Math.floor(cursor.getMonth() / 3);
        periodFrom = new Date(cursor.getFullYear(), q * 3, 1);
        periodTo = new Date(cursor.getFullYear(), q * 3 + 3, 0);
        label = `Q${q + 1} ${cursor.getFullYear()}`;
        cursor = new Date(cursor.getFullYear(), q * 3 + 3, 1);
      } else {
        periodFrom = new Date(cursor.getFullYear(), 0, 1);
        periodTo = new Date(cursor.getFullYear(), 11, 31);
        label = String(cursor.getFullYear());
        cursor = new Date(cursor.getFullYear() + 1, 0, 1);
      }
      const pf = periodFrom < parseLocalDate(fromD) ? fromD : formatLocalDate(periodFrom);
      const pt = periodTo > end ? toD : formatLocalDate(periodTo);
      periods.push({ label, from: pf, to: pt });
    }
    return periods;
  }

  function getBreakdownData(key, kind) {
    const periods = getSubPeriods(from, to, kind);
    const isAsOf = key === 'balance_sheet';
    let rowAccounts = [];
    if (key === 'pnl') rowAccounts = [...revenueAccts, ...expenseAccts, ...otherIncomeAccts];
    else if (key === 'balance_sheet') rowAccounts = [...assetAccts, ...liabilityAccts, ...equityAccts];
    else if (key === 'ap') rowAccounts = liabilityAccts;
    else return null;

    const header = ['Code', 'Account', ...periods.map(p => p.label)];
    const rows = rowAccounts.map(a => {
      const values = periods.map(p => {
        if (isAsOf) return balanceAsOf(a.code, p.to);
        const v = activityInPeriod(a.code, p.from, p.to);
        return key === 'ap' ? -v : v;
      });
      return [a.code, a.name, ...values];
    }).filter(r => r.slice(2).some(v => v !== 0));
    if(key==='pnl'){
      const periodValues=periods.map(p=>{
        const sales=revenueAccts.reduce((sum,a)=>sum+activityInPeriod(a.code,p.from,p.to),0)
          +invoices.filter(i=>i.date>=p.from&&i.date<=p.to).reduce((sum,i)=>sum+invoiceRevenueSubtotal(i),0);
        const costs=cogsRows.reduce((sum,a)=>sum+activityInPeriod(a.code,p.from,p.to),0);
        const operatingExpenses=otherExpenseRows.reduce((sum,a)=>sum+activityInPeriod(a.code,p.from,p.to),0);
        const otherIncome=otherIncomeAccts.reduce((sum,a)=>sum+activityInPeriod(a.code,p.from,p.to),0);
        return pnlWithOtherIncome({sales,cogs:costs,operatingExpenses,otherIncome});
      });
      const operationalRows=rows.filter(r=>!otherIncomeAccts.some(a=>a.code===r[0]));
      const nonOperatingRows=rows.filter(r=>otherIncomeAccts.some(a=>a.code===r[0]));
      const extraNonOperating=nonOperatingRows.length>0||periodValues.some(v=>v.totalOtherIncome!==0);
      const summary=(label,key)=>['',label,...periodValues.map(p=>p[key])];
      rows.splice(0,rows.length,...operationalRows,
        summary('Operating Income','operatingIncome'),
        ...(extraNonOperating?[...nonOperatingRows,summary('Total Non-Operating Income','totalOtherIncome')]:[]),
        summary('Net Income','netIncome'));
    }
    return { title: `${REPORT_OPTIONS.find(([id]) => id === key)[1]} — ${toNumeralDate(from)} to ${toNumeralDate(to)} (${kind})`, header, rows };
  }

  function downloadReportCSV(format='xlsx') {
    const usesBreakdown = breakdown !== 'none' && ['pnl', 'balance_sheet', 'ap'].includes(selectedReport);
    const { title, header, rows } = usesBreakdown ? getBreakdownData(selectedReport, breakdown) : getReportData(selectedReport);
    exportReportRows([[businessName],[title],[from+' — '+to],[],header,...rows],`${selectedReport}_${from}_to_${to}`,format,businessName+' — '+title);
  }

  const byMonth = useMemo(() => {
    const map = {};
    transactions.forEach(t => {
      const m = t.date.slice(0, 7);
      map[m] = map[m] || { revenue: 0, expense: 0, otherIncome:0 };
      const acct = accounts.find(g => g.code === t.gl);
      if (acct?.type === 'Expense') map[m].expense += Math.abs(t.amount);
      if (acct?.type === 'Revenue') map[m].revenue += Math.abs(t.amount);
      if (acct?.type === OTHER_INCOME_TYPE) map[m].otherIncome += Number(t.amount)||0;
    });
    invoices.forEach(inv => {
      const m = inv.date.slice(0, 7);
      map[m] = map[m] || { revenue: 0, expense: 0, otherIncome:0 };
      map[m].revenue += invoiceRevenueSubtotal(inv);
    });
    return Object.entries(map).sort();
  }, [transactions, invoices, invoiceRevenueSubtotal, accounts]);

  function downloadCSV(format='xlsx') {
    exportReportRows([['Month','Sales','Expenses','Other Income','Net Income'],...byMonth.map(([m,v])=>[m,v.revenue,v.expense,v.otherIncome,v.revenue+v.otherIncome-v.expense])],'monthly_report',format,'Monthly report');
  }

  const PRESETS = [
    ['this_month', 'This month'], ['last_month', 'Last month'], ['this_quarter', 'This quarter'],
    ['this_year', 'This year'], ['last_year', 'Last year'], ['custom', 'Custom'],
  ];

  const [drillDown, setDrillDown] = useState(null); // { gl, label, mode: 'period' | 'asOf' }

  const Row = ({ label, value, bold, gl, mode }) => (
    <div
      onClick={gl ? () => setDrillDown({ gl, label, mode }) : undefined}
      style={{
        display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 14, fontWeight: bold ? 700 : 400,
        cursor: gl ? 'pointer' : 'default', color: gl ? '#0C447C' : 'inherit', textDecoration: gl ? 'underline' : 'none',
      }}>
      <span>{label}</span><span>{money(value)}</span>
    </div>
  );

  const monthYearOptions = useMemo(() => reportMonthOptions({ transactions, invoices, journalEntries }), [transactions, invoices, journalEntries]);
  function applyMonthYear(value) {
    if (!value) return;
    const opt = monthYearOptions.find(o => o.value === value);
    if (opt) {
      setCustomFrom(opt.first);
      setCustomTo(opt.last);
      setAppliedCustomFrom(opt.first);
      setAppliedCustomTo(opt.last);
      setCustomDateError('');
      setPreset('custom');
    }
  }

  return (
    <div>
      <h2 style={{ margin: '0 0 16px' }}>Financial Reports</h2>

      <Card style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          {PRESETS.map(([id, label]) => (
            <button key={id} onClick={() => setPreset(id)}
              style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #E2E5E9', cursor: 'pointer', fontSize: 14,
                background: preset === id ? '#17365D' : '#fff', color: preset === id ? '#fff' : '#1F2933' }}>
              {label}
            </button>
          ))}
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Month/Year</label>
            <select onChange={e => applyMonthYear(e.target.value)} defaultValue="">
              <option value="">Select…</option>
              {monthYearOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          {preset === 'custom' && (
            <>
              <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>From</label>
                <input type="date" value={customFrom} onChange={e => { setCustomFrom(e.target.value); setCustomDateError(''); }} /></div>
              <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>To</label>
                <input type="date" value={customTo} onChange={e => { setCustomTo(e.target.value); setCustomDateError(''); }} /></div>
              <button
                type="button"
                onClick={applyCustomPeriod}
                style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '7px 13px', cursor: 'pointer' }}>
                Apply period
              </button>
            </>
          )}
        </div>
        {customDateError && <div style={{ color: '#B00020', fontSize: 12, marginTop: 7 }}>{customDateError}</div>}
        <div style={{ fontSize: 13, color: '#6B7280', marginTop: 8 }}>
          Applied period: <strong>{from}</strong> to <strong>{to}</strong>
          {preset === 'custom' && (customFrom !== appliedCustomFrom || customTo !== appliedCustomTo) && (
            <span style={{ marginLeft: 8, color: '#854F0B' }}>Unsaved date change — click Apply period.</span>
          )}
        </div>
      </Card>

      <TBSOperationalKPIReport clientId={clientId} from={from} to={to} sales={totalRevenue}/>
      {canExecutive && <Card style={{marginBottom:20,border:'1px solid #C6D6E8',background:'#F4F8FC'}}>
        <div style={{display:'flex',gap:14,justifyContent:'space-between',alignItems:'center',flexWrap:'wrap'}}>
          <div>
            <div style={{color:'#17365D',fontSize:16,fontWeight:700}}>Reporte Financiero Ejecutivo</div>
            <div style={{fontSize:12,color:'#586E85',marginTop:4}}>
              Indicadores, hallazgos, oportunidades y amenazas, estrategias a 90 días y 3–12 meses,
              discusión con el dueño y notas del mercado, usando exactamente el período aplicado arriba.
            </div>
          </div>
          <button type="button" onClick={()=>setShowExecutiveReport(value=>!value)}
            style={{background:'#17365D',border:0,borderRadius:6,color:'#fff',
              padding:'11px 15px',fontWeight:700,cursor:'pointer'}}>
            {showExecutiveReport?'Volver a reportes contables':'Preparar reporte ejecutivo'}
          </button>
        </div>
      </Card>}
      {canExecutive && showExecutiveReport ? <TBSExecutiveFinancialReport
        isStaff={isStaff} clientId={clientId} clientIndustry={clientIndustry} businessName={businessName} from={from} to={to}
        financials={executiveFinancials} prior={priorFinancial} financialsForRange={financialsForExecutiveRange}
        onClose={()=>setShowExecutiveReport(false)}
        onOpenPeriod={openExecutiveSavedPeriod}
      /> : <>

      {(reconciliationDrift.length > 0 || receivableMismatch) && (
        <Card style={{ marginBottom: 20, border: '1px solid #D9A441', background: '#FFFBF2' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: '#854F0B', marginBottom: 7 }}>
            <AlertCircle size={17}/> Accounting validation — unresolved differences as of {to}
          </div>
          <p style={{ fontSize: 12, color: '#854F0B', marginTop: 0 }}>
            A previously approved reconciliation does not match the current ledger, or the A/R general ledger differs from the invoices subledger. Do not treat this Balance Sheet as verified until the underlying transactions and journal entries are reviewed.
          </p>
          {reconciliationDrift.map(r => (
            <div key={r.gl} style={{ fontSize: 13, marginBottom: 8 }}>
              <strong>{r.gl} — {r.name}</strong>: Approved statement {money(r.statement)} · Current ledger {money(r.live)} ·
              <strong style={{ color: '#B00020' }}> Difference {money(r.variance)}</strong>
            </div>
          ))}
          {receivableMismatch && (
            <div style={{ fontSize: 13 }}>
              <strong>{tradeReceivableGL} — A/R</strong>: Invoices outstanding {money(receivableBridge.subledger)} ·
              Ledger {money(receivableBridge.generalLedger)} ·
              <strong style={{ color: '#B00020' }}> Difference {money(receivableBridge.variance)}</strong>
              {receivableBridge.unmatchedCount > 0 && <div style={{ fontSize: 12, marginTop: 5 }}>
                {receivableBridge.unmatchedCount} bank transaction(s), total {money(receivableBridge.unmatchedAmount)},
                categorized to A/R without a recorded invoice-payment link. Inspect imported/legacy invoices before changing any ledger entry.
              </div>}
            </div>
          )}
        </Card>
      )}

      <Card style={{ marginBottom: 20 }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Reports using selected period</div>
        <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 10 }}>
          The period above applies to every report selected below. Balance Sheet, Trial Balance, A/P and A/R Aging use the ending date <strong>{to}</strong>.
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          {REPORT_OPTIONS.map(([id, label]) => (
            <label key={id} style={{
              display: 'flex', alignItems: 'center', gap: 6, padding: '6px 9px',
              border: '1px solid #E2E5E9', borderRadius: 6, cursor: 'pointer', fontSize: 13,
              background: visibleReports.includes(id) ? '#F0F5FA' : '#fff'
            }}>
              <input type="checkbox" checked={visibleReports.includes(id)} onChange={() => toggleVisibleReport(id)} />
              {label}
            </label>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 14, flexWrap: 'wrap' }}>
          <button onClick={selectAllReports} style={iconBtn}>Select all</button>
          <button onClick={clearReportSelection} style={iconBtn}>Clear selection</button>
          <span style={{ fontSize: 12, color: '#6B7280' }}>{visibleReports.length} report{visibleReports.length === 1 ? '' : 's'} selected</span>
        </div>

        <div style={{ borderTop: '1px solid #E2E5E9', paddingTop: 12, display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Download individual report</label>
            <select value={selectedReport} onChange={e => setSelectedReport(e.target.value)}>
              {REPORT_OPTIONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </div>
          {preset === 'custom' && ['pnl', 'balance_sheet', 'ap'].includes(selectedReport) && (
            <div>
              <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Breakdown</label>
              <select value={breakdown} onChange={e => setBreakdown(e.target.value)}>
                <option value="none">Single total</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="annually">Annually</option>
              </select>
            </div>
          )}
          <button onClick={() => setShowExportPreview(true)} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>Download PDF</button>
          <button onClick={()=>downloadReportCSV('xlsx')} style={iconBtn}>Download Excel</button>
        </div>
        {preset === 'custom' && breakdown !== 'none' && ['pnl', 'balance_sheet', 'ap'].includes(selectedReport) && (
          <div style={{ fontSize: 12, color: '#6B7280', marginTop: 8 }}>Each column will be one {breakdown === 'monthly' ? 'month' : breakdown === 'quarterly' ? 'quarter' : 'year'} within your custom period.</div>
        )}
      </Card>

      {visibleReports.includes('uncategorized') && (
        <Card style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'flex-start', marginBottom: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>Uncategorized Transactions</div>
              <div style={{ fontSize: 13, color: '#6B7280', marginTop: 3 }}>{from} to {to}</div>
            </div>
            <div style={{ display: 'flex', gap: 18, fontSize: 13 }}>
              <div><span style={{ color: '#6B7280' }}>Transactions:</span> <strong>{uncategorizedTransactions.length}</strong></div>
              <div><span style={{ color: '#6B7280' }}>Net:</span> <strong>{money(uncategorizedNet)}</strong></div>
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #E2E5E9', textAlign: 'left' }}>
                  <th style={{ padding: '7px 6px' }}>Date</th>
                  <th style={{ padding: '7px 6px' }}>Description</th>
                  <th style={{ padding: '7px 6px' }}>Type</th>
                  <th style={{ padding: '7px 6px', textAlign: 'right' }}>Amount</th>
                  <th style={{ padding: '7px 6px' }}>Source Account</th>
                  <th style={{ padding: '7px 6px' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {uncategorizedTransactions.map(t => (
                  <tr key={t.id} style={{ borderBottom: '1px solid #F0F1F3' }}>
                    <td style={{ padding: '7px 6px', whiteSpace: 'nowrap' }}>{t.date}</td>
                    <td style={{ padding: '7px 6px' }}>{t.description}</td>
                    <td style={{ padding: '7px 6px' }}>{Number(t.amount) >= 0 ? 'Income' : 'Expense'}</td>
                    <td style={{ padding: '7px 6px', textAlign: 'right', whiteSpace: 'nowrap' }}>{money(Number(t.amount) || 0)}</td>
                    <td style={{ padding: '7px 6px' }}>{t.sourceGL ? `${t.sourceGL} — ${accounts.find(a => a.code === t.sourceGL)?.name || ''}` : 'Unassigned'}</td>
                    <td style={{ padding: '7px 6px' }}>{t.status || 'REVIEW'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
</div>
          </div>
          {uncategorizedTransactions.length === 0 && (
            <div style={{ fontSize: 14, color: '#6B7280', padding: '12px 4px 4px' }}>No uncategorized transactions in this period.</div>
          )}
        </Card>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
        <Card style={{ display: visibleReports.includes('pnl') ? 'block' : 'none' }}>
          <div style={{ fontWeight: 700, marginBottom: 10 }}>P&L (Income Statement)</div>
          <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 8 }}>Sales</div>
          {revenueRows.filter(r => r.value !== 0).map(r => <Row key={r.code} label={r.name} value={r.value} gl={r.code} mode="period" />)}
          {invoiceRevenueInPeriod !== 0 && <Row label="Invoicing (Service Revenue)" value={invoiceRevenueInPeriod} gl="__invoices__" mode="period" />}
          <Row label="Total Sales" value={totalRevenue} bold />
          {cogsRows.length > 0 && (
            <>
              <div style={{ fontSize: 12, color: '#6B7280', margin: '10px 0 8px' }}>Cost of Goods Sold</div>
              {cogsRows.filter(r => r.value !== 0).map(r => <Row key={r.code} label={r.name} value={r.value} gl={r.code} mode="period" />)}
              <Row label="Total COGS" value={totalCogs} bold />
              <div style={{ borderTop: '1px solid #E2E5E9', marginTop: 8, paddingTop: 8 }}>
                <Row label="Gross Profit" value={grossProfit} bold />
              </div>
            </>
          )}
          <div style={{ fontSize: 12, color: '#6B7280', margin: '10px 0 8px' }}>Expenses</div>
          {otherExpenseRows.filter(r => r.value !== 0).map(r => <Row key={r.code} label={r.name} value={r.value} gl={r.code} mode="period" />)}
          <Row label="Operating Expenses" value={totalOtherExpense} bold />
          {totalCogs !== 0 && <Row label="Total Expenses incl. COGS" value={totalExpense} bold />}
          <div style={{borderTop:'1px solid #E2E5E9',marginTop:8,paddingTop:8}}>
            <Row label="Operating Income" value={operatingIncome} bold />
          </div>
          {otherIncomeRows.some(r=>r.value!==0) && <>
            <div style={{fontSize:12,color:'#6B7280',margin:'12px 0 8px'}}>Non-Operating Income (Other Income)</div>
            {otherIncomeRows.filter(r=>r.value!==0).map(r=>
              <Row key={r.code} label={r.name} value={r.value} gl={r.code} mode="period"/>)}
            <Row label="Total Non-Operating Income" value={totalOtherIncome} bold/>
          </>}
          <div style={{ borderTop: '1px solid #E2E5E9', marginTop: 8, paddingTop: 8 }}>
            <Row label="Net Income" value={netIncome} bold />
          </div>
        </Card>

        <Card style={{ display: visibleReports.includes('balance_sheet') ? 'block' : 'none' }}>
          <div style={{ fontWeight: 700, marginBottom: 10 }}>Balance Sheet (as of {to})</div>
          {mirroredCardPayments.length > 0 && (
            <div style={{ fontSize: 12, color: '#475569', padding: '7px 10px', marginBottom: 10,
              background: '#F7F8FA', borderRadius: 6 }}>
              {mirroredCardPayments.length} matched bank-to-credit-card payment{mirroredCardPayments.length === 1 ? '' : 's'}
              {' '}counted once per account, preserving both bank and card reconciliation entries.
            </div>
          )}
          {cardTransferReviewCandidates.length > 0 && (
            <div role="status" style={{ fontSize: 12, color: '#92400E', padding: '7px 10px', marginBottom: 10,
              background: '#FFF7ED', borderRadius: 6 }}>
              {cardTransferReviewCandidates.length} possible credit-card transfer match{cardTransferReviewCandidates.length === 1 ? '' : 'es'}
              {' '}need review: one or both entries may be categorized to different accounts.
              Confirm both sides in Transactions before changing historical records.
            </div>
          )}
          <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 8 }}>Assets</div>
          {assetRows.filter(r => r.value !== 0).map(r => <Row key={r.code} label={r.name} value={r.value} gl={r.code} mode="asOf" />)}
          <Row label="Total Assets" value={totalAssets} bold />
          <div style={{ fontSize: 12, color: '#6B7280', margin: '10px 0 8px' }}>Liabilities</div>
          {liabilityRows.filter(r => r.value !== 0).map(r => <Row key={r.code} label={r.name} value={r.value} gl={r.code} mode="asOf" />)}
          <Row label="Total Liabilities" value={totalLiabilities} bold />
          <div style={{ fontSize: 12, color: '#6B7280', margin: '10px 0 8px' }}>Equity</div>
          {equityRows.filter(r => r.value !== 0).map(r => <Row key={r.code} label={r.name} value={r.value} gl={r.code} mode="asOf" />)}
          <Row label="Accumulated income through ending date" value={accumulatedIncome} />
          <Row label="Total Equity" value={totalEquity} bold />
          <div style={{ borderTop: '1px solid #E2E5E9', marginTop: 8, paddingTop: 8 }}>
            <Row label="Liabilities + Equity" value={totalLiabilities + totalEquity} bold />
          <div style={{ color: Math.abs(balanceSheetDifference) < 0.01 ? '#0F6E56' : '#B45309', marginTop: 7 }}>
            <Row label="Balance Check (Assets - Liabilities - Equity)" value={balanceSheetDifference} bold />
          </div>
          {Math.abs(balanceSheetDifference) >= 0.01 && (
            <div style={{ fontSize: 12, color: '#92400E', marginTop: 6 }}>
              Balance Sheet still differs. Review opening balances, outstanding transfers, missing entries and unmatched card payments.
              No balancing entry has been added automatically.
            </div>
          )}
          </div>
        </Card>
      </div>

      <Card style={{ marginBottom: 20, display: visibleReports.includes('cash_flow') ? 'block' : 'none' }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Cash Flow</div>
        <div style={{ fontSize: 13, color: '#6B7280', marginBottom: 14 }}>{from} to {to}</div>

        <div style={{ fontWeight: 700, background: '#F0F1F3', padding: '4px 8px', marginBottom: 4 }}>Operating Activities</div>
        <div style={{ fontSize: 13, color: '#6B7280', margin: '6px 0 2px', paddingLeft: 8 }}>Sales</div>
        {cfSalesRows.filter(r => r.value !== 0).map(r => <div key={r.code} style={{ paddingLeft: 16 }}><Row label={r.name} value={r.value} gl={r.code} mode="period" /></div>)}
        {invoiceRevenueInPeriod !== 0 && <div style={{ paddingLeft: 16 }}><Row label="Invoicing (Service Revenue)" value={invoiceRevenueInPeriod} gl="__invoices__" mode="period" /></div>}
        <div style={{ paddingLeft: 16 }}><Row label="Total Sales" value={cfTotalSales} bold /></div>

        <div style={{ fontSize: 13, color: '#6B7280', margin: '10px 0 2px', paddingLeft: 8 }}>Purchases</div>
        {cfPurchaseRows.filter(r => r.value !== 0).map(r => <div key={r.code} style={{ paddingLeft: 16 }}><Row label={r.name} value={r.value} gl={r.code} mode="period" /></div>)}
        <div style={{ paddingLeft: 16 }}><Row label="Total Purchases" value={cfTotalPurchases} bold /></div>

        <div style={{ fontSize: 13, color: '#6B7280', margin: '10px 0 2px', paddingLeft: 8 }}>Payroll</div>
        {cfPayrollRows.filter(r => r.value !== 0).map(r => <div key={r.code} style={{ paddingLeft: 16 }}><Row label={r.name} value={r.value} gl={r.code} mode="period" /></div>)}
        {cfPayrollRows.every(r => r.value === 0) && <div style={{ paddingLeft: 16, fontSize: 13, color: '#6B7280' }}>No payroll activity in this period.</div>}
        <div style={{ paddingLeft: 16 }}><Row label="Total Payroll" value={cfTotalPayroll} bold /></div>

        <div style={{ borderTop: '1px solid #E2E5E9', marginTop: 8, paddingTop: 8 }}>
          <Row label="Net Cash from Operating Activities" value={cfOperating} bold />
        </div>

        <div style={{ fontWeight: 700, background: '#F0F1F3', padding: '4px 8px', margin: '16px 0 4px' }}>Investing Activities</div>
        {cfInvestingRows.filter(r => r.value !== 0).map(r => <div key={r.code} style={{ paddingLeft: 16 }}><Row label={r.name} value={r.value} gl={r.code} mode="period" /></div>)}
        {cfInvestingRows.every(r => r.value === 0) && <div style={{ paddingLeft: 16, fontSize: 13, color: '#6B7280' }}>No investing activity in this period.</div>}
        <div style={{ borderTop: '1px solid #E2E5E9', marginTop: 8, paddingTop: 8 }}>
          <Row label="Net Cash from Investing Activities" value={cfInvesting} bold />
        </div>

        <div style={{ fontWeight: 700, background: '#F0F1F3', padding: '4px 8px', margin: '16px 0 4px' }}>Financing Activities</div>
        <div style={{ fontSize: 13, color: '#6B7280', margin: '6px 0 2px', paddingLeft: 8 }}>Owners and Shareholders</div>
        {cfFinancingRows.filter(r => r.value !== 0).map(r => <div key={r.code} style={{ paddingLeft: 16 }}><Row label={r.name} value={r.value} gl={r.code} mode="period" /></div>)}
        {cfFinancingRows.every(r => r.value === 0) && <div style={{ paddingLeft: 16, fontSize: 13, color: '#6B7280' }}>No financing activity in this period.</div>}
        <div style={{ borderTop: '1px solid #E2E5E9', marginTop: 8, paddingTop: 8 }}>
          <Row label="Net Cash from Financing Activities" value={cfFinancing} bold />
        </div>

        <div style={{ fontWeight: 700, background: '#F0F1F3', padding: '4px 8px', margin: '16px 0 4px' }}>Overview</div>
        <div style={{ fontSize: 13, color: '#6B7280', margin: '6px 0 2px', paddingLeft: 8 }}>Starting Balance (as of {dayBefore(from)})</div>
        {cfStartingRows.map(r => <div key={r.code} style={{ paddingLeft: 16 }}><Row label={r.name} value={r.value} gl={r.code} mode="asOf" /></div>)}
        <div style={{ paddingLeft: 16 }}><Row label="Total Starting Balance" value={cfTotalStarting} bold /></div>

        <div style={{ fontSize: 13, color: '#6B7280', margin: '10px 0 2px', paddingLeft: 8 }}>Ending Balance (as of {to})</div>
        {cfEndingRows.map(r => <div key={r.code} style={{ paddingLeft: 16 }}><Row label={r.name} value={r.value} gl={r.code} mode="asOf" /></div>)}
        <div style={{ paddingLeft: 16 }}><Row label="Total Ending Balance" value={cfTotalEnding} bold /></div>

        <div style={{ paddingLeft: 8, marginTop: 10 }}>
          <Row label="Gross Cash Inflow" value={cfGrossInflow} />
          <Row label="Gross Cash Outflow" value={cfGrossOutflow} />
          <div style={{ borderTop: '1px solid #E2E5E9', marginTop: 4, paddingTop: 4 }}>
            <Row label="Net Cash Change" value={netCashChange} bold />
          </div>
        </div>

        {cashRows.length === 0 && <div style={{ fontSize: 13, color: '#6B7280', marginTop: 10 }}>No accounts are marked as bank/cash (the name must include "bank", "cash", or similar).</div>}
        <div style={{ fontSize: 12, color: '#6B7280', marginTop: 14 }}>
          Purchases/Payroll/Investing/Financing groupings are approximated from your account types and names (Wages/Payroll/FICA/SINOT/Income Tax → Payroll; other liabilities → Purchases; other assets → Investing; equity → Financing). Click any line to see the transactions behind it.
        </div>
      </Card>

      <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 16, marginBottom: 20 }}>
        <Card style={{ display: visibleReports.includes('ar_aging') ? 'block' : 'none' }}>
          <div style={{ fontWeight: 700, marginBottom: 10 }}>A/R Aging (Accounts Receivable) — as of {to}</div>
          {(() => {
            const buckets = ['Current', '1-30', '31-60', '61-90', '90+'];
            const byClient = {};
            const asOfD = new Date(`${to}T00:00:00`);
            openInvoicesForExport.forEach(inv => {
              const bal = invoiceTotal(inv) - invoicePaidAsOf(inv, to);
              if (bal <= 0.005) return;
              const days = Math.max(0, Math.floor((asOfD - new Date(`${inv.date}T00:00:00`)) / 86400000));
              const bucket = days <= 0 ? 'Current' : days <= 30 ? '1-30' : days <= 60 ? '31-60' : days <= 90 ? '61-90' : '90+';
              byClient[inv.client] = byClient[inv.client] || { Current: 0, '1-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
              byClient[inv.client][bucket] += bal;
            });
            const clients = Object.keys(byClient);
            const totals = buckets.reduce((acc, b) => ({ ...acc, [b]: clients.reduce((s, c) => s + byClient[c][b], 0) }), {});
            return (
              <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
                <thead><tr style={{ textAlign: 'right', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
                  <th style={{ textAlign: 'left', padding: '4px' }}>Customer</th>
                  {buckets.map(b => <th key={b} style={{ padding: '4px' }}>{b}</th>)}
                  <th style={{ padding: '4px' }}>Total</th>
                </tr></thead>
                <tbody>
                  {clients.map(c => {
                    const clientTotal = buckets.reduce((s, b) => s + (byClient[c][b] || 0), 0);
                    return (
                    <tr key={c} style={{ borderBottom: '1px solid #F0F1F3' }}>
                      <td style={{ padding: '4px', textAlign: 'left' }}>{c}</td>
                      {buckets.map(b => <td key={b} style={{ padding: '4px', textAlign: 'right' }}>{byClient[c][b] ? money(byClient[c][b]) : '—'}</td>)}
                      <td style={{ padding: '4px', textAlign: 'right', fontWeight: 600 }}>{money(clientTotal)}</td>
                    </tr>
                    );
                  })}
                  {clients.length === 0 && <tr><td colSpan={7} style={{ padding: 8, color: '#6B7280' }}>No open invoices.</td></tr>}
                </tbody>
                {clients.length > 0 && (
                  <tfoot><tr style={{ borderTop: '2px solid #E2E5E9', fontWeight: 700 }}>
                    <td style={{ padding: '4px' }}>Total</td>
                    {buckets.map(b => <td key={b} style={{ padding: '4px', textAlign: 'right' }}>{money(totals[b])}</td>)}
                    <td style={{ padding: '4px', textAlign: 'right' }}>{money(buckets.reduce((s, b) => s + (totals[b] || 0), 0))}</td>
                  </tr></tfoot>
                )}
              </table>
</div>
            );
          })()}
        </Card>

        <Card style={{ display: visibleReports.includes('ap') ? 'block' : 'none' }}>
          <div style={{ fontWeight: 700, marginBottom: 10 }}>A/P (Accounts Payable) — as of {to}</div>
          <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 8 }}>Current balance of your liability accounts (cards, payroll, and taxes payable)</div>
          {liabilityRows.filter(r => r.value !== 0).map(r => <Row key={r.code} label={r.name} value={-r.value} gl={r.code} mode="asOf" />)}
          <div style={{ borderTop: '1px solid #E2E5E9', marginTop: 8, paddingTop: 8 }}>
            <Row label="Total A/P" value={-totalLiabilities} bold />
          </div>
          <div style={{ fontSize: 12, color: '#6B7280', marginTop: 10 }}>
            This reflects liability-account balances as of the selected period end; the system doesn't yet track individual vendor bills.
          </div>
        </Card>
      </div>

      <Card style={{ marginBottom: 20, display: visibleReports.includes('trial_balance') ? 'block' : 'none' }}>
        <div style={{ fontWeight: 700, marginBottom: 4 }}>Trial Balance</div>
        <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 10 }}>Every account's balance as of {to}, split into Debit or Credit — the two totals should match.</div>
        {(() => {
          const trialRows = reportAccounts.map(a => {
            const bal = balanceAsOf(a.code, to);
            const isDebitNormal = a.type === 'Asset' || a.type === 'Expense';
            let debit = 0, credit = 0;
            if (isDebitNormal) { if (bal >= 0) debit = bal; else credit = -bal; }
            else { if (bal >= 0) credit = bal; else debit = -bal; }
            return { code: a.code, name: a.name, type: a.type, debit, credit };
          }).filter(r => r.debit !== 0 || r.credit !== 0);
          const totalDebit = trialRows.reduce((s, r) => s + r.debit, 0);
          const totalCredit = trialRows.reduce((s, r) => s + r.credit, 0);
          return (
            <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
              <thead><tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
                <th style={{ padding: '6px 4px' }}>Code</th><th style={{ padding: '6px 4px' }}>Account</th>
                <th style={{ padding: '6px 4px' }}>Type</th>
                <th style={{ padding: '6px 4px', textAlign: 'right' }}>Debit</th>
                <th style={{ padding: '6px 4px', textAlign: 'right' }}>Credit</th>
              </tr></thead>
              <tbody>
                {trialRows.map(r => (
                  <tr key={r.code} style={{ borderBottom: '1px solid #F0F1F3' }}>
                    <td style={{ padding: '6px 4px' }}>{r.code}</td>
                    <td style={{ padding: '6px 4px' }}>{r.name}</td>
                    <td style={{ padding: '6px 4px', color: '#6B7280' }}>{r.type}</td>
                    <td style={{ padding: '6px 4px', textAlign: 'right' }}>{r.debit ? money(r.debit) : ''}</td>
                    <td style={{ padding: '6px 4px', textAlign: 'right' }}>{r.credit ? money(r.credit) : ''}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ borderTop: '2px solid #E2E5E9', fontWeight: 700 }}>
                  <td colSpan={3} style={{ padding: '6px 4px' }}>Total</td>
                  <td style={{ padding: '6px 4px', textAlign: 'right' }}>{money(totalDebit)}</td>
                  <td style={{ padding: '6px 4px', textAlign: 'right' }}>{money(totalCredit)}</td>
                </tr>
              </tfoot>
            </table>
</div>
          );
        })()}
      </Card>

      <Card style={{ marginBottom: 20, display: visibleReports.includes('open_invoices') ? 'block' : 'none' }}>
        <div style={{ fontWeight: 700, marginBottom: 4 }}>Open Invoices — as of {to}</div>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
          <thead><tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
            <th style={{ padding: '6px 4px' }}>Invoice</th><th style={{ padding: '6px 4px' }}>Customer</th><th style={{ padding: '6px 4px' }}>Date</th>
            <th style={{ padding: '6px 4px' }}>Total</th><th style={{ padding: '6px 4px' }}>Balance</th><th style={{ padding: '6px 4px' }}>Status</th>
          </tr></thead>
          <tbody>
            {openInvoicesForExport.map(i => {
              const paidAsOf = invoicePaidAsOf(i, to);
              const balanceAsOf = invoiceTotal(i) - paidAsOf;
              return (
              <tr key={i.id} style={{ borderBottom: '1px solid #F0F1F3' }}>
                <td style={{ padding: '6px 4px' }}>{i.number}</td>
                <td style={{ padding: '6px 4px' }}>{i.client}</td>
                <td style={{ padding: '6px 4px' }}>{i.date}</td>
                <td style={{ padding: '6px 4px' }}>{money(invoiceTotal(i))}</td>
                <td style={{ padding: '6px 4px' }}>{money(balanceAsOf)}</td>
                <td style={{ padding: '6px 4px' }}>{paidAsOf > 0 ? 'Partial' : 'Pending'}</td>
              </tr>
              );
            })}
          </tbody>
        </table>
</div>
        {openInvoicesForExport.length === 0 && <div style={{ fontSize: 14, color: '#6B7280', padding: 8 }}>No open invoices as of this period.</div>}
      </Card>

      <Card style={{ marginBottom: 20, display: visibleReports.includes('unreconciled') ? 'block' : 'none' }}>
        <div style={{ fontWeight: 700, marginBottom: 4 }}>Unreconciled Transactions — {from} to {to}</div>
        <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 10 }}>
          For each account's most recently approved reconciliation, these are the transactions dated on or before that period that were never checked off — carry these into your next reconciliation.
        </div>
        {(() => {
          const { rows } = getReportData('unreconciled');
          return (
            <>
              <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
                <thead><tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
                  <th style={{ padding: '6px 4px' }}>Date</th><th style={{ padding: '6px 4px' }}>Description</th>
                  <th style={{ padding: '6px 4px' }}>Amount</th><th style={{ padding: '6px 4px' }}>Account</th><th style={{ padding: '6px 4px' }}>Last approved period</th>
                </tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid #F0F1F3' }}>
                      <td style={{ padding: '6px 4px' }}>{r[0]}</td>
                      <td style={{ padding: '6px 4px' }}>{r[1]}</td>
                      <td style={{ padding: '6px 4px' }}>{money(r[2])}</td>
                      <td style={{ padding: '6px 4px' }}>{r[3]}</td>
                      <td style={{ padding: '6px 4px' }}>{r[4]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
</div>
              {rows.length === 0 && <div style={{ fontSize: 14, color: '#6B7280', padding: 8 }}>Nothing pending — every approved period has all its transactions checked off.</div>}
            </>
          );
        })()}
      </Card>

      {drillDown && (() => {
        const { gl, label, mode } = drillDown;
        const items = [];
        if (gl === '__invoices__') {
          invoices.forEach(inv => {
            if (mode === 'period' && (inv.date < from || inv.date > to)) return;
            if (mode === 'asOf' && inv.date > to) return;
            items.push({ id: inv.id, date: inv.date, description: `Invoice ${inv.number} — ${inv.client}`, amount: invoiceRevenueSubtotal(inv), type: 'Invoice' });
          });
        } else if (gl === tradeReceivableGL && tradeReceivableGL) {
          // Show the exact same A/R invoice/deposit/JE movements used in Balance Sheet.
          postings.forEach((p, index) => {
            if (p.gl !== gl) return;
            if (mode === 'period' && (p.date < from || p.date > to)) return;
            if (mode === 'asOf' && p.date > to) return;
            items.push({ id: `ar-${index}`, date: p.date, description: p.description || p.source,
              amount: p.amount, type: p.source });
          });
        } else {
          // Exactly the same postings and amounts used by Balance Sheet/P&L.
          // Mirrored credit-card payoff category legs are not double-counted.
          postings.forEach((posting, index) => {
            if (posting.gl !== gl) return;
            if (mode === 'period' && (posting.date < from || posting.date > to)) return;
            if (mode === 'asOf' && posting.date > to) return;
            items.push({ id: posting.id || `posting-${index}`, date: posting.date,
              description: posting.description || posting.source, amount: posting.amount,
              type: posting.source });
          });
        }
        // "Period" activity carries the closing balance from the day before
        // the selected period. "As of" starts with zero and includes all
        // postings through the closing date. Both match report calculations.
        const openingBalance = mode === 'period'
          ? gl === '__invoices__'
            ? invoices.filter(inv => inv.date < from).reduce((sum, inv) => sum + invoiceRevenueSubtotal(inv), 0)
            : postings.filter(p => p.gl === gl && p.date < from).reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
          : 0;
        const running = accountRunningBalance(items, openingBalance);
        const detailedItems = running.rows;
        const total = running.periodActivity;
        function exportDrillDownCSV(format='xlsx') {
          exportReportRows([['Date','Description','Source','Amount','Running Balance'],['Opening balance','','','',running.openingBalance],...detailedItems.map(i=>[i.date,i.description,i.type,Number(i.amount),i.runningBalance]),['Period activity','','',running.periodActivity,''],['Ending balance','','','',running.endingBalance]],`${(label || gl).replace(/[^a-z0-9]+/gi, '_')}_${from}_to_${to}`,format,'Account detail — '+(label||gl));
        }
        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60 }}>
            <Card style={{ width: 640, maxHeight: '85vh', overflow: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <div style={{ fontWeight: 600 }}>{label}</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {items.length > 0 && <><button onClick={()=>exportDrillDownCSV('xlsx')} style={iconBtn}>Export Excel</button><button onClick={()=>exportDrillDownCSV('pdf')} style={iconBtn}>Export PDF</button></>}
                  <button onClick={() => setDrillDown(null)} style={iconBtn}><X size={14} /></button>
                </div>
              </div>
              <div style={{ fontSize: 13, color: '#6B7280', marginBottom: 12 }}>
                {mode === 'period' ? `Activity from ${from} to ${to}` : `Balance as of ${to}`} — {items.length} item{items.length === 1 ? '' : 's'}
              </div>
              <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
                <thead><tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
                  <th style={{ padding: '4px' }}>Date</th><th style={{ padding: '4px' }}>Description</th>
                  <th style={{ padding: '4px' }}>Source</th><th style={{ padding: '4px', textAlign: 'right' }}>Amount</th>
                  <th style={{ padding: '4px', textAlign: 'right', whiteSpace: 'nowrap' }}>Running Balance</th>
                </tr></thead>
                <tbody>
                  <tr style={{ background: '#F1F5F9', fontWeight: 600 }}>
                    <td style={{ padding: '5px 4px' }} colSpan={4}>Opening balance {mode === 'period' ? `before ${from}` : '(full history)'}</td>
                    <td style={{ padding: '5px 4px', textAlign: 'right', whiteSpace: 'nowrap' }}>{money(running.openingBalance)}</td>
                  </tr>
                  {detailedItems.map((i, index) => (
                    <tr key={i.id + '-' + index} style={{ borderBottom: '1px solid #F0F1F3' }}>
                      <td style={{ padding: '4px' }}>{i.date}</td>
                      <td style={{ padding: '4px' }}>{i.description}</td>
                      <td style={{ padding: '4px' }}>{i.type}</td>
                      <td style={{ padding: '4px', textAlign: 'right', whiteSpace: 'nowrap' }}>{money(i.amount)}</td>
                      <td style={{ padding: '4px', textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 600 }}>{money(i.runningBalance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
</div>
              {items.length === 0 && <div style={{ fontSize: 14, color: '#6B7280', padding: 8 }}>No transactions or journal entries behind this number.</div>}
              <div style={{ borderTop: '1px solid #E2E5E9', marginTop: 10, paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6, fontWeight: 700, fontSize: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Period activity</span><span>{money(total)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#17365D' }}><span>Ending account balance as of {to}</span><span>{money(running.endingBalance)}</span></div>
              </div>
            </Card>
          </div>
        );
      })()}

      {showExportPreview && (() => {
        const usesBreakdownPdf = breakdown !== 'none' && ['pnl', 'balance_sheet', 'ap'].includes(selectedReport);
        const data = usesBreakdownPdf
          ? getBreakdownData(selectedReport, breakdown)
          : getReportData(selectedReport);
        return <TBSFinancialReportPrint businessName={businessName}
          title={data.title} header={data.header} rows={data.rows}
          selectedReport={selectedReport} breakdown={usesBreakdownPdf}
          onClose={() => setShowExportPreview(false)} />;
      })()}
      </>}
    </div>
  );
}

function ChartOfAccountsView({ accounts, setAccounts, confirmAccountImpact, isMaster }) {
  const [form, setForm] = useState({ code: '', name: '', type: 'Expense', isCogs: false });
  const [error, setError] = useState('');
  const [editingCode, setEditingCode] = useState(null);
  const [editDraft, setEditDraft] = useState({ name: '', type: 'Expense', isCogs: false });
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState(null); // 'ok' | 'error' | null

  async function runSync() {
    setSyncing(true);
    setSyncResult(null);
    const { error } = await supabase.rpc('sync_chart_of_accounts_from_tbs');
    setSyncing(false);
    setSyncResult(error ? 'error' : 'ok');
  }

  function addAccount() {
    if (!form.code.trim() || !form.name.trim()) { setError('Enter a code and name.'); return; }
    if (accounts.some(a => a.code === form.code.trim())) { setError('That code already exists.'); return; }
    setError('');
    setAccounts(prev => [...prev, { code: form.code.trim(), name: form.name.trim(), type: form.type, isCogs: form.type === 'Expense' ? form.isCogs : false }]);
    setForm({ code: '', name: '', type: 'Expense', isCogs: false });
  }
  function updateAccount(code, field, value) {
    setAccounts(prev => prev.map(a => a.code === code ? { ...a, [field]: value } : a));
  }
  function startEdit(a) {
    setEditingCode(a.code);
    setEditDraft({ name: a.name, type: a.type, isCogs: !!a.isCogs });
  }
  function saveEdit(code) {
    const before = accounts.find(a => a.code === code);
    if (before && !confirmAccountImpact(before, { ...before, type: editDraft.type })) return;
    setAccounts(prev => prev.map(a => a.code === code ? { ...a, name: editDraft.name, type: editDraft.type, isCogs: editDraft.type === 'Expense' ? editDraft.isCogs : false } : a));
    setEditingCode(null);
  }
  function removeAccount(code) {
    const acc = accounts.find(a => a.code === code);
    if (!window.confirm(`Delete account ${code} — ${acc?.name || ''}? This can't be undone, and if any transactions already use this account, they'll show as uncategorized.`)) return;
    setAccounts(prev => prev.filter(a => a.code !== code));
  }

  const types = ['Asset', 'Liability', 'Equity', 'Revenue', 'Expense', OTHER_INCOME_TYPE];
  const grouped = types.map(t => ({ type: t, rows: accounts.filter(a => a.type === t).sort((a, b) => a.code.localeCompare(b.code)) }));

  return (
    <div>
      <h2 style={{ margin: '0 0 16px' }}>Chart of Accounts</h2>

      {isMaster && (
        <Card style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button onClick={runSync} disabled={syncing} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: syncing ? 'default' : 'pointer' }}>
              {syncing ? 'Syncing…' : 'Sync to all clients'}
            </button>
            <span style={{ fontSize: 13, color: '#6B7280' }}>This now happens automatically after every change — use this only if you edited accounts directly in Supabase.</span>
            {syncResult === 'ok' && <span style={{ fontSize: 13, color: '#0F6E56', fontWeight: 600 }}>✓ Synced successfully</span>}
            {syncResult === 'error' && <span style={{ fontSize: 13, color: '#B00020', fontWeight: 600 }}>Sync failed — the function may not exist yet in Supabase.</span>}
          </div>
        </Card>
      )}

      {!isMaster && (
        <Card style={{ marginBottom: 20, background: '#FFF8E6', borderColor: '#F0D896' }}>
          <div style={{ fontSize: 14, color: '#7A5B00' }}>
            This chart of accounts is managed centrally from <strong>Twelve Business Strategies</strong> and kept in sync across all clients — it's read-only here to avoid conflicting edits.
          </div>
        </Card>
      )}

      {isMaster && (
        <Card style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div>
              <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Code</label>
              <input style={{ width: 90 }} placeholder="6300" value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value }))} />
            </div>
            <div style={{ flex: 1, minWidth: 180 }}>
              <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Name</label>
              <input style={{ width: '100%' }} placeholder="Account name" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            </div>
            <div>
              <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Type</label>
              <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
                {types.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            {form.type === OTHER_INCOME_TYPE && (
              <div style={{fontSize:12,color:'#0F6E56',maxWidth:280}}>
                Non-operating income is shown after Operating Expenses and Operating Income.
                It increases Net Income, but does not increase Total Sales.
              </div>
            )}
            {form.type === 'Expense' && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, marginBottom: 8 }}>
                <input type="checkbox" checked={form.isCogs} onChange={e => setForm(f => ({ ...f, isCogs: e.target.checked }))} /> Cost of Goods Sold
              </label>
            )}
            <button onClick={addAccount} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>
              <Plus size={15} /> Add account
            </button>
          </div>
          {error && <div style={{ color: '#B00020', fontSize: 13, marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}><AlertCircle size={14} />{error}</div>}
        </Card>
      )}

      {grouped.map(g => g.rows.length > 0 && (
        <Card key={g.type} style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 600, marginBottom: 10 }}>{g.type}</div>
          <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
            <thead><tr style={{textAlign:'left',color:'#6B7280',borderBottom:'1px solid #E2E5E9'}}><th style={{padding:'6px 4px'}}>Code</th><th style={{padding:'6px 4px'}}>Account</th><th style={{padding:'6px 4px'}}>Type</th>{isMaster&&<th style={{padding:'6px 4px'}}>Actions</th>}</tr></thead>
            <tbody>
              {g.rows.map(a => (
                <tr key={a.code} style={{ borderBottom: '1px solid #F0F1F3' }}>
                  <td style={{ padding: '6px 4px', width: 80, color: '#6B7280' }}>{a.code}</td>
                  {editingCode === a.code ? (
                    <>
                      <td style={{ padding: '6px 4px' }}>
                        <input style={{ width: '100%' }} value={editDraft.name} onChange={e => setEditDraft(d => ({ ...d, name: e.target.value }))} autoFocus />
                      </td>
                      <td style={{ padding: '6px 4px', width: 130 }}>
                        <select value={editDraft.type} onChange={e => setEditDraft(d => ({ ...d, type: e.target.value }))}>
                          {types.map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                        {editDraft.type === 'Expense' && (
                          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, marginTop: 4, whiteSpace: 'nowrap' }}>
                            <input type="checkbox" checked={editDraft.isCogs} onChange={e => setEditDraft(d => ({ ...d, isCogs: e.target.checked }))} /> COGS
                          </label>
                        )}
                      </td>
                      <td style={{ padding: '6px 4px', width: 90, display: 'flex', gap: 4 }}>
                        <button onClick={() => saveEdit(a.code)} style={iconBtn}><Check size={14} /></button>
                        <button onClick={() => setEditingCode(null)} style={iconBtn}><X size={14} /></button>
                      </td>
                    </>
                  ) : (
                    <>
                      <td style={{ padding: '6px 4px' }}>{a.name}</td>
                      <td style={{ padding: '6px 4px', width: 130, color: '#6B7280' }}>{a.type}{a.isCogs ? ' (COGS)' : ''}</td>
                      {isMaster && (
                        <td style={{ padding: '6px 4px', width: 90, display: 'flex', gap: 4 }}>
                          <button onClick={() => startEdit(a)} style={iconBtn}>Edit</button>
                          <button onClick={() => removeAccount(a.code)} style={iconBtn}><Trash2 size={14} /></button>
                        </td>
                      )}
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
</div>
        </Card>
      ))}
      {accounts.length === 0 && <Card><div style={{ fontSize: 14, color: '#6B7280' }}>No accounts yet.</div></Card>}
    </div>
  );
}

function RulesView({ rules, setRules, accounts }) {
  const [form, setForm] = useState({ keyword: '', gl: '', mode: 'AUTO' });
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ keyword: '', gl: '' });

  function addRule() {
    if (!form.keyword.trim() || !form.gl) { setError('Enter the keyword and the account.'); return; }
    setError('');
    setRules(prev => [...prev, { id: uid(), keyword: form.keyword.trim().toUpperCase(), gl: form.gl, mode: form.mode }]);
    setForm({ keyword: '', gl: '', mode: 'AUTO' });
  }
  function removeRule(id) {
    setRules(prev => prev.filter(r => r.id !== id));
  }
  const filteredRules = useMemo(() => {
    return rules.filter(r => {
      if (filters.keyword.trim() && !r.keyword.toUpperCase().includes(filters.keyword.trim().toUpperCase())) return false;
      if (filters.gl && r.gl !== filters.gl) return false;
      return true;
    });
  }, [rules, filters]);
  const filtersActive = filters.keyword.trim() || filters.gl;

  return (
    <div>
      <h2 style={{ margin: '0 0 16px' }}>Categorization Rules</h2>
      <Card style={{ marginBottom: 20 }}>
        <div style={{ fontSize: 13, color: '#6B7280', marginBottom: 10 }}>
          When to transaction's description contains this word, it will be categorized automatically with the account you choose.
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 160 }}>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Keyword</label>
            <input style={{ width: '100%' }} placeholder="Ej. NETFLIX" value={form.keyword} onChange={e => setForm(f => ({ ...f, keyword: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Account</label>
            <select value={form.gl} onChange={e => setForm(f => ({ ...f, gl: e.target.value }))}>
              <option value="">Select</option>
              <AccountOptions accounts={accounts} />
            </select>
          </div>
          <div>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Mode</label>
            <select value={form.mode} onChange={e => setForm(f => ({ ...f, mode: e.target.value }))}>
              <option value="AUTO">AUTO</option>
              <option value="MATCH">MATCH</option>
              <option value="REVIEW">REVIEW</option>
            </select>
          </div>
          <button onClick={addRule} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>
            <Plus size={15} /> Add rule
          </button>
        </div>
        {error && <div style={{ color: '#B00020', fontSize: 13, marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}><AlertCircle size={14} />{error}</div>}
      </Card>

      <Card style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 160 }}>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Filter by keyword</label>
            <input style={{ width: '100%' }} placeholder="Search keyword..." value={filters.keyword} onChange={e => setFilters(f => ({ ...f, keyword: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Filter by account</label>
            <select value={filters.gl} onChange={e => setFilters(f => ({ ...f, gl: e.target.value }))}>
              <option value="">All</option>
              <AccountOptions accounts={accounts} />
            </select>
          </div>
          {filtersActive && (
            <button onClick={() => setFilters({ keyword: '', gl: '' })} style={iconBtn}>Clear filters</button>
          )}
        </div>
        {filtersActive && <div style={{ fontSize: 13, color: '#6B7280', marginTop: 8 }}>{filteredRules.length} of {rules.length} rules</div>}
      </Card>

      <Card>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
          <thead><tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
            <th style={{ padding: '6px 4px' }}>Keyword</th><th style={{ padding: '6px 4px' }}>Account</th><th style={{ padding: '6px 4px' }}>Mode</th><th></th>
          </tr></thead>
          <tbody>
            {filteredRules.map(r => (
              <tr key={r.id} style={{ borderBottom: '1px solid #F0F1F3' }}>
                <td style={{ padding: '6px 4px' }}>{r.keyword}</td>
                <td style={{ padding: '6px 4px' }}>{r.gl} — {accounts.find(a => a.code === r.gl)?.name || ''}</td>
                <td style={{ padding: '6px 4px' }}><StatusBadge status={r.mode} /></td>
                <td style={{ padding: '6px 4px' }}><button onClick={() => removeRule(r.id)} style={iconBtn}><Trash2 size={14} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
</div>
        {filteredRules.length === 0 && <div style={{ fontSize: 14, color: '#6B7280', padding: 8 }}>{rules.length === 0 ? 'No rules yet.' : 'No rules match these filters.'}</div>}
      </Card>
    </div>
  );
}

function JournalEntriesView({ journalEntries, setJournalEntries, confirmJournalImpact, accounts }) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(blankJE());
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [copiedFromId, setCopiedFromId] = useState(null);
  const [filters, setFilters] = useState({ dateFrom: '', dateTo: '', account: '' });

  function blankJE() {
    return { date: todayStr(), memo: '', lines: [{ gl: '', debit: '', credit: '', desc: '' }, { gl: '', debit: '', credit: '', desc: '' }] };
  }
  function updateLine(i, field, val) {
    setForm(f => { const lines = f.lines.slice(); lines[i] = { ...lines[i], [field]: val }; return { ...f, lines }; });
  }
  function addLine() { setForm(f => ({ ...f, lines: [...f.lines, { gl: '', debit: '', credit: '', desc: '' }] })); }
  function removeLine(i) { setForm(f => ({ ...f, lines: f.lines.filter((_, idx) => idx !== i) })); }

  const { totalDebit, totalCredit, remaining, missingSide, balanced } = journalEntryBalance(form.lines);
  const canSaveEntry = balanced && form.lines.length >= 2 && form.lines.every(l => Boolean(l.gl));

  function saveJE() {
    if (form.lines.length < 2 || form.lines.some(l => !l.gl)) { setError('Enter at least two lines and select an account for each line.'); return; }
    if (!balanced) {
      const nextAction = missingSide === 'credit' ? 'Add to Credit' : missingSide === 'debit' ? 'Add to Debit' : 'Enter amounts on both sides';
      setError(`The entry does not balance. ${nextAction}${missingSide ? ` — ${money(remaining)} remaining.` : '.'}`);
      return;
    }
    setError('');
    const before = editingId ? journalEntries.find(j => j.id === editingId) : null;
    const candidate = { ...form, id: editingId || 'new-journal-entry' };
    if (!confirmJournalImpact(before, candidate)) return;
    if (editingId) {
      setJournalEntries(prev => prev.map(j => j.id === editingId ? { ...form, id: editingId } : j));
    } else {
      setJournalEntries(prev => [...prev, { ...form, id: uid() }]);
    }
    setForm(blankJE());
    setEditingId(null);
    setCopiedFromId(null);
    setShowForm(false);
  }
  function editJE(je) {
    setForm({ date: je.date, memo: je.memo, lines: je.lines.map(l => ({ ...l })) });
    setEditingId(je.id);
    setCopiedFromId(null);
    setShowForm(true);
    setError('');
  }
  function copyJE(je) {
    setForm({
      date: todayStr(),
      memo: je.memo || '',
      lines: je.lines.map(l => ({ ...l })),
    });
    setEditingId(null);
    setCopiedFromId(je.id);
    setShowForm(true);
    setError('');
  }
  function cancelForm() {
    setForm(blankJE());
    setEditingId(null);
    setCopiedFromId(null);
    setShowForm(false);
    setError('');
  }
  function removeJE(id) {
    const before = journalEntries.find(j => j.id === id);
    if (!confirmJournalImpact(before, null)) return;
    setJournalEntries(prev => prev.filter(j => j.id !== id));
  }

  const journalPeriodOptions = useMemo(() => {
    const dates = journalEntries.map(j => j.date).filter(Boolean);
    const months = Array.from(new Set(dates.map(d => d.slice(0, 7)))).sort().reverse();
    const years = Array.from(new Set(dates.map(d => d.slice(0, 4)))).sort().reverse();

    const monthOpts = months.map(m => {
      const [y, mo] = m.split('-');
      const lastDay = new Date(Number(y), Number(mo), 0).getDate();
      return {
        value: `m:${m}`,
        label: new Date(Number(y), Number(mo) - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' }),
        from: `${m}-01`,
        to: `${m}-${String(lastDay).padStart(2, '0')}`,
      };
    });

    const yearOpts = years.map(y => ({
      value: `y:${y}`,
      label: y,
      from: `${y}-01-01`,
      to: `${y}-12-31`,
    }));

    return { monthOpts, yearOpts };
  }, [journalEntries]);

  function applyJournalPeriod(value) {
    if (!value) return;
    const opt = [...journalPeriodOptions.yearOpts, ...journalPeriodOptions.monthOpts].find(o => o.value === value);
    if (!opt) return;
    setFilters(f => ({ ...f, dateFrom: opt.from, dateTo: opt.to }));
  }

  const filteredJournalEntries = useMemo(() => {
    return journalEntries.filter(je => {
      if (filters.dateFrom && je.date < filters.dateFrom) return false;
      if (filters.dateTo && je.date > filters.dateTo) return false;
      if (filters.account && !je.lines.some(l => l.gl === filters.account)) return false;
      return true;
    });
  }, [journalEntries, filters]);

  function clearJournalFilters() {
    setFilters({ dateFrom: '', dateTo: '', account: '' });
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>Journal Entries</h2>
        <button onClick={() => { if (showForm) { cancelForm(); } else { setForm(blankJE()); setEditingId(null); setCopiedFromId(null); setShowForm(true); } }} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>
          <Plus size={15} /> New entry
        </button>
      </div>

      {showForm && (
        <Card style={{ marginBottom: 20 }}>
          <div style={{ fontWeight: 600, marginBottom: 10 }}>
            {editingId ? 'Editing entry' : copiedFromId ? 'Copied entry — review before saving' : 'New entry'}
          </div>
          <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
            <div>
              <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Date</label>
              <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
            </div>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Memo</label>
              <input style={{ width: '100%' }} placeholder="Description general del asiento" value={form.memo} onChange={e => setForm(f => ({ ...f, memo: e.target.value }))} />
            </div>
          </div>

          <div role="status" aria-live="polite" style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            gap: 10, flexWrap: 'wrap', border: '1px solid #D7E0EB', borderRadius: 6,
            padding: '10px 12px', marginBottom: 12, fontSize: 13,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ color: balanced ? '#0F6E56' : '#9B3A25', fontSize: 14 }}>
                {balanced ? '✓ Journal entry balanced' : `Remaining to balance: ${money(remaining)}`}
              </strong>
              <span style={{ color: '#536174' }}>
                {balanced ? 'Debits and credits are equal.'
                  : missingSide === 'credit' ? `Add ${money(remaining)} to Credit.`
                  : missingSide === 'debit' ? `Add ${money(remaining)} to Debit.`
                  : 'Enter a Debit and a Credit to start.'}
              </span>
            </div>
            <span style={{ color: '#536174', fontVariantNumeric: 'tabular-nums' }}>
              Debit {money(totalDebit)} · Credit {money(totalCredit)}
            </span>
          </div>

          {form.lines.map((l, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'center' }}>
              <select style={{ width: 200 }} value={l.gl} onChange={e => updateLine(i, 'gl', e.target.value)}>
                <option value="">Account</option>
                <AccountOptions accounts={accounts} />
              </select>
              <input style={{ flex: 1 }} placeholder="Line description" value={l.desc} onChange={e => updateLine(i, 'desc', e.target.value)} />
              <DecimalInput type="number" step="0.01" style={{ width: 100 }} placeholder="Debit" value={l.debit} onChange={e => updateLine(i, 'debit', e.target.value)} />
              <DecimalInput type="number" step="0.01" style={{ width: 100 }} placeholder="Credit" value={l.credit} onChange={e => updateLine(i, 'credit', e.target.value)} />
              <button onClick={() => removeLine(i)} style={iconBtn}><Trash2 size={14} /></button>
            </div>
          ))}
          <button onClick={addLine} style={{ ...iconBtn, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12 }}><Plus size={13} /> Line</button>

          <div style={{ display: 'flex', gap: 16, fontSize: 14, marginBottom: 12 }}>
            <span>Total debit: <strong>{money(totalDebit)}</strong></span>
            <span>Total credit: <strong>{money(totalCredit)}</strong></span>
            <span style={{ color: balanced ? '#0F6E56' : '#B00020', fontWeight: 600 }}>{balanced ? "Balanced" : "Doesn't balance"}</span>
          </div>
          {error && <div style={{ color: '#B00020', fontSize: 13, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}><AlertCircle size={14} />{error}</div>}
          {!canSaveEntry && <div style={{ color: '#9B3A25', fontSize: 12, marginBottom: 10 }} role="alert">Save Entry is locked until Debits equal Credits and each line has an account.</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={saveJE} disabled={!canSaveEntry} title={!balanced ? 'Total Debit must equal Total Credit before saving.' : !canSaveEntry ? 'Assign an account to each line before saving.' : 'Save balanced journal entry'} style={{ background: canSaveEntry ? '#17365D' : '#A9B4C2', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 16px', cursor: canSaveEntry ? 'pointer' : 'not-allowed', opacity: canSaveEntry ? 1 : 0.75 }}>
              {editingId ? 'Update entry' : copiedFromId ? 'Save copy' : 'Save entry'}
            </button>
            {(editingId || copiedFromId) && <button onClick={cancelForm} style={iconBtn}>Cancel</button>}
          </div>
        </Card>
      )}

      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block', marginBottom: 3 }}>Period</label>
            <select defaultValue="" onChange={e => applyJournalPeriod(e.target.value)}>
              <option value="">Custom range...</option>
              {journalPeriodOptions.yearOpts.length > 0 && (
                <optgroup label="Years">
                  {journalPeriodOptions.yearOpts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </optgroup>
              )}
              {journalPeriodOptions.monthOpts.length > 0 && (
                <optgroup label="Months">
                  {journalPeriodOptions.monthOpts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </optgroup>
              )}
            </select>
          </div>

          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block', marginBottom: 3 }}>From</label>
            <input type="date" value={filters.dateFrom} onChange={e => setFilters(f => ({ ...f, dateFrom: e.target.value }))} />
          </div>

          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block', marginBottom: 3 }}>To</label>
            <input type="date" value={filters.dateTo} onChange={e => setFilters(f => ({ ...f, dateTo: e.target.value }))} />
          </div>

          <div style={{ minWidth: 230 }}>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block', marginBottom: 3 }}>Category / Account</label>
            <select style={{ width: '100%' }} value={filters.account} onChange={e => setFilters(f => ({ ...f, account: e.target.value }))}>
              <option value="">All accounts</option>
              <AccountOptions accounts={accounts} />
            </select>
          </div>

          <button onClick={clearJournalFilters} style={iconBtn}>Clear filters</button>
          <span style={{ fontSize: 12, color: '#6B7280', paddingBottom: 6 }}>
            {filteredJournalEntries.length} entr{filteredJournalEntries.length === 1 ? 'y' : 'ies'}
          </span>
        </div>
      </Card>

      <Card>
        {filteredJournalEntries.slice().reverse().map(je => (
          <div key={je.id} style={{ borderBottom: '1px solid #F0F1F3', padding: '8px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, fontWeight: 600 }}>
              <span>{je.date} — {je.memo || 'No memo'}</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => editJE(je)} style={iconBtn}>Edit</button>
                <button onClick={() => copyJE(je)} style={iconBtn}>Copy</button>
                <button onClick={() => removeJE(je.id)} style={iconBtn}><Trash2 size={14} /></button>
              </div>
            </div>
            {je.lines.map((l, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#6B7280', paddingLeft: 12 }}>
                <span>{l.gl} — {l.desc}</span>
                <span>{l.debit ? `Db ${money(l.debit)}` : `Cr ${money(l.credit)}`}</span>
              </div>
            ))}
          </div>
        ))}
        {filteredJournalEntries.length === 0 && <div style={{ fontSize: 14, color: '#6B7280' }}>{journalEntries.length === 0 ? 'No manual entries yet.' : 'No journal entries match the selected filters.'}</div>}
      </Card>
    </div>
  );
}

// ============ PAYROLL ============

const SS_RATE = 0.062;
const MEDICARE_RATE = 0.0145;
const SS_WAGE_BASE_DEFAULT = 168600; // tope anual de Social Security — verifica/actualiza cada año

function blankEmployee() { return { name: '', payType: 'hourly', rate: '', active: true, prTaxPct: '', email: '', sinotPct: '' }; }

const OT_MULTIPLIER = 1.5;
const DOUBLE_OT_MULTIPLIER = 2;

function lineTotalHours(l) {
  return (Number(l.regularHours) || 0) + (Number(l.vacationHours) || 0) + (Number(l.sickHours) || 0)
    + (Number(l.overtimeHours) || 0) + (Number(l.doubleOvertimeHours) || 0) + (Number(l.holidayHours) || 0);
}
function computeGrossFromHours(employee, hoursBreakdown, extraGross) {
  const extra = Number(extraGross) || 0;
  if (!employee) return extra;
  if (employee.payType !== 'hourly') return (Number(employee.rate) || 0) + extra;
  const rate = Number(employee.rate) || 0;
  const straightHours = (Number(hoursBreakdown.regularHours) || 0) + (Number(hoursBreakdown.vacationHours) || 0)
    + (Number(hoursBreakdown.sickHours) || 0) + (Number(hoursBreakdown.holidayHours) || 0);
  const otHours = Number(hoursBreakdown.overtimeHours) || 0;
  const doubleOtHours = Number(hoursBreakdown.doubleOvertimeHours) || 0;
  return straightHours * rate + otHours * rate * OT_MULTIPLIER + doubleOtHours * rate * DOUBLE_OT_MULTIPLIER + extra;
}
function computeGross(employee, hours, extraGross) {
  const extra = Number(extraGross) || 0;
  if (!employee) return extra;
  if (employee.payType === 'hourly') return (Number(hours) || 0) * (Number(employee.rate) || 0) + extra;
  return (Number(employee.rate) || 0) + extra; // salary: rate = monto del período
}

// Suma el gross ya pagado a este empleado en el mismo año calendario, en OTRAS corridas
// (para aplicar el tope anual de Social Security correctamente).
function ytdGrossBeforeRun(employeeId, run, payrollRuns, payrollLines) {
  if (!run) return 0;
  const year = run.payDate.slice(0, 4);
  const otherRunIds = payrollRuns.filter(r => r.id !== run.id && r.payDate.slice(0, 4) === year && r.payDate <= run.payDate).map(r => r.id);
  return payrollLines
    .filter(l => l.employeeId === employeeId && otherRunIds.includes(l.payrollRunId))
    .reduce((s, l) => s + (Number(l.gross) || 0), 0);
}

function autoSocialSecurity(gross, ytdBefore, ssWageBase) {
  const remaining = Math.max(0, ssWageBase - ytdBefore);
  const taxable = Math.min(gross, remaining);
  return Math.max(0, taxable) * SS_RATE;
}
function autoMedicare(gross) { return gross * MEDICARE_RATE; }

function lineNet(l) {
  return (Number(l.gross) || 0) - (Number(l.federalIncomeTax) || 0) - (Number(l.prIncomeTax) || 0)
    - (Number(l.socialSecurity) || 0) - (Number(l.medicare) || 0) - (Number(l.sinot) || 0)
    - (Number(l.otherDeductions) || 0) + (Number(l.reimbursement) || 0);
}

function findAccountCode(accounts, name) {
  const acc = accounts.find(a => a.name.toLowerCase() === name.toLowerCase());
  return acc ? acc.code : null;
}


function amountToWords(value) {
  const n = Math.floor(Math.abs(Number(value) || 0));
  const cents = Math.round((Math.abs(Number(value) || 0) - n) * 100);
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function under1000(x) {
    let out = '';
    if (x >= 100) {
      out += ones[Math.floor(x / 100)] + ' Hundred';
      x %= 100;
      if (x) out += ' ';
    }
    if (x >= 20) {
      out += tens[Math.floor(x / 10)];
      if (x % 10) out += '-' + ones[x % 10];
    } else if (x > 0) {
      out += ones[x];
    }
    return out;
  }

  function whole(x) {
    if (x === 0) return 'Zero';
    const groups = [
      [1000000000, 'Billion'],
      [1000000, 'Million'],
      [1000, 'Thousand'],
      [1, ''],
    ];
    let remaining = x;
    const parts = [];
    groups.forEach(([size, label]) => {
      if (remaining >= size) {
        const count = Math.floor(remaining / size);
        remaining %= size;
        const text = under1000(count);
        if (text) parts.push(label ? `${text} ${label}` : text);
      }
    });
    return parts.join(' ');
  }

  return `${whole(n)} and ${String(cents).padStart(2, '0')}/100 Dollars`;
}

function CheckPrintModal({ businessName, clientId, payee, defaultDate, amount, memo, voucherDetail, bulkChecks = null, paymentControl = null, onClose }) {
  const [checkingPayment, setCheckingPayment] = useState(false);
  const paymentCheckLock = useRef(false);
  const isBulk = Array.isArray(bulkChecks);
  const allChecks = isBulk ? bulkChecks : [{ id: 'individual-check', payee, amount, memo, voucherDetail }];
  const [selectedCheckIds, setSelectedCheckIds] = useState(() => allChecks.map(c => c.id));
  const selectedChecks = selectPayrollChecks(allChecks, selectedCheckIds);
  const [checkDate, setCheckDate] = useState(defaultDate || todayStr());
  const [usePreprintedCheck, setUsePreprintedCheck] = useState(isBulk);
  const [customMemo, setCustomMemo] = useState(memo || '');
  // Named layouts stay on this browser, isolated by client; no payroll or bank data is stored.
  const customLayoutStorageKey = `tbs-check-custom-layout-v1:${clientId || businessName || 'default'}`;
  const customProfilesStorageKey = `tbs-check-custom-profiles-v1:${clientId || businessName || 'default'}`;
  const [customProfileLibrary, setCustomProfileLibrary] = useState(() => {
    let saved = null, previous = null;
    try { saved = JSON.parse(window.localStorage.getItem(customProfilesStorageKey) || 'null'); } catch {}
    try { previous = JSON.parse(window.localStorage.getItem(customLayoutStorageKey) || 'null'); } catch {}
    return normalizeCustomCheckProfileLibrary(saved, previous);
  });
  const [selectedCustomProfile, setSelectedCustomProfile] = useState(customProfileLibrary.selectedName);
  const [customProfileName, setCustomProfileName] = useState('');
  const initialCustomProfile = getNamedCustomCheckProfile(customProfileLibrary, customProfileLibrary.selectedName);
  const [customPositions, setCustomPositions] = useState(() => initialCustomProfile?.positions || defaultCustomCheckPositions());
  const [customSaveStatus, setCustomSaveStatus] = useState('');
  const [customProfilesReady, setCustomProfilesReady] = useState(false);
  const [customProfilesBusy, setCustomProfilesBusy] = useState(false);
  const [customProfilesError, setCustomProfilesError] = useState('');
  const [checkNumber, setCheckNumber] = useState('');
  const [routingNumber, setRoutingNumber] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [micrOrder, setMicrOrder] = useState('routing_account_check');
  const [micrOffsetY, setMicrOffsetY] = useState(0);
  const [micrError, setMicrError] = useState('');
  const [templateId, setTemplateId] = useState('standard_top');
  const customTemplateActiveRef = useRef(false);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [scalePct, setScalePct] = useState(100);
  const [sheetParts, setSheetParts] = useState(initialCustomProfile?.sheetParts === 2 ? 2 : 3);
  const printPages = payrollCheckPrintSheets(selectedChecks, templateId);
  const checkNumberConfigured = shouldPrintCheckNumber({ usePreprintedCheck, checkNumber });

  const CHECK_TEMPLATES = {
    standard_top: {
      label: 'Standard Letter — Top Check',
      pageTop: 0.20,
      width: 8.00,
      height: 3.25,
      padX: 0.34,
      padY: 0.28,
      businessFont: 18,
      payeeFont: 15.5,
      amountFont: 16,
      wordsFont: 12.5,
      memoFont: 11.5,
      amountWidth: 128,
      signatureWidth: 250,
    },
    office_depot_b7200: {
      label: 'Office Depot — Form B 7200',
      pageTop: 0.18,
      width: 8.00,
      height: 3.20,
      padX: 0.30,
      padY: 0.24,
      businessFont: 17,
      payeeFont: 15,
      amountFont: 15.5,
      wordsFont: 12,
      memoFont: 11,
      amountWidth: 125,
      signatureWidth: 240,
    },
    three_per_page_style2: {
      label: 'Office Depot — 3-To-A-Page / Style 2',
      pageTop: 0.12,
      width: 8.00,
      height: 3.02,
      padX: 0.28,
      padY: 0.20,
      businessFont: 16,
      payeeFont: 14.5,
      amountFont: 15,
      wordsFont: 11.5,
      memoFont: 10.5,
      amountWidth: 122,
      signatureWidth: 235,
    },
    laser_top_voucher: {
      label: 'Laser Voucher — Check at Top',
      pageTop: 0.15,
      width: 8.00,
      height: 3.35,
      padX: 0.30,
      padY: 0.25,
      businessFont: 17,
      payeeFont: 15,
      amountFont: 15.5,
      wordsFont: 12,
      memoFont: 11,
      amountWidth: 128,
      signatureWidth: 245,
    },
    checkworks_laser_top: {
      label: 'CheckWorks — Laser Top Check (8.5 x 3.5)',
      // CheckWorks publishes its Laser Top Check section as 8.5" x 3.5".
      // The printable content uses 0.25" side margins inside the Letter sheet.
      pageTop: 0.04,
      width: 8.00,
      height: 3.50,
      padX: 0.30,
      padY: 0.22,
      businessFont: 17,
      payeeFont: 15,
      amountFont: 15.5,
      wordsFont: 12,
      memoFont: 11,
      amountWidth: 128,
      signatureWidth: 245,
    },
    custom: {
      label: 'Custom — Name, Amount, Memo & Date',
      pageTop: 0.20,
      width: 8.00,
      height: 3.25,
      padX: 0.34,
      padY: 0.28,
      businessFont: 18,
      payeeFont: 15.5,
      amountFont: 16,
      wordsFont: 12.5,
      memoFont: 11.5,
      amountWidth: 128,
      signatureWidth: 250,
    },
  };

  const template = CHECK_TEMPLATES[templateId] || CHECK_TEMPLATES.standard_top;
  const printTemplates = PAYROLL_CHECK_TEMPLATE_IDS.map(id => [id, CHECK_TEMPLATES[id]]).filter(([, def]) => !!def);
  const isCustomPrint = templateId === 'custom';
  const scale = Math.max(80, Math.min(120, Number(scalePct) || 100)) / 100;
  const pxPerInch = 96;
  const previewTranslateX = (Number(offsetX) || 0) * pxPerInch;
  const previewTranslateY = (Number(offsetY) || 0) * pxPerInch;
  const voucherSlots = customCheckStubSlots(sheetParts);

  function resetCalibration() {
    setOffsetX(0);
    setOffsetY(0);
    setScalePct(100);
    setMicrOffsetY(0);
    if (isCustomPrint) {
      setCustomPositions(defaultCustomCheckPositions());
      setCustomSaveStatus('Reset to defaults for this print; saved named layouts are unchanged.');
    }
  }

  function changeCustomPosition(field, axis, value) {
    setCustomPositions(prev => updateCustomCheckPosition(prev, field, axis, value));
    setCustomSaveStatus('');
  }

  // The shared database is the source of truth. Client RLS restricts access by client_id;
  // staff can view all profiles from TBS Administration.
  useEffect(() => {
    let active = true;
    async function loadClientProfiles() {
      setCustomProfilesReady(false);
      setCustomProfilesError('');
      const { data, error } = await supabase.from('tbs_check_print_profiles')
        .select('library').eq('client_id', clientId).maybeSingle();
      if (!active) return;
      if (error) {
        setCustomProfilesError('Unable to load saved check layouts: ' + error.message);
        setCustomProfilesReady(true);
        return;
      }
      let next = data?.library ? normalizeCustomCheckProfileLibrary(data.library) : customProfileLibrary;
      // Move old browser-only calibration to this client's database record once.
      if (!data && next.presets.length) {
        const { error: importError } = await supabase.from('tbs_check_print_profiles')
          .upsert({ client_id: clientId, library: next, updated_at: new Date().toISOString() }, { onConflict: 'client_id' });
        if (!active) return;
        if (importError) {
          setCustomProfilesError('Unable to transfer existing layouts: ' + importError.message);
          setCustomProfilesReady(true);
          return;
        }
      }
      setCustomProfileLibrary(next);
      setSelectedCustomProfile(next.selectedName);
      const loadedProfile = getNamedCustomCheckProfile(next, next.selectedName);
      setCustomPositions(loadedProfile?.positions || defaultCustomCheckPositions());
      setSheetParts(loadedProfile?.sheetParts === 2 ? 2 : 3);
      // Loading a Custom layout must not reposition non-Custom check templates.
      if (customTemplateActiveRef.current) {
        setOffsetX(loadedProfile?.offsetX ?? 0);
        setOffsetY(loadedProfile?.offsetY ?? 0);
        setScalePct(loadedProfile?.scalePct ?? 100);
      }
      setCustomProfilesReady(true);
    }
    loadClientProfiles();
    return () => { active = false; };
  }, [clientId]);

  function currentCustomSettings() {
    return { positions: customPositions, offsetX, offsetY, scalePct, sheetParts };
  }

  async function persistCustomProfileLibrary(next) {
    if (!customProfilesReady || customProfilesError) {
      setCustomSaveStatus('Layouts are unavailable. Check the database connection before saving.');
      return false;
    }
    setCustomProfilesBusy(true);
    const { error } = await supabase.from('tbs_check_print_profiles')
      .upsert({ client_id: clientId, library: next, updated_at: new Date().toISOString() }, { onConflict: 'client_id' });
    setCustomProfilesBusy(false);
    if (error) {
      setCustomSaveStatus('Could not save check layout: ' + error.message);
      return false;
    }
    setCustomProfileLibrary(next);
    try { window.localStorage.setItem(customProfilesStorageKey, JSON.stringify(next)); } catch {}
    return true;
  }

  function applyCustomSettings(profile) {
    const settings = profile || emptyCustomCheckSettings();
    setCustomPositions(settings.positions);
    setOffsetX(settings.offsetX);
    setOffsetY(settings.offsetY);
    setScalePct(settings.scalePct);
    setSheetParts(settings.sheetParts === 2 ? 2 : 3);
  }

  function chooseCustomProfile(name) {
    const saved = getNamedCustomCheckProfile(customProfileLibrary, selectedCustomProfile);
    const current = currentCustomSettings();
    const lastSaved = saved && { positions: saved.positions, offsetX: saved.offsetX, offsetY: saved.offsetY, scalePct: saved.scalePct, sheetParts: saved.sheetParts };
    if (JSON.stringify(current) !== JSON.stringify(lastSaved) &&
        !window.confirm('Discard unsaved calibration changes and load another check layout?')) return;
    const next = selectNamedCustomCheckProfile(customProfileLibrary, name);
    setSelectedCustomProfile(next.selectedName);
    setCustomProfileName('');
    applyCustomSettings(getNamedCustomCheckProfile(next, next.selectedName));
    setCustomSaveStatus(next.selectedName ? `Loaded "${next.selectedName}".` : 'New unsaved check layout.');
  }

  async function saveCustomCalibration(overwrite = false) {
    if (customProfilesBusy) return;
    const name = overwrite ? selectedCustomProfile : customProfileName;
    const result = saveNamedCustomCheckProfile(customProfileLibrary, name, currentCustomSettings(), overwrite);
    if (result.error) {
      setCustomSaveStatus(result.error);
      return;
    }
    if (!await persistCustomProfileLibrary(result.library)) return;
    setSelectedCustomProfile(result.library.selectedName);
    setCustomProfileName('');
    setCustomSaveStatus(`Saved "${result.library.selectedName}" for this client in TBS Accounting Engine.`);
  }

  async function removeCustomCalibration() {
    if (!selectedCustomProfile || customProfilesBusy) return;
    if (!window.confirm(`Delete the saved check layout "${selectedCustomProfile}"? This cannot be undone.`)) return;
    const next = deleteNamedCustomCheckProfile(customProfileLibrary, selectedCustomProfile);
    if (!await persistCustomProfileLibrary(next)) return;
    setSelectedCustomProfile('');
    setCustomProfileName('');
    setCustomSaveStatus('Saved layout deleted for this client. The current positions remain available for this print.');
  }

  function digitsOnly(value) {
    return String(value || '').replace(/\D/g, '');
  }

  function validateMicrBeforePrint() {
    const validationError = validateCheckPrintFields({ usePreprintedCheck, routingNumber, bankAccountNumber, checkNumber });
    setMicrError(validationError);
    return !validationError;
  }

  async function printCheck() {
    if (paymentCheckLock.current) return;
    if (!selectedChecks.length) { setMicrError('Select at least one payroll check.'); return; }
    // Custom prints payee, numeric amount, memo and date onto preprinted check stock.
    // It never prints MICR or bank/check numbers and therefore requires none of those fields.
    if (!isCustomPrint && !validateMicrBeforePrint()) return;
    if (paymentControl) {
      paymentCheckLock.current=true; setCheckingPayment(true);
      try {
        const keys=isBulk?selectedChecks.map(c=>paymentControl.scope+'|'+c.id):paymentControl.keys;
        if (!await confirmOperationalCheck({...paymentControl,clientId,keys,paymentDate:checkDate})) return;
      } finally {paymentCheckLock.current=false;setCheckingPayment(false);}
    }
    window.print();
  }

  function micrPreview(currentCheckNumber = checkNumber) {
    const routing = digitsOnly(routingNumber) || '123456789';
    const account = digitsOnly(bankAccountNumber) || '0000000000';
    const check = digitsOnly(currentCheckNumber) || '0001';

    // Unicode MICR-like separators are only a visual preview.
    // Actual compliance requires a bank-approved E-13B MICR font and magnetic toner/ink.
    if (micrOrder === 'check_routing_account') {
      return `⑈${check}⑈   ⑆${routing}⑆   ${account}⑈`;
    }
    return `⑆${routing}⑆   ${account}⑈   ${check}`;
  }

  return createPortal(
    <div
      id="tbs-check-print-root"
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 80, padding: 18, boxSizing: 'border-box'
      }}
      className="no-print-overlay"
    >
      <div
        style={{
          background: '#fff',
          width: 'min(980px, 97vw)',
          maxWidth: '97vw',
          maxHeight: '94vh',
          overflowY: 'auto',
          overflowX: 'hidden',
          borderRadius: 8,
          padding: 22,
          boxSizing: 'border-box'
        }}
        id="check-print-area"
      >
        <div className="print-hide" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div>
                <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Check template</label>
                <select value={templateId} onChange={e => {
                  const nextTemplate = e.target.value;
                  if (isCustomPrint && nextTemplate !== 'custom') {
                    const stored = getNamedCustomCheckProfile(customProfileLibrary, selectedCustomProfile);
                    const draft = currentCustomSettings();
                    const prior = stored && { positions: stored.positions, offsetX: stored.offsetX, offsetY: stored.offsetY, scalePct: stored.scalePct, sheetParts: stored.sheetParts };
                    if (JSON.stringify(draft) !== JSON.stringify(prior) &&
                        !window.confirm('Discard unsaved Custom calibration changes?')) return;
                  }
                  customTemplateActiveRef.current = nextTemplate === 'custom';
                  setTemplateId(nextTemplate);
                  setMicrError('');
                  if (nextTemplate === 'custom') {
                    applyCustomSettings(getNamedCustomCheckProfile(customProfileLibrary, selectedCustomProfile));
                  } else {
                    setOffsetX(0); setOffsetY(0); setScalePct(100); setMicrOffsetY(0);
                  }
                }} style={{ minWidth: 235 }}>
                  {printTemplates.map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Check date</label>
                <input type="date" value={checkDate} onChange={e => setCheckDate(e.target.value)} />
              </div>
              {!isCustomPrint && <div>
                <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>{isBulk ? 'Starting check #' : 'Check # (optional reference)'}</label>
                <input style={{ width: 120 }} value={checkNumber} onChange={e => setCheckNumber(digitsOnly(e.target.value))} placeholder="Optional" />
              </div>}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={printCheck} disabled={checkingPayment} style={{ ...iconBtn, padding: '7px 12px' }}><Printer size={14} /> Print Check</button>
              <button onClick={onClose} style={iconBtn}><X size={14} /></button>
            </div>
          </div>

          {isBulk && <div style={{ padding: 10, border: '1px solid #DCE5EF', borderRadius: 6, background: '#F8FAFC', marginTop: 12 }}>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ fontSize: 13 }}>Payroll checks ({selectedChecks.length} selected of {allChecks.length})</strong>
              <label style={{ fontSize: 12 }}>
                <input type="checkbox" checked={allChecks.length > 0 && selectedChecks.length === allChecks.length}
                  onChange={e => setSelectedCheckIds(e.target.checked ? allChecks.map(c => c.id) : [])} /> Select all
              </label>
              <span style={{ fontSize: 11.5, color: '#64748B' }}>Each check uses the recorded Net Pay. Check style and calibration apply to the selection.</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 6 }}>
              {allChecks.map(c => <label key={c.id} style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'start' }}>
                <input type="checkbox" checked={selectedCheckIds.includes(c.id)} onChange={e => setSelectedCheckIds(prev => e.target.checked ? [...prev.filter(id => id !== c.id), c.id] : prev.filter(id => id !== c.id))} />
                <span>{c.payee} — <strong>{money(c.amount)}</strong></span>
              </label>)}
            </div>
            <div style={{ fontSize: 11.5, color: '#475569', marginTop: 7 }}>
              {templateId === 'three_per_page_style2' ? '3 checks per Letter sheet.' : 'One Letter sheet per check.'}
              {!isCustomPrint && !usePreprintedCheck && ' Enter the first check number; remaining numbers increment automatically.'}
              {isCustomPrint && ' Custom preserves the saved client positions and 2- or 3-part advice.'}
            </div>
          </div>}
          {!isCustomPrint && <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginTop: 12, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            <input type="checkbox" checked={usePreprintedCheck} onChange={e => { setUsePreprintedCheck(e.target.checked); setMicrError(''); }} style={{ marginTop: 2 }} />
            <span>Preprinted check stock — do not print the check number or bank MICR line
              <span style={{ display: 'block', fontSize: 11.5, color: '#6B7280', fontWeight: 400, marginTop: 3 }}>
                Use when the physical check already has its number and bank information printed. No routing, account or check number required to print; payroll amounts remain unchanged.
              </span>
            </span>
          </label>}

          {isCustomPrint && <div style={{ marginTop: 12, background: '#F4F8FC', border: '1px solid #B7CDE3', borderRadius: 6, padding: 10 }}>
            <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 5 }}>Custom check — payment advice (2 or 3 parts)</div>
            <div style={{ fontSize: 11.5, color: '#516170', lineHeight: 1.4, marginBottom: 9 }}>
              Prints the name, amount, amount in English words, memo and date on the top preprinted check. Below it prints the recorded Payroll / Services payment advice in one or two detachable sections. All five check fields can be calibrated independently. No MICR, signature, check number or preprinted business header is added to the check. Test on plain paper before using check stock.
            </div>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, maxWidth: 360, marginBottom: 12 }}>
              Check stock — number of parts
              <select value={sheetParts} onChange={e => { setSheetParts(Number(e.target.value) === 2 ? 2 : 3); setCustomSaveStatus(''); }}>
                <option value={2}>2 parts — Check + 1 payment stub</option>
                <option value={3}>3 parts — Check + 2 payment stubs</option>
              </select>
            </label>
            <div style={{ padding: '10px 0', borderTop: '1px solid #B7CDE3', borderBottom: '1px solid #B7CDE3', marginBottom: 10 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>Saved Custom check layouts — client database</div>
              {!customProfilesReady && <div style={{ fontSize: 12, marginBottom: 6 }}>Loading client check layouts…</div>}
              {customProfilesError && <div role="alert" style={{ color: '#B00020', fontSize: 12, marginBottom: 8 }}>{customProfilesError}</div>}
              <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11.5, color: '#516170', flex: '1 1 220px' }}>
                  Select a check layout
                  <select value={selectedCustomProfile} disabled={!customProfilesReady || !!customProfilesError || customProfilesBusy} onChange={e => chooseCustomProfile(e.target.value)} style={{ width: '100%' }}>
                    <option value="">New / Default layout</option>
                    {customProfileLibrary.presets.map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
                  </select>
                </label>
                <button type="button" disabled={!selectedCustomProfile || !customProfilesReady || !!customProfilesError || customProfilesBusy} onClick={() => saveCustomCalibration(true)} style={iconBtn}>Update selected</button>
                <button type="button" disabled={!selectedCustomProfile || !customProfilesReady || !!customProfilesError || customProfilesBusy} onClick={removeCustomCalibration} style={iconBtn}>Delete selected</button>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap', marginTop: 9 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11.5, color: '#516170', flex: '1 1 220px' }}>
                  Save calibration with a new name
                  <input value={customProfileName} onChange={e => setCustomProfileName(e.target.value)} maxLength={60}
                    placeholder="e.g. Banco Popular - Payroll" style={{ width: '100%', boxSizing: 'border-box' }} />
                </label>
                <button type="button" disabled={!customProfilesReady || !!customProfilesError || customProfilesBusy} onClick={() => saveCustomCalibration(false)} style={{ ...iconBtn, background: '#17365D', color: '#fff' }}>Save as new</button>
              </div>
              <div style={{ fontSize: 11.5, color: '#516170', marginTop: 8 }}>
                A saved name includes all five field positions, two/three-part stock selection, the whole-check offsets and scale. Stored per client in the TBS database and visible to authorized TBS staff from the Check Templates section.
              </div>
              {customSaveStatus && <div role="status" style={{ fontSize: 11.5, marginTop: 7, color: '#17365D' }}>{customSaveStatus}</div>}
            </div>
            <label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>Memo for this check (print only; payroll/service record is unchanged)</label>
            <input style={{ width: '100%', boxSizing: 'border-box' }} value={customMemo} onChange={e => setCustomMemo(e.target.value)} maxLength={100} />
          </div>}

          {templateId === 'checkworks_laser_top' && (
            <div style={{ marginTop: 12, background: '#F4F8FC', border: '1px solid #B7CDE3', borderRadius: 6, padding: 10 }}>
              <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 5 }}>CheckWorks Laser Top Check</div>
              <div style={{ fontSize: 11.5, color: '#516170', lineHeight: 1.4 }}>
                Calibrated for a top check section measuring 8.5&quot; × 3.5&quot;. Print one test on plain paper and place it behind the physical CheckWorks stock before printing a live check. Use Horizontal / Vertical Offset for final printer alignment.
              </div>
            </div>
          )}

          {!isCustomPrint && !usePreprintedCheck && <div style={{ marginTop: 12, background: '#FFFDF5', border: '1px solid #E5D59A', borderRadius: 6, padding: 10 }}>
            <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 7 }}>MICR / Bank Information</div>
            <div style={{ fontSize: 11.5, color: '#6B7280', marginBottom: 8 }}>
              These fields print on the MICR line at the bottom of the check. They are used for this print only and are not saved automatically.
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div>
                <label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>Routing Number</label>
                <input
                  inputMode="numeric"
                  maxLength={9}
                  style={{ width: 130 }}
                  value={routingNumber}
                  onChange={e => { setRoutingNumber(digitsOnly(e.target.value).slice(0, 9)); setMicrError(''); }}
                  placeholder="9 digits"
                />
              </div>
              <div>
                <label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>Account Number</label>
                <input
                  inputMode="numeric"
                  style={{ width: 165 }}
                  value={bankAccountNumber}
                  onChange={e => { setBankAccountNumber(digitsOnly(e.target.value)); setMicrError(''); }}
                  placeholder="Bank account"
                />
              </div>
              <div>
                <label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>Check Number</label>
                <input
                  inputMode="numeric"
                  style={{ width: 100 }}
                  value={checkNumber}
                  onChange={e => { setCheckNumber(digitsOnly(e.target.value)); setMicrError(''); }}
                  placeholder="Check #"
                />
              </div>
              <div>
                <label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>MICR Field Order</label>
                <select value={micrOrder} onChange={e => setMicrOrder(e.target.value)}>
                  <option value="routing_account_check">Routing → Account → Check</option>
                  <option value="check_routing_account">Check → Routing → Account</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>MICR Vertical Offset (in)</label>
                <DecimalInput type="number" step="0.01" style={{ width: 105 }} value={micrOffsetY} onChange={e => setMicrOffsetY(e.target.value)} />
              </div>
            </div>
            {micrError && <div style={{ color: '#B00020', fontSize: 11.5, marginTop: 7 }}>{micrError}</div>}
            <div style={{ fontSize: 11, color: '#854F0B', marginTop: 8 }}>
              Compliance note: the line below is positioned as a MICR band, but production checks require bank-approved E-13B MICR printing, magnetic toner/ink and bank-validated placement.
            </div>
          </div>}

          <div style={{ marginTop: 12, background: '#F7F8FA', border: '1px solid #E2E5E9', borderRadius: 6, padding: 10 }}>
            <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 7 }}>Printer calibration</div>
            <div style={{ fontSize: 11.5, color: '#6B7280', marginBottom: 8 }}>
              Print one test on plain paper first. If the text is shifted on the physical check, adjust only the offsets below. Positive Vertical moves the print down; positive Horizontal moves it right.
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div>
                <label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>Horizontal offset (in)</label>
                <DecimalInput type="number" step="0.01" style={{ width: 105 }} value={offsetX} onChange={e => { setOffsetX(e.target.value); setCustomSaveStatus(''); }} />
              </div>
              <div>
                <label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>Vertical offset (in)</label>
                <DecimalInput type="number" step="0.01" style={{ width: 105 }} value={offsetY} onChange={e => { setOffsetY(e.target.value); setCustomSaveStatus(''); }} />
              </div>
              <div>
                <label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>Scale %</label>
                <input type="number" min="80" max="120" step="1" style={{ width: 85 }} value={scalePct} onChange={e => { setScalePct(e.target.value); setCustomSaveStatus(''); }} />
              </div>
              <button onClick={resetCalibration} style={iconBtn}>Reset calibration</button>
            </div>
          </div>
          {isCustomPrint && <div style={{ marginTop: 12, background: '#F4F8FC', border: '1px solid #B7CDE3', borderRadius: 6, padding: 10 }}>
            <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 5 }}>Independent field calibration — Custom</div>
            <div style={{ fontSize: 11.5, color: '#516170', marginBottom: 10 }}>
              X moves right/left; Y moves down/up. Positions are in inches relative to the check area.
              Every adjustment moves the value AND its underline together, without moving the other fields.
              The printer calibration above moves the whole check.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {Object.entries(CUSTOM_CHECK_FIELDS).map(([field, spec]) => (
                <div key={field} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end', borderBottom: '1px solid #DBE5ED', paddingBottom: 7 }}>
                  <div style={{ minWidth: 120, fontSize: 12.5, fontWeight: 600, paddingBottom: 6 }}>{spec.label}</div>
                  {['x', 'y'].map(axis => (
                    <label key={axis} style={{ fontSize: 11, color: '#566376', display: 'flex', flexDirection: 'column', gap: 3 }}>
                      {axis === 'x' ? 'Horizontal X (in)' : 'Vertical Y (in)'}
                      <input
                        type="number" min="0" max={axis === 'x' ? (8 - spec.width).toFixed(2) : '2.87'}
                        step="0.05" value={customPositions[field][axis]}
                        onChange={e => changeCustomPosition(field, axis, e.target.value)}
                        style={{ width: 105 }}
                      />
                    </label>
                  ))}
                  <button type="button" onClick={() => changeCustomPosition(field, 'x', customPositions[field].x - 0.05)} style={iconBtn} title={`Move ${spec.label} left`}>←</button>
                  <button type="button" onClick={() => changeCustomPosition(field, 'x', customPositions[field].x + 0.05)} style={iconBtn} title={`Move ${spec.label} right`}>→</button>
                  <button type="button" onClick={() => changeCustomPosition(field, 'y', customPositions[field].y - 0.05)} style={iconBtn} title={`Move ${spec.label} up`}>↑</button>
                  <button type="button" onClick={() => changeCustomPosition(field, 'y', customPositions[field].y + 0.05)} style={iconBtn} title={`Move ${spec.label} down`}>↓</button>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 10, fontSize: 11.5, color: '#516170' }}>
              Calibration is previewed immediately. To keep changes, use <strong>Update selected</strong> or <strong>Save as new</strong> above.
            </div>
          </div>}
        </div>

        <div className="check-print-pages">
          {printPages.map((page, pageIndex) => (
            <div key={pageIndex} className="check-sheet-preview" id={!isBulk && pageIndex === 0 ? 'check-sheet-preview' : undefined} style={{
              overflow: 'hidden', position: 'relative',
              minHeight: isBulk || isCustomPrint ? '11in' : 350,
              height: isBulk ? '11in' : undefined,
              width: isBulk || isCustomPrint ? '8.5in' : 'auto',
              maxWidth: '100%', margin: '0 auto', background: '#fff', boxSizing: 'border-box',
            }}>
              {page.map((check, slotIndex) => {
                const payee = check.payee;
                const safeAmount = Number(check.amount) || 0;
                const voucherDetail = check.voucherDetail;
                const currentCheckNumber = isBulk && !usePreprintedCheck
                  ? nextPayrollCheckNumber(checkNumber, pageIndex * (templateId === 'three_per_page_style2' ? 3 : 1) + slotIndex)
                  : checkNumber;
                const sheetTop = template.pageTop + (templateId === 'three_per_page_style2' ? slotIndex * (11 / 3) : 0);
                return (
                  <React.Fragment key={check.id}>
          <div
            id="check-document" className="check-document"
            style={{
              // Leave preprinted check numbers unobstructed. No outer box is printed or previewed.
              border: 'none',
              '--check-slot-top': `${sheetTop}in`,
              width: `${template.width}in`,
              maxWidth: '100%',
              minHeight: `${template.height}in`,
              margin: isCustomPrint ? 0 : '0 auto',
              left: isBulk || isCustomPrint ? '0.25in' : undefined,
              top: isBulk ? `${sheetTop}in` : (isCustomPrint ? `${template.pageTop}in` : undefined),
              padding: `${template.padY}in ${template.padX}in`,
              background: '#fff',
              fontFamily: 'Georgia, serif',
              boxSizing: 'border-box',
              overflow: 'hidden',
              position: isBulk || isCustomPrint ? 'absolute' : 'relative',
              paddingBottom: '0.55in',
              transformOrigin: 'top left',
              transform: `translate(${previewTranslateX}px, ${previewTranslateY}px) scale(${scale})`,
            }}
          >
            {isCustomPrint ? (
              <div id="custom-check-fields" style={{ position: 'absolute', inset: 0 }}>
                <div id="custom-check-date" style={{
                  position: 'absolute', left: `${customPositions.date.x}in`, top: `${customPositions.date.y}in`,
                  width: 'max-content', maxWidth: `${CUSTOM_CHECK_FIELDS.date.width}in`, borderBottom: '1px solid #111',
                  padding: '4px 1px', fontSize: template.payeeFont, textAlign: 'right',
                  boxSizing: 'border-box', whiteSpace: 'nowrap'
                }}>{formatCustomCheckDate(checkDate)}</div>
                <div id="custom-check-payee" style={{
                  position: 'absolute', left: `${customPositions.payee.x}in`, top: `${customPositions.payee.y}in`,
                  width: `${CUSTOM_CHECK_FIELDS.payee.width}in`, borderBottom: '1px solid #111',
                  padding: '4px 6px', fontSize: template.payeeFont, fontWeight: 700,
                  boxSizing: 'border-box', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'
                }}>{payee}</div>
                <div id="custom-check-amount" style={{
                  position: 'absolute', left: `${customPositions.amount.x}in`, top: `${customPositions.amount.y}in`,
                  width: 'max-content', maxWidth: `${CUSTOM_CHECK_FIELDS.amount.width}in`, borderBottom: '1px solid #111',
                  padding: '4px 1px', fontSize: template.amountFont, fontWeight: 700,
                  boxSizing: 'border-box', textAlign: 'right', whiteSpace: 'nowrap'
                }}>{money(safeAmount)}</div>
                <div id="custom-check-words" style={{
                  position: 'absolute', left: `${customPositions.words.x}in`, top: `${customPositions.words.y}in`,
                  width: `${CUSTOM_CHECK_FIELDS.words.width}in`, borderBottom: '1px solid #111',
                  padding: '3px 5px', fontSize: template.wordsFont, lineHeight: 1.15,
                  boxSizing: 'border-box', overflow: 'hidden', maxHeight: '0.44in',
                  whiteSpace: 'normal', overflowWrap: 'break-word'
                }}>{amountToWords(safeAmount)}</div>
                <div id="custom-check-memo" style={{
                  position: 'absolute', left: `${customPositions.memo.x}in`, top: `${customPositions.memo.y}in`,
                  width: `${CUSTOM_CHECK_FIELDS.memo.width}in`, borderBottom: '1px solid #111',
                  padding: '4px 6px', fontSize: template.memoFont, boxSizing: 'border-box',
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'
                }}>{customMemo}</div>
              </div>
            ) : (
              <>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 18, marginBottom: 22, alignItems: 'flex-start' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: template.businessFont, fontWeight: 700, lineHeight: 1.15 }}>{businessName}</div>
                <div style={{ fontSize: 10.5, color: '#6B7280', marginTop: 2 }}>Payroll / Services Check</div>
              </div>
              <div style={{ textAlign: 'right', fontSize: 12.5, flexShrink: 0, whiteSpace: 'nowrap' }}>
                {checkNumberConfigured && <div style={{ marginBottom: 6 }}>Check No. <strong>{currentCheckNumber}</strong></div>}
                <div>Date: <strong>{checkDate}</strong></div>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `100px minmax(0, 1fr) ${template.amountWidth}px`,
                gap: 10,
                alignItems: 'end',
                marginBottom: 20
              }}
            >
              <div style={{ fontSize: 11.5, lineHeight: 1.05 }}>PAY TO THE<br/>ORDER OF</div>
              <div
                style={{
                  borderBottom: '1px solid #111',
                  padding: '4px 6px',
                  fontSize: template.payeeFont,
                  fontWeight: 700,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
              >
                {payee}
              </div>
              <div
                style={{
                  border: '1px solid #111',
                  padding: '6px 8px',
                  fontSize: template.amountFont,
                  fontWeight: 700,
                  textAlign: 'right',
                  whiteSpace: 'nowrap',
                  boxSizing: 'border-box'
                }}
              >
                {money(safeAmount)}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'end', marginBottom: 28 }}>
              <div
                style={{
                  flex: 1,
                  borderBottom: '1px solid #111',
                  padding: '4px 6px',
                  fontSize: template.wordsFont,
                  minWidth: 0,
                  whiteSpace: 'normal'
                }}
              >
                {amountToWords(safeAmount)}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: `minmax(0, 1fr) ${template.signatureWidth}px`, gap: 28, alignItems: 'end', marginTop: 32 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 10.5, color: '#6B7280' }}>MEMO</div>
                <div style={{ borderBottom: '1px solid #111', padding: '5px 0', fontSize: template.memoFont, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{check.memo}</div>
              </div>
              <div style={{ borderBottom: '1px solid #111', textAlign: 'center', paddingBottom: 4, fontSize: 10.5, color: '#6B7280' }}>AUTHORIZED SIGNATURE</div>
            </div>

            {shouldPrintMicrLine({ usePreprintedCheck }) && <div
              id="micr-line"
              style={{
                position: 'absolute',
                left: '0.35in',
                right: '0.35in',
                bottom: `calc(0.12in + ${Number(micrOffsetY) || 0}in)`,
                fontFamily: '"MICR E13B", "MICR Encoding", "E13B", monospace',
                fontSize: 17,
                letterSpacing: '0.02in',
                whiteSpace: 'nowrap',
                lineHeight: 1,
                textAlign: 'left',
                overflow: 'hidden',
                color: '#111'
              }}
              title="MICR preview — verify bank-approved E-13B font/toner before production use"
            >
              {micrPreview()}
            </div>}
              </>
            )}
          </div>
          {isCustomPrint && <div id="custom-voucher-stubs" className="custom-voucher-stubs" style={{
            position: 'absolute', inset: 0, width: '8.5in', height: '11in',
            transformOrigin: 'top left',
            transform: `translate(${previewTranslateX}px, ${previewTranslateY}px) scale(${scale})`,
            pointerEvents: 'none'
          }}>
            {voucherSlots.map((slot, index) => (
              <div key={index} className="custom-payment-stub" style={{
                position: 'absolute', top: `${slot.top}in`, left: '0.27in',
                width: '7.96in', height: `${slot.height}in`,
                padding: '0.43in 0.36in 0.10in', boxSizing: 'border-box',
                fontFamily: 'Arial, sans-serif', fontSize: 11,
                color: '#111', overflow: 'hidden'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: 8 }}>
                  <strong style={{ fontSize: 12 }}>PAYMENT ADVICE — {voucherDetail?.kind || 'Payment'}</strong>
                  <span style={{ fontSize: 10 }}>{slot.label}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginBottom: 3 }}>
                  <div><strong>Payee: </strong>{payee}</div>
                  <div><strong>Payment Date: </strong>{formatCustomCheckDate(checkDate)}</div>
                </div>
                {(voucherDetail?.period || voucherDetail?.reference || voucherDetail?.info) && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginBottom: 5, fontSize: 10.5 }}>
                    {voucherDetail.period && <span><strong>{voucherDetail.kind === 'Payroll' ? 'Pay Period' : 'Service Date'}: </strong>{voucherDetail.period}</span>}
                    {voucherDetail.reference && <span>{voucherDetail.reference}</span>}
                    {voucherDetail.info && <span>{voucherDetail.info}</span>}
                  </div>
                )}
                <table style={{ borderCollapse: 'collapse', width: '100%', maxWidth: '6.7in', fontSize: 10.5 }}>
                  <tbody>
                    {(voucherDetail?.rows || []).map((item, itemIndex) => (
                      <tr key={itemIndex}>
                        <td style={{ padding: '2px 8px 2px 0', borderBottom: '1px solid #E5E7EB' }}>{item.label}</td>
                        <td style={{ padding: '2px 0', borderBottom: '1px solid #E5E7EB', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {Number(item.amount) < 0 ? `-${money(Math.abs(Number(item.amount)))}` : money(Number(item.amount) || 0)}
                        </td>
                      </tr>
                    ))}
                    <tr>
                      <td style={{ padding: '5px 8px 0 0', fontWeight: 700 }}>NET PAYMENT</td>
                      <td style={{ padding: '5px 0 0', textAlign: 'right', fontWeight: 700 }}>{money(safeAmount)}</td>
                    </tr>
                  </tbody>
                </table>
                {customMemo && <div style={{ fontSize: 10, marginTop: 6, overflowWrap: 'anywhere' }}><strong>Memo: </strong>{customMemo}</div>}
              </div>
            ))}
          </div>}
                  </React.Fragment>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <style>{`
        @page {
          size: Letter portrait;
          margin: 0;
        }

        @media print {
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            width: 8.5in !important;
            height: auto !important;
            min-height: 0 !important;
            display: block !important;
            background: #fff !important;
          }

          /* Hidden application rows still paginate. Remove the app from print
             layout; the check modal is a direct body portal. */
          body > :not(#tbs-check-print-root) {
            display: none !important;
          }

          .no-print-overlay {
            position: static !important;
            inset: auto !important;
            display: block !important;
            background: none !important;
            padding: 0 !important;
          }

          .print-hide {
            display: none !important;
          }

          #check-print-area {
            visibility: visible !important;
            position: static !important;
            left: 0 !important;
            top: 0 !important;
            width: 8.5in !important;
            max-width: 8.5in !important;
            height: auto !important;
            max-height: none !important;
            overflow: visible !important;
            padding: 0 !important;
            margin: 0 !important;
            border: 0 !important;
            border-radius: 0 !important;
            box-sizing: border-box !important;
          }

          #check-print-area *,
          #check-document,
          #check-document * {
            visibility: visible !important;
          }

          .check-sheet-preview {
            position: relative !important;
            left: 0 !important;
            top: 0 !important;
            width: 8.5in !important;
            height: 11in !important;
            min-height: 11in !important;
            max-height: 11in !important;
            padding: 0 !important;
            border: 0 !important;
            box-sizing: border-box !important;
            margin: 0 !important;
            overflow: hidden !important;
            break-after: page !important;
            page-break-after: always !important;
          }
          .check-sheet-preview:last-child { break-after: auto !important; page-break-after: auto !important; }

          #custom-voucher-stubs { position: absolute !important; }
          .custom-voucher-stubs {
            position: absolute !important;
            top: calc(${Number(offsetY) || 0}in) !important;
            left: calc(${Number(offsetX) || 0}in) !important;
            width: 8.5in !important;
            height: 11in !important;
            transform: scale(${scale}) !important;
            transform-origin: top left !important;
            pointer-events: none !important;
          }

          #check-document { border: none !important; outline: none !important; }
          .check-document {
            border: none !important;
            outline: none !important;
            position: absolute !important;
            left: calc(0.25in + ${Number(offsetX) || 0}in) !important;
            top: calc(var(--check-slot-top) + ${Number(offsetY) || 0}in) !important;
            width: ${template.width}in !important;
            max-width: ${template.width}in !important;
            min-height: ${template.height}in !important;
            margin: 0 !important;
            transform: scale(${scale}) !important;
            transform-origin: top left !important;
            box-sizing: border-box !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }

          #micr-line {
            visibility: visible !important;
            font-family: "MICR E13B", "MICR Encoding", "E13B", monospace !important;
          }
        }
      `}</style>
    </div>,
    document.body
  );
}

function LeaveTrackingView({ employees, leaveEntries, setLeaveEntries, payrollRuns, payrollLines, leaveRules, setLeaveRules, businessName }) {
  const [form, setForm] = useState({
    employeeId: '',
    date: todayStr(),
    leaveType: 'vacation',
    action: 'adjustment',
    hours: '',
    note: '',
  });
  const [openingForm, setOpeningForm] = useState({
    employeeId: '',
    date: todayStr(),
    vacationHours: '',
    sickHours: '',
  });
  const [ruleDraft, setRuleDraft] = useState({
    employeeId: '',
    effectiveFrom: todayStr(),
    workedHoursBase: '',
    vacationHoursEarned: '',
    sickHoursEarned: '',
  });
  const [historyFilters, setHistoryFilters] = useState({
    employeeId: '',
    leaveType: '',
    dateFrom: '',
    dateTo: '',
  });
  const [editingEntryId, setEditingEntryId] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [ruleMsg, setRuleMsg] = useState('');
  const [error, setError] = useState('');
  const [openingMsg, setOpeningMsg] = useState('');
  const [showBalanceReport, setShowBalanceReport] = useState(false);

  const runById = useMemo(() => {
    const map = new Map();
    payrollRuns.forEach(r => map.set(r.id, r));
    return map;
  }, [payrollRuns]);

  function signedHours(entry) {
    const hrs = Number(entry.hours) || 0;
    if (entry.action === 'used' || entry.action === 'payroll_used') return -Math.abs(hrs);
    if (entry.action === 'accrual' || entry.action === 'auto_accrual' || entry.action === 'opening') return Math.abs(hrs);
    return hrs;
  }

  function workedHoursForLine(line) {
    return (Number(line.regularHours) || 0)
      + (Number(line.overtimeHours) || 0)
      + (Number(line.doubleOvertimeHours) || 0);
  }

  function lineDate(line) {
    const run = runById.get(line.payrollRunId);
    return run?.payDate || run?.periodEnd || run?.periodStart || '';
  }

  const autoPayrollEntries = useMemo(() => {
    const rows = [];

    // Vacation/Sick used in payroll reduces the balances automatically.
    payrollLines.forEach(line => {
      const run = runById.get(line.payrollRunId);
      if (!run) return;
      const date = run.payDate || run.periodEnd || run.periodStart || todayStr();
      const vacationUsed = Number(line.vacationHours) || 0;
      const sickUsed = Number(line.sickHours) || 0;

      if (vacationUsed > 0) {
        rows.push({
          id: `payroll-vac-${line.id}`,
          employeeId: line.employeeId,
          date,
          leaveType: 'vacation',
          action: 'payroll_used',
          hours: vacationUsed,
          note: `Payroll ${run.periodStart} to ${run.periodEnd}`,
          automatic: true,
        });
      }
      if (sickUsed > 0) {
        rows.push({
          id: `payroll-sick-${line.id}`,
          employeeId: line.employeeId,
          date,
          leaveType: 'sick',
          action: 'payroll_used',
          hours: sickUsed,
          note: `Payroll ${run.periodStart} to ${run.periodEnd}`,
          automatic: true,
        });
      }
    });

    // Rules are employee-specific and date-effective.
    // Each rule only sees payroll hours inside its effective interval, so a future rule
    // never recalculates or changes accruals earned under an earlier rule.
    const rulesByEmployee = new Map();
    leaveRules.forEach(rule => {
      if (!rulesByEmployee.has(rule.employeeId)) rulesByEmployee.set(rule.employeeId, []);
      rulesByEmployee.get(rule.employeeId).push(rule);
    });

    rulesByEmployee.forEach((employeeRules, employeeId) => {
      const sortedRules = employeeRules.slice().sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
      const employeeLines = payrollLines
        .filter(l => l.employeeId === employeeId && workedHoursForLine(l) > 0 && lineDate(l))
        .slice()
        .sort((a, b) => {
          const ad = lineDate(a);
          const bd = lineDate(b);
          if (ad !== bd) return ad.localeCompare(bd);
          return String(a.id).localeCompare(String(b.id));
        });

      sortedRules.forEach((rule, ruleIndex) => {
        const nextEffective = sortedRules[ruleIndex + 1]?.effectiveFrom || null;
        const base = Math.max(0, Number(rule.workedHoursBase) || 0);
        const vacEarned = Math.max(0, Number(rule.vacationHoursEarned) || 0);
        const sickEarned = Math.max(0, Number(rule.sickHoursEarned) || 0);
        if (base <= 0 || (vacEarned <= 0 && sickEarned <= 0)) return;

        const eligibleLines = employeeLines.filter(line => {
          const date = lineDate(line);
          if (date < rule.effectiveFrom) return false;
          if (nextEffective && date >= nextEffective) return false;
          return true;
        });

        let cumulative = 0;
        eligibleLines.forEach(line => {
          const worked = workedHoursForLine(line);
          const beforeBlocks = Math.floor(cumulative / base);
          cumulative += worked;
          const afterBlocks = Math.floor(cumulative / base);
          const newBlocks = afterBlocks - beforeBlocks;
          if (newBlocks <= 0) return;

          const date = lineDate(line);
          if (vacEarned > 0) {
            rows.push({
              id: `rule-vac-${rule.id}-${line.id}`,
              employeeId,
              date,
              leaveType: 'vacation',
              action: 'auto_accrual',
              hours: newBlocks * vacEarned,
              note: `${newBlocks} block${newBlocks === 1 ? '' : 's'} × ${base.toFixed(2)} worked hrs — rule effective ${rule.effectiveFrom}`,
              automatic: true,
            });
          }
          if (sickEarned > 0) {
            rows.push({
              id: `rule-sick-${rule.id}-${line.id}`,
              employeeId,
              date,
              leaveType: 'sick',
              action: 'auto_accrual',
              hours: newBlocks * sickEarned,
              note: `${newBlocks} block${newBlocks === 1 ? '' : 's'} × ${base.toFixed(2)} worked hrs — rule effective ${rule.effectiveFrom}`,
              automatic: true,
            });
          }
        });
      });
    });

    return rows;
  }, [payrollLines, runById, leaveRules]);

  const allLeaveRows = useMemo(() => [...leaveEntries, ...autoPayrollEntries], [leaveEntries, autoPayrollEntries]);

  function balanceFor(employeeId, leaveType) {
    return allLeaveRows
      .filter(e => e.employeeId === employeeId && e.leaveType === leaveType)
      .reduce((sum, e) => sum + signedHours(e), 0);
  }

  function workedHoursForRange(employeeId, fromDate, toDate) {
    return payrollLines
      .filter(line => {
        if (line.employeeId !== employeeId) return false;
        const date = lineDate(line);
        if (!date) return false;
        if (fromDate && date < fromDate) return false;
        if (toDate && date > toDate) return false;
        return true;
      })
      .reduce((sum, line) => sum + workedHoursForLine(line), 0);
  }

  const currentMonth = todayStr().slice(0, 7);
  const currentYear = todayStr().slice(0, 4);
  const monthStart = `${currentMonth}-01`;
  const monthEnd = `${currentMonth}-31`;
  const yearStart = `${currentYear}-01-01`;
  const yearEnd = `${currentYear}-12-31`;

  const balanceRows = useMemo(() => {
    return employees
      .filter(e => e.active !== false)
      .map(emp => ({
        employeeId: emp.id,
        employeeName: emp.name,
        workedMonth: workedHoursForRange(emp.id, monthStart, monthEnd),
        workedYTD: workedHoursForRange(emp.id, yearStart, yearEnd),
        vacationBalance: balanceFor(emp.id, 'vacation'),
        sickBalance: balanceFor(emp.id, 'sick'),
      }));
  }, [employees, payrollLines, allLeaveRows, monthStart, monthEnd, yearStart, yearEnd]);

  function openingEntry(employeeId, leaveType) {
    return leaveEntries.find(e => e.employeeId === employeeId && e.leaveType === leaveType && e.action === 'opening');
  }

  function chooseOpeningEmployee(employeeId) {
    const vac = openingEntry(employeeId, 'vacation');
    const sick = openingEntry(employeeId, 'sick');
    setOpeningForm({
      employeeId,
      date: vac?.date || sick?.date || todayStr(),
      vacationHours: vac ? String(vac.hours) : '',
      sickHours: sick ? String(sick.hours) : '',
    });
    setOpeningMsg('');
  }

  function saveOpeningBalances() {
    if (!openingForm.employeeId) { setOpeningMsg('Select an employee.'); return; }
    if (!openingForm.date) { setOpeningMsg('Select the opening balance date.'); return; }
    const vac = Math.max(0, Number(openingForm.vacationHours) || 0);
    const sick = Math.max(0, Number(openingForm.sickHours) || 0);

    setLeaveEntries(prev => {
      let next = prev.slice();
      [['vacation', vac], ['sick', sick]].forEach(([leaveType, hours]) => {
        const existing = next.find(e => e.employeeId === openingForm.employeeId && e.leaveType === leaveType && e.action === 'opening');
        if (existing) {
          next = next.map(e => e.id === existing.id ? { ...e, date: openingForm.date, hours, note: 'Opening balance' } : e);
        } else {
          next.push({
            id: uid(), employeeId: openingForm.employeeId, date: openingForm.date,
            leaveType, action: 'opening', hours, note: 'Opening balance',
          });
        }
      });
      return next;
    });
    setOpeningMsg('Opening balances saved.');
  }

  function saveEmployeeRule() {
    if (!ruleDraft.employeeId) { setRuleMsg('Select an employee.'); return; }
    if (!ruleDraft.effectiveFrom) { setRuleMsg('Select Effective From.'); return; }

    const base = Number(ruleDraft.workedHoursBase) || 0;
    const vac = Number(ruleDraft.vacationHoursEarned) || 0;
    const sick = Number(ruleDraft.sickHoursEarned) || 0;
    if (base <= 0) { setRuleMsg('Worked-hours base must be greater than zero.'); return; }
    if (vac < 0 || sick < 0) { setRuleMsg('Accrual hours cannot be negative.'); return; }

    setLeaveRules(prev => {
      const sameRule = prev.find(r => r.employeeId === ruleDraft.employeeId && r.effectiveFrom === ruleDraft.effectiveFrom);
      if (sameRule) {
        return prev.map(r => r.id === sameRule.id ? {
          ...r,
          workedHoursBase: base,
          vacationHoursEarned: vac,
          sickHoursEarned: sick,
        } : r);
      }
      return [...prev, {
        id: uid(),
        employeeId: ruleDraft.employeeId,
        effectiveFrom: ruleDraft.effectiveFrom,
        workedHoursBase: base,
        vacationHoursEarned: vac,
        sickHoursEarned: sick,
      }];
    });

    setRuleMsg('Employee rule saved.');
  }

  function deleteRule(id) {
    if (!window.confirm('Delete this accrual rule? Historical accruals will be recalculated using the remaining rules.')) return;
    setLeaveRules(prev => prev.filter(r => r.id !== id));
  }

  function addEntry() {
    if (!form.employeeId) { setError('Select an employee.'); return; }
    if (!form.date) { setError('Select a date.'); return; }
    if (form.hours === '' || Number(form.hours) === 0) { setError('Enter the number of hours.'); return; }
    const raw = Number(form.hours);
    if (form.action !== 'adjustment' && raw < 0) { setError('For Accrual or Used, enter a positive number of hours.'); return; }

    setLeaveEntries(prev => [...prev, {
      id: uid(), employeeId: form.employeeId, date: form.date,
      leaveType: form.leaveType, action: form.action, hours: raw, note: form.note.trim(),
    }]);
    setError('');
    setForm(f => ({ ...f, hours: '', note: '' }));
  }

  function beginEditEntry(entry) {
    if (entry.automatic) return;
    setEditingEntryId(entry.id);
    setEditDraft({
      employeeId: entry.employeeId, date: entry.date, leaveType: entry.leaveType,
      action: entry.action, hours: String(entry.hours), note: entry.note || '',
    });
  }

  function cancelEditEntry() {
    setEditingEntryId(null);
    setEditDraft(null);
  }

  function saveEditEntry() {
    if (!editingEntryId || !editDraft) return;
    if (!editDraft.employeeId || !editDraft.date) return;
    if (editDraft.hours === '' || Number(editDraft.hours) === 0) return;

    setLeaveEntries(prev => prev.map(e => e.id === editingEntryId ? {
      ...e, employeeId: editDraft.employeeId, date: editDraft.date,
      leaveType: editDraft.leaveType, action: editDraft.action,
      hours: Number(editDraft.hours), note: editDraft.note || '',
    } : e));
    cancelEditEntry();
  }

  function deleteEntry(id) {
    if (!window.confirm('Delete this leave transaction?')) return;
    setLeaveEntries(prev => prev.filter(e => e.id !== id));
  }

  const rows = allLeaveRows
    .filter(e => {
      if (historyFilters.employeeId && e.employeeId !== historyFilters.employeeId) return false;
      if (historyFilters.leaveType && e.leaveType !== historyFilters.leaveType) return false;
      if (historyFilters.dateFrom && e.date < historyFilters.dateFrom) return false;
      if (historyFilters.dateTo && e.date > historyFilters.dateTo) return false;
      return true;
    })
    .slice()
    .sort((a, b) => {
      const dateCmp = (b.date || '').localeCompare(a.date || '');
      if (dateCmp !== 0) return dateCmp;
      return String(a.id).localeCompare(String(b.id));
    });

  const sortedRules = leaveRules.slice().sort((a, b) => {
    const empA = employees.find(e => e.id === a.employeeId)?.name || '';
    const empB = employees.find(e => e.id === b.employeeId)?.name || '';
    if (empA !== empB) return empA.localeCompare(empB);
    return b.effectiveFrom.localeCompare(a.effectiveFrom);
  });

  return (
    <div>
      <Card style={{ marginBottom: 18 }}>
        <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>Employee Accrual Rule by Worked Hours</div>
        <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 12 }}>
          Each employee can have multiple dated rules. A new rule applies only from its Effective From date forward; earlier payroll periods keep the rule that was in effect at that time.
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Employee</label>
            <select value={ruleDraft.employeeId} onChange={e => setRuleDraft(r => ({ ...r, employeeId: e.target.value }))}>
              <option value="">Select employee</option>
              {employees.filter(e => e.active !== false).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Effective From</label>
            <input type="date" value={ruleDraft.effectiveFrom} onChange={e => setRuleDraft(r => ({ ...r, effectiveFrom: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>For every worked hours</label>
            <DecimalInput type="number" min="0" step="0.01" style={{ width: 135 }} value={ruleDraft.workedHoursBase}
              onChange={e => setRuleDraft(r => ({ ...r, workedHoursBase: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Vacation earned</label>
            <DecimalInput type="number" min="0" step="0.01" style={{ width: 120 }} value={ruleDraft.vacationHoursEarned}
              onChange={e => setRuleDraft(r => ({ ...r, vacationHoursEarned: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Sick earned</label>
            <DecimalInput type="number" min="0" step="0.01" style={{ width: 120 }} value={ruleDraft.sickHoursEarned}
              onChange={e => setRuleDraft(r => ({ ...r, sickHoursEarned: e.target.value }))} />
          </div>
          <button onClick={saveEmployeeRule}
            style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>
            Save employee rule
          </button>
          {ruleMsg && <span style={{ fontSize: 12, color: ruleMsg.startsWith('Employee rule saved') ? '#0F6E56' : '#B00020' }}>{ruleMsg}</span>}
        </div>

        {sortedRules.length > 0 && (
          <div style={{ marginTop: 14, borderTop: '1px solid #E2E5E9', paddingTop: 10 }}>
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>Rule history</div>
            <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr style={{ textAlign: 'left', color: '#6B7280' }}>
                <th style={{ padding: '4px' }}>Employee</th><th style={{ padding: '4px' }}>Effective From</th>
                <th style={{ padding: '4px', textAlign: 'right' }}>Worked hrs</th>
                <th style={{ padding: '4px', textAlign: 'right' }}>Vacation</th>
                <th style={{ padding: '4px', textAlign: 'right' }}>Sick</th><th></th>
              </tr></thead>
              <tbody>
                {sortedRules.map(rule => (
                  <tr key={rule.id} style={{ borderTop: '1px solid #F0F1F3' }}>
                    <td style={{ padding: '4px' }}>{employees.find(e => e.id === rule.employeeId)?.name || '(deleted employee)'}</td>
                    <td style={{ padding: '4px' }}>{rule.effectiveFrom}</td>
                    <td style={{ padding: '4px', textAlign: 'right' }}>{Number(rule.workedHoursBase).toFixed(2)}</td>
                    <td style={{ padding: '4px', textAlign: 'right' }}>{Number(rule.vacationHoursEarned).toFixed(2)}</td>
                    <td style={{ padding: '4px', textAlign: 'right' }}>{Number(rule.sickHoursEarned).toFixed(2)}</td>
                    <td style={{ padding: '4px' }}><button onClick={() => deleteRule(rule.id)} style={iconBtn}><Trash2 size={13} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
</div>
          </div>
        )}
      </Card>

      <Card style={{ marginBottom: 18 }}>
        <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>Opening Balances</div>
        <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 12 }}>
          Enter the employee's existing Vacation and Sick balances before the Engine begins calculating payroll usage and accruals.
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Employee</label>
            <select value={openingForm.employeeId} onChange={e => chooseOpeningEmployee(e.target.value)}>
              <option value="">Select employee</option>
              {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Opening date</label>
            <input type="date" value={openingForm.date} onChange={e => setOpeningForm(f => ({ ...f, date: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Vacation opening balance</label>
            <DecimalInput type="number" min="0" step="0.01" style={{ width: 150 }} value={openingForm.vacationHours}
              onChange={e => setOpeningForm(f => ({ ...f, vacationHours: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Sick opening balance</label>
            <DecimalInput type="number" min="0" step="0.01" style={{ width: 150 }} value={openingForm.sickHours}
              onChange={e => setOpeningForm(f => ({ ...f, sickHours: e.target.value }))} />
          </div>
          <button onClick={saveOpeningBalances}
            style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>
            Save opening balances
          </button>
          {openingMsg && <span style={{ fontSize: 12, color: openingMsg.startsWith('Opening balances saved') ? '#0F6E56' : '#B00020' }}>{openingMsg}</span>}
        </div>
      </Card>

      <Card style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <div style={{ fontWeight: 600 }}>Current balances</div>
          <button onClick={() => setShowBalanceReport(true)} style={{ ...iconBtn, display: 'flex', alignItems: 'center', gap: 6 }}><Printer size={14} /> Leave Balance Report</button>
        </div>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
              <th style={{ padding: '6px 4px' }}>Employee</th>
              <th style={{ padding: '6px 4px', textAlign: 'right' }}>Worked Hours This Month</th>
              <th style={{ padding: '6px 4px', textAlign: 'right' }}>Worked Hours YTD</th>
              <th style={{ padding: '6px 4px', textAlign: 'right' }}>Vacation Balance</th>
              <th style={{ padding: '6px 4px', textAlign: 'right' }}>Sick Balance</th>
            </tr>
          </thead>
          <tbody>
            {balanceRows.map(row => (
              <tr key={row.employeeId} style={{ borderBottom: '1px solid #F0F1F3' }}>
                <td style={{ padding: '6px 4px', fontWeight: 600 }}>{row.employeeName}</td>
                <td style={{ padding: '6px 4px', textAlign: 'right' }}>{row.workedMonth.toFixed(2)}</td>
                <td style={{ padding: '6px 4px', textAlign: 'right' }}>{row.workedYTD.toFixed(2)}</td>
                <td style={{ padding: '6px 4px', textAlign: 'right' }}>{row.vacationBalance.toFixed(2)} hrs</td>
                <td style={{ padding: '6px 4px', textAlign: 'right' }}>{row.sickBalance.toFixed(2)} hrs</td>
              </tr>
            ))}
          </tbody>
        </table>
</div>
      </Card>

      <Card style={{ marginBottom: 18 }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Manual Transaction</div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Employee</label>
            <select value={form.employeeId} onChange={e => setForm(f => ({ ...f, employeeId: e.target.value }))}>
              <option value="">Select employee</option>
              {employees.filter(e => e.active !== false).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select></div>
          <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Date</label>
            <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} /></div>
          <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Leave type</label>
            <select value={form.leaveType} onChange={e => setForm(f => ({ ...f, leaveType: e.target.value }))}>
              <option value="vacation">Vacation</option><option value="sick">Sick</option>
            </select></div>
          <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Action</label>
            <select value={form.action} onChange={e => setForm(f => ({ ...f, action: e.target.value }))}>
              <option value="accrual">Extra accrual (+)</option>
              <option value="used">Used outside payroll (-)</option>
              <option value="adjustment">Adjustment (+/-)</option>
            </select></div>
          <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Hours</label>
            <DecimalInput type="number" step="0.01" style={{ width: 90 }} value={form.hours} onChange={e => setForm(f => ({ ...f, hours: e.target.value }))} /></div>
          <div style={{ flex: 1, minWidth: 180 }}><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Note</label>
            <input style={{ width: '100%' }} value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} /></div>
          <button onClick={addEntry} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>Add transaction</button>
        </div>
        {error && <div style={{ color: '#B00020', fontSize: 12, marginTop: 8 }}>{error}</div>}
      </Card>

      <Card>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>Leave transaction history</div>
        <div style={{ fontSize: 11.5, color: '#6B7280', marginBottom: 10 }}>
          Manual transactions can be edited or deleted. Payroll and automatic accrual rows are recalculated from Payroll and employee rules.
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap', background: '#F7F8FA', padding: 10, borderRadius: 6, marginBottom: 10 }}>
          <div>
            <label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>Employee</label>
            <select value={historyFilters.employeeId} onChange={e => setHistoryFilters(f => ({ ...f, employeeId: e.target.value }))}>
              <option value="">All employees</option>
              {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>Type</label>
            <select value={historyFilters.leaveType} onChange={e => setHistoryFilters(f => ({ ...f, leaveType: e.target.value }))}>
              <option value="">All types</option><option value="vacation">Vacation</option><option value="sick">Sick</option>
            </select>
          </div>
          <div>
            <label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>From</label>
            <input type="date" value={historyFilters.dateFrom} onChange={e => setHistoryFilters(f => ({ ...f, dateFrom: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: 11, color: '#6B7280', display: 'block' }}>To</label>
            <input type="date" value={historyFilters.dateTo} onChange={e => setHistoryFilters(f => ({ ...f, dateTo: e.target.value }))} />
          </div>
          <button onClick={() => setHistoryFilters({ employeeId: '', leaveType: '', dateFrom: '', dateTo: '' })} style={iconBtn}>Clear filters</button>
          <span style={{ fontSize: 11.5, color: '#6B7280', paddingBottom: 5 }}>{rows.length} transaction{rows.length === 1 ? '' : 's'}</span>
        </div>

        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
              <th style={{ padding: '5px 4px' }}>Date</th><th style={{ padding: '5px 4px' }}>Employee</th>
              <th style={{ padding: '5px 4px' }}>Type</th><th style={{ padding: '5px 4px' }}>Source</th>
              <th style={{ padding: '5px 4px', textAlign: 'right' }}>Hours</th><th style={{ padding: '5px 4px' }}>Note</th>
              <th style={{ padding: '5px 4px' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(e => {
              const emp = employees.find(x => x.id === e.employeeId);
              const signed = signedHours(e);
              const sourceLabel = e.action === 'opening' ? 'Opening'
                : e.action === 'auto_accrual' ? 'Auto accrual'
                : e.action === 'payroll_used' ? 'Payroll'
                : e.action === 'accrual' ? 'Manual accrual'
                : e.action === 'used' ? 'Manual used' : 'Adjustment';
              const editing = editingEntryId === e.id && !e.automatic;
              return (
                <tr key={e.id} style={{ borderBottom: '1px solid #F0F1F3', background: e.automatic ? '#FAFBFC' : '#fff' }}>
                  {editing ? (
                    <>
                      <td style={{ padding: '5px 4px' }}><input type="date" value={editDraft.date} onChange={ev => setEditDraft(d => ({ ...d, date: ev.target.value }))} /></td>
                      <td style={{ padding: '5px 4px' }}><select value={editDraft.employeeId} onChange={ev => setEditDraft(d => ({ ...d, employeeId: ev.target.value }))}>{employees.map(empOpt => <option key={empOpt.id} value={empOpt.id}>{empOpt.name}</option>)}</select></td>
                      <td style={{ padding: '5px 4px' }}><select value={editDraft.leaveType} onChange={ev => setEditDraft(d => ({ ...d, leaveType: ev.target.value }))}><option value="vacation">Vacation</option><option value="sick">Sick</option></select></td>
                      <td style={{ padding: '5px 4px' }}><select value={editDraft.action} onChange={ev => setEditDraft(d => ({ ...d, action: ev.target.value }))}><option value="opening">Opening</option><option value="accrual">Manual accrual</option><option value="used">Manual used</option><option value="adjustment">Adjustment</option></select></td>
                      <td style={{ padding: '5px 4px' }}><DecimalInput type="number" step="0.01" style={{ width: 85 }} value={editDraft.hours} onChange={ev => setEditDraft(d => ({ ...d, hours: ev.target.value }))} /></td>
                      <td style={{ padding: '5px 4px' }}><input style={{ width: '100%' }} value={editDraft.note} onChange={ev => setEditDraft(d => ({ ...d, note: ev.target.value }))} /></td>
                      <td style={{ padding: '5px 4px', whiteSpace: 'nowrap' }}><button onClick={saveEditEntry} style={iconBtn}>Save</button><button onClick={cancelEditEntry} style={iconBtn}>Cancel</button></td>
                    </>
                  ) : (
                    <>
                      <td style={{ padding: '5px 4px' }}>{e.date}</td>
                      <td style={{ padding: '5px 4px' }}>{emp?.name || '(deleted employee)'}</td>
                      <td style={{ padding: '5px 4px' }}>{e.leaveType === 'vacation' ? 'Vacation' : 'Sick'}</td>
                      <td style={{ padding: '5px 4px' }}>{sourceLabel}</td>
                      <td style={{ padding: '5px 4px', textAlign: 'right', fontWeight: 600, color: signed < 0 ? '#B00020' : '#0F6E56' }}>{signed > 0 ? '+' : ''}{signed.toFixed(2)}</td>
                      <td style={{ padding: '5px 4px' }}>{e.note || '—'}</td>
                      <td style={{ padding: '5px 4px', whiteSpace: 'nowrap' }}>
                        {e.automatic ? <span style={{ fontSize: 11, color: '#6B7280' }}>Edit source</span> : <>
                          <button onClick={() => beginEditEntry(e)} style={iconBtn}>Edit</button>
                          <button onClick={() => deleteEntry(e.id)} style={iconBtn}><Trash2 size={13} /></button>
                        </>}
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
</div>
        {rows.length === 0 && <div style={{ padding: 10, color: '#6B7280', fontSize: 13 }}>No leave transactions match the selected filters.</div>}
      </Card>

      {showBalanceReport && (
        <LeaveBalanceReportModal
          rows={balanceRows}
          businessName={businessName}
          asOf={todayStr()}
          onClose={() => setShowBalanceReport(false)}
        />
      )}
    </div>
  );
}

function LeaveBalanceReportModal({ rows, businessName, asOf, onClose }) {
  function exportCSV() {
    exportReportRows([[businessName],['Leave Balance Report',asOf],['Employee','Worked Hours This Month','Worked Hours YTD','Vacation Balance','Sick Balance'],...rows.map(r=>[r.employeeName,r.workedMonth,r.workedYTD,r.vacationBalance,r.sickBalance])],`Leave_Balance_Report_${asOf}`,'xlsx','Leave Balance Report');
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 90 }} className="no-print-overlay">
      <div id="leave-balance-report" style={{ background: '#fff', width: 900, maxWidth: '96vw', maxHeight: '90vh', overflow: 'auto', borderRadius: 8, padding: 28 }}>
        <div className="print-hide" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 18 }}>
          <div style={{ fontWeight: 700, fontSize: 18 }}>Leave Balance Report</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={exportCSV} style={iconBtn}>Export Excel</button>
            <button onClick={() => window.print()} style={{ ...iconBtn, display: 'flex', alignItems: 'center', gap: 6 }}><Printer size={14} /> Print / PDF</button>
            <button onClick={onClose} style={iconBtn}><X size={14} /></button>
          </div>
        </div>

        <div id="leave-balance-report-content">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 18 }}>
            <div><div style={{ fontWeight: 700, fontSize: 18 }}>{businessName}</div><div style={{ color: '#6B7280', fontSize: 12 }}>Vacation & Sick Leave Balance Report</div></div>
            <div style={{ textAlign: 'right', fontSize: 12 }}><span style={{ color: '#6B7280' }}>As of </span><strong>{asOf}</strong></div>
          </div>
          <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead><tr style={{ background: '#F3F4F6', textAlign: 'left' }}>
              <th style={{ padding: '7px' }}>Employee</th>
              <th style={{ padding: '7px', textAlign: 'right' }}>Worked Hours This Month</th>
              <th style={{ padding: '7px', textAlign: 'right' }}>Worked Hours YTD</th>
              <th style={{ padding: '7px', textAlign: 'right' }}>Vacation Balance</th>
              <th style={{ padding: '7px', textAlign: 'right' }}>Sick Balance</th>
            </tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.employeeId} style={{ borderBottom: '1px solid #E5E7EB' }}>
                <td style={{ padding: '7px', fontWeight: 600 }}>{r.employeeName}</td>
                <td style={{ padding: '7px', textAlign: 'right' }}>{r.workedMonth.toFixed(2)}</td>
                <td style={{ padding: '7px', textAlign: 'right' }}>{r.workedYTD.toFixed(2)}</td>
                <td style={{ padding: '7px', textAlign: 'right' }}>{r.vacationBalance.toFixed(2)}</td>
                <td style={{ padding: '7px', textAlign: 'right' }}>{r.sickBalance.toFixed(2)}</td>
              </tr>
            ))}</tbody>
          </table>
</div>
        </div>
      </div>
      <style>{`@media print {
        .no-print-overlay { position: static !important; background: none !important; }
        .print-hide { display: none !important; }
        body * { visibility: hidden !important; }
        #leave-balance-report, #leave-balance-report * { visibility: visible !important; }
        #leave-balance-report { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; max-width: none !important; overflow: visible !important; padding: 0 !important; }
      }`}</style>
    </div>
  );
}

function PayrollView({ clientId, employees, setEmployees, payrollRuns, setPayrollRuns, payrollLines, setPayrollLines, leaveEntries, setLeaveEntries, leaveRules, setLeaveRules, businessName, accounts, journalEntries, setJournalEntries, logoDataUri, sendingEmail, replyToEmail, canPostJournal = true }) {
  const [subTab, setSubTab] = useState('runs'); // 'employees' | 'runs'
  const [openRunId, setOpenRunId] = useState(null);
  const [printRunId, setPrintRunId] = useState(null);
  const [bulkRunId, setBulkRunId] = useState(null);
  const [bulkCheckRunId, setBulkCheckRunId] = useState(null);

  function postPayrollToJournal(run) {
    const lines = payrollLines.filter(l => l.payrollRunId === run.id);
    if (lines.length === 0) { alert('This run has no employees added yet.'); return; }
    if (run.postedJeId && journalEntries.some(j => j.id === run.postedJeId)) {
      alert('This payroll run was already posted to Journal Entries.');
      return;
    }
    const totalGross = lines.reduce((s, l) => s + (Number(l.gross) || 0), 0);
    const totalFederal = lines.reduce((s, l) => s + (Number(l.federalIncomeTax) || 0), 0);
    const totalSS = lines.reduce((s, l) => s + (Number(l.socialSecurity) || 0), 0);
    const totalMedicare = lines.reduce((s, l) => s + (Number(l.medicare) || 0), 0);
    const totalFica = totalSS + totalMedicare;
    const totalSinot = lines.reduce((s, l) => s + (Number(l.sinot) || 0), 0);
    const totalPR = lines.reduce((s, l) => s + (Number(l.prIncomeTax) || 0), 0);
    const totalOther = lines.reduce((s, l) => s + (Number(l.otherDeductions) || 0), 0);
    const totalReimb = lines.reduce((s, l) => s + (Number(l.reimbursement) || 0), 0);
    const totalNet = lines.reduce((s, l) => s + lineNet(l), 0);

    const codes = {
      wages: findAccountCode(accounts, 'Wages, Commissions and Employee Bonuses'),
      payrollTaxExp: findAccountCode(accounts, 'Payroll Tax Expense (Employer Match)'),
      ficaPayable: findAccountCode(accounts, 'FICA Taxes Payable'),
      ficaWithheld: findAccountCode(accounts, 'FICA Taxes Withheld Payable'),
      sinotPayable: findAccountCode(accounts, 'SINOT Payable'),
      sinotWithheld: findAccountCode(accounts, 'SINOT Withheld Payable'),
      incomeTax: findAccountCode(accounts, 'Income Taxes Payable'),
      netPayable: findAccountCode(accounts, 'S&W Payroll Payable'),
    };
    const missing = Object.entries(codes).filter(([, v]) => !v).map(([k]) => k);
    if (missing.length) {
      alert('These accounts are missing from the Chart of Accounts: ' + missing.join(', ') + '. Run the payroll GL setup script first.');
      return;
    }

    const jeLines = [{ gl: codes.wages, debit: totalGross.toFixed(2), credit: '', desc: 'Gross wages' }];
    if (totalFica + totalSinot > 0) {
      jeLines.push({ gl: codes.payrollTaxExp, debit: (totalFica + totalSinot).toFixed(2), credit: '', desc: 'Employer FICA + SINOT match' });
    }
    if (totalReimb > 0) {
      jeLines.push({ gl: codes.wages, debit: totalReimb.toFixed(2), credit: '', desc: 'Reimbursements' });
    }
    if (totalFica > 0) {
      jeLines.push({ gl: codes.ficaPayable, debit: '', credit: totalFica.toFixed(2), desc: 'FICA employer match payable' });
      jeLines.push({ gl: codes.ficaWithheld, debit: '', credit: totalFica.toFixed(2), desc: 'FICA withheld from employees' });
    }
    if (totalSinot > 0) {
      jeLines.push({ gl: codes.sinotPayable, debit: '', credit: totalSinot.toFixed(2), desc: 'SINOT employer match payable' });
      jeLines.push({ gl: codes.sinotWithheld, debit: '', credit: totalSinot.toFixed(2), desc: 'SINOT withheld from employees' });
    }
    if (totalPR > 0) jeLines.push({ gl: codes.incomeTax, debit: '', credit: totalPR.toFixed(2), desc: 'PR income tax withheld' });
    if (totalFederal > 0) jeLines.push({ gl: codes.incomeTax, debit: '', credit: totalFederal.toFixed(2), desc: 'Federal income tax withheld' });
    if (totalOther > 0) jeLines.push({ gl: codes.incomeTax, debit: '', credit: totalOther.toFixed(2), desc: 'Other payroll deductions' });
    jeLines.push({ gl: codes.netPayable, debit: '', credit: totalNet.toFixed(2), desc: 'Net pay payable to employees' });

    const jeId = uid();
    const je = { id: jeId, date: run.payDate, memo: `Payroll — ${run.periodStart} to ${run.periodEnd}`, lines: jeLines };
    setJournalEntries(prev => [...prev, je]);
    setPayrollRuns(prev => prev.map(r => r.id === run.id ? { ...r, postedJeId: jeId } : r));
    alert('Posted to Journal Entries.');
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>Payroll</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => setSubTab('runs')} style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #E2E5E9', cursor: 'pointer', fontSize: 14, background: subTab === 'runs' ? '#17365D' : '#fff', color: subTab === 'runs' ? '#fff' : '#1F2933' }}>Payroll Runs</button>
          <button onClick={() => setSubTab('employees')} style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #E2E5E9', cursor: 'pointer', fontSize: 14, background: subTab === 'employees' ? '#17365D' : '#fff', color: subTab === 'employees' ? '#fff' : '#1F2933' }}>Employees</button>
          <button onClick={() => setSubTab('leave')} style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #E2E5E9', cursor: 'pointer', fontSize: 14, background: subTab === 'leave' ? '#17365D' : '#fff', color: subTab === 'leave' ? '#fff' : '#1F2933' }}>Vacation & Sick Leave</button>
        </div>
      </div>

      <TBSPaymentVerificationPanel key={clientId+'-payroll-audit'}
        clientId={clientId} businessName={businessName} scope="PAYROLL"
        payrollRuns={payrollRuns} payrollLines={payrollLines} employees={employees}
        initiallyOpen={false} />
      {subTab === 'employees' && <EmployeesTab employees={employees} setEmployees={setEmployees} />}
      {subTab === 'leave' && <LeaveTrackingView
        employees={employees}
        leaveEntries={leaveEntries}
        setLeaveEntries={setLeaveEntries}
        payrollRuns={payrollRuns}
        payrollLines={payrollLines}
        leaveRules={leaveRules}
        setLeaveRules={setLeaveRules}
        businessName={businessName}
      />}
      {subTab === 'runs' && !openRunId && (
        <PayrollRunsList payrollRuns={payrollRuns} setPayrollRuns={setPayrollRuns} payrollLines={payrollLines} setPayrollLines={setPayrollLines}
          employees={employees} onOpenRun={setOpenRunId} onPrintRun={setPrintRunId} onBulkRun={setBulkRunId} onBulkChecks={setBulkCheckRunId} onPost={canPostJournal ? postPayrollToJournal : null} />
      )}
      {subTab === 'runs' && openRunId && (
        <PayrollRunDetail clientId={clientId} runId={openRunId} payrollRuns={payrollRuns} setPayrollRuns={setPayrollRuns} payrollLines={payrollLines} setPayrollLines={setPayrollLines}
          employees={employees} onBack={() => setOpenRunId(null)} onPrint={() => setPrintRunId(openRunId)} onBulk={() => setBulkRunId(openRunId)} onBulkChecks={() => setBulkCheckRunId(openRunId)} onPost={canPostJournal ? postPayrollToJournal : null}
          businessName={businessName} logoDataUri={logoDataUri} sendingEmail={sendingEmail} replyToEmail={replyToEmail} />
      )}
      {printRunId && (
        <PayrollRegisterModal runId={printRunId} payrollRuns={payrollRuns} payrollLines={payrollLines} employees={employees}
          businessName={businessName} sendingEmail={sendingEmail} replyToEmail={replyToEmail} onClose={() => setPrintRunId(null)} />
      )}
      {bulkRunId && (
        <BulkPayrollStubsModal run={payrollRuns.find(r => r.id === bulkRunId)}
          lines={payrollLines.filter(l => l.payrollRunId === bulkRunId)} employees={employees}
          businessName={businessName} logoDataUri={logoDataUri} onClose={() => setBulkRunId(null)} />
      )}
      {bulkCheckRunId && (() => {
        const run = payrollRuns.find(r => r.id === bulkCheckRunId);
        if (!run) return null;
        const memo = `Payroll ${run.periodStart} to ${run.periodEnd}`;
        const checks = payrollLines.filter(l => l.payrollRunId === run.id).map(l => {
          const emp = employees.find(e => e.id === l.employeeId);
          return { id: l.id, payee: emp?.name || 'Employee', amount: lineNet(l), memo,
            voucherDetail: payrollCheckVoucher(l, run, lineTotalHours(l)) };
        });
        return React.createElement(CheckPrintModal, {
          clientId, businessName, payee: checks[0]?.payee || 'Employee',
          defaultDate: run.payDate, amount: checks[0]?.amount || 0, memo,
          bulkChecks: checks, paymentControl:{scope:'PAYROLL',payrollRuns,payrollLines,employees}, onClose: () => setBulkCheckRunId(null)
        });
      })()}
    </div>
  );
}

function EmployeesTab({ employees, setEmployees }) {
  const [form, setForm] = useState(blankEmployee());
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState(blankEmployee());

  function addEmployee() {
    if (!form.name.trim()) { setError('Enter the employee name.'); return; }
    if (form.rate !== '' && Number(form.rate) < 0) { setError('Pay rate cannot be negative.'); return; }
    setError('');
    setEmployees(prev => [...prev, { id: uid(), name: form.name.trim(), payType: form.payType, rate: Number(form.rate) || 0, active: true, prTaxPct: Number(form.prTaxPct) || 0, email: form.email.trim(), sinotPct: Number(form.sinotPct) || 0 }]);
    setForm(blankEmployee());
  }
  function startEdit(e) { setEditingId(e.id); setEditDraft({ name: e.name, payType: e.payType, rate: e.rate, active: e.active, prTaxPct: e.prTaxPct || 0, email: e.email || '', sinotPct: e.sinotPct || 0 }); }
  function saveEdit(id) {
    setEmployees(prev => prev.map(e => e.id === id ? { ...e, ...editDraft, rate: Number(editDraft.rate), prTaxPct: Number(editDraft.prTaxPct) || 0 } : e));
    setEditingId(null);
  }
  function toggleActive(e) { setEmployees(prev => prev.map(x => x.id === e.id ? { ...x, active: !x.active } : x)); }
  function removeEmployee(id) {
    if (!window.confirm('Delete this employee? This does not remove them from past payroll runs already saved.')) return;
    setEmployees(prev => prev.filter(e => e.id !== id));
  }

  return (
    <div>
      <Card style={{ marginBottom: 20 }}>
        <div style={{ fontWeight: 600, marginBottom: 10 }}>Add employee</div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Resource Type</label>
            <div style={{ padding: '7px 10px', border: '1px solid #D8DCE1', borderRadius: 6, background: '#E6F1FB', color: '#0C447C', fontSize: 13, fontWeight: 600 }}>Employee</div>
          </div>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Name</label>
            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></div>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Pay type</label>
            <select value={form.payType} onChange={e => setForm(f => ({ ...f, payType: e.target.value }))}>
              <option value="hourly">Hourly</option>
              <option value="salary">Salary (per period)</option>
            </select></div>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>{form.payType === 'hourly' ? 'Hourly rate (optional)' : 'Salary per period (optional)'}</label>
            <DecimalInput type="number" step="0.01" min="0" style={{ width: 120 }} value={form.rate} onChange={e => setForm(f => ({ ...f, rate: e.target.value }))} /></div>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>PR Tax %</label>
            <DecimalInput type="number" step="0.01" style={{ width: 80 }} placeholder="0" value={form.prTaxPct} onChange={e => setForm(f => ({ ...f, prTaxPct: e.target.value }))} /></div>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>SINOT %</label>
            <DecimalInput type="number" step="0.01" style={{ width: 80 }} placeholder="0" value={form.sinotPct} onChange={e => setForm(f => ({ ...f, sinotPct: e.target.value }))} /></div>
          <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Email (for Pay Stubs)</label>
            <input style={{ width: 180 }} value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} /></div>
          <button onClick={addEmployee} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>
            <Plus size={15} /> Add
          </button>
        </div>
        {error && <div style={{ color: '#B00020', fontSize: 13, marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}><AlertCircle size={14} />{error}</div>}
      </Card>

      <Card>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
          <thead><tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
            <th style={{ padding: '6px 4px' }}>Name</th><th style={{ padding: '6px 4px' }}>Resource Type</th><th style={{ padding: '6px 4px' }}>Pay type</th>
            <th style={{ padding: '6px 4px' }}>Rate</th><th style={{ padding: '6px 4px' }}>PR Tax %</th><th style={{ padding: '6px 4px' }}>SINOT %</th><th style={{ padding: '6px 4px' }}>Email</th><th style={{ padding: '6px 4px' }}>Status</th><th></th>
          </tr></thead>
          <tbody>
            {employees.map(e => (
              <tr key={e.id} style={{ borderBottom: '1px solid #F0F1F3' }}>
                {editingId === e.id ? (
                  <>
                    <td style={{ padding: '6px 4px' }}><input value={editDraft.name} onChange={ev => setEditDraft(d => ({ ...d, name: ev.target.value }))} /></td>
                    <td style={{ padding: '6px 4px' }}><span style={{ background: '#E6F1FB', color: '#0C447C', borderRadius: 10, padding: '2px 7px', fontSize: 11, fontWeight: 600 }}>Employee</span></td>
                    <td style={{ padding: '6px 4px' }}>
                      <select value={editDraft.payType} onChange={ev => setEditDraft(d => ({ ...d, payType: ev.target.value }))}>
                        <option value="hourly">Hourly</option><option value="salary">Salary (per period)</option>
                      </select></td>
                    <td style={{ padding: '6px 4px' }}><DecimalInput type="number" step="0.01" style={{ width: 100 }} value={editDraft.rate} onChange={ev => setEditDraft(d => ({ ...d, rate: ev.target.value }))} /></td>
                    <td style={{ padding: '6px 4px' }}><DecimalInput type="number" step="0.01" style={{ width: 70 }} value={editDraft.prTaxPct} onChange={ev => setEditDraft(d => ({ ...d, prTaxPct: ev.target.value }))} /></td>
                    <td style={{ padding: '6px 4px' }}><DecimalInput type="number" step="0.01" style={{ width: 70 }} value={editDraft.sinotPct} onChange={ev => setEditDraft(d => ({ ...d, sinotPct: ev.target.value }))} /></td>
                    <td style={{ padding: '6px 4px' }}><input style={{ width: 160 }} value={editDraft.email} onChange={ev => setEditDraft(d => ({ ...d, email: ev.target.value }))} /></td>
                    <td style={{ padding: '6px 4px' }}>{e.active ? 'Active' : 'Inactive'}</td>
                    <td style={{ padding: '6px 4px', display: 'flex', gap: 4 }}>
                      <button onClick={() => saveEdit(e.id)} style={iconBtn}><Check size={14} /></button>
                      <button onClick={() => setEditingId(null)} style={iconBtn}><X size={14} /></button>
                    </td>
                  </>
                ) : (
                  <>
                    <td style={{ padding: '6px 4px' }}>{e.name}</td>
                    <td style={{ padding: '6px 4px' }}><span style={{ background: '#E6F1FB', color: '#0C447C', borderRadius: 10, padding: '2px 7px', fontSize: 11, fontWeight: 600 }}>Employee</span></td>
                    <td style={{ padding: '6px 4px', color: '#6B7280' }}>{e.payType === 'hourly' ? 'Hourly' : 'Salary'}</td>
                    <td style={{ padding: '6px 4px' }}>{money(e.rate)}{e.payType === 'hourly' ? '/hr' : '/period'}</td>
                    <td style={{ padding: '6px 4px' }}>{formatPercentage(e.prTaxPct)}</td>
                    <td style={{ padding: '6px 4px' }}>{formatPercentage(e.sinotPct)}</td>
                    <td style={{ padding: '6px 4px', color: e.email ? '#1F2933' : '#9CA3AF' }}>{e.email || 'No email'}</td>
                    <td style={{ padding: '6px 4px' }}>{e.active ? 'Active' : 'Inactive'}</td>
                    <td style={{ padding: '6px 4px', display: 'flex', gap: 4 }}>
                      <button onClick={() => startEdit(e)} style={iconBtn}>Edit</button>
                      <button onClick={() => toggleActive(e)} style={iconBtn}>{e.active ? 'Deactivate' : 'Activate'}</button>
                      <button onClick={() => removeEmployee(e.id)} style={iconBtn}><Trash2 size={14} /></button>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
</div>
        {employees.length === 0 && <div style={{ fontSize: 14, color: '#6B7280', padding: 8 }}>No employees yet.</div>}
      </Card>
    </div>
  );
}

function PayrollRunsList({ payrollRuns, setPayrollRuns, payrollLines, setPayrollLines, employees, onOpenRun, onPrintRun, onBulkRun, onBulkChecks, onPost }) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ periodStart: todayStr(), periodEnd: todayStr(), payDate: todayStr() });
  const [error, setError] = useState('');
  const [copiedRunId, setCopiedRunId] = useState(null);
  const [payrollPeriodPreset, setPayrollPeriodPreset] = useState('all');
  const [payrollCustomFrom, setPayrollCustomFrom] = useState('');
  const [payrollCustomTo, setPayrollCustomTo] = useState('');
  const [selectedPayPeriodId, setSelectedPayPeriodId] = useState('');
  const [payrollPeriodError, setPayrollPeriodError] = useState('');

  function createRun() {
    if (!form.periodStart || !form.periodEnd || !form.payDate) { setError('Fill in all three dates.'); return; }
    if (form.periodEnd < form.periodStart) { setError('Period end cannot be before Period start.'); return; }
    setError('');
    const runId = uid();

    setPayrollRuns(prev => [...prev, {
      id: runId,
      periodStart: form.periodStart,
      periodEnd: form.periodEnd,
      payDate: form.payDate,
      status: 'DRAFT',
      postedJeId: null,
    }]);

    if (copiedRunId) {
      const sourceLines = payrollLines.filter(l => l.payrollRunId === copiedRunId);
      const copiedLines = sourceLines.map(l => ({
        ...l,
        id: uid(),
        payrollRunId: runId,
      }));
      if (copiedLines.length) setPayrollLines(prev => [...prev, ...copiedLines]);
    }

    setShowForm(false);
    setCopiedRunId(null);
    setForm({ periodStart: todayStr(), periodEnd: todayStr(), payDate: todayStr() });
    onOpenRun(runId);
  }

  function copyPayrollRun(run) {
    setCopiedRunId(run.id);
    setForm({
      periodStart: run.periodStart || todayStr(),
      periodEnd: run.periodEnd || todayStr(),
      payDate: run.payDate || todayStr(),
    });
    setError('');
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function removeRun(id) {
    if (!window.confirm('Delete this payroll run and all its lines? This cannot be undone.')) return;
    setPayrollRuns(prev => prev.filter(r => r.id !== id));
  }
  function finalizeRun(id) {
    setPayrollRuns(prev => prev.map(r => r.id === id ? { ...r, status: 'FINAL' } : r));
  }
  function reopenRun(id) {
    if (!window.confirm('Reopen this payroll run for editing? It will show as DRAFT again.')) return;
    setPayrollRuns(prev => prev.map(r => r.id === id ? { ...r, status: 'DRAFT' } : r));
  }
  function runTotals(runId) {
    const lines = payrollLines.filter(l => l.payrollRunId === runId);
    return { gross: lines.reduce((s, l) => s + (Number(l.gross) || 0), 0), net: lines.reduce((s, l) => s + lineNet(l), 0), count: lines.length };
  }

  const payrollMonthOptions = useMemo(() => {
    const months = Array.from(new Set(
      payrollRuns.map(r => (r.payDate || '').slice(0, 7)).filter(Boolean)
    )).sort().reverse();

    return months.map(m => {
      const [y, mo] = m.split('-');
      const lastDay = new Date(Number(y), Number(mo), 0).getDate();
      return {
        value: m,
        label: new Date(Number(y), Number(mo) - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' }),
        from: `${m}-01`,
        to: `${m}-${String(lastDay).padStart(2, '0')}`,
      };
    });
  }, [payrollRuns]);

  function payrollPayDateRange() {
    if (payrollPeriodPreset === 'all') return { from: '', to: '' };
    if (payrollPeriodPreset === 'custom') return { from: payrollCustomFrom || '', to: payrollCustomTo || '' };
    return getPeriodRange(payrollPeriodPreset, todayStr(), todayStr());
  }

  const { from: payrollFrom, to: payrollTo } = payrollPayDateRange();

  const filteredPayrollRuns = useMemo(() => {
    return payrollRuns
      .filter(r => {
        if (selectedPayPeriodId) return r.id === selectedPayPeriodId;
        if (payrollFrom && (!r.payDate || r.payDate < payrollFrom)) return false;
        if (payrollTo && (!r.payDate || r.payDate > payrollTo)) return false;
        return true;
      })
      .slice()
      .sort((a, b) => (b.payDate || '').localeCompare(a.payDate || ''));
  }, [payrollRuns, selectedPayPeriodId, payrollFrom, payrollTo]);

  function applyPayrollMonth(value) {
    const opt = payrollMonthOptions.find(o => o.value === value);
    if (!opt) return;
    setSelectedPayPeriodId('');
    setPayrollPeriodPreset('custom');
    setPayrollCustomFrom(opt.from);
    setPayrollCustomTo(opt.to);
    setPayrollPeriodError('');
  }

  function validatePayrollCustomPeriod() {
    if (!payrollCustomFrom || !payrollCustomTo) {
      setPayrollPeriodError('Enter From and To dates.');
      return false;
    }
    if (payrollCustomFrom > payrollCustomTo) {
      setPayrollPeriodError('From date cannot be after To date.');
      return false;
    }
    setPayrollPeriodError('');
    return true;
  }

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <button onClick={() => {
          if (showForm) {
            setShowForm(false);
            setCopiedRunId(null);
            setError('');
          } else {
            setCopiedRunId(null);
            setForm({ periodStart: todayStr(), periodEnd: todayStr(), payDate: todayStr() });
            setShowForm(true);
          }
        }} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>
          <Plus size={15} /> New payroll run
        </button>
      </div>

      <Card style={{ marginBottom: 16 }}>
        <div style={{ fontWeight: 600, marginBottom: 9 }}>Payment Period Filter</div>
        <div style={{ display: 'flex', gap: 9, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Pay Date Period</label>
            <select value={payrollPeriodPreset} onChange={e => {
              setPayrollPeriodPreset(e.target.value);
              setSelectedPayPeriodId('');
              setPayrollPeriodError('');
              if (e.target.value !== 'custom') {
                setPayrollCustomFrom('');
                setPayrollCustomTo('');
              }
            }}>
              <option value="all">All periods</option>
              <option value="this_month">This month</option>
              <option value="last_month">Last month</option>
              <option value="this_quarter">This quarter</option>
              <option value="this_year">This year</option>
              <option value="last_year">Last year</option>
              <option value="custom">Custom</option>
            </select>
          </div>

          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Month / Year</label>
            <select defaultValue="" onChange={e => { applyPayrollMonth(e.target.value); e.target.value = ''; }}>
              <option value="">Select month</option>
              {payrollMonthOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>

          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Existing Pay Period</label>
            <select value={selectedPayPeriodId} onChange={e => {
              setSelectedPayPeriodId(e.target.value);
              if (e.target.value) {
                setPayrollPeriodPreset('all');
                setPayrollCustomFrom('');
                setPayrollCustomTo('');
              }
              setPayrollPeriodError('');
            }} style={{ minWidth: 250 }}>
              <option value="">All / use date filter</option>
              {payrollRuns.slice().sort((a, b) => (b.payDate || '').localeCompare(a.payDate || '')).map(r => (
                <option key={r.id} value={r.id}>
                  {r.periodStart} → {r.periodEnd} · Pay {r.payDate}
                </option>
              ))}
            </select>
          </div>

          {payrollPeriodPreset === 'custom' && !selectedPayPeriodId && (
            <>
              <div>
                <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>From Pay Date</label>
                <input type="date" value={payrollCustomFrom} onChange={e => { setPayrollCustomFrom(e.target.value); setPayrollPeriodError(''); }} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>To Pay Date</label>
                <input type="date" value={payrollCustomTo} onChange={e => { setPayrollCustomTo(e.target.value); setPayrollPeriodError(''); }} />
              </div>
              <button type="button" onClick={validatePayrollCustomPeriod} style={iconBtn}>Apply</button>
            </>
          )}

          <button type="button" onClick={() => {
            setPayrollPeriodPreset('all');
            setPayrollCustomFrom('');
            setPayrollCustomTo('');
            setSelectedPayPeriodId('');
            setPayrollPeriodError('');
          }} style={iconBtn}>Clear</button>

          <span style={{ fontSize: 12, color: '#6B7280', paddingBottom: 6 }}>
            {filteredPayrollRuns.length} of {payrollRuns.length} runs
          </span>
        </div>

        {payrollPeriodError && <div style={{ color: '#B00020', fontSize: 12, marginTop: 7 }}>{payrollPeriodError}</div>}
        {selectedPayPeriodId && (
          <div style={{ fontSize: 11.5, color: '#6B7280', marginTop: 7 }}>Showing one selected payroll period.</div>
        )}
        {!selectedPayPeriodId && (payrollFrom || payrollTo) && !payrollPeriodError && (
          <div style={{ fontSize: 11.5, color: '#6B7280', marginTop: 7 }}>
            Filtering by Pay Date: <strong>{payrollFrom || 'Beginning'}</strong> to <strong>{payrollTo || 'Present'}</strong>
          </div>
        )}
      </Card>

      {showForm && (
        <Card style={{ marginBottom: 20 }}>
          {copiedRunId && (
            <div style={{ background: '#F7F8FA', borderRadius: 6, padding: '8px 10px', marginBottom: 10, fontSize: 12.5 }}>
              <strong>Copy payroll run:</strong> employee lines and amounts will be duplicated as a new DRAFT. Edit the dates below before creating, then adjust hours/amounts inside the new run.
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Period start</label>
              <input type="date" value={form.periodStart} onChange={e => setForm(f => ({ ...f, periodStart: e.target.value }))} /></div>
            <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Period end</label>
              <input type="date" value={form.periodEnd} onChange={e => setForm(f => ({ ...f, periodEnd: e.target.value }))} /></div>
            <div><label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Pay date</label>
              <input type="date" value={form.payDate} onChange={e => setForm(f => ({ ...f, payDate: e.target.value }))} /></div>
            <button onClick={createRun} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 16px', cursor: 'pointer' }}>
              {copiedRunId ? 'Create copied run' : 'Create'}
            </button>
          </div>
          {error && <div style={{ color: '#B00020', fontSize: 13, marginTop: 8 }}>{error}</div>}
        </Card>
      )}
      <Card>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
          <thead><tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
            <th style={{ padding: '6px 4px' }}>Period</th><th style={{ padding: '6px 4px' }}>Pay date</th>
            <th style={{ padding: '6px 4px' }}>Employees</th><th style={{ padding: '6px 4px' }}>Gross</th>
            <th style={{ padding: '6px 4px' }}>Net</th><th style={{ padding: '6px 4px' }}>Status</th><th></th>
          </tr></thead>
          <tbody>
            {filteredPayrollRuns.map(r => {
              const t = runTotals(r.id);
              return (
                <tr key={r.id} style={{ borderBottom: '1px solid #F0F1F3' }}>
                  <td style={{ padding: '6px 4px' }}>{r.periodStart} → {r.periodEnd}</td>
                  <td style={{ padding: '6px 4px' }}>{r.payDate}</td>
                  <td style={{ padding: '6px 4px' }}>{t.count}</td>
                  <td style={{ padding: '6px 4px' }}>{money(t.gross)}</td>
                  <td style={{ padding: '6px 4px' }}>{money(t.net)}</td>
                  <td style={{ padding: '6px 4px' }}>
                    <span style={{ color: r.status === 'FINAL' ? '#0F6E56' : '#6B7280', fontWeight: r.status === 'FINAL' ? 600 : 400 }}>{r.status}</span>
                  </td>
                  <td style={{ padding: '6px 4px', display: 'flex', gap: 6 }}>
                    <button onClick={() => onOpenRun(r.id)} style={iconBtn}>Open</button>
                    <button onClick={() => copyPayrollRun(r)} style={iconBtn}>Copy</button>
                    <button onClick={() => onPrintRun(r.id)} style={{ ...iconBtn, display: 'flex', alignItems: 'center', gap: 6 }}><Printer size={14} /> Register</button>
                    <button onClick={() => onBulkRun(r.id)} style={iconBtn}>Bulk Pay Stubs</button>
                    <button onClick={() => onBulkChecks(r.id)} style={iconBtn}>Bulk Print Checks</button>
                    {r.status === 'DRAFT'
                      ? <button onClick={() => finalizeRun(r.id)} style={{ ...iconBtn, background: '#0F6E56', color: '#fff', border: 'none' }}>Mark as Final</button>
                      : <button onClick={() => reopenRun(r.id)} style={iconBtn}>Reopen</button>}
                    {onPost && (r.postedJeId
                      ? <span style={{ fontSize: 12, color: '#0F6E56', alignSelf: 'center' }}>✓ Posted</span>
                      : <button onClick={() => onPost(r)} style={iconBtn}>Post to JE</button>)}
                    <button onClick={() => removeRun(r.id)} style={iconBtn}><Trash2 size={14} /></button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
</div>
        {filteredPayrollRuns.length === 0 && <div style={{ fontSize: 14, color: '#6B7280', padding: 8 }}>
          {payrollRuns.length === 0 ? 'No payroll runs yet.' : 'No payroll runs match the selected payment period.'}
        </div>}
      </Card>
    </div>
  );
}

function PayrollRunDetail({ clientId, runId, payrollRuns, setPayrollRuns, payrollLines, setPayrollLines, employees, onBack, onPrint, onBulk, onBulkChecks, onPost, businessName, logoDataUri, sendingEmail, replyToEmail }) {
  const run = payrollRuns.find(r => r.id === runId);
  const [ssWageBase, setSsWageBase] = useState(SS_WAGE_BASE_DEFAULT);
  const [hoursPopoverId, setHoursPopoverId] = useState(null);
  const [payStubLineId, setPayStubLineId] = useState(null);
  const [checkLineId, setCheckLineId] = useState(null);
  const [editingRunDates, setEditingRunDates] = useState(false);
  const [runDateDraft, setRunDateDraft] = useState({ periodStart: '', periodEnd: '', payDate: '' });
  const [runDateError, setRunDateError] = useState('');
  const linesForRun = payrollLines.filter(l => l.payrollRunId === runId);
  const employeeIdsInRun = new Set(linesForRun.map(l => l.employeeId));
  const availableToAdd = employees.filter(e => e.active && !employeeIdsInRun.has(e.id));

  if (!run) return <div>Run not found.</div>;

  function beginEditRunDates() {
    setRunDateDraft({
      periodStart: run.periodStart || '',
      periodEnd: run.periodEnd || '',
      payDate: run.payDate || '',
    });
    setRunDateError('');
    setEditingRunDates(true);
  }

  function saveRunDates() {
    const { periodStart, periodEnd, payDate } = runDateDraft;
    if (!periodStart || !periodEnd || !payDate) {
      setRunDateError('Fill in Period Start, Period End, and Pay Date.');
      return;
    }
    if (periodEnd < periodStart) {
      setRunDateError('Period End cannot be before Period Start.');
      return;
    }

    setPayrollRuns(prev => prev.map(r => r.id === runId
      ? { ...r, periodStart, periodEnd, payDate }
      : r
    ));
    setRunDateError('');
    setEditingRunDates(false);
  }

  function addEmployeeLine(employeeId) {
    const emp = employees.find(e => e.id === employeeId);
    const line = {
      id: uid(), payrollRunId: runId, employeeId, hours: emp.payType === 'hourly' ? '' : '',
      extraGross: 0, gross: 0, federalIncomeTax: 0, prIncomeTax: 0, socialSecurity: 0, medicare: 0, sinot: 0,
      otherDeductions: 0, otherDeductionsDesc: '', reimbursement: 0,
      regularHours: 0, vacationHours: 0, sickHours: 0, overtimeHours: 0, doubleOvertimeHours: 0, holidayHours: 0,
      tips: 0,
    };
    setPayrollLines(prev => [...prev, line]);
  }
  const HOUR_FIELDS = ['regularHours', 'vacationHours', 'sickHours', 'overtimeHours', 'doubleOvertimeHours', 'holidayHours'];
  function updateLine(id, patch) {
    setPayrollLines(prev => prev.map(l => {
      if (l.id !== id) return l;
      const updated = { ...l, ...patch };
      const emp = employees.find(e => e.id === updated.employeeId);
      const hoursChanged = HOUR_FIELDS.some(f => patch[f] !== undefined);
      const formulaChanged = hoursChanged || patch.extraGross !== undefined || patch.tips !== undefined;
      const grossEntered = patch.gross !== undefined;

      let gross = Number(updated.gross) || 0;
      if (grossEntered) {
        gross = Math.max(0, Number(patch.gross) || 0);
      } else if (formulaChanged) {
        gross = computeGrossFromHours(emp, updated, updated.extraGross) + (Number(updated.tips) || 0);
      }
      updated.gross = gross;

      // Recalculate payroll taxes when Gross itself or a Gross-driving field changes.
      // Editing a deduction afterwards will not overwrite a manually entered Gross.
      if (grossEntered || formulaChanged) {
        const ytdBefore = ytdGrossBeforeRun(updated.employeeId, run, payrollRuns, prev.filter(x => x.id !== id));
        updated.socialSecurity = Number(autoSocialSecurity(gross, ytdBefore, ssWageBase).toFixed(2));
        updated.medicare = Number(autoMedicare(gross).toFixed(2));
        updated.prIncomeTax = Number((gross * (Number(emp?.prTaxPct) || 0) / 100).toFixed(2));
        updated.sinot = Number((gross * (Number(emp?.sinotPct) || 0) / 100).toFixed(2));
      }
      return updated;
    }));
  }
  function removeLine(id) {
    setPayrollLines(prev => prev.filter(l => l.id !== id));
  }
  function recalcFica(id) {
    const l = linesForRun.find(x => x.id === id);
    if (!l) return;
    const emp = employees.find(e => e.id === l.employeeId);
    const ytdBefore = ytdGrossBeforeRun(l.employeeId, run, payrollRuns, payrollLines.filter(x => x.id !== id));
    updateLine(id, {
      socialSecurity: Number(autoSocialSecurity(l.gross, ytdBefore, ssWageBase).toFixed(2)),
      medicare: Number(autoMedicare(l.gross).toFixed(2)),
      prIncomeTax: Number((l.gross * (Number(emp?.prTaxPct) || 0) / 100).toFixed(2)),
      sinot: Number((l.gross * (Number(emp?.sinotPct) || 0) / 100).toFixed(2)),
    });
  }

  const totalGross = linesForRun.reduce((s, l) => s + (Number(l.gross) || 0), 0);
  const totalNet = linesForRun.reduce((s, l) => s + lineNet(l), 0);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <button onClick={onBack} style={{ ...iconBtn, marginBottom: 8 }}>← Back to Payroll Runs</button>
          {!editingRunDates ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ fontWeight: 700, fontSize: 18 }}>
                {run.periodStart} → {run.periodEnd}
                <span style={{ color: '#6B7280', fontWeight: 400, fontSize: 14 }}> (pay date {run.payDate})</span>
              </div>
              <button onClick={beginEditRunDates} style={iconBtn}>Edit dates</button>
            </div>
          ) : (
            <Card style={{ padding: 10, marginBottom: 4 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <div>
                  <label style={{ fontSize: 11, color: '#6B7280', display: 'block', marginBottom: 2 }}>Period Start</label>
                  <input type="date" value={runDateDraft.periodStart} onChange={e => setRunDateDraft(d => ({ ...d, periodStart: e.target.value }))} />
                </div>
                <div>
                  <label style={{ fontSize: 11, color: '#6B7280', display: 'block', marginBottom: 2 }}>Period End</label>
                  <input type="date" value={runDateDraft.periodEnd} onChange={e => setRunDateDraft(d => ({ ...d, periodEnd: e.target.value }))} />
                </div>
                <div>
                  <label style={{ fontSize: 11, color: '#6B7280', display: 'block', marginBottom: 2 }}>Pay Date</label>
                  <input type="date" value={runDateDraft.payDate} onChange={e => setRunDateDraft(d => ({ ...d, payDate: e.target.value }))} />
                </div>
                <button onClick={saveRunDates} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '7px 12px', cursor: 'pointer' }}>Save dates</button>
                <button onClick={() => { setEditingRunDates(false); setRunDateError(''); }} style={iconBtn}>Cancel</button>
              </div>
              {runDateError && <div style={{ color: '#B00020', fontSize: 12, marginTop: 6 }}>{runDateError}</div>}
            </Card>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onPrint} style={{ display: 'flex', alignItems: 'center', gap: 6, ...iconBtn }}><Printer size={14} /> Payroll Register</button>
          <button onClick={onBulk} style={iconBtn}>Bulk Pay Stubs</button>
          <button onClick={onBulkChecks} style={iconBtn}>Bulk Print Checks</button>
          {onPost && (run.postedJeId
            ? <span style={{ fontSize: 13, color: '#0F6E56', alignSelf: 'center' }}>✓ Posted to Journal Entries</span>
            : <button onClick={() => onPost(run)} style={iconBtn}>Post to Journal Entries</button>)}
        </div>
      </div>

      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Social Security wage base (annual cap)</label>
            <input type="number" style={{ width: 120 }} value={ssWageBase} onChange={e => setSsWageBase(Number(e.target.value) || 0)} /></div>
          <div style={{ fontSize: 12, color: '#6B7280', maxWidth: 420 }}>Verifica este monto cada año — se usa para no seguir descontando Social Security a un empleado una vez llega al tope anual. Medicare (1.45%) no tiene tope.</div>
          {availableToAdd.length > 0 && (
            <div style={{ marginLeft: 'auto' }}>
              <select onChange={e => { if (e.target.value) { addEmployeeLine(e.target.value); e.target.value = ''; } }} defaultValue="">
                <option value="">+ Add employee to this run…</option>
                {availableToAdd.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </div>
          )}
        </div>
      </Card>

      <Card>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
          <thead><tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
            <th style={{ padding: '4px' }}>Employee</th>
            <th style={{ padding: '4px' }}>Hours</th>
            <th style={{ padding: '4px' }}>Tips</th>
            <th style={{ padding: '4px' }}>Extra (bonus/OT)</th>
            <th style={{ padding: '4px' }}>Gross</th>
            <th style={{ padding: '4px' }}>Federal Tax</th>
            <th style={{ padding: '4px' }}>PR Tax</th>
            <th style={{ padding: '4px' }}>Soc. Sec.</th>
            <th style={{ padding: '4px' }}>Medicare</th>
            <th style={{ padding: '4px' }}>SINOT</th>
            <th style={{ padding: '4px' }}>Other</th>
            <th style={{ padding: '4px' }}>Reimb.</th>
            <th style={{ padding: '4px' }}>Net Pay</th>
            <th></th>
          </tr></thead>
          <tbody>
            {linesForRun.map(l => {
              const emp = employees.find(e => e.id === l.employeeId);
              return (
                <tr key={l.id} style={{ borderBottom: '1px solid #F0F1F3' }}>
                  <td style={{ padding: '4px', fontWeight: 600 }}>{emp?.name || '(deleted employee)'}</td>
                  <td style={{ padding: '4px', position: 'relative' }}>
                    {emp?.payType === 'hourly' ? (
                      <>
                        <button onClick={() => setHoursPopoverId(hoursPopoverId === l.id ? null : l.id)} style={{ ...iconBtn, fontWeight: 600 }}>
                          {formatDecimal(lineTotalHours(l))} hrs ▾
                        </button>
                        {hoursPopoverId === l.id && (
                          <div style={{ position: 'absolute', zIndex: 60, top: '100%', left: 0, background: '#fff', border: '1px solid #E2E5E9', borderRadius: 6, boxShadow: '0 4px 14px rgba(0,0,0,0.15)', padding: 12, width: 220 }}>
                            {[
                              ['regularHours', 'Regular'],
                              ['vacationHours', 'Vacation'],
                              ['sickHours', 'Sick'],
                              ['overtimeHours', 'Overtime (1.5x)'],
                              ['doubleOvertimeHours', 'Double-OT (2x)'],
                              ['holidayHours', 'Holiday'],
                            ].map(([field, label]) => (
                              <div key={field} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                                <label style={{ fontSize: 12, color: '#6B7280' }}>{label}</label>
                                <DecimalInput type="number" step="0.01" style={{ width: 70 }} value={l[field]} onChange={e => updateLine(l.id, { [field]: e.target.value })} />
                              </div>
                            ))}
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 13, borderTop: '1px solid #E2E5E9', paddingTop: 6, marginTop: 4, marginBottom: 8 }}>
                              <span>Total</span><span>{formatDecimal(lineTotalHours(l))} hrs</span>
                            </div>
                            <button onClick={() => setHoursPopoverId(null)} style={{ ...iconBtn, width: '100%' }}>Done</button>
                          </div>
                        )}
                      </>
                    ) : <span style={{ color: '#6B7280' }}>—</span>}
                  </td>
                  <td style={{ padding: '4px' }}><DecimalInput type="number" step="0.01" style={{ width: 70 }} value={l.tips} onChange={e => updateLine(l.id, { tips: e.target.value })} /></td>
                  <td style={{ padding: '4px' }}><DecimalInput type="number" step="0.01" style={{ width: 80 }} value={l.extraGross} onChange={e => updateLine(l.id, { extraGross: e.target.value })} /></td>
                  <td style={{ padding: '4px' }}>
                    <DecimalInput type="number" step="0.01" min="0" style={{ width: 90, fontWeight: 600 }} value={l.gross}
                      onChange={e => updateLine(l.id, { gross: e.target.value })} />
                  </td>
                  <td style={{ padding: '4px' }}><DecimalInput type="number" step="0.01" style={{ width: 80 }} value={l.federalIncomeTax} onChange={e => updateLine(l.id, { federalIncomeTax: e.target.value })} /></td>
                  <td style={{ padding: '4px' }}><DecimalInput type="number" step="0.01" style={{ width: 80 }} value={l.prIncomeTax} onChange={e => updateLine(l.id, { prIncomeTax: e.target.value })} /></td>
                  <td style={{ padding: '4px' }}>
                    <DecimalInput type="number" step="0.01" style={{ width: 80 }} value={l.socialSecurity} onChange={e => updateLine(l.id, { socialSecurity: e.target.value })} />
                  </td>
                  <td style={{ padding: '4px' }}><DecimalInput type="number" step="0.01" style={{ width: 80 }} value={l.medicare} onChange={e => updateLine(l.id, { medicare: e.target.value })} /></td>
                  <td style={{ padding: '4px' }}><DecimalInput type="number" step="0.01" style={{ width: 70 }} value={l.sinot} onChange={e => updateLine(l.id, { sinot: e.target.value })} /></td>
                  <td style={{ padding: '4px' }}><DecimalInput type="number" step="0.01" style={{ width: 80 }} value={l.otherDeductions} onChange={e => updateLine(l.id, { otherDeductions: e.target.value })} /></td>
                  <td style={{ padding: '4px' }}><DecimalInput type="number" step="0.01" style={{ width: 70 }} value={l.reimbursement} onChange={e => updateLine(l.id, { reimbursement: e.target.value })} /></td>
                  <td style={{ padding: '4px', fontWeight: 700 }}>{money(lineNet(l))}</td>
                  <td style={{ padding: '4px', display: 'flex', gap: 4 }}>
                    <button onClick={() => recalcFica(l.id)} style={iconBtn} title="Recalculate FICA, PR Tax & SINOT">↻ FICA/PR/SINOT</button>
                    <button onClick={() => setPayStubLineId(l.id)} style={iconBtn}>Pay Stub</button>
                    <button onClick={() => setCheckLineId(l.id)} style={iconBtn}>Print Check</button>
                    <button onClick={() => removeLine(l.id)} style={iconBtn}><Trash2 size={14} /></button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          {linesForRun.length > 0 && (
            <tfoot>
              <tr style={{ borderTop: '2px solid #E2E5E9', fontWeight: 700 }}>
                <td colSpan={3} style={{ padding: '4px' }}>Total ({linesForRun.length})</td>
                <td style={{ padding: '4px' }}>{money(totalGross)}</td>
                <td colSpan={7}></td>
                <td style={{ padding: '4px' }}>{money(totalNet)}</td>
                <td></td>
              </tr>
            </tfoot>
          )}
        </table>
</div>
        {linesForRun.length === 0 && <div style={{ fontSize: 14, color: '#6B7280', padding: 8 }}>No employees added to this run yet — use the dropdown above.</div>}
      </Card>
      {payStubLineId && (
        <PayStubModal line={linesForRun.find(l => l.id === payStubLineId)} run={run} employees={employees}
          businessName={businessName} logoDataUri={logoDataUri} sendingEmail={sendingEmail} replyToEmail={replyToEmail} onClose={() => setPayStubLineId(null)} />
      )}
      {checkLineId && (() => {
        const line = linesForRun.find(l => l.id === checkLineId);
        const emp = employees.find(e => e.id === line?.employeeId);
        if (!line) return null;
        return (
          <CheckPrintModal
            clientId={clientId}
            businessName={businessName}
            payee={emp?.name || 'Employee'}
            defaultDate={run.payDate}
            amount={lineNet(line)}
            memo={`Payroll ${run.periodStart} to ${run.periodEnd}`}
            voucherDetail={payrollCheckVoucher(line, run, lineTotalHours(line))}
            paymentControl={{scope:'PAYROLL',payrollRuns,payrollLines,employees,keys:['PAYROLL|'+line.id]}}
            onClose={() => setCheckLineId(null)}
          />
        );
      })()}
    </div>
  );
}

function payrollStubHourRows(line, emp) {
  const rate = Number(emp?.rate) || 0;
  return emp?.payType === 'hourly' ? [
    ['Regular', line.regularHours, rate, 1],
    ['Vacation', line.vacationHours, rate, 1],
    ['Sick', line.sickHours, rate, 1],
    ['Holiday', line.holidayHours, rate, 1],
    ['Overtime (1.5x)', line.overtimeHours, rate * OT_MULTIPLIER, OT_MULTIPLIER],
    ['Double-OT (2x)', line.doubleOvertimeHours, rate * DOUBLE_OT_MULTIPLIER, DOUBLE_OT_MULTIPLIER],
  ].filter(([, hrs]) => Number(hrs) > 0) : [];
}

function PayStubContent({ line, run, emp, businessName, logoDataUri, contentId = 'invoice-content-only' }) {
  const hourRows = payrollStubHourRows(line, emp);
  return (
    <div id={contentId} style={{ background: '#fff', width: '100%' }}>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
            <div>{logoDataUri && <img src={logoDataUri} alt={businessName} style={{ height: 56 }} />}</div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 22, letterSpacing: 1, color: '#1F2933' }}>PAY STUB</div>
              <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>{businessName}</div>
            </div>
          </div>
          <div style={{ borderTop: '1px solid #D8DCE1', marginBottom: 16 }} />

          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16, fontSize: 13 }}>
            <div>
              <div style={{ color: '#6B7280', fontSize: 12 }}>Employee</div>
              <div style={{ fontWeight: 700 }}>{emp?.name || '(deleted)'}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div><span style={{ color: '#6B7280' }}>Pay Period: </span><strong>{run.periodStart} – {run.periodEnd}</strong></div>
              <div><span style={{ color: '#6B7280' }}>Pay Date: </span><strong>{run.payDate}</strong></div>
            </div>
          </div>

          {hourRows.length > 0 && (
            <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse', marginBottom: 16 }}>
              <thead><tr style={{ background: '#3B3F45', color: '#fff', textAlign: 'left' }}>
                <th style={{ padding: '6px 8px' }}>Hour Type</th>
                <th style={{ padding: '6px 8px', textAlign: 'right' }}>Hours</th>
                <th style={{ padding: '6px 8px', textAlign: 'right' }}>Rate</th>
                <th style={{ padding: '6px 8px', textAlign: 'right' }}>Amount</th>
              </tr></thead>
              <tbody>
                {hourRows.map(([label, hrs, effRate]) => (
                  <tr key={label} style={{ borderBottom: '1px solid #EEE' }}>
                    <td style={{ padding: '6px 8px' }}>{label}</td>
                    <td style={{ padding: '6px 8px', textAlign: 'right' }}>{formatDecimal(hrs)}</td>
                    <td style={{ padding: '6px 8px', textAlign: 'right' }}>{money(effRate)}</td>
                    <td style={{ padding: '6px 8px', textAlign: 'right' }}>{money(Number(hrs) * effRate)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ borderTop: '1px solid #D8DCE1', fontWeight: 700 }}>
                  <td style={{ padding: '6px 8px' }}>Total ({formatDecimal(lineTotalHours(line))} hrs)</td>
                  <td colSpan={2}></td>
                  <td style={{ padding: '6px 8px', textAlign: 'right' }}>{money(line.gross - (Number(line.extraGross) || 0))}</td>
                </tr>
              </tfoot>
            </table>
</div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <div style={{ width: '48%' }}>
              <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 4 }}>Earnings</div>
              {Number(line.tips) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                  <span>Tips</span><span>{money(line.tips)}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '3px 0' }}>
                <span>Gross Pay</span><span>{money(line.gross)}</span>
              </div>
            </div>
            <div style={{ width: '48%' }}>
              <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 4 }}>Deductions</div>
              {line.federalIncomeTax > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}><span>Federal Tax</span><span>-{money(line.federalIncomeTax)}</span></div>}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}><span>PR Tax</span><span>-{money(line.prIncomeTax)}</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}><span>Social Security</span><span>-{money(line.socialSecurity)}</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}><span>Medicare</span><span>-{money(line.medicare)}</span></div>
              {line.sinot > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}><span>SINOT</span><span>-{money(line.sinot)}</span></div>}
              {line.otherDeductions > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}><span>{line.otherDeductionsDesc || 'Other'}</span><span>-{money(line.otherDeductions)}</span></div>}
              {line.reimbursement > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}><span>Reimbursement</span><span>+{money(line.reimbursement)}</span></div>}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '2px solid #1F2933', marginTop: 14, paddingTop: 10, fontWeight: 700, fontSize: 15 }}>
            <span>Net Pay</span><span>{money(lineNet(line))}</span>
          </div>
    </div>
  );
}


function BulkPayrollStubsModal({ run, lines, employees, businessName, logoDataUri, onClose }) {
  const [selectedIds, setSelectedIds] = useState(() => lines.map(l => l.id));
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState('');
  const [results, setResults] = useState([]);
  const selectedLines = bulkPayrollSelection(lines, selectedIds);
  const missing = bulkMissingRecipients(selectedLines, employees);
  const missingIds = new Set(missing.map(l => l.id));
  const readyToEmail = selectedLines.filter(l => !missingIds.has(l.id));

  function toggleLine(id, checked) {
    setSelectedIds(prev => checked ? [...prev.filter(x => x !== id), id] : prev.filter(x => x !== id));
    setProgress('');
    setResults([]);
  }

  function printBulk() {
    if (!selectedLines.length) { setProgress('Select at least one employee.'); return; }
    previewNativePdf(() => {
      let doc;
      selectedLines.forEach((line, index) => {
        if (index) doc.addPage();
        doc = drawSinglePagePaymentPdf(jsPDF, payStubPdfModel({
          line, run, employee: employees.find(e => e.id === line.employeeId), businessName, logoDataUri,
          hourRows: payrollStubHourRows(line, employees.find(e => e.id === line.employeeId)), totalHours: lineTotalHours(line),
        }), doc);
      });
      return doc;
    }, `PayStubs_${run.payDate}.pdf`, setProgress);
  }

  async function emailBulk() {
    if (run?.status !== 'FINAL') { setProgress('Finalize the payroll run before emailing pay stubs.'); return; }
    if (!readyToEmail.length) { setProgress('Selected employees have no valid email address. Update Employees first.'); return; }
    if (!window.confirm(`Send ${readyToEmail.length} individual pay stubs for ${run.payDate}? Each email will include only that employee's PDF. ${missing.length ? missing.length + ' employees without email will be skipped.' : ''}`)) return;
    setSending(true);
    setResults([]);
    const outcome = [];
    for (let i = 0; i < readyToEmail.length; i++) {
      const line = readyToEmail[i];
      const employee = employees.find(e => e.id === line.employeeId);
      setProgress(`Sending ${i + 1} of ${readyToEmail.length} — ${employee?.name || 'employee'}`);
      try {
        const pdfBase64 = await generatePersonalPaymentPdfBase64(payStubPdfModel({
          line, run, employee, businessName, logoDataUri,
          hourRows: payrollStubHourRows(line, employee), totalHours: lineTotalHours(line),
        }));
        const result = await sendPayrollStub({ lineId: line.id, pdfBase64 });
        outcome.push({ id: line.id, name: employee?.name || '(unknown)', ok: true, detail: `Accepted: ${result.to}` });
      } catch (error) {
        outcome.push({ id: line.id, name: employee?.name || '(unknown)', ok: false, detail: error.message || 'Email failed.' });
      }
      setResults([...outcome]);
    }
    setProgress(`Completed: ${outcome.filter(x => x.ok).length} accepted, ${outcome.filter(x => !x.ok).length} failed, ${missing.length} without email skipped. Email acceptance does not confirm delivery.`);
    setSending(false);
  }

  if (!run) return null;
  return (
    <div className="no-print-overlay" style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div id="bulk-paystubs-print" style={{ background: '#fff', borderRadius: 8, padding: 22, width: 860, maxWidth: '96vw', maxHeight: '92vh', overflowY: 'auto' }}>
        <div className="print-hide" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700 }}>Bulk Pay Stubs — {run.payDate}</div>
            <div style={{ fontSize: 12, color: '#6B7280' }}>Payroll: {run.periodStart} → {run.periodEnd} · {run.status}</div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button type="button" disabled={sending || !selectedLines.length} onClick={printBulk} style={iconBtn}><Printer size={14} /> Print selected ({selectedLines.length})</button>
            <button type="button" disabled={sending || run.status !== 'FINAL' || !readyToEmail.length} onClick={emailBulk}
              style={{ ...iconBtn, background: '#17365D', color: '#fff' }}>{sending ? 'Sending…' : `Email selected (${readyToEmail.length})`}</button>
            <button type="button" disabled={sending} onClick={onClose} style={iconBtn}><X size={14} /> Close</button>
          </div>
        </div>
        <div className="print-hide" style={{ background: '#F7F8FA', padding: 10, borderRadius: 6, marginBottom: 12 }}>
          <div style={{ fontSize: 12, marginBottom: 8, color: '#475569' }}>
            Select employees. Each pay stub is printed on a separate page and emailed individually.
            {run.status !== 'FINAL' && <strong style={{ color: '#A16207' }}> This run is DRAFT; email is disabled until Final.</strong>}
          </div>
          <div style={{ display: 'flex', gap: 14, marginBottom: 8 }}>
            <label style={{ fontSize: 13 }}><input type="checkbox" disabled={sending} checked={lines.length > 0 && selectedLines.length === lines.length}
              onChange={e => { setSelectedIds(e.target.checked ? lines.map(l => l.id) : []); setResults([]); setProgress(''); }} /> Select all ({lines.length})</label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 6 }}>
            {lines.map(l => {
              const emp = employees.find(e => e.id === l.employeeId);
              const hasEmail = !bulkMissingRecipients([l], employees).length;
              return (
                <label key={l.id} style={{ fontSize: 12.5, display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                  <input type="checkbox" disabled={sending} checked={selectedIds.includes(l.id)} onChange={e => toggleLine(l.id, e.target.checked)} />
                  <span>{emp?.name || '(employee removed)'}
                    <span style={{ display: 'block', color: hasEmail ? '#64748B' : '#B45309', fontSize: 11 }}>
                      {hasEmail ? emp.email : 'Missing email — print only'}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>
        {(progress || results.length > 0) && <div className="print-hide" role="status" style={{ fontSize: 12, marginBottom: 12 }}>
          {progress && <div style={{ fontWeight: 600 }}>{progress}</div>}
          {results.filter(r => !r.ok).map(r => <div key={r.id} style={{ color: '#B00020' }}>{r.name}: {r.detail}</div>)}
        </div>}
        <div style={{ padding: 0 }}>
          {selectedLines.map((line, index) => (
            <div className="bulk-pay-stub-sheet" key={line.id} style={{ width: '100%', maxWidth: 710, margin: '0 auto 18px', padding: '18px 22px', border: '1px solid #E2E5E9', boxSizing: 'border-box', background: '#fff', breakInside: 'avoid', pageBreakInside: 'avoid', pageBreakAfter: index === selectedLines.length - 1 ? 'auto' : 'always' }}>
              <PayStubContent line={line} run={run} emp={employees.find(e => e.id === line.employeeId)} businessName={businessName}
                logoDataUri={logoDataUri} contentId={`bulk-paystub-${line.id}`} />
            </div>
          ))}
          {!selectedLines.length && <div className="print-hide" style={{ color: '#6B7280', fontSize: 13 }}>Select employees to preview their pay stubs.</div>}
        </div>
      </div>
      <style>{`@media print {
        @page { size: letter portrait; margin: 0.45in; }
        .no-print-overlay { position: static !important; background: #fff !important; display: block !important; }
        .print-hide { display: none !important; }
        body * { visibility: hidden !important; }
        #bulk-paystubs-print, #bulk-paystubs-print * { visibility: visible !important; }
        #bulk-paystubs-print { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; max-width: none !important; max-height: none !important; overflow: visible !important; border-radius: 0 !important; padding: 0 !important; }
        .bulk-pay-stub-sheet { width: 100% !important; max-width: none !important; border: 0 !important; padding: 0 !important; margin: 0 !important; break-inside: avoid !important; page-break-inside: avoid !important; }
        .bulk-pay-stub-sheet:not(:last-child) { break-after: page !important; page-break-after: always !important; }
        .bulk-pay-stub-sheet:last-child { break-after: auto !important; page-break-after: auto !important; }
      }`}</style>
    </div>
  );
}

function PayStubModal({ line, run, employees, businessName, logoDataUri, sendingEmail, replyToEmail, onClose }) {
  const emp = employees.find(e => e.id === line.employeeId);
  const [sending, setSending] = useState(false);
  const [sendMsg, setSendMsg] = useState('');
  const hourRows = payrollStubHourRows(line, emp);

  async function handleSendPayStub() {
    const email = emp?.email || '';
    if (!email) { setSendMsg('No email on file for this employee — add one in the Employees tab first.'); return; }
    setSending(true);
    setSendMsg('');
    try {
      const pdfBase64 = await generatePersonalPaymentPdfBase64(payStubPdfModel({
        line, run, employee: emp, businessName, logoDataUri,
        hourRows: payrollStubHourRows(line, emp), totalHours: lineTotalHours(line),
      }));
      const result = await sendPayrollStub({ lineId: line.id, pdfBase64 });
      setSendMsg(`Accepted for delivery to ${result.to}.`);
    } catch (err) {
      setSendMsg('Could not send: ' + err.message);
    } finally {
      setSending(false);
    }
  }

  function exportCSV() {
    exportReportRows([[businessName],['Employee','Pay Date','Period Start','Period End'],[emp?.name||'',run.payDate,run.periodStart,run.periodEnd],[],['Hour Type','Hours','Rate','Amount'],...hourRows.map(([label,hrs,effRate])=>[label,Number(hrs),Number(effRate),Number(hrs)*effRate]),[],['Gross','','',Number(line.gross)],['Federal Tax','','',-Number(line.federalIncomeTax||0)],['PR Tax','','',-Number(line.prIncomeTax||0)],['Social Security','','',-Number(line.socialSecurity||0)],['Medicare','','',-Number(line.medicare||0)],['SINOT','','',-Number(line.sinot||0)],['Other Deductions','','',-Number(line.otherDeductions||0)],['Reimbursement','','',Number(line.reimbursement||0)],['Net Pay','','',lineNet(line)]],`PayStub_${(emp?.name||'employee').replace(/[^a-z0-9]+/gi,'_')}_${run.payDate}`,'xlsx','Pay Stub');
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }} className="no-print-overlay">
      <div style={{ background: '#fff', width: 560, maxHeight: '90vh', overflow: 'auto', borderRadius: 8, padding: 32 }} id="invoice-print-area">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }} className="print-hide">
          <div style={{ fontWeight: 700, fontSize: 18 }}>Pay Stub — {emp?.name}</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {sendMsg && <span style={{ fontSize: 12, color: (sendMsg.startsWith('Sent') || sendMsg.startsWith('Accepted')) ? '#0F6E56' : '#B00020', maxWidth: 200 }}>{sendMsg}</span>}
            <button onClick={handleSendPayStub} disabled={sending} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '6px 12px', cursor: sending ? 'default' : 'pointer', fontSize: 13 }}>
              {sending ? 'Sending…' : 'Send Pay Stub'}
            </button>
            <button onClick={exportCSV} style={iconBtn}>Export Excel</button>
            <button onClick={() => previewNativePdf(() => drawSinglePagePaymentPdf(jsPDF, payStubPdfModel({ line, run, employee: emp, businessName, logoDataUri, hourRows, totalHours: lineTotalHours(line) })), `PayStub_${run.payDate}.pdf`, setSendMsg)} style={{ ...iconBtn, display: 'flex', gap: 6 }}><Printer size={14} /> Save as PDF</button>
            <button onClick={onClose} style={iconBtn}><X size={14} /></button>
          </div>
        </div>

        <PayStubContent line={line} run={run} emp={emp} businessName={businessName} logoDataUri={logoDataUri} />
      </div>
      <style>{`@media print { .no-print-overlay { position: static !important; background: none !important; } .print-hide { display: none !important; } body * { visibility: hidden; } #invoice-print-area, #invoice-print-area * { visibility: visible; } #invoice-print-area { position: absolute; left: 0; top: 0; width: 100%; } }`}</style>
    </div>
  );
}

function PayrollRegisterModal({ runId, payrollRuns, payrollLines, employees, businessName, sendingEmail, replyToEmail, onClose }) {
  const initialRun = payrollRuns.find(r => r.id === runId);
  const [dateFrom, setDateFrom] = useState(initialRun?.periodStart || '');
  const [dateTo, setDateTo] = useState(initialRun?.periodEnd || '');
  const [sendTo, setSendTo] = useState('');
  const [sending, setSending] = useState(false);
  const [sendMsg, setSendMsg] = useState('');

  const payrollPeriodOptions = useMemo(() => {
    const runOptions = payrollRuns
      .slice()
      .sort((a, b) => b.periodStart.localeCompare(a.periodStart))
      .map(r => ({
        value: `run:${r.id}`,
        label: `${r.periodStart} → ${r.periodEnd} (pay ${r.payDate})`,
        from: r.periodStart,
        to: r.periodEnd,
      }));

    const months = Array.from(new Set(payrollRuns.flatMap(r => [
      r.periodStart?.slice(0, 7),
      r.periodEnd?.slice(0, 7),
    ]).filter(Boolean))).sort().reverse();

    const monthOptions = months.map(m => {
      const [y, mo] = m.split('-');
      const lastDay = new Date(Number(y), Number(mo), 0).getDate();
      return {
        value: `month:${m}`,
        label: new Date(Number(y), Number(mo) - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' }),
        from: `${m}-01`,
        to: `${m}-${String(lastDay).padStart(2, '0')}`,
      };
    });

    return { runOptions, monthOptions };
  }, [payrollRuns]);

  function applyPayrollPeriod(value) {
    if (!value) return;
    const allOptions = [...payrollPeriodOptions.runOptions, ...payrollPeriodOptions.monthOptions];
    const opt = allOptions.find(o => o.value === value);
    if (!opt) return;
    setDateFrom(opt.from);
    setDateTo(opt.to);
    setSendMsg('');
  }

  const selectedRuns = useMemo(() => {
    return payrollRuns
      .filter(r => {
        if (dateFrom && r.periodEnd < dateFrom) return false;
        if (dateTo && r.periodStart > dateTo) return false;
        return true;
      })
      .slice()
      .sort((a, b) => a.periodStart.localeCompare(b.periodStart));
  }, [payrollRuns, dateFrom, dateTo]);

  const selectedRunIds = useMemo(() => new Set(selectedRuns.map(r => r.id)), [selectedRuns]);

  const lines = useMemo(() => {
    return payrollLines
      .filter(l => selectedRunIds.has(l.payrollRunId))
      .map(l => {
        const run = payrollRuns.find(r => r.id === l.payrollRunId);
        return { ...l, employee: employees.find(e => e.id === l.employeeId), run };
      })
      .sort((a, b) => {
        const ad = a.run?.payDate || '';
        const bd = b.run?.payDate || '';
        if (ad !== bd) return ad.localeCompare(bd);
        return (a.employee?.name || '').localeCompare(b.employee?.name || '');
      });
  }, [payrollLines, selectedRunIds, payrollRuns, employees]);

  const totals = lines.reduce((acc, l) => ({
    hours: acc.hours + lineTotalHours(l),
    gross: acc.gross + (Number(l.gross) || 0),
    federal: acc.federal + (Number(l.federalIncomeTax) || 0),
    pr: acc.pr + (Number(l.prIncomeTax) || 0),
    ss: acc.ss + (Number(l.socialSecurity) || 0),
    medicare: acc.medicare + (Number(l.medicare) || 0),
    sinot: acc.sinot + (Number(l.sinot) || 0),
    other: acc.other + (Number(l.otherDeductions) || 0),
    reimbursement: acc.reimbursement + (Number(l.reimbursement) || 0),
    net: acc.net + lineNet(l),
  }), { hours: 0, gross: 0, federal: 0, pr: 0, ss: 0, medicare: 0, sinot: 0, other: 0, reimbursement: 0, net: 0 });

  const periodLabel = dateFrom || dateTo
    ? `${dateFrom || 'Beginning'} to ${dateTo || 'Present'}`
    : 'All payroll periods';

  function clearPeriod() {
    setDateFrom('');
    setDateTo('');
    setSendMsg('');
  }

  async function handleSend() {
    if (!sendTo.trim()) { setSendMsg('Enter a recipient email.'); return; }
    if (lines.length === 0) { setSendMsg('No payroll lines match the selected period.'); return; }
    setSending(true);
    setSendMsg('');
    try {
      const filePeriod = `${dateFrom || 'all'}_${dateTo || 'all'}`;
      const pdfBase64 = await generatePdfBase64FromElement('invoice-content-only', `Payroll_Register_${filePeriod}.pdf`, { businessName, periodLabel });
      const text = `Hi,\n\nAttached is the Payroll Register for ${periodLabel}.\n\nPayroll runs included: ${selectedRuns.length}\nEmployees/lines: ${lines.length}\nTotal Net Pay: ${money(totals.net)}\n\nThank you,\n\n${businessName}`;
      const from = sendingEmail ? `${businessName} <${sendingEmail}>` : undefined;
      const replyTo = replyToEmail || undefined;
      await sendInvoiceViaResend({
        to: sendTo.trim(),
        subject: `Payroll Register — ${periodLabel}`,
        text,
        pdfBase64,
        filename: `Payroll_Register_${filePeriod}.pdf`,
        from,
        replyTo
      });
      setSendMsg(`Sent to ${sendTo.trim()}.`);
    } catch (err) {
      setSendMsg('Could not send: ' + err.message);
    } finally {
      setSending(false);
    }
  }

  function exportCSV() {
    if (lines.length === 0) { setSendMsg('No payroll lines match the selected period.'); return; }
    let csv = 'Period Start,Period End,Pay Date,Employee,Hours,Pay Rate,Gross,Federal Tax,PR Tax,Social Security,Medicare,FICA,SINOT,Other Deductions,Reimbursement,Net Pay\n';
    const esc = v => `"${String(v).replace(/"/g, '""')}"`;
    lines.forEach(l => {
      const fica = (Number(l.socialSecurity) || 0) + (Number(l.medicare) || 0);
      csv += [
        l.run?.periodStart || '',
        l.run?.periodEnd || '',
        l.run?.payDate || '',
        esc(l.employee?.name || ''),
        lineTotalHours(l).toFixed(2),
        (Number(l.employee?.rate) || 0).toFixed(2),
        (Number(l.gross) || 0).toFixed(2),
        (Number(l.federalIncomeTax) || 0).toFixed(2),
        (Number(l.prIncomeTax) || 0).toFixed(2),
        (Number(l.socialSecurity) || 0).toFixed(2),
        (Number(l.medicare) || 0).toFixed(2),
        fica.toFixed(2),
        (Number(l.sinot) || 0).toFixed(2),
        (Number(l.otherDeductions) || 0).toFixed(2),
        (Number(l.reimbursement) || 0).toFixed(2),
        lineNet(l).toFixed(2)
      ].join(',') + '\n';
    });
    const totalFica = totals.ss + totals.medicare;
    csv += `PERIOD TOTAL,,,,${totals.hours.toFixed(2)},,${totals.gross.toFixed(2)},${totals.federal.toFixed(2)},${totals.pr.toFixed(2)},${totals.ss.toFixed(2)},${totals.medicare.toFixed(2)},${totalFica.toFixed(2)},${totals.sinot.toFixed(2)},${totals.other.toFixed(2)},${totals.reimbursement.toFixed(2)},${totals.net.toFixed(2)}\n`;
    exportLegacyReportCsv(csv,`Payroll_Register_${dateFrom || 'all'}_${dateTo || 'all'}`,'xlsx',businessName+' — Payroll Register');
  }

  if (!initialRun) return null;

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }} className="no-print-overlay">
      <div style={{ background: '#fff', width: 1080, maxHeight: '88vh', overflow: 'auto', borderRadius: 8, padding: 28 }} id="invoice-print-area">
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 8 }} className="print-hide">
          <div style={{ fontWeight: 700, fontSize: 18 }}>Payroll Register</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button onClick={exportCSV} style={iconBtn}>Export Excel</button>
            <button onClick={() => lines.length ? previewNativePdf(() => registerPdfFromElement('invoice-content-only', 'Payroll_Register.pdf', { businessName, periodLabel }), 'Payroll_Register.pdf', setSendMsg) : setSendMsg('No payroll lines match the selected period.')} style={{ ...iconBtn, display: 'flex', gap: 6 }}><Printer size={14} /> Print / PDF</button>
            <button onClick={onClose} style={iconBtn}><X size={14} /></button>
          </div>
        </div>

        <div className="print-hide" style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap', padding: 10, background: '#F7F8FA', borderRadius: 6, marginBottom: 12 }}>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block', marginBottom: 3 }}>Available period</label>
            <select defaultValue="" onChange={e => applyPayrollPeriod(e.target.value)}>
              <option value="">Custom range...</option>
              {payrollPeriodOptions.runOptions.length > 0 && (
                <optgroup label="Payroll runs">
                  {payrollPeriodOptions.runOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </optgroup>
              )}
              {payrollPeriodOptions.monthOptions.length > 0 && (
                <optgroup label="Months">
                  {payrollPeriodOptions.monthOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </optgroup>
              )}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block', marginBottom: 3 }}>Period from</label>
            <input type="date" value={dateFrom} onChange={e => { setDateFrom(e.target.value); setSendMsg(''); }} />
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#6B7280', display: 'block', marginBottom: 3 }}>Period to</label>
            <input type="date" value={dateTo} onChange={e => { setDateTo(e.target.value); setSendMsg(''); }} />
          </div>
          <button onClick={clearPeriod} style={iconBtn}>All payroll periods</button>
          <span style={{ fontSize: 12, color: '#6B7280', paddingBottom: 6 }}>
            {selectedRuns.length} run{selectedRuns.length === 1 ? '' : 's'} / {lines.length} line{lines.length === 1 ? '' : 's'}
          </span>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 20 }} className="print-hide">
          <input placeholder="Send to email…" style={{ width: 220 }} value={sendTo} onChange={e => setSendTo(e.target.value)} />
          <button onClick={handleSend} disabled={sending || lines.length === 0} style={{ background: lines.length ? '#17365D' : '#A9B4C2', color: '#fff', border: 'none', borderRadius: 6, padding: '6px 12px', cursor: sending || !lines.length ? 'default' : 'pointer', fontSize: 13 }}>
            {sending ? 'Sending…' : 'Send Register'}
          </button>
          {sendMsg && <span style={{ fontSize: 12, color: (sendMsg.startsWith('Sent') || sendMsg.startsWith('Accepted')) ? '#0F6E56' : '#B00020' }}>{sendMsg}</span>}
        </div>

        <div id="invoice-content-only" className="tbs-register-document">
        <div style={{ border: '1px solid #D9E2EE', borderLeft: '4px solid #17365D', background: '#F6F8FB', padding: '12px 16px', marginBottom: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#17365D', letterSpacing: '.06em', marginBottom: 8 }}>PERIOD TOTALS — {periodLabel}</div>
          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', fontSize: 12 }}>
            <span><strong>Hours:</strong> {totals.hours.toFixed(2)}</span>
            <span><strong>Gross Pay:</strong> {money(totals.gross)}</span>
            <span><strong>Federal Tax:</strong> {money(totals.federal)}</span>
            <span><strong>PR Tax:</strong> {money(totals.pr)}</span>
            <span><strong>FICA:</strong> {money(totals.ss + totals.medicare)}</span>
            <span><strong>Net Pay:</strong> {money(totals.net)}</span>
          </div>
        </div>
        <ReportHeader businessName={businessName} reportName="Payroll Register" periodStart={dateFrom || selectedRuns[0]?.periodStart} periodEnd={dateTo || selectedRuns[selectedRuns.length - 1]?.periodEnd} logoUrl={null} />
        <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 12 }}>
          Payroll runs included: <strong>{selectedRuns.length}</strong>
        </div>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 11, borderCollapse: 'collapse', marginBottom: 16 }}>
          <thead><tr style={{ borderBottom: '1px solid #999', textAlign: 'left' }}>
            <th style={{ padding: '4px 4px' }}>Employee</th>
            <th style={{ padding: '4px' }}>Pay Date</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Hours</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Pay Rate</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Gross</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Federal Tax</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>PR Tax</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Soc. Sec.</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Medicare</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>FICA</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>SINOT</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Other</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Reimb.</th>
            <th style={{ padding: '4px', textAlign: 'right' }}>Net Pay</th>
          </tr></thead>
          <tbody>
            {lines.map(l => (
              <tr key={l.id} style={{ borderBottom: '1px solid #eee' }}>
                <td style={{ padding: '4px 4px' }}>{l.employee?.name || '(deleted)'}</td>
                <td style={{ padding: '4px' }}>{l.run?.payDate || ''}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{lineTotalHours(l).toFixed(2)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(l.employee?.rate || 0)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(l.gross)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(l.federalIncomeTax)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(l.prIncomeTax)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(l.socialSecurity)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(l.medicare)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money((Number(l.socialSecurity) || 0) + (Number(l.medicare) || 0))}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(l.sinot)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(l.otherDeductions)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(l.reimbursement)}</td>
                <td style={{ padding: '4px', textAlign: 'right', fontWeight: 700 }}>{money(lineNet(l))}</td>
              </tr>
            ))}
          </tbody>
          {lines.length > 0 && (
            <tfoot>
              <tr style={{ borderTop: '2px solid #333', fontWeight: 700 }}>
                <td style={{ padding: '4px 4px' }}>PERIOD TOTAL ({lines.length})</td>
                <td></td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{totals.hours.toFixed(2)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>—</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.gross)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.federal)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.pr)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.ss)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.medicare)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.ss + totals.medicare)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.sinot)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.other)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.reimbursement)}</td>
                <td style={{ padding: '4px', textAlign: 'right' }}>{money(totals.net)}</td>
              </tr>
            </tfoot>
          )}
        </table>
</div>
        {lines.length > 0 && <div style={{ fontSize: 11, color: '#64748B', marginBottom: 10 }}>Totals reflect all payroll lines in the selected period. Pay Rate is not totaled because individual employee rates are not additive; FICA is the sum of Social Security and Medicare.</div>}
        {lines.length === 0 && <div style={{ padding: 14, color: '#6B7280', fontSize: 13 }}>No payroll lines match the selected period.</div>}
        </div>
      </div>
      <style>{`.tbs-register-document table { border-collapse: collapse; width: 100%; } .tbs-register-document table thead tr { background: #3B3F45; color: #fff; border-bottom: 0 !important; } .tbs-register-document table thead th { padding: 10px 6px !important; font-weight: 700; } .tbs-register-document table tbody tr:nth-child(even) { background: #F7F9FB; } .tbs-register-document table tbody td { padding: 7px 6px !important; border-bottom: 1px solid #E6EAF0; } .tbs-register-document table tfoot tr { background: #E8EEF5; color: #17365D; } .tbs-register-document table tfoot td { padding: 10px 6px !important; font-weight: 700; } @media print { .no-print-overlay { position: static !important; background: none !important; } .print-hide { display: none !important; } body * { visibility: hidden; } #invoice-print-area, #invoice-print-area * { visibility: visible; } #invoice-print-area { position: absolute; left: 0; top: 0; width: 100%; } }`}</style>
    </div>
  );
}

function ReconciliationView({ reconciliations, setReconciliations, transactions, setTransactions, confirmTransactionImpact, accounts, journalEntries, reviewingId, setReviewingId, verified, setVerified, businessName }) {
  const cardSourceSigns = useMemo(() => inferCreditCardSourceSigns(accounts,transactions,journalEntries,reconciliations),[accounts,transactions,journalEntries,reconciliations]);
  const bankAccounts = accounts.filter(a => a.type === 'Asset' || a.type === 'Liability');
  const [form, setForm] = useState({ gl: '', periodEnd: todayStr(), statementBalance: '' });
  const [error, setError] = useState('');
  const [selected, setSelected] = useState([]);
  const [reconSort, setReconSort] = useState({ column: null, dir: 'asc' });
  function toggleReconSort(column) {
    setReconSort(prev => prev.column === column ? { column, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { column, dir: 'asc' });
  }
  const sortedReconciliations = useMemo(() => {
    const arr = reconciliations.slice().reverse();
    if (!reconSort.column) return arr;
    return arr.slice().sort((a, b) => {
      let cmp = 0;
      if (reconSort.column === 'gl') cmp = a.gl.localeCompare(b.gl);
      else if (reconSort.column === 'periodEnd') cmp = a.periodEnd.localeCompare(b.periodEnd);
      else if (reconSort.column === 'statementBalance') cmp = a.statementBalance - b.statementBalance;
      else if (reconSort.column === 'ledgerBalance') cmp = a.ledgerBalance - b.ledgerBalance;
      else if (reconSort.column === 'difference') cmp = a.difference - b.difference;
      else if (reconSort.column === 'status') cmp = a.status.localeCompare(b.status);
      return reconSort.dir === 'asc' ? cmp : -cmp;
    });
  }, [reconciliations, reconSort]);
  const [reviewFilters, setReviewFilters] = useState({ dateFrom: '', dateTo: '', description: '', amount: '' });
  const [reviewSort, setReviewSort] = useState({ column: null, dir: 'asc' });
  const [reviewSign, setReviewSign] = useState(''); // '' | 'positive' | 'negative'
  const [reviewDates, setReviewDates] = useState([]); // fechas específicas seleccionadas (vacío = todas)
  const [dateDropdownOpen, setDateDropdownOpen] = useState(false);
  function toggleReviewSort(column) {
    setReviewSort(prev => prev.column === column ? { column, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { column, dir: 'asc' });
  }

  function toggleSelect(id) {
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }
  function toggleSelectAll() {
    const ids = reconciliations.map(r => r.id);
    const allSelected = ids.length > 0 && ids.every(id => selected.includes(id));
    setSelected(allSelected ? [] : ids);
  }
  function deleteSelected() {
    setReconciliations(prev => prev.filter(r => !selected.includes(r.id)));
    setSelected([]);
  }
  function deleteOne(id) {
    setReconciliations(prev => prev.filter(r => r.id !== id));
    setSelected(prev => prev.filter(x => x !== id));
  }

  // la cuenta de origen (sourceGL) es la que refleja de verdad qué banco/tarjeta movió el dinero;
  // además, cualquier journal entry manual que toque esta misma cuenta también debe contar
  function jeAmountFor(gl, line) {
    const acct = accounts.find(a => a.code === gl);
    const debit = Number(line.debit) || 0, credit = Number(line.credit) || 0;
    const isDebitSide = acct && (acct.type === 'Asset' || acct.type === 'Expense');
    return isDebitSide ? (debit - credit) : (credit - debit);
  }
  function jePostingsFor(gl, periodEnd) {
    const list = [];
    journalEntries.forEach(je => {
      if (je.date > periodEnd) return;
      je.lines.forEach(l => {
        if (l.gl !== gl) return;
        list.push({ id: `je-${je.id}-${l.gl}`, date: je.date, description: `Journal Entry — ${je.memo || l.desc || 'no memo'}`, amount: jeAmountFor(gl, l), isJE: true });
      });
    });
    return list;
  }
  function sourceAccountAmount(gl, rawAmount) {
    const acct = accounts.find(a => a.code === gl);
    const amount = Number(rawAmount) || 0;

    // Bank / cash accounts (Assets): keep the imported sign.
    // Credit cards may use opposite statement-feed signs. Preserve each
    // account's convention using previously approved reconciliations.
    if (acct?.type === 'Liability') return amount * (cardSourceSigns.get(gl) ?? -1);
    return amount;
  }

  function ledgerBalanceFor(gl, periodEnd) {
    const txTotal = transactions
      .filter(t => t.sourceGL === gl && t.date <= periodEnd)
      .reduce((s, t) => s + sourceAccountAmount(gl, t.amount), 0);
    const jeTotal = jePostingsFor(gl, periodEnd).reduce((s, p) => s + p.amount, 0);
    return txTotal + jeTotal;
  }

  const isNSMClient = (businessName || '').trim().toUpperCase() === 'NSM OBGYN MEDICAL';
  const usePreviousStatementOpening = gl => isNSMClient || cardSourceSigns.get(gl) === 1;

  function previousPassedReconciliation(gl, periodEnd, excludeId = null) {
    return reconciliations
      .filter(r => r.gl === gl && r.status === 'PASS' && r.periodEnd < periodEnd && r.id !== excludeId)
      .slice()
      .sort((a, b) => b.periodEnd.localeCompare(a.periodEnd))[0] || null;
  }

  function currentPeriodPostings(gl, periodEnd, previousPeriodEnd = '') {
    const tx = transactions
      .filter(t => t.sourceGL === gl && t.date <= periodEnd && (!previousPeriodEnd || t.date > previousPeriodEnd))
      .map(t => ({ ...t, amount: sourceAccountAmount(gl, t.amount), rawAmount: t.amount }));

    const je = jePostingsFor(gl, periodEnd)
      .filter(p => !previousPeriodEnd || p.date > previousPeriodEnd);

    return [...tx, ...je].sort((a, b) => a.date.localeCompare(b.date));
  }

  // Historical verified IDs may represent either a whole-to-date bank feed
  // or only one statement period. Aggregate all previous approvals and carry
  // unchecked items forward until a later statement explicitly verifies them.
  function reconciliationReviewState(r, overrideVerifiedIds = r.verifiedIds || []) {
    const previous=previousPassedReconciliation(r.gl,r.periodEnd,r.id);
    const approvedBefore=new Set(reconciliations.filter(x=>
      x.gl===r.gl && x.status==='PASS' && x.periodEnd<r.periodEnd && x.id!==r.id
    ).flatMap(x=>x.verifiedIds||[]));
    const allPostings=[
      ...transactions.filter(t=>t.sourceGL===r.gl && t.date<=r.periodEnd).map(t=>({
        ...t,amount:sourceAccountAmount(r.gl,t.amount),rawAmount:t.amount,
      })),
      ...jePostingsFor(r.gl,r.periodEnd),
    ].sort((a,b)=>a.date.localeCompare(b.date));
    const periodPostings=allPostings.filter(p=>!approvedBefore.has(p.id));
    const ids=new Set(periodPostings.map(p=>p.id));
    const checked=(overrideVerifiedIds||[]).filter(id=>ids.has(id));
    const snapshot=clearedReconciliationSnapshot({
      openingBalance:previous?.statementBalance||0,
      postings:periodPostings,
      verifiedIds:checked,
      statementBalance:r.statementBalance,
    });
    return {...snapshot,previous,periodPostings,checked};
  }

  function nsmLedgerFor(gl, periodEnd, excludeId = null) {
    const previous = previousPassedReconciliation(gl, periodEnd, excludeId);
    const openingBalance = previous ? Number(previous.statementBalance) || 0 : 0;
    const periodPostings = currentPeriodPostings(gl, periodEnd, previous?.periodEnd || '');
    const activity = periodPostings.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    return {
      previous,
      openingBalance,
      periodPostings,
      ledgerBalance: openingBalance + activity,
    };
  }

  function reconciliationCurrentVariance(r) {
    // Preserve the approved historical snapshot, but never misrepresent it as current.
    return reconciliationReviewState(r).difference;
  }

  function runReconciliation() {
    if (!form.gl || form.statementBalance === '' || !Number.isFinite(Number(form.statementBalance))) { setError('Select the account and enter a valid statement balance (including $0.00).'); return; }
    setError('');
    const statementBalance = Number(form.statementBalance);
    const nsmCalc = usePreviousStatementOpening(form.gl) ? nsmLedgerFor(form.gl, form.periodEnd) : null;
    const ledgerBalance = nsmCalc ? nsmCalc.ledgerBalance : ledgerBalanceFor(form.gl, form.periodEnd);
    const difference = Number((statementBalance - ledgerBalance).toFixed(2));
    const status = Math.abs(difference) < 0.01 ? 'PASS' : 'REVIEW';
    const newId = uid();

    let verifiedIds = [];
    if (status === 'PASS') {
      if (nsmCalc) {
        verifiedIds = nsmCalc.periodPostings.map(p => p.id);
      } else {
        const matchingTxIds = transactions.filter(t => t.sourceGL === form.gl && t.date <= form.periodEnd).map(t => t.id);
        const matchingJeIds = jePostingsFor(form.gl, form.periodEnd).map(p => p.id);
        verifiedIds = [...matchingTxIds, ...matchingJeIds];
      }
    }

    setReconciliations(prev => [...prev, {
      id: newId, gl: form.gl, periodEnd: form.periodEnd, statementBalance, ledgerBalance, difference, status, verifiedIds,
    }]);
    setForm({ gl: '', periodEnd: todayStr(), statementBalance: '' });
    if (status !== 'PASS') openReview(newId);
  }

  function refreshReconciliation(r, checkedIds) {
    const calc=reconciliationReviewState(r,checkedIds);
    const status=calc.balanced?'PASS':'REVIEW';
    setReconciliations(prev=>prev.map(x=>x.id===r.id?{
      ...x,ledgerBalance:calc.clearedBalance,difference:calc.difference,status,verifiedIds:calc.checked,
    }:x));
  }

  function openReview(id) {
    setReviewingId(id);
    const r = reconciliations.find(x => x.id === id);
    setVerified(r?.status === 'PASS' ? [...(r.verifiedIds || [])] : (r ? reconciliationReviewState(r).checked : []));
    setVerifiedHistory([]);
    setReviewSort({ column: null, dir: 'asc' });
    setReviewFilters({ dateFrom: '', dateTo: '', description: '', amount: '' });
    setReviewSign('');
    setReviewDates([]);
  }
  const [verifiedHistory, setVerifiedHistory] = useState([]);
  function toggleVerified(id) {
    setVerifiedHistory(h => [...h, verified]);
    setVerified(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }
  function toggleVerifiedAll(periodTx) {
    setVerifiedHistory(h => [...h, verified]);
    const ids = periodTx.map(t => t.id);
    const allChecked = ids.length > 0 && ids.every(id => verified.includes(id));
    setVerified(allChecked ? verified.filter(id => !ids.includes(id)) : Array.from(new Set([...verified, ...ids])));
  }
  function undoLastMark() {
    setVerifiedHistory(h => {
      if (h.length === 0) return h;
      setVerified(h[h.length - 1]);
      return h.slice(0, -1);
    });
  }
  function editTxDate(id, date) {
    const old = transactions.find(t => t.id === id);
    if (!confirmTransactionImpact(old, old && { ...old, date })) return;
    setTransactions(prev => prev.map(t => t.id === id ? { ...t, date } : t));
  }
  function editTxAmount(id, amount) {
    if (amount === '' || !Number.isFinite(Number(amount))) return;
    const old = transactions.find(t => t.id === id);
    if (!confirmTransactionImpact(old, old && { ...old, amount: Number(amount) })) return;
    setTransactions(prev => prev.map(t => t.id === id ? { ...t, amount: Number(amount) } : t));
  }
  function editTxAccount(id, sourceGL) {
    const old = transactions.find(t => t.id === id);
    if (!confirmTransactionImpact(old, old && { ...old, sourceGL })) return;
    setTransactions(prev => prev.map(t => t.id === id ? { ...t, sourceGL } : t));
  }

  return (
    <div>
      <h2 style={{ margin: '0 0 16px' }}>Bank Reconciliation</h2>
      <Card style={{ marginBottom: 20 }}>
        <div style={{ fontSize: 13, color: '#6B7280', marginBottom: 10 }}>
          Enter the real statement balance at period close. The system automatically compares it against the balance calculated from your transactions.
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Account</label>
            <select value={form.gl} onChange={e => setForm(f => ({ ...f, gl: e.target.value }))}>
              <option value="">Select</option>
              {bankAccounts.map(a => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>As of</label>
            <input type="date" value={form.periodEnd} onChange={e => setForm(f => ({ ...f, periodEnd: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: 13, color: '#6B7280', display: 'block' }}>Statement balance</label>
            <DecimalInput type="number" step="0.01" style={{ width: 140 }} value={form.statementBalance} onChange={e => setForm(f => ({ ...f, statementBalance: e.target.value }))} />
          </div>
          <button onClick={runReconciliation} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>Reconcile</button>
        </div>
        {error && <div style={{ color: '#B00020', fontSize: 13, marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}><AlertCircle size={14} />{error}</div>}
      </Card>
      {selected.length > 0 && (
        <Card style={{ marginBottom: 20, borderColor: '#17365D' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{selected.length} selected</span>
            <button onClick={deleteSelected} style={iconBtn}>Delete selected</button>
            <button onClick={() => setSelected([])} style={iconBtn}>Cancel selection</button>
          </div>
        </Card>
      )}
      <Card style={{ marginBottom: 20 }}>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
          <thead><tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
            <th style={{ padding: '6px 4px' }}>
              <input type="checkbox" checked={reconciliations.length > 0 && reconciliations.every(r => selected.includes(r.id))} onChange={toggleSelectAll} />
            </th>
            <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleReconSort('gl')}>Account {reconSort.column === 'gl' ? (reconSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
            <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleReconSort('periodEnd')}>As of {reconSort.column === 'periodEnd' ? (reconSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
            <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleReconSort('statementBalance')}>Statement {reconSort.column === 'statementBalance' ? (reconSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
            <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleReconSort('ledgerBalance')}>Book (verified) {reconSort.column === 'ledgerBalance' ? (reconSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
            <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleReconSort('difference')}>Difference {reconSort.column === 'difference' ? (reconSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
            <th style={{ padding: '6px 4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleReconSort('status')}>Status {reconSort.column === 'status' ? (reconSort.dir === 'asc' ? '▲' : '▼') : ''}</th><th></th>
          </tr></thead>
          <tbody>
            {sortedReconciliations.map(r => {
              const state = reconciliationReviewState(r);
              const presentation = reconciliationBookPresentation(r, state);
              return (
              <tr key={r.id} style={{ borderBottom: '1px solid #F0F1F3', background: selected.includes(r.id) ? '#F0F5FA' : 'transparent' }}>
                <td style={{ padding: '6px 4px' }}>
                  <input type="checkbox" checked={selected.includes(r.id)} onChange={() => toggleSelect(r.id)} />
                </td>
                <td style={{ padding: '6px 4px' }}>{r.gl} — {accounts.find(a => a.code === r.gl)?.name || ''}</td>
                <td style={{ padding: '6px 4px' }}>{r.periodEnd}</td>
                <td style={{ padding: '6px 4px' }}>{money(r.statementBalance)}</td>
                <td style={{ padding: '6px 4px' }} title="Book Balance reflects verified transactions for this statement, not all bank/card feed rows.">
                  {money(state.clearedBalance)}
                  {presentation.outstandingInfo && (
                    <span role="note" aria-label={reconciliationOutstandingExplanation(presentation, state.outstandingAmount)}
                      title={reconciliationOutstandingExplanation(presentation, state.outstandingAmount)}
                      style={{fontSize:13,color:'#64748B',marginLeft:6,cursor:'help'}}>ⓘ</span>
                  )}
                  {presentation.outstandingWarning && (
                    <div style={{fontSize:10,color:'#92400E'}}
                      title={reconciliationOutstandingExplanation(presentation, state.outstandingAmount)}>
                      {state.outstandingCount} outstanding · {money(state.outstandingAmount)}
                    </div>
                  )}
                </td>
                <td style={{ padding: '6px 4px' }} title={presentation.approved ? 'Approved: statement and verified Book Balance match.' : 'Current verified difference; review and save this reconciliation.'}>
                  {money(presentation.currentDifference)}
                </td>
                <td style={{ padding: '6px 4px' }}><span style={{ color: presentation.approved ? '#0F6E56' : '#B00020', fontWeight: 700, fontSize: 12 }}>
                  {presentation.statusLabel}
                </span></td>
                <td style={{ padding: '6px 4px', display: 'flex', gap: 6 }}>
                  <button onClick={() => openReview(r.id)} style={iconBtn}>{r.status === 'PASS' ? 'View transactions' : 'Review transactions'}</button>
                  <button onClick={() => deleteOne(r.id)} style={iconBtn}><Trash2 size={14} /></button>
                </td>
              </tr>
            );
            })}
          </tbody>
        </table>
</div>
        {reconciliations.length === 0 && <div style={{ fontSize: 14, color: '#6B7280', padding: 8 }}>No reconciliations yet.</div>}
      </Card>

      {reviewingId && (() => {
        const r = reconciliations.find(x => x.id === reviewingId);
        if (!r) return null;
        const approvedReadOnly = r.status === 'PASS';
        const reviewState=reconciliationReviewState(r,verified);
        const bookPresentation=reconciliationBookPresentation(r,reviewState);
        const openingBalance=reviewState.openingBalance;
        const periodTx=approvedReadOnly ? currentPeriodPostings(r.gl,r.periodEnd).filter(p=>(r.verifiedIds||[]).includes(p.id)) : reviewState.periodPostings;
        const availableDates = Array.from(new Set(periodTx.map(t => t.date))).sort();
        const filteredPeriodTxUnsorted = periodTx.filter(t => {
          if (reviewFilters.dateFrom && t.date < reviewFilters.dateFrom) return false;
          if (reviewFilters.dateTo && t.date > reviewFilters.dateTo) return false;
          if (reviewFilters.description.trim() && !t.description.toUpperCase().includes(reviewFilters.description.trim().toUpperCase())) return false;
          if (reviewFilters.amount.trim() && Math.abs(Math.abs(t.amount) - Number(reviewFilters.amount)) > 0.005) return false;
          if (reviewSign === 'positive' && t.amount < 0) return false;
          if (reviewSign === 'negative' && t.amount >= 0) return false;
          if (reviewDates.length > 0 && !reviewDates.includes(t.date)) return false;
          return true;
        });
        const filteredPeriodTx = filteredPeriodTxUnsorted.slice().sort((a, b) => {
          if (!reviewSort.column) return 0;
          let cmp = 0;
          if (reviewSort.column === 'date') cmp = a.date.localeCompare(b.date);
          else if (reviewSort.column === 'description') cmp = a.description.localeCompare(b.description);
          else if (reviewSort.column === 'amount') cmp = a.amount - b.amount;
          return reviewSort.dir === 'asc' ? cmp : -cmp;
        });
        const periodIds = new Set(periodTx.map(t => t.id));
        const currentVerified = verified.filter(id => periodIds.has(id));
        const missingApprovedCount = approvedReadOnly ? (r.verifiedIds||[]).filter(id=>!periodIds.has(id)).length : 0;
        const verifiedTx = periodTx.filter(t => currentVerified.includes(t.id));
        const liveLedger = approvedReadOnly ? Number(r.ledgerBalance) : reviewState.clearedBalance;
        const verifiedDebits = verifiedTx.filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0);
        const verifiedCredits = verifiedTx.filter(t => t.amount < 0).reduce((s, t) => s + t.amount, 0);
        const liveDiff = approvedReadOnly ? Number(r.difference) : reviewState.difference;
        const residualGuidance=reconciliationResidualGuidance({
          openingBalance:reviewState.openingBalance,
          clearedBalance:reviewState.clearedBalance,
          statementBalance:r.statementBalance,
          checkedCount:reviewState.checkedCount,
          outstandingCount:reviewState.outstandingCount,
          periodCount:periodTx.length,
          accountType:accounts.find(a=>a.code===r.gl)?.type,
        });
        const reviewFiltersActive = reviewFilters.dateFrom || reviewFilters.dateTo || reviewFilters.description.trim() || reviewFilters.amount.trim() || reviewSign || reviewDates.length > 0;
        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60 }}>
            <Card style={{ width: 900, maxHeight: '85vh', overflow: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div style={{ fontWeight: 600 }}>{accounts.find(a => a.code === r.gl)?.name} — as of {r.periodEnd}{approvedReadOnly && <span style={{marginLeft:10,color:'#0F6E56',fontSize:12}}>Approved · View only</span>}</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {!approvedReadOnly && <>
                    <button onClick={undoLastMark} disabled={verifiedHistory.length === 0} style={iconBtn}>Undo</button>
                    <button onClick={() => { if (window.confirm('Clear all checkmarks for this period and start over?')) { setVerified([]); setVerifiedHistory([]); } }} style={iconBtn}>Reset marks</button>
                  </>}
                  <button onClick={() => setReviewingId(null)} style={iconBtn}><X size={14} /></button>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 20, fontSize: 14, marginBottom: 8, flexWrap: 'wrap' }}>
                <span>Statement: <strong>{money(r.statementBalance)}</strong></span>
                {reviewState.previous && <span>Opening balance: <strong>{money(openingBalance)}</strong></span>}
                <span>Book (verified only): <strong>{money(liveLedger)}</strong></span>
                <span style={{ color: Math.abs(liveDiff) < 0.01 ? '#0F6E56' : '#B00020', fontWeight: 600 }}>Difference: {money(liveDiff)}</span>
                <span style={{ color: '#6B7280' }}>{currentVerified.length} of {periodTx.length} verified{!approvedReadOnly && ` · ${reviewState.outstandingCount} outstanding`}</span>
              </div>
              <div style={{ display: 'flex', gap: 20, fontSize: 14, marginBottom: 12 }}>
                {accounts.find(a => a.code === r.gl)?.type === 'Liability' ? (
                  <>
                    <span>Charges / increases: <strong>{money(verifiedDebits)}</strong></span>
                    <span>Payments / decreases: <strong>{money(Math.abs(verifiedCredits))}</strong></span>
                  </>
                ) : (
                  <>
                    <span>Verified debits: <strong>{money(verifiedDebits)}</strong></span>
                    <span>Verified credits: <strong>{money(verifiedCredits)}</strong></span>
                  </>
                )}
              </div>
              {approvedReadOnly ? <div style={{fontSize:13,color:'#52647B',marginBottom:10}}>Approved reconciliation — saved verified transactions are shown for reference only. No changes can be made here.{missingApprovedCount>0 && <div role="alert" style={{color:'#92400E',marginTop:6}}>{missingApprovedCount} saved transaction reference(s) are no longer available in the current ledger.</div>}</div> : <div style={{ fontSize: 13, color: '#6B7280', marginBottom: 10 }}>
                Mark only the transactions appearing on this statement. Unchecked entries are carried forward as outstanding,
                not included in the cleared balance. A $0.00 difference means the selected transactions balance;
                use Save balanced review to save their verification and approval. Do not mark outstanding entries just to clear the list.
              </div>}
              {!approvedReadOnly && residualGuidance&&<div role="alert"
                style={{background:'#FFF8E8',padding:12,marginBottom:12,fontSize:13,
                  borderRadius:6,border:'1px solid #E8C58A',color:'#805500'}}>
                <strong>Todos los movimientos disponibles están marcados, pero la conciliación todavía no cuadra.</strong>
                <div style={{marginTop:6}}>
                  Falta explicar <strong>{money(residualGuidance.amount)}</strong>. Con el saldo anterior de
                  {' '}{money(residualGuidance.openingBalance)}, la actividad neta registrada es
                  {' '}{money(residualGuidance.actualMovement)} y produce
                  {' '}{money(residualGuidance.clearedBalance)}. Para llegar al estado de
                  {' '}{money(residualGuidance.statementBalance)}, la actividad neta debe ser
                  {' '}{money(residualGuidance.expectedMovement)}.
                </div>
                <div style={{marginTop:6}}>{residualGuidance.hint}</div>
                <div style={{marginTop:6}}>
                  Compare el estado de cuenta con Transactions de este mismo período,
                  incluyendo el importe, la fecha y la cuenta de origen. Corrija únicamente
                  movimientos respaldados por el estado y guarde de nuevo la revisión.
                  No agregue un ajuste solo para forzar el balance.
                </div>
              </div>}
              {!approvedReadOnly && reviewState.outstandingCount>0 && <div role="note"
                style={{background:bookPresentation.approved?'#F7F8FA':'#FFF8E8',
                  padding:9,marginBottom:10,fontSize:12,borderRadius:6,
                  color:bookPresentation.approved?'#52647B':'#805500'}}>
                {reconciliationOutstandingExplanation(bookPresentation,reviewState.outstandingAmount)}
                {' '}Full ledger including unverified items: {money(reviewState.fullLedgerBalance)}.
              </div>}
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 10, padding: 8, background: '#F7F8FA', borderRadius: 6 }}>
                <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Search description</label>
                  <input style={{ width: 180 }} value={reviewFilters.description} onChange={e => setReviewFilters(f => ({ ...f, description: e.target.value }))} /></div>
                <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>From</label>
                  <input type="date" value={reviewFilters.dateFrom} onChange={e => setReviewFilters(f => ({ ...f, dateFrom: e.target.value }))} /></div>
                <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>To</label>
                  <input type="date" value={reviewFilters.dateTo} onChange={e => setReviewFilters(f => ({ ...f, dateTo: e.target.value }))} /></div>
                <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Amount</label>
                  <DecimalInput type="number" step="0.01" placeholder="e.g. 397.02" style={{ width: 110 }} value={reviewFilters.amount} onChange={e => setReviewFilters(f => ({ ...f, amount: e.target.value }))} /></div>
                <div><label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Sign</label>
                  <select value={reviewSign} onChange={e => setReviewSign(e.target.value)}>
                    <option value="">All</option>
                    <option value="positive">Positive only</option>
                    <option value="negative">Negative only</option>
                  </select></div>
                <div style={{ position: 'relative' }}>
                  <label style={{ fontSize: 12, color: '#6B7280', display: 'block' }}>Dates</label>
                  <button onClick={() => setDateDropdownOpen(o => !o)} style={{ ...iconBtn, minWidth: 130, textAlign: 'left' }}>
                    {reviewDates.length === 0 ? 'All dates' : `${reviewDates.length} selected`} ▾
                  </button>
                  {dateDropdownOpen && (
                    <div style={{ position: 'absolute', zIndex: 60, top: '100%', left: 0, background: '#fff', border: '1px solid #E2E5E9', borderRadius: 6, maxHeight: 220, overflowY: 'auto', width: 160, boxShadow: '0 4px 14px rgba(0,0,0,0.12)', padding: 6 }}>
                      <div style={{ display: 'flex', gap: 8, fontSize: 12, marginBottom: 6, borderBottom: '1px solid #F0F1F3', paddingBottom: 6 }}>
                        <span onClick={() => setReviewDates(availableDates)} style={{ cursor: 'pointer', color: '#0C447C' }}>Select all</span>
                        <span onClick={() => setReviewDates([])} style={{ cursor: 'pointer', color: '#0C447C' }}>Clear</span>
                      </div>
                      {availableDates.map(d => (
                        <label key={d} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, padding: '2px 0', cursor: 'pointer' }}>
                          <input type="checkbox" checked={reviewDates.includes(d)}
                            onChange={() => setReviewDates(prev => prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d])} />
                          {d}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
                {reviewFiltersActive && (
                  <button onClick={() => { setReviewFilters({ dateFrom: '', dateTo: '', description: '', amount: '' }); setReviewSign(''); setReviewDates([]); }} style={iconBtn}>Clear filters</button>
                )}
                {reviewFiltersActive && <span style={{ fontSize: 12, color: '#6B7280', alignSelf: 'center' }}>{filteredPeriodTx.length} of {periodTx.length} shown</span>}
              </div>
              <div className="tbs-table-scroll" tabIndex={0}>
<table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
                <thead><tr style={{ textAlign: 'left', color: '#6B7280', borderBottom: '1px solid #E2E5E9' }}>
                  <th style={{ padding: '4px' }}>
                    <input type="checkbox" disabled={approvedReadOnly} checked={filteredPeriodTx.length > 0 && filteredPeriodTx.every(t => currentVerified.includes(t.id))} onChange={() => toggleVerifiedAll(filteredPeriodTx)} />
                  </th>
                  <th style={{ padding: '4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleReviewSort('date')}>Date {reviewSort.column === 'date' ? (reviewSort.dir === 'asc' ? '▲' : '▼') : ''}</th>
                  <th style={{ padding: '4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleReviewSort('description')}>Description {reviewSort.column === 'description' ? (reviewSort.dir === 'asc' ? 'A-Z' : 'Z-A') : ''}</th>
                  <th style={{ padding: '4px', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleReviewSort('amount')}>Amount {reviewSort.column === 'amount' ? (reviewSort.dir === 'asc' ? '▲ min-max' : '▼ max-min') : ''}</th>
                  <th style={{ padding: '4px' }}>Account</th>
                </tr></thead>
                <tbody>
                  {filteredPeriodTx.map(t => (
                    <tr key={t.id} style={{ borderBottom: '1px solid #F0F1F3', background: currentVerified.includes(t.id) ? '#EAF3DE' : 'transparent' }}>
                      <td style={{ padding: '4px' }}><input type="checkbox" disabled={approvedReadOnly} checked={currentVerified.includes(t.id)} onChange={() => toggleVerified(t.id)} /></td>
                      {t.isJE ? (
                        <>
                          <td style={{ padding: '4px' }}>{t.date}</td>
                          <td style={{ padding: '4px' }}>{t.description} <span style={{ fontSize: 11, color: '#6B7280' }}>(edit from Journal Entries tab)</span></td>
                          <td style={{ padding: '4px' }}>{money(t.amount)}</td>
                          <td style={{ padding: '4px', color: '#6B7280', fontSize: 13 }}>—</td>
                        </>
                      ) : (
                        <>
                          <td style={{ padding: '4px' }}>{approvedReadOnly ? t.date : <input type="date" style={{ width: 130 }} value={t.date} onChange={e => editTxDate(t.id, e.target.value)} />}</td>
                          <td style={{ padding: '4px' }}>{t.description}</td>
                          <td style={{ padding: '4px' }}>{approvedReadOnly ? money(t.rawAmount !== undefined ? t.rawAmount : t.amount) : <DecimalInput type="number" step="0.01" style={{ width: 100 }} value={t.rawAmount !== undefined ? t.rawAmount : t.amount} onChange={e => editTxAmount(t.id, e.target.value)} />}</td>
                          <td style={{ padding: '4px' }}>
                            {approvedReadOnly ? `${t.sourceGL || '—'} — ${accounts.find(a=>a.code===t.sourceGL)?.name || ''}` : <select value={t.sourceGL || ''} onChange={e => editTxAccount(t.id, e.target.value)}>
                              <option value="">—</option>
                              {bankAccounts.map(a => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
                            </select>}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
</div>
              {periodTx.length === 0 && <div style={{ fontSize: 14, color: '#6B7280', padding: 8 }}>No transactions found for this account and period.</div>}
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
                <button onClick={() => setReviewingId(null)} style={iconBtn}>Close</button>
                {!approvedReadOnly && <button onClick={() => { refreshReconciliation(r, currentVerified); setReviewingId(null); }} style={{ background: '#17365D', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', cursor: 'pointer' }}>{Math.abs(liveDiff)<.01?'Save balanced review':'Save pending review'}</button>}
              </div>
            </Card>
          </div>
        );
      })()}
    </div>
  );
}
