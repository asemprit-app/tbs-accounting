// A posted credit-card payment moves BOTH the bank asset and the credit-card
// liability down. Both statement feeds may contain the same transfer.
// This is a read-only reporting adapter: NEVER alters bank transactions,
// reconciliation marks or customer history.
const cents = value => Math.round((Number(value) || 0) * 100);
const days = date => {
  const time = Date.parse(String(date || '') + 'T12:00:00Z');
  return Number.isFinite(time) ? Math.floor(time / 86400000) : NaN;
};
const isAsset = type => type === 'Asset';
const isLiability = type => type === 'Liability';
// A bank and credit-card feed can describe the same payment on different
// settlement dates (typically 1–4 days apart). Match only when both narratives
// explicitly identify a card payment, the amount matches exactly, and the
// pairing is unique (verified by matchMirroredCardPayments below). A mistaken
// counterpart GL on one feed must not duplicate bank/card postings in Reports.
const identifiedBankCardPayment = description =>
  /(?:telepago|created transfer:\\s*payment thank you|(?:visa|mastercard|credit[\\s-]*(?:card|crd)|tarjeta|card|capital\\s*one|chase).{0,35}(?:pago|payment|pmt|pymt|epay)|(?:pago|payment|pmt|pymt|epay).{0,35}(?:visa|mastercard|credit[\\s-]*(?:card|crd)|tarjeta|card|capital\\s*one|chase))/i.test(String(description || ''));
const identifiedCardReceipt = description =>
  /(?:telepago|payment received|thank you|gracias|card payment|capital\\s*one.{0,25}(?:pmt|pymt|payment))/i.test(String(description || ''));
export function isIdentifiedMirroredPayment(bank, card) {
  return Math.abs(days(bank.date) - days(card.date)) <= 5 &&
    identifiedBankCardPayment(bank.description) &&
    identifiedCardReceipt(card.description);
}


export function sourceBalanceMovement(transaction, accountsByCode, signsByGL = new Map()) {
  const raw = Number(transaction.amount) || 0;
  // The reconciliation engine already uses this convention. For a credit
  // card, a positive statement payment decreases the liability.
  return isLiability(accountsByCode.get(transaction.sourceGL)?.type) ? raw * (signsByGL.get(transaction.sourceGL) ?? -1) : raw;
}
export function categoryBalanceMovement(transaction, accountsByCode, signsByGL = new Map()) {
  const raw = Number(transaction.amount) || 0;
  const targetType = accountsByCode.get(transaction.gl)?.type;
  const sourceType = accountsByCode.get(transaction.sourceGL)?.type;
  // Natural sign depends on both sides of the journal entry.
  if (sourceType === 'Liability') {
    const movement = sourceBalanceMovement(transaction, accountsByCode, signsByGL);
    return isAsset(targetType) || targetType === 'Expense' ? movement : -movement;
  }
  return isAsset(targetType) || targetType === 'Expense' ? -raw : raw;
}

export function matchMirroredCardPayments(transactions, accounts, signsByGL = new Map()) {
  const byCode = new Map(accounts.map(a => [a.code, a]));
  const bank = transactions.filter(t => isAsset(byCode.get(t.sourceGL)?.type) && cents(t.amount) < 0 && t.sourceGL !== t.gl);
  const card = transactions.filter(t => isLiability(byCode.get(t.sourceGL)?.type) && cents(sourceBalanceMovement(t,byCode,signsByGL)) < 0);
  const cardByAmount = new Map();
  for (const c of card) {
    const key = -cents(sourceBalanceMovement(c,byCode,signsByGL));
    if (!cardByAmount.has(key)) cardByAmount.set(key, []);
    cardByAmount.get(key).push(c);
  }
  const candidates = [];
  for (const b of bank) {
    for (const c of cardByAmount.get(-cents(b.amount)) || []) {
      if (!b.id || !c.id || b.id === c.id) continue;
      if (b.client_id && c.client_id && b.client_id !== c.client_id) continue;
      if (Math.abs(days(b.date) - days(c.date)) > 5) continue;
      // Both statements must explicitly identify the opposite account. Also
      // support older card imports categorized back to their own card account.
      const reciprocal = b.gl === c.sourceGL && (c.gl === b.sourceGL || c.gl === c.sourceGL);
      if (!reciprocal && !isIdentifiedMirroredPayment(b,c)) continue;
      candidates.push({bankId:b.id,cardId:c.id,amount:Math.abs(Number(b.amount)),bankGL:b.sourceGL,cardGL:c.sourceGL});
    }
  }
  const bankCounts = new Map(), cardCounts = new Map();
  for (const p of candidates) {
    bankCounts.set(p.bankId, (bankCounts.get(p.bankId)||0)+1);
    cardCounts.set(p.cardId, (cardCounts.get(p.cardId)||0)+1);
  }
  // Never guess among two payments with identical dates and amounts.
  return candidates.filter(p => bankCounts.get(p.bankId) === 1 && cardCounts.get(p.cardId) === 1);
}

