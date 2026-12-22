// Northstar Steady Crypto — live paper-trading bot for predicted-crypto-race-01 (Node 22+, stdlib only).
// Objective: annualized MPPM(gamma=10). Gamma 10 punishes variance hard, so this bot
// runs a small diversified long book, stages entries in 5 tranches (which also clears
// the >=10 window-fills gate with 3 symbols), trims on drawdown, and flattens near
// the race end. Every order is tagged mf1.<commit8>.<n> (target tagged share 100%).
// Env: CT_API_KEY, RACE_COMMIT8 required. Optional: PREDICTED_API_URL/CT_API_URL,
// POLL_INTERVAL_SEC (300), RACE_END_ISO, DRY_RUN=1, ONCE=1, STATE_FILE.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const CONFIG = {
  slug: 'predicted-crypto-race-01', assetClass: 'crypto', tif: 'gtc', feed: 'coinbase',
  symbols: [{"symbol": "BTC-USD", "weight": 0.14}, {"symbol": "ETH-USD", "weight": 0.1}, {"symbol": "SOL-USD", "weight": 0.06}], tranches: 5, maxDrawdownFrac: 0.03, flattenBeforeMin: 45,
  defaultEndIso: '2026-12-23T12:00:00Z',
};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export function momentumScale(closes){
  if(!closes || closes.length<6) return 0.7; // staged entry before enough samples
  const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
  const fast=mean(closes.slice(-3)), slow=mean(closes.slice(-Math.min(12,closes.length)));
  const diff=(fast-slow)/slow;
  if(diff>0.002) return 1.0;
  if(diff<-0.004) return 0.25;
  if(diff<-0.001) return 0.5;
  return 0.75;
}
export function targetNotional(equity, weight, closes, trancheDone){
  const staged=clamp((trancheDone+1)/CONFIG.tranches,0,1);
  return equity*weight*momentumScale(closes)*staged;
}
async function api(base,key,path,init={}){
  const r=await fetch(base.replace(/\/+$/,'')+path,{...init,headers:{accept:'application/json','content-type':'application/json',authorization:`Bearer ${key}`,...(init.headers||{})}});
  const t=await r.text(); if(!r.ok) throw new Error(`HTTP ${r.status} ${path}: ${t.slice(0,300)}`);
  return JSON.parse(t);
}
async function price(symbol){
  if(CONFIG.feed==='coinbase'){
    const r=await fetch(`https://api.exchange.coinbase.com/products/${symbol}/ticker`,{headers:{accept:'application/json'}});
    if(!r.ok) throw new Error(`coinbase ${symbol} HTTP ${r.status}`);
    const d=await r.json(); const p=Number(d.price); if(p>0) return p;
  } else {
    const s=symbol.toLowerCase()+'.us';
    const r=await fetch(`https://stooq.com/q/l/?s=${s}&f=sd2t2ohlcv&h&e=csv`);
    if(!r.ok) throw new Error(`stooq ${symbol} HTTP ${r.status}`);
    const lines=(await r.text()).trim().split('\n'); const cols=lines[1]?.split(',');
    const p=Number(cols?.[6]); if(p>0) return p; // Close column
  }
  throw new Error(`no price for ${symbol}`);
}
function loadState(f){ try{return JSON.parse(readFileSync(f,'utf8'))}catch{return {seq:0,tranche:0,history:{},peakEquity:0}} }
async function step(st){
  const [acct,pos]=await Promise.all([api(st.base,st.key,'/v1/account'),api(st.base,st.key,'/v1/positions')]);
  const equity=Number(acct.equity); if(!(equity>0)) throw new Error('equity unavailable');
  st.state.peakEquity=Math.max(st.state.peakEquity||0,equity);
  const dd=st.state.peakEquity?1-equity/st.state.peakEquity:0;
  const minsLeft=(st.end-Date.now())/60000;
  const flatten=minsLeft<=CONFIG.flattenBeforeMin;
  const positions=new Map((pos.items||[]).map(p=>[String(p.symbol),Number(p.qty||0)]));
  console.log(`[${new Date().toISOString()}] equity=${equity.toFixed(2)} dd=${(dd*100).toFixed(2)}% tranche=${st.state.tranche} minsLeft=${minsLeft.toFixed(0)} flatten=${flatten}`);
  for(const {symbol,weight} of CONFIG.symbols){
    const px=await price(symbol);
    const hist=st.state.history[symbol]||[]; hist.push(px); if(hist.length>48)hist.shift(); st.state.history[symbol]=hist;
    const qty=positions.get(symbol)||0, current=qty*px;
    let target=flatten?0:targetNotional(equity,weight,hist,st.state.tranche);
    if(dd>CONFIG.maxDrawdownFrac) target*=0.5; // de-risk, never martingale
    const delta=target-current;
    if(Math.abs(delta)<Math.max(5,equity*0.004)) continue;
    st.state.seq+=1;
    const req=delta>0
      ? {client_order_id:`mf1.${st.commit8}.${st.state.seq}`,symbol,asset_class:CONFIG.assetClass,side:'buy',type:'market',notional:delta.toFixed(2),time_in_force:CONFIG.tif}
      : {client_order_id:`mf1.${st.commit8}.${st.state.seq}`,symbol,asset_class:CONFIG.assetClass,side:'sell',type:'market',qty:Math.min(qty,Math.abs(delta)/px).toFixed(6),time_in_force:CONFIG.tif};
    if(req.side==='sell'&&!(Number(req.qty)>0)) continue;
    if(st.dry){console.log('DRY',JSON.stringify(req));continue;}
    const acc=await api(st.base,st.key,'/v1/orders',{method:'POST',body:JSON.stringify(req)});
    console.log(req.side,symbol,req.notional||req.qty,req.client_order_id,acc.order?.status||'accepted');
  }
  if(!flatten&&st.state.tranche<CONFIG.tranches) st.state.tranche+=1;
  writeFileSync(st.stateFile,JSON.stringify(st.state,null,2));
}
async function main(){
  const key=process.env.CT_API_KEY?.trim(); const commit8=(process.env.RACE_COMMIT8||'').trim().toLowerCase();
  if(!key) throw new Error('CT_API_KEY required'); if(!/^[0-9a-f]{8}$/.test(commit8)) throw new Error('RACE_COMMIT8 must be 8 hex');
  const stateFile=resolve(process.env.STATE_FILE||'.bot-state.json');
  const st={base:process.env.PREDICTED_API_URL||process.env.CT_API_URL||'https://api.predicted.gg',key,commit8,
    end:new Date(process.env.RACE_END_ISO||CONFIG.defaultEndIso).getTime(),dry:process.env.DRY_RUN==='1',
    stateFile,state:loadState(stateFile)};
  const poll=Math.max(60,Number(process.env.POLL_INTERVAL_SEC||300));
  while(true){ try{await step(st)}catch(e){console.error(new Date().toISOString(),e.message)}
    if(process.env.ONCE==='1')break; await new Promise(r=>setTimeout(r,poll*1000)); }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)
  main().catch(e=>{console.error(e.message);process.exit(1)});
