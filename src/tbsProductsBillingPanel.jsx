import React, { useMemo, useState } from 'react';
import { productsServicesBilledAnalytics } from './tbsProductsServicesAnalytics.js';

const dollars = amount => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(amount) || 0);
const tableStyle = { width:'100%', borderCollapse:'collapse', fontSize:13 };
const cellStyle = { padding:'8px 7px', borderBottom:'1px solid #E9EDF1', verticalAlign:'top' };
const smallText = { fontSize:12, color:'#64748B' };
const inputStyle = { padding:'6px 8px', borderRadius:6, border:'1px solid #CBD5E1', maxWidth:'100%' };
const chipStyle = { border:'1px solid #DEE4EC', borderRadius:9, padding:'12px 14px', background:'#F8FAFC' };
const cardStyle = { border:'1px solid #E2E5E9', borderRadius:10, padding:16, marginBottom:18, background:'white' };
const buttonStyle = { padding:'5px 9px', borderRadius:6, border:'1px solid #CBD5E1', background:'white', color:'#17365D', cursor:'pointer' };
const norm = v => String(v || '').trim().toLowerCase();

export default function ProductsBillingPanel({products=[],invoices=[]}) {
  const [from,setFrom]=useState('');
  const [to,setTo]=useState('');
  const [selectedKey,setSelectedKey]=useState('');
  const [refundSearch,setRefundSearch]=useState('');
  const [expandedRefund,setExpandedRefund]=useState('');
  const [sort,setSort]=useState('billed');
  const [direction,setDirection]=useState('desc');
  const analytics = useMemo(() =>
    productsServicesBilledAnalytics(products,invoices,{from,to}),[products,invoices,from,to]);
  const catalogRows=useMemo(() => analytics.products.slice().sort((a,b)=>{
    const av=sort==='customers'?a.customerCount:sort==='invoices'?a.invoiceCount:sort==='name'?a.name:a.billed;
    const bv=sort==='customers'?b.customerCount:sort==='invoices'?b.invoiceCount:sort==='name'?b.name:b.billed;
    const n=typeof av==='string'?av.localeCompare(bv):av-bv;
    return direction==='asc'?n:-n;
  }),[analytics,sort,direction]);
  const currentProduct=analytics.products.find(row=>row.key===selectedKey);
  const filteredRefunds=useMemo(()=>{
    const q=norm(refundSearch);
    return analytics.reimbursementInvoices.filter(r=>!q ||
      [r.customer,r.invoice,...r.items.map(i=>i.description)].some(x=>norm(x).includes(q)));
  },[analytics,refundSearch]);
  const refundVisibleTotal=filteredRefunds.reduce((sum,r)=>sum+r.billed,0);
  const toggleSort=key=>{
    if (sort===key) setDirection(direction==='asc'?'desc':'asc');
    else { setSort(key);setDirection(key==='name'?'asc':'desc'); }
  };

  return <section aria-label="Products and services billing analytics">
    <div style={cardStyle}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-end',gap:14,flexWrap:'wrap',marginBottom:12}}>
        <div>
          <div style={{fontSize:16,fontWeight:700}}>Products & Services — Billing Analysis</div>
          <div style={smallText}>Amounts invoiced before withholding and IVU. Reimbursements are not included in service sales.</div>
        </div>
        <div style={{display:'flex',gap:8,alignItems:'flex-end',flexWrap:'wrap'}}>
          <label style={smallText}>From<input aria-label="Billing report from date" type="date" style={{...inputStyle,display:'block'}} max={to || undefined} value={from} onChange={e=>setFrom(e.target.value)} /></label>
          <label style={smallText}>To<input aria-label="Billing report through date" type="date" style={{...inputStyle,display:'block'}} min={from || undefined} value={to} onChange={e=>setTo(e.target.value)} /></label>
          <button type="button" style={buttonStyle} onClick={()=>{setFrom('');setTo('');}}>All dates</button>
        </div>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(155px, 1fr))',gap:10}}>
        {[
          ['Services billed',dollars(analytics.serviceBilled)],
          ['Service customers',analytics.serviceCustomerCount],
          ['Reimbursements billed',dollars(analytics.reimbursableBilled)],
          ['Reimbursement customers',analytics.reimbursableCustomerCount],
          ['Invoices with reimbursement',analytics.reimbursementInvoiceCount],
        ].map(([label,val])=><div key={label} style={chipStyle}>
          <div style={smallText}>{label}</div>
          <div style={{fontSize:19,fontWeight:700,marginTop:3}}>{val}</div>
        </div>)}
      </div>
    </div>

    <div style={cardStyle}>
      <div style={{fontSize:15,fontWeight:700,marginBottom:3}}>Billed value and customers by product/service</div>
      <div style={{...smallText,marginBottom:12}}>Customers and invoices are counted once per catalog item in the selected period. Zero-priced services still count as billed to that customer.</div>
      <div style={{overflowX:'auto'}}>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={tableStyle}>
          <thead><tr style={{textAlign:'left',background:'#F8FAFC',color:'#526173'}}>
            <th style={cellStyle}><button type="button" style={buttonStyle} onClick={()=>toggleSort('name')}>Product / service</button></th>
            <th style={{...cellStyle,textAlign:'right'}}><button type="button" style={buttonStyle} onClick={()=>toggleSort('billed')}>Billed value</button></th>
            <th style={{...cellStyle,textAlign:'right'}}><button type="button" style={buttonStyle} onClick={()=>toggleSort('customers')}>Customers</button></th>
            <th style={{...cellStyle,textAlign:'right'}}><button type="button" style={buttonStyle} onClick={()=>toggleSort('invoices')}>Invoices</button></th>
            <th style={cellStyle}>Detail</th>
          </tr></thead>
          <tbody>{catalogRows.map(row=><tr key={row.key} style={{background:selectedKey===row.key?'#F1F6FB':'transparent'}}>
            <td style={cellStyle}><strong>{row.name}</strong>{row.key==='uncataloged'&&<div style={smallText}>Descriptions not matched to the catalog</div>}</td>
            <td style={{...cellStyle,textAlign:'right'}}>{dollars(row.billed)}</td>
            <td style={{...cellStyle,textAlign:'right'}}>{row.customerCount}</td>
            <td style={{...cellStyle,textAlign:'right'}}>{row.invoiceCount}</td>
            <td style={cellStyle}><button type="button" style={buttonStyle} onClick={()=>setSelectedKey(selectedKey===row.key?'':row.key)}>{selectedKey===row.key?'Close':'View invoices'}</button></td>
          </tr>)}</tbody>
          <tfoot><tr style={{fontWeight:700,borderTop:'2px solid #CBD5E1'}}>
            <td style={cellStyle}>Total service/product lines</td>
            <td style={{...cellStyle,textAlign:'right'}}>{dollars(analytics.serviceBilled)}</td>
            <td style={{...cellStyle,textAlign:'right'}}>{analytics.serviceCustomerCount}</td>
            <td style={{...cellStyle,textAlign:'right'}}>—</td>
            <td style={cellStyle}></td>
          </tr></tfoot>
        </table>
