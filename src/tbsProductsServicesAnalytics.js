// Read-only billed-product and reimbursable-line analytics for the currently
// selected workspace. No amounts are inferred from payments or bank deposits.
// A historical line is attributed to a catalog item only on exact name /
// "Name — description" text or on a stored productId on newer invoices.

const norm = v => String(v ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
const cents = v => Math.round((Number(v) || 0) * 100);
const dollars = v => Math.round(v) / 100;
const customerKey = v => norm(v) || '(unknown customer)';
const lineCents = l => cents((Number(l?.qty) || 0) * (Number(l?.rate) || 0));

function matchedProduct(line, products) {
  const productId = String(line?.productId || '');
  if (productId) return products.find(p => String(p.id) === productId) || null;
  const label = norm(line?.desc);
  if (!label) return null;
  // Do not guess when two catalog items have the same name.
  const matches = products.filter(p => {
    const name = norm(p.name);
    if (!name) return false;
    return label === name || label.startsWith(name + ' — ') || label.startsWith(name + ' - ');
  });
  return matches.length === 1 ? matches[0] : null;
}

export function productsServicesBilledAnalytics(products = [], invoices = [], { from = '', to = '' } = {}) {
  const eligible = invoices.filter(inv => inv.date && (!from || inv.date >= from) && (!to || inv.date <= to));
  const rows = products.map(p => ({
    key: String(p.id), id: p.id, name: p.name, description: p.description || '',
    price: Number(p.price) || 0, active: p.active !== false,
    amountCents: 0, quantity: 0, invoices: new Set(), customers: new Set(), detail: [],
  }));
  const uncataloged = {
    key: 'uncataloged', id: null, name: 'Other / uncataloged services',
    description: 'Invoice lines not linked to an existing catalog item',
    price: 0, active: true, amountCents: 0, quantity: 0,
    invoices: new Set(), customers: new Set(), detail: [],
  };
  const byId = new Map(rows.map(r => [r.key, r]));
  const reimbursementsByInvoice = new Map();
  const allServiceClients = new Set();
  let serviceCents = 0;
  let reimbursementCents = 0;
  for (const inv of eligible) {
    const lines = Array.isArray(inv.lines) ? inv.lines : [];
    lines.forEach((line, index) => {
      const amount = lineCents(line);
      const client = String(inv.client || '').trim() || 'Unknown customer';
      const invoiceKey = String(inv.id || `${inv.date}/${inv.number}/${client}`);
      const detail = {
        invoiceId: inv.id || '', invoice: inv.number || '—', customer: client,
        date: inv.date, description: line.desc || '—', qty: Number(line.qty) || 0,
        amount: dollars(amount), lineIndex: index,
      };
      if (line.lineType === 'reimbursable') {
        reimbursementCents += amount;
        const existing = reimbursementsByInvoice.get(invoiceKey) || {
          key: invoiceKey, invoiceId: inv.id || '', invoice: inv.number || '—',
          customer: client, date: inv.date, amountCents: 0, items: [],
        };
        existing.amountCents += amount;
        existing.items.push(detail);
        reimbursementsByInvoice.set(invoiceKey, existing);
        return;
      }
      serviceCents += amount;
      allServiceClients.add(customerKey(client));
      const p = matchedProduct(line, products);
      const row = p ? byId.get(String(p.id)) : uncataloged;
      row.amountCents += amount;
      row.quantity += Number(line.qty) || 0;
      row.invoices.add(invoiceKey);
      row.customers.add(customerKey(client));
      row.detail.push(detail);
    });
  }
  if (uncataloged.detail.length) rows.push(uncataloged);
  const productsResult = rows.map(row => ({
    key: row.key, id: row.id, name: row.name, description: row.description,
    price: row.price, active: row.active, billed: dollars(row.amountCents),
    qty: row.quantity, customerCount: row.customers.size,
    invoiceCount: row.invoices.size,
    detail: row.detail.sort((a, b) => b.date.localeCompare(a.date) || a.invoice.localeCompare(b.invoice)),
  }));
  const reimbursementInvoices = [...reimbursementsByInvoice.values()].map(row => ({
    key: row.key, invoiceId: row.invoiceId, invoice: row.invoice, customer: row.customer,
    date: row.date, billed: dollars(row.amountCents), items: row.items,
  })).sort((a, b) => b.date.localeCompare(a.date) || a.invoice.localeCompare(b.invoice));
  return {
    products: productsResult,
    serviceBilled: dollars(serviceCents),
    serviceCustomerCount: allServiceClients.size,
    reimbursableBilled: dollars(reimbursementCents),
    reimbursementInvoices,
    reimbursableCustomerCount: new Set(reimbursementInvoices.map(r => customerKey(r.customer))).size,
    reimbursementInvoiceCount: reimbursementInvoices.length,
    uncatalogedBilled: dollars(uncataloged.amountCents),
    invoiceCount: eligible.length,
  };
}
