// Uçtan uca duman testi — gerçek PostgreSQL gerekir (genişletilmiş şema pg-mem'de çalışmaz).
// Kullanım: TEST_DATABASE_URL=postgresql://postgres@localhost/talep_test npm test
// UYARI: Boş bir test veritabanı kullanın; test kayıt ekler.
const P = require('path').join(__dirname, '..') + '/';
if (!process.env.TEST_DATABASE_URL) { console.log('TEST_DATABASE_URL tanımlı değil, test atlandı.'); process.exit(0); }
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.IT_PASSWORD = 'itpw'; process.env.USER_PASSWORD = 'upw';
const {createPool}=require(P+'lib/db'); const {createApp}=require(P+'app'); const {bootstrap}=require(P+'lib/bootstrap');
const assert=require('assert');
(async()=>{
 const pool=createPool();
 await bootstrap(pool);
 const srv=createApp(pool,{secret:'s'}).listen(0); const base='http://localhost:'+srv.address().port;
 const login=async(u,p)=>{const r=await fetch(base+'/login',{method:'POST',redirect:'manual',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:`username=${u}&password=${p}`});return {cookie:(r.headers.get('set-cookie')||'').split(';')[0]};};
 const users={it:await login('ayse.demir','itpw'),admin:await login('can.inci','itpw'),yonetici:await login('burak.sahin','upw'),magaza:await login('elif.arslan','upw'),depo:await login('murat.celik','upw')};
 let fails=0;
 const get=async(u,p,exp)=>{const r=await fetch(base+p,{headers:users[u],redirect:'manual'});const t=await r.text();const ok=Array.isArray(exp)?exp.includes(r.status):r.status===exp;if(!ok){fails++;console.log('FAIL',u,p,r.status,'expected',exp,t.slice(0,200).replace(/\s+/g,' '))}return {r,t};};
 const pages=['/','/dashboard','/kb','/kb/outlook-eposta-imzasi-ekleme','/kb/new','/search','/search?q=TM-1','/search?status=A%C3%A7%C4%B1k&priority=Acil&sla=breached','/search/export.csv?q=a','/tickets/new','/tickets/1','/tickets/1/edit','/assets','/admin'];
 const exp={it:[200,200,200,200,200,200,200,200,200,200,200,200,200,403],admin:Array(14).fill(200),yonetici:[200,200,200,200,403,200,200,200,200,200,[200,404],403,403,403],magaza:[200,403,200,200,403,200,200,200,200,200,404,403,403,403]};
 for(const u of Object.keys(exp)) for(let i=0;i<pages.length;i++) await get(u,pages[i],exp[u][i]);
 const apis=['/api/categories','/api/categories/1/fields','/api/locations','/api/departments','/api/agents','/api/users','/api/canned-responses','/api/kb/articles?limit=5','/api/kb/search?q=yazıcı çalışmıyor','/api/kb/popular','/api/kb/helpful','/api/kb/stats','/api/assets','/api/assets/1','/api/assets/1/tickets','/api/assets/export','/api/tickets/1/attachments','/api/tickets/1/internal-notes','/api/tickets/1/sla','/api/tickets/1/similar','/api/tickets/1/audit','/api/tickets/1/time','/api/tickets/1/assets','/api/sla/policies','/api/integrations','/api/reports/dashboard','/api/audit'];
 for(const p of apis) await get('admin',p,200);
 // permissions on API for regular user
 for (const [p,e] of [['/api/tickets/1/internal-notes',403],['/api/users',403],['/api/integrations',403],['/api/tickets/1/attachments',404],['/api/kb/search?q=yazici',200],['/api/reports/dashboard',403]]) await get('magaza',p,e);
 const kbr=await (await fetch(base+'/api/kb/search?q='+encodeURIComponent('Yazıcı çalışmıyor'),{headers:users.magaza})).json(); console.log('KB suggest:',kbr.map(a=>a.title));
 const dash=await (await fetch(base+'/api/reports/dashboard',{headers:users.admin})).json(); console.log('dash keys',Object.keys(dash), dash.sla, dash.alerts.length);
 // create ticket as magaza via multipart with file
 const cats=await (await fetch(base+'/api/categories',{headers:users.magaza})).json();
 const hw=cats.find(c=>c.name==='Donanım'); const pos=hw.subcategories.find(s=>s.name==='POS Cihazı');
 let fd=new FormData(); fd.append('title','Kasa POS çalışmıyor'); fd.append('category_id',hw.id); fd.append('priority','Acil'); fd.append('description','Kanyon mağazada POS cihazı bağlantı hatası veriyor, ödeme alınamıyor.');
 let r=await fetch(base+'/tickets',{method:'POST',body:fd,headers:{...users.magaza,'X-Requested-With':'fetch'}}); let j=await r.json(); console.log('missing sub ->',r.status,JSON.stringify(j));
 fd.append('subcategory_id',pos.id); fd.append('location','Kanyon');
 fd.append('attachments',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64')],{type:'image/png'}),'hata ekranı.png');
 fd.append('attachments',new Blob(['ERR 42 timeout'],{type:'text/plain'}),'pos.log');
 r=await fetch(base+'/tickets',{method:'POST',body:fd,headers:{...users.magaza,'X-Requested-With':'fetch'}}); j=await r.json(); console.log('create ->',r.status,JSON.stringify(j));
 const id=j.id;
 const row=(await pool.query('select status,priority,category,subcategory_id,department,location,first_response_due,due_date from tickets where id=$1',[id])).rows[0]; console.log('row',JSON.stringify(row));
 const att=(await pool.query('select id,original_name,mime_type,file_size,length(data) l from attachments where ticket_id=$1',[id])).rows; console.log('att',JSON.stringify(att));
 // download access
 await get('magaza','/attachments/'+att[0].id,200); await get('depo','/attachments/'+att[0].id,404); await get('it','/attachments/'+att[0].id,200);
 // manager sees (same department)
 await get('yonetici','/tickets/'+id,200); await get('depo','/tickets/'+id,404);
 // detail page as IT shows zimmetli
 let {t}=await get('it','/tickets/'+id,200); console.log('zimmet POS shown:',t.includes('TROY-POS-001'), 'hata ekranı:',t.includes('hata ekranı.png'));
 // internal note
 r=await fetch(base+`/api/tickets/${id}/internal-notes`,{method:'POST',headers:{...users.it,'Content-Type':'application/json'},body:JSON.stringify({note:'IP 10.0.5.21 <script>'})}); console.log('note',r.status);
 const msgsUser=await (await fetch(base+`/tickets/${id}/messages`,{headers:users.magaza})).json(); console.log('user sees internal?',JSON.stringify(msgsUser).includes('10.0.5.21'));
 // take, status Bilgi Bekleniyor, user reply with file -> back to İşlemde
 await fetch(base+`/tickets/${id}/take`,{method:'POST',headers:users.it,redirect:'manual'});
 await fetch(base+`/tickets/${id}/status`,{method:'POST',headers:{...users.it,'Content-Type':'application/x-www-form-urlencoded'},body:'status='+encodeURIComponent('Bilgi Bekleniyor'),redirect:'manual'});
 fd=new FormData(); fd.append('body','Seri no ekte'); fd.append('files',new Blob(['a;b'],{type:'text/csv'}),'liste.csv');
 r=await fetch(base+`/tickets/${id}/messages`,{method:'POST',body:fd,headers:users.magaza}); j=await r.json(); console.log('msg w/ file',r.status,JSON.stringify(j.message&&j.message.files));
 await fetch(base+`/tickets/${id}/team`,{method:'POST',headers:{...users.it,'Content-Type':'application/x-www-form-urlencoded'},body:'team='+encodeURIComponent('Mağaza Operasyon'),redirect:'manual'});
 await fetch(base+`/tickets/${id}/assets`,{method:'POST',headers:{...users.it,'Content-Type':'application/x-www-form-urlencoded'},body:'asset_id=3',redirect:'manual'});
 const tk=(await pool.query('select status,team,assignee_id,first_response_at from tickets where id=$1',[id])).rows[0]; console.log('after flow',JSON.stringify(tk));
 const aud=(await pool.query('select action,old_value,new_value from audit_logs where ticket_id=$1 order by id',[id])).rows; console.log('audit',aud.map(a=>a.action+':'+(a.old_value||'')+'→'+(a.new_value||'')).join(' | '));
 const notifs=(await pool.query("select u.username,n.text from notifications n join users u on u.id=n.user_id where ticket_id=$1 order by n.id",[id])).rows; console.log('notifs',notifs.length, notifs.slice(0,4).map(n=>n.username+': '+n.text).join(' || '));
 // bulk
 r=await fetch(base+'/search/bulk',{method:'POST',headers:{...users.it,'Content-Type':'application/x-www-form-urlencoded'},body:`ids=2&ids=3&action=priority&priority=Y%C3%BCksek&back=q%3Da`,redirect:'manual'}); console.log('bulk',r.status,r.headers.get('location'));
 // saved search
 r=await fetch(base+'/search/save',{method:'POST',headers:{...users.it,'Content-Type':'application/x-www-form-urlencoded'},body:`name=Acil&params=${encodeURIComponent('priority=Acil')}`,redirect:'manual'}); console.log('save',r.status);
 // KB create + vote
 r=await fetch(base+'/kb',{method:'POST',headers:{...users.it,'Content-Type':'application/x-www-form-urlencoded'},body:'title=Barkod+okuyucu+okumuyor&content=%23+Adim%0A1.+Kabloyu+kontrol+edin%0A2.+**Yeniden**+baslatin&is_published=on&tags=barkod',redirect:'manual'}); console.log('kb create',r.status,r.headers.get('location'));
 r=await fetch(base+'/kb/barkod-okuyucu-okumuyor/vote',{method:'POST',headers:{...users.magaza,'Content-Type':'application/x-www-form-urlencoded'},body:'helpful=yes',redirect:'manual'}); console.log('vote',r.status);
 // admin API: create user, sla, integration
 r=await fetch(base+'/api/users',{method:'POST',headers:{...users.admin,'Content-Type':'application/json'},body:JSON.stringify({username:'test1',full_name:'Test Kişi',role:'manager',password:'123456',department:'Depo'})}); console.log('user create',r.status);
 r=await fetch(base+'/api/sla/policies',{method:'POST',headers:{...users.admin,'Content-Type':'application/json'},body:JSON.stringify({name:'X',priority:'Düşük',first_response_minutes:60,resolution_minutes:600,work_hours_only:true})}); console.log('sla create',r.status);
 r=await fetch(base+'/api/integrations',{method:'POST',headers:{...users.admin,'Content-Type':'application/json'},body:JSON.stringify({name:'Teams',type:'teams',webhook_url:'https://example.invalid/hook',triggers:['ticket_created','sla_breach']})}); console.log('integration create',r.status, await r.text().then(x=>x.slice(0,80)));
 r=await fetch(base+'/api/categories',{method:'POST',headers:{...users.admin,'Content-Type':'application/json'},body:JSON.stringify({name:'Kamera',parent_id:hw.id})}); console.log('cat create',r.status);
 // SLA monitor
 const mon=require(P+'lib/sla-monitor'); console.log('sla alerts sent', await mon.checkOnce(pool), 'second run', await mon.checkOnce(pool));
 console.log(fails ? '✗ ' + fails + ' kontrol başarısız' : '✓ Tüm kontroller geçti');
 if (fails) process.exitCode = 1;
 srv.close(); await pool.end(); process.exit(process.exitCode || 0);
})().catch(e=>{console.error('E2E ERR',e);process.exit(1)});