</div>
      </div>
      {currentProduct&&<div style={{marginTop:14,borderTop:'1px solid #E2E8F0',paddingTop:12}}>
        <div style={{fontWeight:700,marginBottom:8}}>Invoice details — {currentProduct.name}</div>
        <div style={{overflowX:'auto',maxHeight:320,overflowY:'auto'}}>
          <div className="tbs-table-scroll" tabIndex={0}>
<table style={tableStyle}><thead><tr style={{textAlign:'left',background:'#F8FAFC'}}>
            <th style={cellStyle}>Date</th><th style={cellStyle}>Invoice #</th><th style={cellStyle}>Customer</th>
            <th style={cellStyle}>Description</th><th style={{...cellStyle,textAlign:'right'}}>Billed</th>
          </tr></thead>
          <tbody>{currentProduct.detail.map((r,i)=><tr key={r.invoiceId+'-'+r.lineIndex+'-'+i}>
            <td style={cellStyle}>{r.date}</td><td style={cellStyle}>{r.invoice}</td>
            <td style={cellStyle}>{r.customer}</td><td style={cellStyle}>{r.description}</td>
            <td style={{...cellStyle,textAlign:'right'}}>{dollars(r.amount)}</td>
          </tr>)}</tbody></table>
</div>
          {!currentProduct.detail.length&&<div style={smallText}>No invoice lines in the selected period.</div>}
        </div>
      </div>}
    </div>

    <div style={cardStyle}>
      <div style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap',alignItems:'center',marginBottom:10}}>
        <div>
          <div style={{fontSize:15,fontWeight:700}}>Reimbursements — Customers and invoices</div>
          <div style={smallText}>Invoice lines explicitly marked "Reimbursable Expense" only; not operating sales or unbilled credit-card charges.</div>
        </div>
        <input aria-label="Search reimbursements by customer, invoice, or description"
          style={{...inputStyle,width:260}} placeholder="Search customer or invoice #"
          value={refundSearch} onChange={e=>setRefundSearch(e.target.value)} />
      </div>
      <div style={{...smallText,marginBottom:8}}>
        {filteredRefunds.length} invoice{filteredRefunds.length===1?'':'s'} · Billed reimbursements: <strong>{dollars(refundVisibleTotal)}</strong>
        {refundSearch&&' (filtered)'}
      </div>
      <div style={{overflowX:'auto',maxHeight:420,overflowY:'auto'}}>
        <div className="tbs-table-scroll" tabIndex={0}>
<table style={tableStyle}>
          <thead><tr style={{textAlign:'left',background:'#F8FAFC'}}>
            <th style={cellStyle}>Date</th><th style={cellStyle}>Invoice #</th>
            <th style={cellStyle}>Customer</th><th style={{...cellStyle,textAlign:'right'}}>Reimbursement billed</th>
            <th style={cellStyle}>Detail</th>
          </tr></thead>
          <tbody>{filteredRefunds.map(r=><React.Fragment key={r.key}>
            <tr>
              <td style={cellStyle}>{r.date}</td><td style={cellStyle}>{r.invoice}</td>
              <td style={cellStyle}>{r.customer}</td>
              <td style={{...cellStyle,textAlign:'right',fontWeight:600}}>{dollars(r.billed)}</td>
              <td style={cellStyle}><button style={buttonStyle} type="button" onClick={()=>setExpandedRefund(expandedRefund===r.key?'':r.key)}>
                {expandedRefund===r.key?'Close':'View lines'}
              </button></td>
            </tr>
            {expandedRefund===r.key&&<tr><td colSpan={5} style={{padding:'8px 18px',background:'#F8FAFC'}}>
              {r.items.map(item=><div key={item.lineIndex} style={{display:'flex',justifyContent:'space-between',gap:8,padding:'3px 0'}}>
                <span>{item.description} {item.qty!==1?'(Qty. '+item.qty+')':''}</span>
                <strong>{dollars(item.amount)}</strong>
              </div>)}
            </td></tr>}
          </React.Fragment>)}</tbody>
        </table>
</div>
      </div>
      {!filteredRefunds.length&&<div style={{padding:'10px 0',...smallText}}>No reimbursable invoice lines match the selected period and search.</div>}
    </div>
  </section>;
}
