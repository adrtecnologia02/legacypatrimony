
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const root=__dirname,port=process.env.PORT||3000;
const allowed=new Set((process.env.ALLOWED_ORIGINS||'https://legacypatrimony.onrender.com').split(',').map(s=>s.trim()));
const hits=new Map();
const mime={'.html':'text/html; charset=utf-8','.jpg':'image/jpeg','.png':'image/png','.xml':'application/xml','.txt':'text/plain; charset=utf-8','.css':'text/css','.js':'text/javascript'};
function send(res,code,obj,origin){res.writeHead(code,{'Content-Type':'application/json','Access-Control-Allow-Origin':origin||'null','Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});res.end(JSON.stringify(obj));}
function clean(v,max=160){return typeof v==='string'?v.replace(/[<>\u0000-\u001f]/g,'').trim().slice(0,max):'';}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://x');const origin=req.headers.origin||'';
 if(url.pathname==='/api/health')return send(res,200,{ok:true,service:'legacy-crm-endpoint'},origin);
 if(url.pathname==='/api/lead'){
  if(req.method==='OPTIONS'){if(origin&&!allowed.has(origin))return send(res,403,{ok:false},origin);return send(res,204,{},origin);}
  if(req.method!=='POST')return send(res,405,{ok:false},origin);
  if(origin&&!allowed.has(origin))return send(res,403,{ok:false,error:'origin'},origin);
  const ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim();
  const now=Date.now(),arr=(hits.get(ip)||[]).filter(t=>now-t<60000);arr.push(now);hits.set(ip,arr);
  if(arr.length>10)return send(res,429,{ok:false,error:'rate_limit'},origin);
  let body='';for await(const c of req){body+=c;if(body.length>8192)return send(res,413,{ok:false},origin);}
  let d;try{d=JSON.parse(body)}catch{return send(res,400,{ok:false,error:'json'},origin)}
  if(d.website)return send(res,200,{ok:true},origin);
  if(d.consent!==true)return send(res,400,{ok:false,error:'consent'},origin);
  const lead={id:crypto.randomUUID(),receivedAt:new Date().toISOString(),tipo:clean(d.tipo,30)||'imovel',cod:clean(d.cod,20),titulo:clean(d.titulo),local:clean(d.local),preco:Number.isFinite(d.preco)?d.preco:null,nome:clean(d.nome,100),contato:clean(d.contato,100),interesse:clean(d.interesse,60),origem:clean(d.origem,60)||'site',idioma:clean(d.idioma,10),responsavel:'Raquel',etapa:'Página do anúncio'};
  if(lead.tipo==='imovel'&&!/^LP-\d{4}$/.test(lead.cod))return send(res,400,{ok:false,error:'cod'},origin);
  try{fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.appendFileSync(path.join(root,'data','leads.jsonl'),JSON.stringify(lead)+'\n');}catch(e){}
  if(process.env.CRM_WEBHOOK_URL){try{await fetch(process.env.CRM_WEBHOOK_URL,{method:'POST',headers:{'Content-Type':'application/json',...(process.env.CRM_WEBHOOK_TOKEN?{Authorization:'Bearer '+process.env.CRM_WEBHOOK_TOKEN}:{})},body:JSON.stringify(lead)});}catch(e){}}
  return send(res,201,{ok:true,id:lead.id},origin);
 }
 if(url.pathname==='/api/leads'){
  if(!process.env.ADMIN_TOKEN||req.headers.authorization!=='Bearer '+process.env.ADMIN_TOKEN)return send(res,401,{ok:false},origin);
  let rows=[];try{rows=fs.readFileSync(path.join(root,'data','leads.jsonl'),'utf8').trim().split('\n').filter(Boolean).map(x=>JSON.parse(x));}catch(e){}
  return send(res,200,{ok:true,leads:rows},origin);
 }
 let file=path.join(root,url.pathname==='/'?'index.html':decodeURIComponent(url.pathname));
 if(!file.startsWith(root)||!fs.existsSync(file)||fs.statSync(file).isDirectory())file=path.join(root,'index.html');
 res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'});
 fs.createReadStream(file).pipe(res);
});
server.listen(port,()=>console.log('Legacy site+CRM endpoint on',port));
