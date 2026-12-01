import {Fragment,useCallback,useEffect,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useApp} from '../context/AppContext';
import {api} from '../services/api';
import {Button,Input,Price,StatusBadge} from '../components/ui';
import {clean,shortId,when} from '../utils/format';
import AdminAnalytics from './AdminAnalytics';
import AdminReturns from './AdminReturns';
import AdminStaffAccess from './AdminStaffAccess';
import AdminReceiving from './AdminReceiving';
import AdminOverview from './AdminOverview';

const moneyValue=p=>(Number(p.priceMinor||0)/100).toFixed(2);
const number=n=>new Intl.NumberFormat('en-IN').format(n||0);
const blankProduct={barcode:'',name:'',description:'',category:'',brand:'',supplier:'',price:'',stock:'0',currency:'INR'};
const ORDER_PAGE_SIZE=100;

export default function Admin(){
 const {notify,logout,user}=useApp(),navigate=useNavigate();
 const [tab,setTab]=useState('overview'),[summary,setSummary]=useState(null),[summaryError,setSummaryError]=useState('');
 const [products,setProducts]=useState([]),[total,setTotal]=useState(0),[query,setQuery]=useState(''),[inventoryPage,setInventoryPage]=useState(1),[restockThreshold,setRestockThreshold]=useState(()=>Number(localStorage.getItem('sk_low_stock_threshold'))||5),[lowOnly,setLowOnly]=useState(false),[loadingProducts,setLoadingProducts]=useState(false);
 const [orders,setOrders]=useState([]),[orderTotal,setOrderTotal]=useState(0),[orderPage,setOrderPage]=useState(1),[orderStatus,setOrderStatus]=useState(''),[loadingOrders,setLoadingOrders]=useState(false);
 const [showCreate,setShowCreate]=useState(false),[createForm,setCreateForm]=useState(blankProduct),[saving,setSaving]=useState(false),[editing,setEditing]=useState(null),[editForm,setEditForm]=useState({}),[adjusting,setAdjusting]=useState(null),[delta,setDelta]=useState(''),[reason,setReason]=useState(''),[stockDrafts,setStockDrafts]=useState({}),[savingStock,setSavingStock]=useState('');
 const [historyProduct,setHistoryProduct]=useState(''),[historyItems,setHistoryItems]=useState([]),[loadingHistory,setLoadingHistory]=useState(false);

 const loadSummary=useCallback(async()=>{try{setSummary(await api.adminSummary());setSummaryError('')}catch(e){setSummaryError(e.message)}},[]);
 const loadProducts=useCallback(async()=>{setLoadingProducts(true);try{const d=await api.adminInventory(query,lowOnly?restockThreshold:undefined,inventoryPage,50);setProducts(d.items||[]);setTotal(d.total||0)}catch(e){notify(e.message,true)}finally{setLoadingProducts(false)}},[query,lowOnly,restockThreshold,inventoryPage,notify]);
 const loadOrders=useCallback(async(page=orderPage,status=orderStatus)=>{setLoadingOrders(true);try{const d=await api.adminOrders(page,ORDER_PAGE_SIZE,status);setOrders(d.items||[]);setOrderTotal(d.total||0);setOrderPage(d.page||page)}catch(e){notify(e.message,true)}finally{setLoadingOrders(false)}},[orderPage,orderStatus,notify]);
 useEffect(()=>{loadSummary()},[loadSummary]);
 useEffect(()=>{localStorage.setItem('sk_low_stock_threshold',String(restockThreshold))},[restockThreshold]);
 useEffect(()=>{const timer=setTimeout(loadProducts,250);return()=>clearTimeout(timer)},[loadProducts]);
 useEffect(()=>{if(tab==='orders')loadOrders(1,orderStatus)},[tab,orderStatus]);

 const field=(form,setter,key,label,type='text',props={})=>{if(typeof type==='object'){props=type;type='text'}return <Input label={label} type={type} value={form[key]??''} onChange={e=>setter({...form,[key]:e.target.value})} {...props}/>};
 const createProduct=async e=>{e.preventDefault();setSaving(true);try{await api.adminCreateProduct({...createForm,priceMinor:Math.round(Number(createForm.price)*100),stock:Number(createForm.stock),currency:createForm.currency.toUpperCase()});setCreateForm(blankProduct);setShowCreate(false);notify('Product created');await Promise.all([loadProducts(),loadSummary()])}catch(err){notify(err.message,true)}finally{setSaving(false)}};
 const saveProduct=async e=>{e.preventDefault();setSaving(true);try{await api.adminUpdateProduct(editing,{...editForm,priceMinor:Math.round(Number(editForm.price)*100),currency:editForm.currency.toUpperCase()});setEditing(null);notify('Product updated');await loadProducts()}catch(err){notify(err.message,true)}finally{setSaving(false)}};
 const collectCash=async id=>{setSaving(true);try{await api.adminCollectCash(id);notify('Cash payment recorded');await Promise.all([loadOrders(),loadSummary()])}catch(err){notify(err.message,true)}finally{setSaving(false)}};
 const adjustStock=async e=>{e.preventDefault();if(!adjusting)return;setSaving(true);try{await api.adminAdjustStock(adjusting,{delta:Number(delta),reason});setAdjusting(null);setDelta('');setReason('');notify('Inventory updated');await Promise.all([loadProducts(),loadSummary()])}catch(err){notify(err.message,true)}finally{setSaving(false)}};
 const saveStockValue=async product=>{const targetStock=Number(stockDrafts[product.id]??product.stock);if(!Number.isInteger(targetStock)||targetStock<0||targetStock>1000000){notify('Enter a whole stock quantity from 0 to 1,000,000.',true);return}if(targetStock===product.stock){setStockDrafts(current=>{const next={...current};delete next[product.id];return next});return}setSavingStock(product.id);try{await api.adminSetStock(product.id,{targetStock,reason:`Admin set stock from ${product.stock} to ${targetStock}`});notify(`Stock set to ${targetStock}`);setStockDrafts(current=>{const next={...current};delete next[product.id];return next});await Promise.all([loadProducts(),loadSummary()])}catch(err){notify(err.message,true)}finally{setSavingStock('')}};
 const toggleHistory=async id=>{if(historyProduct===id){setHistoryProduct('');setHistoryItems([]);return}setHistoryProduct(id);setLoadingHistory(true);try{const data=await api.adminInventoryHistory(id);setHistoryItems(data.items||[])}catch(err){notify(err.message,true);setHistoryItems([])}finally{setLoadingHistory(false)}};
 const startEdit=p=>{setEditing(p.id);setEditForm({barcode:p.barcode,name:p.name,description:p.description||'',category:p.category||'',brand:p.brand||'',supplier:p.supplier||'',price:moneyValue(p),currency:p.currency,active:p.active})};

 const sections=[['overview','Overview'],['inventory','Products & inventory'],['receiving','Stock receiving'],['orders','Orders'],['analytics','Insights & reports'],['returns','Returns'],['staff','Gate staff']];
 return <div className="admin-layout">
  <aside className="admin-sidebar"><a className="admin-brand" href="/admin" onClick={e=>{e.preventDefault();setTab('overview')}}><span className="admin-brand-mark">▣</span><span><strong>SnapKart</strong><small>STORE OPERATIONS</small></span></a><nav className="admin-nav" aria-label="Admin sections">{sections.map(([id,label])=><button type="button" key={id} className={`admin-nav-item section-${id} ${tab===id?'active':''}`} onClick={()=>setTab(id)}><span className="admin-nav-icon" aria-hidden="true">{({overview:'⌂',inventory:'▦',receiving:'↓',orders:'▤',analytics:'↗',returns:'↶',staff:'♙'})[id]}</span>{label}</button>)}</nav><div className="admin-sidebar-bottom"><p>Signed in as</p><strong>{clean(user?.name)||clean(user?.email)}</strong><small>{clean(user?.email)}</small><button type="button" onClick={()=>navigate('/admin/security')}>Account security</button><button type="button" onClick={async()=>{await logout();navigate('/login',{replace:true})}}>Sign out</button></div></aside>
  <main className="admin-main"><header className="admin-topbar"><div><p className="eyebrow">SNAPKART · STORE OPERATIONS</p><h1>Admin dashboard</h1></div><div className="admin-top-actions"><span className="admin-signed-in">{clean(user?.email)}</span><button className="admin-profile" type="button" aria-label="Account security" onClick={()=>navigate('/admin/security')}>{(clean(user?.name)||clean(user?.email)||'A').slice(0,1).toUpperCase()}</button><button className="admin-signout" type="button" onClick={async()=>{await logout();navigate('/login',{replace:true})}}>Sign out</button></div></header>
  <div className={`admin-content ${tab==='overview'?'dashboard-overview-active':''}`}>
  {summaryError&&<div className="card" style={{marginBottom:12}}><p className="ferr">{summaryError}</p><Button variant="sm sec2" style={{marginTop:10}} onClick={loadSummary}>Retry summary</Button></div>}
  {tab==='overview'&&<AdminOverview summary={summary} onOpen={setTab} threshold={restockThreshold} onThresholdChange={setRestockThreshold}/>}
  {tab==='inventory'&&<section className="admin-inventory-page">
   <div className="row sp" style={{marginBottom:8}}><div><h2 className="h1">Inventory <span className="mut">({total})</span></h2><p className="mut">Edit stock directly in the table, or use Stock receiving for audited supplier deliveries.</p></div><Button variant="sm" onClick={()=>setShowCreate(v=>!v)}>{showCreate?'Close':'Add product'}</Button></div>
   <div className="admin-inventory-controls"><Input label="Search products or barcode" value={query} onChange={e=>{setQuery(e.target.value);setInventoryPage(1)}} placeholder="Search inventory"/><Button variant="sec2" onClick={()=>{setLowOnly(v=>!v);setInventoryPage(1)}}>{lowOnly?`Showing stock ≤ ${restockThreshold} · Show all`:`Show stock ≤ ${restockThreshold}`}</Button></div>
   {showCreate&&<form className="card gap" style={{marginBottom:14}} onSubmit={createProduct}>
    <h3 className="h2">New product</h3>
    {field(createForm,setCreateForm,'name','Product name',{required:true})}{field(createForm,setCreateForm,'barcode','Barcode / scan code',{required:true})}
    {field(createForm,setCreateForm,'price','Price (₹)', 'number',{required:true,min:'0.01',step:'0.01'})}{field(createForm,setCreateForm,'stock','Opening stock','number',{required:true,min:0,max:1000000,step:1})}
    {field(createForm,setCreateForm,'category','Category')}{field(createForm,setCreateForm,'brand','Brand')}{field(createForm,setCreateForm,'supplier','Supplier')}{field(createForm,setCreateForm,'description','Description')}
    <Button type="submit" loading={saving}>Save product</Button>
   </form>}
   {loadingProducts&&!products.length?<p className="mut">Loading inventory…</p>:!products.length?<div className="card"><p className="mut">No products found.</p></div>:<div className="admin-table-scroll"><table className="admin-inventory-table"><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock · editable</th><th>Status</th><th>Actions</th></tr></thead><tbody>
    {products.map(p=><Fragment key={p.id}>
     <tr>
      <td><strong>{clean(p.name)}</strong><small>{clean(p.barcode)}{p.brand?` · ${clean(p.brand)}`:''}</small></td><td>{clean(p.category||'Uncategorized')}</td><td><Price minor={p.priceMinor} cur={p.currency}/></td>
      <td><div className="admin-stock-editor"><input aria-label={`Set stock for ${clean(p.name)}`} type="number" min="0" max="1000000" step="1" value={stockDrafts[p.id]??p.stock} onChange={event=>setStockDrafts(current=>({...current,[p.id]:event.target.value}))}/><button type="button" disabled={savingStock===p.id||Number(stockDrafts[p.id]??p.stock)===p.stock} onClick={()=>saveStockValue(p)}>{savingStock===p.id?'Saving…':'Save'}</button></div><small>{number(p.stock)} units currently available</small></td>
      <td><span className={`pill ${!p.active?'err':p.stock<=5?'err':'ok'}`}>{!p.active?'Inactive':p.stock<=5?'Restock':'In stock'}</span></td>
      <td><div className="admin-row-actions"><button type="button" onClick={()=>startEdit(p)}>Edit</button><button type="button" onClick={()=>toggleHistory(p.id)}>{historyProduct===p.id?'Hide history':'History'}</button><button type="button" onClick={()=>{setAdjusting(adjusting===p.id?null:p.id);setDelta('');setReason('')}}>{adjusting===p.id?'Close':'Adjust'}</button></div></td>
     </tr>
     {(editing===p.id||adjusting===p.id||historyProduct===p.id)&&<tr key={`${p.id}-details`} className="admin-table-details"><td colSpan="6">
      {editing===p.id&&<form className="admin-inline-edit" onSubmit={saveProduct}><h3 className="h2">Edit {clean(p.name)}</h3>{field(editForm,setEditForm,'name','Name',{required:true})}{field(editForm,setEditForm,'barcode','Barcode',{required:true})}{field(editForm,setEditForm,'price','Price (₹)','number',{required:true,min:'0.01',step:'0.01'})}{field(editForm,setEditForm,'currency','Currency')}{field(editForm,setEditForm,'category','Category')}{field(editForm,setEditForm,'brand','Brand')}{field(editForm,setEditForm,'supplier','Supplier')}{field(editForm,setEditForm,'description','Description')}<label className="row"><input type="checkbox" checked={!!editForm.active} onChange={event=>setEditForm({...editForm,active:event.target.checked})}/> Product active</label><div className="row"><Button type="submit" loading={saving}>Save product details</Button><Button type="button" variant="sec2" onClick={()=>setEditing(null)}>Cancel</Button></div></form>}
      {adjusting===p.id&&<form className="admin-adjust-form" onSubmit={adjustStock}><h3 className="h2">Record a stock adjustment</h3><Input label="Change by (+1000 or -2)" type="number" min={-p.stock} max={1000000} step="1" required value={delta} onChange={event=>setDelta(event.target.value)}/><Input label="Reason" required minLength={3} maxLength={300} value={reason} onChange={event=>setReason(event.target.value)} placeholder="Count correction, damage, or other reason"/><Button type="submit" loading={saving} disabled={!Number(delta)}>Apply adjustment</Button></form>}
      {historyProduct===p.id&&<div className="admin-history-panel"><h3 className="h2">Stock movement history</h3>{loadingHistory?<p className="mut">Loading history…</p>:!historyItems.length?<p className="mut">No stock movements recorded yet.</p>:historyItems.map(movement=><div className="row sp" key={movement.id}><div><strong>{clean(movement.movementType.replaceAll('_',' '))}</strong><p className="mut">{clean(movement.reason)} · {when(movement.createdAt)}</p><p className="mut">{movement.adminUser?`By ${clean(movement.adminUser.name)}`:'System'}{movement.order?` · Order ${shortId(movement.order.id)}`:''}{movement.stockReceipt?` · ${clean(movement.stockReceipt.supplier)} ${movement.stockReceipt.deliveryReference?`(${clean(movement.stockReceipt.deliveryReference)})`:''}`:''}</p></div><div><strong>{movement.delta>0?'+':''}{number(movement.delta)}</strong><p className="mut">Balance {number(movement.resultingStock)}</p></div></div>)}</div>}
     </td></tr>}
    </Fragment>)}
   </tbody></table><div className="admin-inventory-pagination"><button type="button" disabled={inventoryPage<=1||loadingProducts} onClick={()=>setInventoryPage(page=>page-1)}>Previous</button><span>Page {inventoryPage} of {Math.max(1,Math.ceil(total/50))} · {number(total)} products</span><button type="button" disabled={inventoryPage*50>=total||loadingProducts} onClick={()=>setInventoryPage(page=>page+1)}>Next</button></div></div>}
  </section>}
  {tab==='receiving'&&<AdminReceiving onInventoryChanged={async()=>{await Promise.all([loadProducts(),loadSummary()])}}/>}
  {tab==='orders'&&<section className="admin-orders-page">
   <div className="admin-orders-heading"><div><h2 className="h1">Orders <span className="mut">({number(orderTotal)})</span></h2><p className="mut">All orders, newest first</p></div><label className="field"><span>Filter status</span><select className="inp" aria-label="Filter order status" value={orderStatus} onChange={e=>{setOrderStatus(e.target.value);setOrderPage(1)}}><option value="">All statuses</option><option value="PAID">Paid</option><option value="PENDING_PAYMENT">Pending payment</option><option value="PAYMENT_FAILED">Payment failed</option><option value="CANCELLED">Cancelled</option></select></label></div>
   {loadingOrders&&!orders.length?<p className="mut">Loading orders…</p>:!orders.length?<div className="card"><p className="mut">No orders found.</p></div>:<div className="admin-table-scroll admin-orders-scroll"><table className="admin-orders-table"><thead><tr><th>Order ID</th><th>Date</th><th>Customer</th><th>Items</th><th>Payment</th><th>Status</th><th>Total</th><th>Action</th></tr></thead><tbody>
    {orders.map(o=><tr key={o.id}>
     <td><strong>{shortId(o.id)}</strong></td>
     <td>{when(o.createdAt)}</td>
     <td className="admin-order-customer"><strong>{clean(o.user?.name)||'Customer'}</strong><small>{clean(o.user?.email)}</small></td>
     <td>{number(o.items?.reduce((n,i)=>n+i.quantity,0)||0)}</td>
     <td>{o.payment?.provider==='cash_on_delivery'?'Cash':String(o.payment?.provider||'').startsWith('mock_')?`Test ${o.payment.provider.slice(5)}`:o.payment?.provider||'—'}</td>
     <td><StatusBadge s={String(o.payment?.provider||'').startsWith('mock_')?'SIMULATED':o.payment?.provider==='mock'?'NOT_COLLECTED':o.payment?.status||o.status}/></td>
     <td><Price minor={o.subtotalMinor} cur={o.currency}/></td>
     <td>{o.payment?.provider==='cash_on_delivery'&&o.payment.status==='PENDING'?<button className="admin-order-action" type="button" disabled={saving} onClick={()=>collectCash(o.id)}>Mark received</button>:<span className="mut">—</span>}</td>
    </tr>)}
   </tbody></table></div>}
   <div className="admin-orders-pagination"><span className="mut">Showing {orderTotal?number((orderPage-1)*ORDER_PAGE_SIZE+1):'0'}–{number(Math.min(orderPage*ORDER_PAGE_SIZE,orderTotal))} of {number(orderTotal)} orders · Page {orderPage} of {Math.max(1,Math.ceil(orderTotal/ORDER_PAGE_SIZE))}</span><div><button type="button" disabled={orderPage<=1||loadingOrders} onClick={()=>loadOrders(orderPage-1)}>Previous</button><button type="button" disabled={orderPage*ORDER_PAGE_SIZE>=orderTotal||loadingOrders} onClick={()=>loadOrders(orderPage+1)}>Next</button></div></div>
  </section>}
  {tab==='analytics'&&<AdminAnalytics/>}
  {tab==='returns'&&<AdminReturns/>}
  {tab==='staff'&&<AdminStaffAccess/>}
  </div></main>
 </div>;
}
