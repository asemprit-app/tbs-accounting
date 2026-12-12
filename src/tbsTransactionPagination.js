// Pure pagination model for the Transactions screen. Preserve the existing
// default of 50, while allowing larger batches or the full filtered view.
export const TRANSACTION_PAGE_SIZE_OPTIONS = Object.freeze([50,100,250,500,1000,'all']);

export function transactionPageModel(totalRows, requestedPage=1, rowsPerPage=50) {
  const total = Math.max(0, Math.floor(Number(totalRows) || 0));
  const pageSize = rowsPerPage === 'all' ? Math.max(1,total)
    : TRANSACTION_PAGE_SIZE_OPTIONS.includes(rowsPerPage) ? rowsPerPage : 50;
  const totalPages = Math.max(1,Math.ceil(total/pageSize));
  const page = Math.max(1,Math.min(totalPages,Math.floor(Number(requestedPage)||1)));
  const start = (page-1)*pageSize;
  const end = Math.min(total,start+pageSize);
  return {
    pageSize,totalPages,page,start,end,
    firstVisible:total===0?0:start+1,
    lastVisible:end,
  };
}
