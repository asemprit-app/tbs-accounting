// A single source of truth for the Transactions search. Date limits always
// constrain the results. Other selected criteria combine with "all" (AND,
// default) or explicit "any" (OR) within those dates.
//
// Journal Entry rows are optional and lack bank source, transaction status and
// reconciliation metadata. Those missing attributes never constitute a match.
function activeChecks(entry, filters = {}, search = '', isJournal = false, reconciledIds = new Set(),
                      pendingReconciliationIds = new Set(), pendingReviewIds = []) {
  const checks = [];
  const values = value => (Array.isArray(value) ? value : [value]).filter(Boolean);
  const categories = values(filters.gl);
  const sources = values(filters.sourceGL);
  const statuses = values(filters.status);
  if (categories.length) {
    checks.push(categories.some(gl => {
      if (isJournal && gl.startsWith('__uncat')) return false;
      if (gl === '__uncat__') return !entry.gl;
      if (gl === '__uncat_income__') return !entry.gl && Number(entry.amount) >= 0;
      if (gl === '__uncat_expense__') return !entry.gl && Number(entry.amount) < 0;
      return entry.gl === gl;
    }));
  }
  if (sources.length) {
    checks.push(!isJournal && sources.some(gl => gl === '__unassigned__' ? !entry.sourceGL : entry.sourceGL === gl));
  }
  if (statuses.length) {
    checks.push(!isJournal && statuses.includes(entry.status));
  }
  if (String(filters.amount ?? '').trim()) {
    const requested = Number(filters.amount);
    checks.push(Number.isFinite(requested) && Number.isFinite(Number(entry.amount)) &&
      Math.abs(Math.abs(Number(entry.amount)) - Math.abs(requested)) <= 0.005);
  }
  if (filters.sign) {
    checks.push(filters.sign === 'positive' ? Number(entry.amount) >= 0
      : filters.sign === 'negative' ? Number(entry.amount) < 0 : false);
  }
  if (filters.reconciled) {
    if (isJournal) {
      checks.push(false);
    } else {
      const isReconciled = reconciledIds.has(entry.id);
      const isPending = pendingReconciliationIds.has(entry.id) || pendingReviewIds.includes(entry.id);
      checks.push(filters.reconciled === 'reconciled' ? isReconciled
        : filters.reconciled === 'pending' ? isPending
        : filters.reconciled === 'none' ? !isReconciled && !isPending : false);
    }
  }
  const needle = String(search || '').trim().toUpperCase();
  if (needle) {
    checks.push(String(entry.description || '').toUpperCase().includes(needle));
  }
  return checks;
}

export function transactionMatchesFilters(entry, filters = {}, search = '',
  { matchMode = 'all', isJournal = false, reconciledIds = new Set(),
    pendingReconciliationIds = new Set(), pendingReviewIds = [] } = {}) {
  if (!entry) return false;
  // Treat the date range as a boundary, never as an optional OR criterion:
  // choosing September plus a category must not return rows from other months.
  if ((filters.dateFrom || filters.dateTo) && !entry.date) return false;
  if (filters.dateFrom && entry.date < filters.dateFrom) return false;
  if (filters.dateTo && entry.date > filters.dateTo) return false;
  if (filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo) return false;
  const checks = activeChecks(entry, filters, search, isJournal,
    reconciledIds, pendingReconciliationIds, pendingReviewIds);
  if (!checks.length) return true;
  return matchMode === 'all' ? checks.every(Boolean) : checks.some(Boolean);
}

export function journalEntryMatchesTransactionFilters(entry, filters = {}, search = '', matchMode = 'all') {
  if (!entry?.isJE) return false;
  return transactionMatchesFilters(entry, filters, search, { matchMode, isJournal: true });
}

export function visibleTransactionRows(transactions = [], journalEntries = [], showJournalEntries = false) {
  // Only actual transactions by default. JE display requires explicit opt-in.
  // Both datasets must already be filtered before merging.
  return showJournalEntries ? [...transactions, ...journalEntries] : [...transactions];
}

// The table checkbox selects only visible bank rows on the current page.
// Journal Entries are informational and cannot be bulk-edited as transactions.
export function transactionPageSelectionIds(pagedRows=[]) {
 return pagedRows.filter(row=>row && !row.isJE).map(row=>row.id);
}
