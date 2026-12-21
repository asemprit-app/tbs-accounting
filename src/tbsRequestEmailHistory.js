// All dates are displayed consistently in the business's Puerto Rico time zone.
export function formatRequestTimestamp(value){
 if(!value)return 'Not recorded';
 const date=new Date(value);
 if(!Number.isFinite(date.getTime()))return 'Not recorded';
 return new Intl.DateTimeFormat('en-US',{
  timeZone:'America/Puerto_Rico',month:'2-digit',day:'2-digit',year:'numeric',
  hour:'numeric',minute:'2-digit',second:'2-digit',hour12:true
 }).format(date)+' (PR)';
}
export async function fetchRequestEmailHistory(db,requestIds){
 const ids=[...new Set(requestIds.filter(Boolean))],history={};
 for(let start=0;start<ids.length;start+=80){
  const batch=ids.slice(start,start+80);
  for(let page=0;page<500;page++){
   const {data,error}=await db.from('tbs_client_request_email_events')
    .select('id,request_id,accepted_at').in('request_id',batch)
    .order('accepted_at',{ascending:false}).order('id',{ascending:false})
    .range(page*1000,(page+1)*1000-1);
   if(error)throw error;
   const rows=data||[];
   for(const row of rows){if(batch.includes(row.request_id))(history[row.request_id]??=[]).push(row);}
   if(rows.length<1000)break;
   if(page===499)throw Error('Could not load the complete email history.');
  }
 }
 return history;
}
