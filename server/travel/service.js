'use strict';
// 独立于工具箱账号。仅监听回环地址，邀请凭证与高德 Key 由 systemd 提供。
const http = require('node:http');
const {timingSafeEqual} = require('node:crypto');
const {DatabaseSync} = require('node:sqlite');
const {changePlans,normalizePlans} = require('./plans.js');
const {TRIP_INVITE, AMAP_KEY, STATE_DIRECTORY, PORT = '3186'} = process.env;
if (!TRIP_INVITE || !/^[\w-]{43}$/.test(TRIP_INVITE) || !AMAP_KEY || !STATE_DIRECTORY) throw Error('Missing travel configuration');
const auth = Buffer.from('Bearer ' + TRIP_INVITE);
const db = new DatabaseSync(STATE_DIRECTORY + '/trip.sqlite');
db.exec(`CREATE TABLE IF NOT EXISTS trip(id INTEGER PRIMARY KEY CHECK(id=1), rev INTEGER, data TEXT);
INSERT OR IGNORE INTO trip VALUES(1,0,'{"custom":[],"deleted":[],"visited":[],"overrides":{},"plans":[]}')`);
const read = db.prepare('SELECT rev,data FROM trip WHERE id=1');
const save = db.prepare('UPDATE trip SET data=?,rev=rev+1 WHERE id=1 AND rev=?');
const defaults = new Set(['tiananmen','forbidden-city','temple-of-heaven','shichahai','beihai','798','namoc','wangfujing','sanlitun','shougang']);
const categories = ['风景名胜','科教文化','餐饮美食','购物商圈','住宿酒店','休闲娱乐','交通出行','其他地点'];
function check(valid, message='请求格式错误', code=400) {
  if (!valid) throw Object.assign(new Error(message),{status:code});
}
function coords(lng,lat) {
  check(Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng)<=180 && Math.abs(lat)<=90,'无效坐标');
  return lng.toFixed(6)+','+lat.toFixed(6);
}
function place(p) {
  check(p && typeof p.id==='string' && /^amap_[a-zA-Z0-9_-]{1,60}$/.test(p.id));
  check(categories.includes(p.category) && typeof p.icon==='string' && /^[a-z-]{1,24}$/.test(p.icon));
  coords(p.lng,p.lat);
  const result = {id:p.id,lat:p.lat,lng:p.lng,category:p.category,icon:p.icon,isCustom:true,mondayClosed:!!p.mondayClosed};
  for (const k of ['name','address','subLabel','metro','hours','tip']) {
    check(typeof p[k]==='string');
    result[k]=p[k].trim().slice(0,k==='name'?140:700);
  }
  result.note=typeof p.note==='string' ? p.note.trim().slice(0,300) : '';
  check(result.name);
  return result;
}
// 补齐旧数据缺少的字段。
function load(data) {
  const s=JSON.parse(data);
  if (!s.overrides || typeof s.overrides !== 'object' || Array.isArray(s.overrides)) s.overrides={};
  return {...s,plans:normalizePlans(s.plans),hotel:s.hotel||'',trash:s.trash||[]};
}
// 回收记录只供撤销删除使用，不发给页面。
function view(rev,{trash,...s}) { return {rev,...s}; }
const TRASH_LIMIT=20;
// 每次只应用单个操作。整个读写段同步执行，删除、重置和恢复要求最新版本。
function change(b) {
  const {rev,data}=read.get();
  const s=load(data);
  const id=b.id;
  const exists=defaults.has(id)?!s.deleted.includes(id):s.custom.some(p=>p.id===id);
  if (['edit','remove','reset','restore','plan_edit','plan_remove','plan_remove_day'].includes(b.action)) check(rev===b.rev,'地图刚有更新，请确认后重试',409);
  switch(b.action) {
    case 'add': {
      const p=place(b.place);
      check(!s.custom.some(x=>x.id===p.id || x.name===p.name),'地点已存在',409);
      check(s.custom.length<500,'地点数量已达上限');
      s.custom.push(p); break;
    }
    case 'visit':
      check(typeof b.done==='boolean');
      check(exists,'该地点已删除',409);
      if (b.done && !s.visited.includes(id)) s.visited.push(id);
      if (!b.done) s.visited=s.visited.filter(x=>x!==id);
      break;
    case 'edit': {
      check(exists,'该地点已删除',409);
      check(typeof b.name==='string' && b.name.trim(),'地点名称不能为空');
      check(typeof b.note==='string','备注格式错误');
      // 空字符串表示自动识别；旧页面不传图标，保留原来的选择。
      check(b.icon===undefined || (typeof b.icon==='string' && /^[a-z-]{0,24}$/.test(b.icon)),'图标格式错误');
      const icon=b.icon===undefined?{}:{iconChoice:b.icon};
      const name=b.name.trim().slice(0,140);
      const note=b.note.trim().slice(0,300);
      const duplicate=s.custom.some(p=>p.id!==id && p.name===name);
      check(!duplicate,'已有同名地点，请换一个名称',409);
      if (defaults.has(id)) s.overrides[id]={...(s.overrides[id]||{}),name,note,...icon};
      else {
        s.custom=s.custom.map(p=>p.id===id?{...p,name,note,...icon}:p);
      }
      break;
    }
    case 'hotel':
      check(id==='' || exists,'该地点已删除',409);
      s.hotel=id; break;
    case 'remove': {
      check(exists,'该地点已删除',409);
      const index=s.custom.findIndex(p=>p.id===id);
      const record={id,index,place:s.custom[index],override:s.overrides[id],visited:s.visited.includes(id),hotel:s.hotel===id};
      s.trash=[...s.trash.filter(x=>x.id!==id),record].slice(-TRASH_LIMIT);
      if (record.hotel) s.hotel='';
      if (defaults.has(id)) s.deleted.push(id);
      else s.custom=s.custom.filter(p=>p.id!==id);
      delete s.overrides[id];
      s.visited=s.visited.filter(x=>x!==id);
      break;
    }
    case 'undo_remove': {
      const record=s.trash.find(x=>x.id===id);
      check(record && !exists,'该地点已恢复或无法撤销',409);
      if (record.place) {
        check(!s.custom.some(p=>p.name===record.place.name),'已有同名地点，无法撤销',409);
        check(s.custom.length<500,'地点数量已达上限');
        s.custom=s.custom.toSpliced(record.index,0,record.place);
      } else s.deleted=s.deleted.filter(x=>x!==id);
      if (record.override) s.overrides[id]=record.override;
      if (record.visited) s.visited=[...s.visited,id];
      if (record.hotel && !s.hotel) s.hotel=id;
      s.trash=s.trash.filter(x=>x.id!==id);
      break;
    }
    case 'reset': s.visited=[]; break;
    case 'restore': s.deleted=[]; break;
    case 'plan_add': case 'plan_edit': case 'plan_remove': case 'plan_toggle': case 'plan_move':
    case 'plan_remove_day': case 'plan_restore_day':
      s.plans=changePlans(s.plans,b); break;
    default: check(false);
  }
  check(save.run(JSON.stringify(s),rev).changes===1,'请刷新重试',409);
  return view(rev+1,s);
}
let requests=[];
async function amap(b) {
  requests=requests.filter(t=>Date.now()-t<60000);
  check(requests.length<100,'查询过于频繁，请稍后再试',429);
  requests.push(Date.now());
  let path, params;
  switch (b.kind) {
    case 'search': case 'fallback': {
      check(typeof b.q==='string' && b.q.trim() && b.q.length<=100,'搜索词请控制在 100 个字以内');
      const v5=b.kind==='search';
      path=v5?'v5/place/text':'v3/place/text';
      params=v5?{region:'北京',city_limit:true,page_size:8,show_fields:'business'}:{city:'北京',citylimit:true,offset:8,extensions:'all'};
      params.keywords=b.q.trim(); break;
    }
    case 'metro': case 'bus': {
      path='v3/place/around';
      const metro=b.kind==='metro';
      params={location:coords(b.lng,b.lat),types:metro?'150500':'150700',radius:metro?1500:800,offset:metro?3:2,sortrule:'distance'};
      break;
    }
    case 'route':
      path='v3/direction/transit/integrated';
      params={origin:coords(b.from?.lng,b.from?.lat),destination:coords(b.to?.lng,b.to?.lat),city:'北京',cityd:'北京',strategy:0};
      break;
    default: check(false);
  }
  try {
    const url = new URL('https://restapi.amap.com/'+path);
    url.search = new URLSearchParams({...params,key:AMAP_KEY});
    const r=await fetch(url,{signal:AbortSignal.timeout(9500),redirect:'error'});
    if(!r.ok) throw Error();
    const data=await r.json();
    if(data.status!=='1') return {status:'0',info:String(data.info||'查询失败').slice(0,80)};
    return b.kind==='route'?{status:'1',route:data.route}:{status:'1',pois:data.pois};
  } catch { check(false,'高德暂时无法连接，请稍后重试',502); }
}
http.createServer(async (req,res)=>{
  res.setHeader('Access-Control-Allow-Origin','https://tools.gimago.cn');
  res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age','3600');
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  function send(code,value) { res.writeHead(code); res.end(JSON.stringify(value)); }
  try {
    if (req.method==='OPTIONS') return send(204,null);
    const token=Buffer.from(req.headers.authorization||'');
    check(token.length===auth.length && timingSafeEqual(token,auth),'邀请链接无效或已更换',401);
    check(req.method==='POST' && req.headers['content-type']?.startsWith('application/json'));
    let raw='';
    req.setEncoding('utf8');
    for await(const part of req){ raw+=part; check(raw.length<=16384); }
    let b;
    try { b=JSON.parse(raw); } catch { check(false); }
    check(b && typeof b==='object');
    switch(req.url){
      case '/api/travel/state': {
        const {rev,data}=read.get();
        if (b.rev===rev) return send(200,{rev});
        return send(200,view(rev,load(data)));
      }
      case '/api/travel/change': return send(200,change(b));
      case '/api/travel/amap': return send(200,await amap(b));
      default: return send(404,{error:'无效请求'});
    }
  } catch(e) { send(e.status||500,{error:e.status?e.message:'保存或读取失败，请稍后重试'}); }
}).listen(Number(PORT),'127.0.0.1');
