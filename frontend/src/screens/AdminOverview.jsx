import {useCallback,useEffect,useMemo,useState} from 'react';
import {api} from '../services/api';
import MatplotlibChart from '../components/MatplotlibChart';

const dayString=date=>date.toISOString().slice(0,10);
const number=value=>new Intl.NumberFormat('en-IN').format(value||0);
const money=(minor,currency='INR')=>new Intl.NumberFormat('en-IN',{style:'currency',currency,maximumFractionDigits:0}).format((minor||0)/100);

export default function AdminOverview({summary,onOpen,threshold,onThresholdChange}){
 const [days,setDays]=useState(7);
 const [sales,setSales]=useState(null),[stock,setStock]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const load=useCallback(async()=>{
  setBusy(true);setError('');
  const end=new Date(),start=new Date();start.setUTCDate(start.getUTCDate()-(days-1));
  const results=await Promise.allSettled([
   api.adminSales(dayString(start),dayString(end),'day'),
   api.adminInventorySummary(threshold),
  ]);
  const messages=[];
  if(results[0].status==='fulfilled')setSales(results[0].value);else messages.push(results[0].reason?.message||'Sales could not be loaded');
  if(results[1].status==='fulfilled')setStock(results[1].value);else messages.push(results[1].reason?.message||'Inventory summary could not be loaded');
  setError(messages.join(' · '));setBusy(false);
 },[days,threshold]);
 useEffect(()=>{load()},[load]);
 useEffect(()=>{const timer=window.setInterval(load,60000);return()=>window.clearInterval(timer)},[load]);

 const daily=useMemo(()=>{
  const start=sales?.from?new Date(`${sales.from}T00:00:00Z`):new Date();
  const items=sales?.items||[],byDate=new Map();
  for(let i=0;i<days;i++){const date=new Date(start);date.setUTCDate(date.getUTCDate()+i);const key=dayString(date);byDate.set(key,{date:key,units:0,revenue:0,currency:'INR',simulated:0})}
  for(const item of items){const row=byDate.get(item.date);if(!row)continue;row.units+=item.unitsSold||0;row.simulated+=item.simulatedUnits||0;row.revenue+=item.netSalesMinor||0;row.currency=item.currency||row.currency}
  return [...byDate.values()];
 },[sales,days]);
 const totalUnits=daily.reduce((sum,row)=>sum+row.units,0);
 const totalRevenue=(sales?.items||[]).reduce((sum,row)=>sum+(row.netSalesMinor||0),0);
 const revenueCurrency=sales?.items?.[0]?.currency||'INR';
 const chartFrom=daily[0]?.date||dayString(new Date());
 const chartTo=daily[daily.length-1]?.date||dayString(new Date());
 const salesChartPath=`/admin/charts/sales.png?${new URLSearchParams({from:chartFrom,to:chartTo,interval:'day',metric:'units'})}`;

 return <section className="admin-overview">
  <div className="admin-section-heading"><div><p className="eyebrow">STORE PERFORMANCE</p><h2 className="h1">Dashboard overview</h2><p className="mut">Key store numbers and a readable sales trend. Detailed stock and demand charts are under Insights.</p></div><div className="admin-period"><label className="field"><span>Sales period</span><select className="inp" value={days} onChange={event=>setDays(Number(event.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select></label><label className="admin-threshold">Restock alert at <select aria-label="Restock alert threshold" value={threshold} onChange={event=>onThresholdChange(Number(event.target.value))}><option value={5}>5</option><option value={10}>10</option><option value={20}>20</option></select></label><button className="admin-refresh" onClick={load} disabled={busy}>{busy?'Updating…':'Refresh'}</button></div></div>
  {error&&<p role="status" className="admin-data-note">Some dashboard data did not load: {error}</p>}
  <div className="admin-stats">
   <button className="admin-stat" onClick={()=>onOpen('inventory')}><span>Active products</span><strong>{stock?number(stock.activeProducts):'—'}</strong><small>Open inventory →</small></button>
   <div className="admin-stat"><span>Units in stock</span><strong>{stock?number(stock.totalUnits):'—'}</strong><small>Across active categories</small></div>
   <div className="admin-stat"><span>Paid units sold · {days}d</span><strong>{stock&&sales?number(totalUnits):'—'}</strong><small>Real paid orders only</small></div>
   <button className={`admin-stat ${stock?.lowStockCount?'admin-stat-alert':''}`} onClick={()=>onOpen('inventory')}><span>Restock alerts</span><strong>{stock?number(stock.lowStockCount):'—'}</strong><small>At or below {number(threshold)} units</small></button>
  </div>
  <div className="admin-overview-columns">
   <article className="admin-panel admin-insight-panel admin-units-panel">
    <div className="admin-panel-heading"><div><h3>Daily sales trend</h3><p className="mut">Paid units sold · {days} days · simulated payments excluded</p></div><button className="admin-text-link" onClick={()=>onOpen('analytics')}>Open Insights →</button></div>
    <div className="admin-chart-summary"><div><span>Paid units</span><strong>{number(totalUnits)}</strong></div><div><span>Net paid revenue</span><strong>{money(totalRevenue,revenueCurrency)}</strong></div></div>
    {!sales?<div className="admin-empty">Loading sales…</div>:<MatplotlibChart path={salesChartPath} alt={`Matplotlib chart: paid units sold by day, ${number(totalUnits)} total units over ${days} days`} className="admin-overview-mpl admin-sales-mpl"/>}
    {!!daily.reduce((sum,row)=>sum+row.simulated,0)&&<p className="admin-chart-footnote">{number(daily.reduce((sum,row)=>sum+row.simulated,0))} simulated UPI/card units are excluded from paid sales.</p>}
   </article>
  </div>
 </section>;
}
