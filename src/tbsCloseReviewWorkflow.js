import { isCloseReadyForReview } from './tbsCloseRules.js';

export function isCriticalReview(review) {
  return ['HIGH','URGENT'].includes(review?.priority) && !['RESOLVED','APPROVED'].includes(review?.status);
}
export function reviewsForMonth(reviews, month) {
  return (reviews||[]).filter(r=>r.period_start===month+'-01');
}
export function canRequestCloseReview(tasks, reviews, reportRequired=true) {
  return isCloseReadyForReview(tasks,reportRequired) && !reviews.some(isCriticalReview);
}
export function canApproveClose(close, tasks, reviews, actorId, reportRequired=true) {
  return Boolean(close && close.status==='READY_FOR_REVIEW' && close.assigned_to &&
    actorId && close.assigned_to!==actorId && canRequestCloseReview(tasks,reviews,reportRequired));
}
export function reviewCounts(reviews) {
  return {
    open:(reviews||[]).filter(r=>!['RESOLVED','APPROVED'].includes(r.status)).length,
    critical:(reviews||[]).filter(isCriticalReview).length,
    overdue:(reviews||[]).filter(r=>r.due_date && r.due_date < new Date().toISOString().slice(0,10) && !['RESOLVED','APPROVED'].includes(r.status)).length,
  };
}
