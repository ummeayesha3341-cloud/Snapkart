import {useCallback,useEffect,useMemo,useState} from 'react';
import {api} from '../services/api';
import {Input} from '../components/ui';
import {clean} from '../utils/format';

const dateDaysAgo=n=>{const d=new Date();d.setDate(d.getDate()-n);return d.toISOString().slice(0,10)};
const number=n=>new Intl.NumberFormat('en-IN').format(n||0);
const money=(minor,currency='INR')=>new Intl.NumberFormat('en-IN',{style:'currency',currency,maximumFractionDigits:0}).format((minor||0)/100);

export default function AdminAnalytics(){
 const [from,setFrom]=useState(dateDaysAgo(29)),[to,setTo]=useState(new Date().toISOString().slice(0,10)),[interval,setInterval]=useState('day'),[metric,setMetric]=useState('units'),[currency,setCurrency]=useState('INR'),[sales,setSales]=useState(null),[demand,setDemand]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const load=useCallback(async()=>{setBusy(true);setError('');try{const [s,d]=await Promise.all([api.adminSales(from,to,interval),api.adminDemand(`${from}T00:00:00.000Z`,`${to}T23:59:59.999Z`)]);setSales(s);setDemand(d);const currencies=[...new Set((s.items||[]).map(row=>row.currency))];if(currencies.length&&!currencies.includes(currency))setCurrency(currencies[0])}catch(e){setError(e.message)}finally{setBusy(false)}},[from,to,interval,currency]);
 useEffect(()=>{load()},[load]);
 const currencies=[...new Set((sales?.items||[]).map(row=>row.currency))];
 const salesRows=useMemo(()=>{
  const items=sales?.items||[];const groups=new Map();
  for(const row of items){const key=row.date;const current=groups.get(key)||{date:key,unitsSold:0,simulatedUnits:0,orders:0,netSalesMinor:0};current.unitsSold+=row.unitsSold||0;current.simulatedUnits+=row.simulatedUnits||0;current.orders+=row.orders||0;if(row.currency===currency)current.netSalesMinor+=row.netSalesMinor||0;groups.set(key,current)}
  return [...groups.values()].sort((a,b)=>a.date.localeCompare(b.date));
 },[sales,currency]);
 const chartValue=row=>metric==='units'?row.unitsSold:row.netSalesMinor;
 const maxValue=Math.max(1,...salesRows.map(chartValue));
 const unitTotal=salesRows.reduce((sum,row)=>sum+row.unitsSold,0),simulatedUnits=salesRows.reduce((sum,row)=>sum+row.simulatedUnits,0),orderTotal=salesRows.reduce((sum,row)=>sum+row.orders,0),revenueTotal=salesRows.reduce((sum,row)=>sum+row.netSalesMinor,0);
 const demandRows=(demand?.items||[]).slice(0,10),maxDemand=Math.max(1,...demandRows.flatMap(row=>[row.purchasedUnits||0,row.cartAdds||0,row.scans||0]));
 return <section className="admin-analytics-page">
  <div className="admin-section-heading"><div><p className="eyebrow">AUTOMATIC STORE REPORTING</p><h2 className="h1">Sales and product demand</h2><p className="mut">Charts are built from orders, scans and cart events already recorded by SnapKart.</p></div><button className="admin-refresh" onClick={load} disabled={busy}>{busy?'Updating…':'Refresh data'}</button></div>
  <div className="admin-analytics-filters"><Input label="From" type="date" value={from} onChange={event=>setFrom(event.target.value)}/><Input label="To" type="date" value={to} onChange={event=>setTo(event.target.value)}/><label className="field"><span>Group by</span><select className="inp" value={interval} onChange={event=>setInterval(event.target.value)}><option value="day">Day</option><option value="week">Week</option><option value="month">Month</option></select></label>{currencies.length>1&&<label className="field"><span>Revenue currency</span><select className="inp" value={currency} onChange={event=>setCurrency(event.target.value)}>{currencies.map(item=><option key={item}>{item}</option>)}</select></label>}</div>
  {error&&<p role="alert" className="ferr">{error}</p>}
  <div className="admin-analytics-kpis"><article><span>Paid orders</span><strong>{number(orderTotal)}</strong></article><article><span>Actual units sold</span><strong>{number(unitTotal)}</strong></article><article><span>Net paid revenue · {currency}</span><strong>{money(revenueTotal,currency)}</strong></article><article><span>Simulated units · excluded</span><strong>{number(simulatedUnits)}</strong></article></div>
  <article className="admin-panel admin-analytics-panel"><div className="admin-panel-heading"><div><h3>{metric==='units'?'Units sold':'Net sales'} trend</h3><p className="mut">{sales?.from||from} to {sales?.to||to}{metric==='units'?' · completed real payments':` · ${currency}`}</p></div><div className="admin-chart-toggle" role="group" aria-label="Chart measure"><button type="button" className={metric==='units'?'active':''} onClick={()=>setMetric('units')}>Units sold</button><button type="button" className={metric==='revenue'?'active':''} onClick={()=>setMetric('revenue')}>Revenue</button></div></div>
   {!sales?<div className="admin-empty">Loading sales data…</div>:!salesRows.length?<div className="admin-empty">No orders in this period yet. Orders will appear here automatically after checkout.</div>:<div className="admin-analytics-chart" style={{gridTemplateColumns:`repeat(${salesRows.length},minmax(0,1fr))`}} role="img" aria-label={`${metric==='units'?'Units sold':'Net revenue'} graph`}>
    {salesRows.map(row=><div className="admin-analytics-bar-column" key={row.date} title={metric==='units'?`${row.date}: ${number(row.unitsSold)} paid units; ${number(row.simulatedUnits)} simulated`:`${row.date}: ${money(row.netSalesMinor,currency)}`}><b>{metric==='units'?number(row.unitsSold):row.netSalesMinor?money(row.netSalesMinor,currency):''}</b><div className="admin-analytics-bar-track"><span style={{height:chartValue(row)?`${Math.max(4,chartValue(row)/maxValue*100)}%`:'0%'}}/></div><small>{row.date.slice(5)}</small></div>)}
   </div>}
  </article>
  <article className="admin-panel admin-analytics-panel"><div className="admin-panel-heading"><div><h3>Product demand</h3><p className="mut">Top products by checkout, cart interest and barcode scans</p></div></div>
   <div className="admin-demand-legend"><span><i className="demand-purchase"/>Purchased units</span><span><i className="demand-cart"/>Cart adds</span><span><i className="demand-scan"/>Scans</span></div>
   {!demand?<div className="admin-empty">Loading demand events…</div>:!demandRows.length?<div className="admin-empty">No demand events in this period. These charts populate automatically as customers browse and shop.</div>:<div className="admin-analytics-demand">{demandRows.map(row=><div className="admin-analytics-demand-row" key={row.product.id}><div className="admin-analytics-product"><strong>{clean(row.product.name)}</strong><small>{clean(row.product.category||'Uncategorized')} · {number(row.product.stock)} in stock{row.stockoutAttempts?` · ${number(row.stockoutAttempts)} stockout attempts`:''}</small></div><div className="admin-analytics-demand-bars">{[['Purchased',row.purchasedUnits,'demand-purchase'],['Cart adds',row.cartAdds,'demand-cart'],['Scans',row.scans,'demand-scan']].map(([label,value,tone])=><div className="admin-analytics-demand-metric" key={label}><span>{label}<b>{number(value)}</b></span><i className={tone}><em style={{width:value?`${Math.max(3,value/maxDemand*100)}%`:'0%'}}/></i></div>)}</div></div>)}</div>}
  </article>
  <p className="admin-marketplace-note"><strong>External marketplace note:</strong> SnapKart charts its own checkouts automatically. Amazon marketplace sales need a one-time seller-account/API connection and SKU-to-SnapKart product mapping; after that, a scheduled Amazon report sync can feed the same charts. Amazon is not connected in the current app, so no marketplace figures are shown yet.</p>
 </section>;
}
