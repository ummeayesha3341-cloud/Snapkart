import {useCallback,useEffect,useMemo,useState} from 'react';
import {api} from '../services/api';
import {clean} from '../utils/format';
import MatplotlibChart from '../components/MatplotlibChart';

const dayString=date=>date.toISOString().slice(0,10);
const number=value=>new Intl.NumberFormat('en-IN').format(value||0);
const money=(minor,currency='INR')=>new Intl.NumberFormat('en-IN',{style:'currency',currency,maximumFractionDigits:0}).format((minor||0)/100);

export default function AdminOverview({summary,onOpen,threshold,onThresholdChange}){
 const [days,setDays]=useState(7);
 const [sales,setSales]=useState(null),[demand,setDemand]=useState(null),[stock,setStock]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const load=useCallback(async()=>{
  setBusy(true);setError('');
  const end=new Date(),start=new Date();start.setUTCDate(start.getUTCDate()-(days-1));
  const results=await Promise.allSettled([
   api.adminSales(dayString(start),dayString(end),'day'),
   api.adminDemand(`${dayString(start)}T00:00:00.000Z`,`${dayString(end)}T23:59:59.999Z`),
   api.adminInventorySummary(threshold),
  ]);
  const messages=[];
  if(results[0].status==='fulfilled')setSales(results[0].value);else messages.push(results[0].reason?.message||'Sales could not be loaded');
  if(results[1].status==='fulfilled')setDemand(results[1].value);else messages.push(results[1].reason?.message||'Demand could not be loaded');
  if(results[2].status==='fulfilled')setStock(results[2].value);else messages.push(results[2].reason?.message||'Inventory summary could not be loaded');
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
 const categories=stock?.categories||[];
 const demandRows=(demand?.items||[]).slice(0,5);
 const lowStock=stock?.lowStockItems||[];
 const chartFrom=daily[0]?.date||dayString(new Date());
 const chartTo=daily[daily.length-1]?.date||dayString(new Date());
 const salesChartPath=`/admin/charts/sales.png?${new URLSearchParams({from:chartFrom,to:chartTo,interval:'day',metric:'units'})}`;
 const demandChartPath=`/admin/charts/demand.png?${new URLSearchParams({from:chartFrom,to:chartTo,limit:'5'})}`;
 const stockChartPath=`/admin/charts/stock.png?${new URLSearchParams({lowStockAt:String(threshold)})}`;

 return <section className="admin-overview">
  <div className="admin-section-heading"><div><p className="eyebrow">STORE PERFORMANCE</p><h2 className="h1">Dashboard overview</h2><p className="mut">Sales, remaining stock and restock alerts update from SnapKart records.</p></div><div className="admin-period"><label className="field"><span>Sales period</span><select className="inp" value={days} onChange={event=>setDays(Number(event.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select></label><button className="admin-refresh" onClick={load} disabled={busy}>{busy?'Updating…':'Refresh'}</button></div></div>
  {error&&<p role="status" className="admin-data-note">Some dashboard data did not load: {error}</p>}
  <div className="admin-stats">
   <button className="admin-stat" onClick={()=>onOpen('inventory')}><span>Active products</span><strong>{stock?number(stock.activeProducts):'—'}</strong><small>Open inventory →</small></button>
   <div className="admin-stat"><span>Units in stock</span><strong>{stock?number(stock.totalUnits):'—'}</strong><small>Across active categories</small></div>
   <div className="admin-stat"><span>Paid units sold · {days}d</span><strong>{stock&&sales?number(totalUnits):'—'}</strong><small>Real paid orders only</small></div>
   <button className={`admin-stat ${stock?.lowStockCount?'admin-stat-alert':''}`} onClick={()=>onOpen('inventory')}><span>Restock alerts</span><strong>{stock?number(stock.lowStockCount):'—'}</strong><small>At or below {number(threshold)} units</small></button>
  </div>
  <div className="admin-overview-columns">
   <article className="admin-panel admin-insight-panel admin-units-panel">
    <div className="admin-panel-heading"><div><h3>Units sold by day</h3><p className="mut">Paid non-simulated orders · {days} days</p></div><button className="admin-text-link" onClick={()=>onOpen('analytics')}>Full analytics →</button></div>
    <div className="admin-chart-summary"><div><span>Paid units</span><strong>{number(totalUnits)}</strong></div><div><span>Net paid revenue</span><strong>{money(totalRevenue,revenueCurrency)}</strong></div></div>
    {!sales?<div className="admin-empty">Loading sales…</div>:<MatplotlibChart path={salesChartPath} alt={`Matplotlib chart: paid units sold by day, ${number(totalUnits)} total units over ${days} days`} className="admin-overview-mpl admin-sales-mpl"/>}
    {!!daily.reduce((sum,row)=>sum+row.simulated,0)&&<p className="admin-chart-footnote">{number(daily.reduce((sum,row)=>sum+row.simulated,0))} simulated UPI/card units are excluded from paid sales.</p>}
   </article>
   <article className="admin-panel admin-insight-panel">
    <div className="admin-panel-heading"><div><h3>Stock by category</h3><p className="mut">Remaining units across active products</p></div><button className="admin-text-link" onClick={()=>onOpen('inventory')}>Inventory →</button></div>
    {!stock?<div className="admin-empty">Loading category stock…</div>:!categories.length?<div className="admin-empty">No active products in the catalog.</div>:<MatplotlibChart path={stockChartPath} alt="Matplotlib horizontal bar chart showing remaining units and product count by category" className="admin-overview-mpl admin-category-mpl"/>}
   </article>
   <article className="admin-panel admin-insight-panel">
    <div className="admin-panel-heading"><div><h3>Demand signals</h3><p className="mut">Recorded automatically from scans, carts and checkout</p></div><button className="admin-text-link" onClick={()=>onOpen('analytics')}>Details →</button></div>
    {!demand?<div className="admin-empty">Loading demand…</div>:!demandRows.length?<div className="admin-empty">No demand events recorded in this period.</div>:<MatplotlibChart path={demandChartPath} alt="Grouped horizontal bar chart comparing purchased units, cart additions, and barcode scans by product" className="admin-overview-mpl admin-demand-mpl"/>}
   </article>
   <article className="admin-panel admin-insight-panel admin-restock-panel">
    <div className="admin-panel-heading"><div><h3>Restock alerts <span className={`admin-alert-count ${lowStock.length?'is-alert':''}`}>{stock?number(stock.lowStockCount):'…'}</span></h3><p className="mut">Products at or below the alert level</p></div><label className="admin-threshold">Alert at <select aria-label="Restock alert threshold" value={threshold} onChange={event=>onThresholdChange(Number(event.target.value))}><option value={5}>5</option><option value={10}>10</option><option value={20}>20</option></select></label></div>
    {!stock?<div className="admin-empty">Checking inventory…</div>:!lowStock.length?<div className="admin-stock-clear"><strong>All clear</strong><span>No active products are at or below {number(threshold)} units.</span></div>:<div className="admin-restock-list">{lowStock.slice(0,6).map(item=><button type="button" className="admin-restock-row" key={item.id} onClick={()=>onOpen('inventory')}><span className="admin-restock-dot"/><span className="admin-restock-copy"><strong>{clean(item.name)}</strong><small>{clean(item.category||'Uncategorized')} · {clean(item.barcode)}</small></span><b>{number(item.stock)} left</b></button>)}{stock.lowStockCount>lowStock.length&&<button className="admin-text-link" onClick={()=>onOpen('inventory')}>View all {number(stock.lowStockCount)} alerts →</button>}</div>}
   </article>
  </div>
 </section>;
}