export function potentiallyUnmatchedCardTransfers(transactions, accounts, signsByGL = new Map()) {
  const byCode = new Map(accounts.map(a => [a.code,a]));
  const matched = new Set(matchMirroredCardPayments(transactions, accounts, signsByGL)
    .flatMap(m => [`${m.bankId}|${m.cardId}`]));
  const cardByAmount = new Map();
  for (const c of transactions) {
    if (!isLiability(byCode.get(c.sourceGL)?.type) || cents(sourceBalanceMovement(c,byCode,signsByGL)) >= 0) continue;
    const key = -cents(sourceBalanceMovement(c,byCode,signsByGL));
    if (!cardByAmount.has(key)) cardByAmount.set(key, []);
    cardByAmount.get(key).push(c);
  }
  const audit = [];
  for (const b of transactions) {
    if (!isAsset(byCode.get(b.sourceGL)?.type) || cents(b.amount) >= 0) continue;
    for (const c of cardByAmount.get(-cents(b.amount)) || []) {
      if (b.client_id && c.client_id && b.client_id !== c.client_id) continue;
      if (Math.abs(days(b.date) - days(c.date)) > 5) continue;
      if (!(b.gl === c.sourceGL || c.gl === b.sourceGL)) continue;
      if (matched.has(`${b.id}|${c.id}`)) continue;
      audit.push({bankId:b.id,cardId:c.id,amount:Math.abs(Number(b.amount)),
        reason:'Payment counterparts have different or incomplete account classifications'});
    }
  }
  return audit;
}


/**
 * A transfer imported from BOTH asset-account statements has four apparent
 * postings if each feed is read as a separate two-sided journal entry:
 * each bank's source plus the reciprocal category on the other bank.
 * Keep the two independent source movements; suppress BOTH duplicate
 * category legs only when exact, unambiguous, same-day reciprocal evidence
 * exists. Leave one-sided transfers and ambiguous matches untouched.
 */
export function matchMirroredAssetTransfers(transactions=[],accounts=[]) {
  const byCode=new Map(accounts.map(a=>[a.code,a]));
  const inbound=new Map(),outbound=new Map();
  const key=t=>JSON.stringify([t.client_id||'',t.date,t.sourceGL,t.gl,Math.abs(cents(t.amount))]);
  for(const t of transactions) {
    if(!t.id||!t.date||!t.sourceGL||!t.gl||t.sourceGL===t.gl||
      !isAsset(byCode.get(t.sourceGL)?.type)||
      !isAsset(byCode.get(t.gl)?.type))continue;
    const signed=cents(t.amount);
    if(!signed)continue;
    const group=signed>0?inbound:outbound;
    const bucket=key(t);
    if(!group.has(bucket))group.set(bucket,[]);
    group.get(bucket).push(t);
  }
  const matches=[];
  for(const [outKey,outRows] of outbound) {
    if(outRows.length!==1)continue;
    const outgoing=outRows[0];
    const reverse=JSON.stringify([outgoing.client_id||'',outgoing.date,
      outgoing.gl,outgoing.sourceGL,Math.abs(cents(outgoing.amount))]);
    const inboundRows=inbound.get(reverse)||[];
    if(inboundRows.length!==1)continue;
    const incoming=inboundRows[0];
    if(outgoing.id===incoming.id)continue;
    matches.push({outgoingId:outgoing.id,incomingId:incoming.id,
      amount:Math.abs(Number(outgoing.amount)),
      fromGL:outgoing.sourceGL,toGL:incoming.sourceGL,date:outgoing.date});
  }
  return matches;
}

export function cardAwareTransactionPostings(transactions, accounts, signsByGL = new Map()) {
  const byCode = new Map(accounts.map(a => [a.code,a]));
  const matches = matchMirroredCardPayments(transactions,accounts,signsByGL);
  const bankTransfers = matchMirroredAssetTransfers(transactions,accounts);
  const byId = new Map(transactions.map(t => [t.id,t]));
  const laterCategoryToSkip = new Set();
  const correctingPostings = new Map();
  for(const transfer of bankTransfers) {
    // The bank feeds already carry both sides. A category posting from
    // either feed would double-count the transfer in Reports.
    laterCategoryToSkip.add(transfer.outgoingId);
    laterCategoryToSkip.add(transfer.incomingId);
  }

  for (const match of matches) {
    const bank = byId.get(match.bankId), card = byId.get(match.cardId);
    if (!bank || !card) continue;
    if (bank.date === card.date) {
      // Both feeds on the same day represent only two real ledger legs.
      laterCategoryToSkip.add(bank.id);
      laterCategoryToSkip.add(card.id);
      continue;
    }
    // Keep the first side's category so every historical as-of date works,
    // then offset that temporary counterpart at the second side's date.
    // This prevents a bank payment posted on Sep 30 and card receipt on Oct 1
    // from unbalancing the Sep 30 Balance Sheet.
    const first = bank.date < card.date ? bank : card;
    const second = first.id === bank.id ? card : bank;
    laterCategoryToSkip.add(second.id);
    if (first.gl && first.gl !== first.sourceGL) {
      correctingPostings.set(second.id, {
        id: `${first.id}-${second.id}-transfer-offset`, date: second.date,
        gl: first.gl, amount: -categoryBalanceMovement(first,byCode,signsByGL),
        source: 'Matched Transfer Adjustment',
        description: `Duplicate card-payment feed offset — ${first.description || 'payment'}`,
        transactionId: second.id,
      });
    }
  }

  const postings = [];
  for (const t of transactions) {
    if (t.sourceGL) {
      postings.push({id:`${t.id}-src`,date:t.date,gl:t.sourceGL,
        amount:sourceBalanceMovement(t,byCode,signsByGL),source:'Transaction',
        description:t.description,transactionId:t.id});
    }
    if (t.gl && t.gl !== t.sourceGL && !laterCategoryToSkip.has(t.id)) {
      postings.push({id:`${t.id}-cat`,date:t.date,gl:t.gl,
        amount:categoryBalanceMovement(t,byCode,signsByGL),source:'Transaction',
        description:t.description,transactionId:t.id,category:true});
    }
    const correction = correctingPostings.get(t.id);
    if (correction) postings.push(correction);
  }
  return {postings,matches,bankTransfers};
}
