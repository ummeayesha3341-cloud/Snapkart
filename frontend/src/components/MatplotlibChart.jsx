import {useEffect,useState} from 'react';
import {api} from '../services/api';

export default function MatplotlibChart({path,alt,className=''}){
 const [image,setImage]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 useEffect(()=>{
  let active=true,objectUrl='';
  setLoading(true);setError('');setImage('');
  api.adminChart(path).then(blob=>{
   objectUrl=URL.createObjectURL(blob);
   if(active)setImage(objectUrl);else URL.revokeObjectURL(objectUrl);
  }).catch(reason=>{if(active)setError(reason.message||'Chart could not be generated.')})
   .finally(()=>{if(active)setLoading(false)});
  return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)};
 },[path]);
 return <div className={`matplotlib-chart ${className}`}>
  {loading&&<div className="matplotlib-chart-state">Preparing chart…</div>}
  {error&&<div className="matplotlib-chart-state is-error" role="status">{error}</div>}
  {!!image&&<img src={image} alt={alt} loading="lazy"/>}
 </div>;
}
