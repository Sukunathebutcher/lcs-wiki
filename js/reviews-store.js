/* Data layer. Uses your Supabase client (window.sb) when present; otherwise saves in this browser only. */
(function(){
var K='lk_reviews_v1',cache=null,S;
function def(){return{reviews:[],arcs:[{name:'HFW',summary:'',img:''}],settings:{}}}
function local(){try{var d=JSON.parse(localStorage.getItem(K))||def();d.settings=d.settings||{};return d}catch(e){return def()}}
function persist(){try{localStorage.setItem(K,JSON.stringify(cache));return Promise.resolve()}catch(e){return Promise.reject(new Error('Browser storage is full. Remove some images.'))}}
function db(p){return p.then(function(r){if(r&&r.error)throw r.error;return r})}
function sbq(){return window.sb}
function enc(i){return new Promise(function(res,rej){var pr=S.prefs(),s=Math.min(1,pr.w/i.width),c=document.createElement('canvas');c.width=Math.round(i.width*s);c.height=Math.round(i.height*s);c.getContext('2d').drawImage(i,0,0,c.width,c.height);
 if(S.mode==='browser'){try{return res(c.toDataURL('image/jpeg',pr.q))}catch(e){return rej(e)}}
 c.toBlob(function(b){var p='r/'+Date.now()+Math.random().toString(36).slice(2,6)+'.jpg',st=sbq().storage.from('review-images');
  st.upload(p,b,{contentType:'image/jpeg'}).then(function(x){if(x.error)return rej(x.error);res(st.getPublicUrl(p).data.publicUrl)})},'image/jpeg',pr.q)})}
S=window.Store={mode:'browser',
 get:function(){return cache||(cache=local())},
 ready:function(){
  if(!sbq()){cache=local();return Promise.resolve()}
  return Promise.resolve().then(function(){return Promise.all([sbq().from('lcs_chapter_reviews').select('slug,status,data'),sbq().from('lcs_review_arcs').select('label,summary,img,pos').order('pos'),sbq().from('lcs_review_settings').select('key,value')])}).then(function(a){
   if(a[0].error||a[1].error)throw(a[0].error||a[1].error);
   S.mode='database';var st={};(a[2].data||[]).forEach(function(x){st[x.key]=x.value});
   cache={reviews:a[0].data.map(function(r){return Object.assign({},r.data,{slug:r.slug,status:r.status})}),arcs:a[1].data.map(function(x){return{name:x.label,summary:x.summary||'',img:x.img||''}}),settings:st};
  }).catch(function(e){S.error=e;cache=local()})},
 saveReview:function(r){
  function up(){var d=S.get(),i=d.reviews.findIndex(function(x){return x.slug===r.slug});if(i<0)d.reviews.push(r);else d.reviews[i]=r}
  if(S.mode==='browser'){up();return persist()}
  return db(sbq().from('lcs_chapter_reviews').upsert({slug:r.slug,status:r.status,pos:r.chapter,data:r})).then(up)},
 deleteReview:function(slug){
  function rm(){var d=S.get();d.reviews=d.reviews.filter(function(x){return x.slug!==slug})}
  if(S.mode==='browser'){rm();return persist()}
  return db(sbq().from('lcs_chapter_reviews').delete().eq('slug',slug)).then(rm)},
 addArc:function(a){
  function up(){S.get().arcs.push(a)}
  if(S.mode==='browser'){up();return persist()}
  return db(sbq().from('lcs_review_arcs').upsert({key:slugify(a.name),label:a.name,summary:a.summary,img:a.img||'',pos:S.get().arcs.length})).then(up)},
 removeArc:function(name){
  function rm(){var d=S.get();d.arcs=d.arcs.filter(function(x){return x.name!==name})}
  if(S.mode==='browser'){rm();return persist()}
  return db(sbq().from('lcs_review_arcs').delete().eq('key',slugify(name))).then(rm)},
 saveSetting:function(k,v){
  function up(){S.get().settings[k]=v}
  if(S.mode==='browser'){up();return persist()}
  return db(sbq().from('lcs_review_settings').upsert({key:k,value:v})).then(up)},
 prefs:function(){try{return Object.assign({w:1200,q:.8},JSON.parse(localStorage.getItem('lk_img_prefs')))}catch(e){return{w:1200,q:.8}}},
 setPrefs:function(p){try{localStorage.setItem('lk_img_prefs',JSON.stringify(p))}catch(e){}},
 upload:function(f){return new Promise(function(res,rej){var r=new FileReader();r.onload=function(){var i=new Image();i.onerror=function(){rej(new Error('That file is not an image.'))};i.onload=function(){enc(i).then(res,rej)};i.src=r.result};r.readAsDataURL(f)})},
 reprocess:function(u){return new Promise(function(res,rej){var i=new Image();i.crossOrigin='anonymous';i.onerror=function(){rej(new Error('Could not read that image. Upload it again instead.'))};i.onload=function(){enc(i).then(res,rej)};i.src=u})},
 /* team access (database only) */
 rpc:function(n,a){return sbq().rpc(n,a||{}).then(function(r){if(r.error)throw r.error;return r.data})},
 role:function(){if(!sbq())return Promise.resolve('owner');return sbq().rpc('lcs_my_role').then(function(r){return r.error?'unknown':r.data})},
 team:function(){return Promise.all([sbq().from('lcs_review_admins').select('user_id,email'),sbq().from('lcs_review_invites').select('id,token,note,contact_email,contact_phone,status,requester_email,expires_at').order('created_at',{ascending:false})]).then(function(a){if(a[0].error||a[1].error)throw(a[0].error||a[1].error);return{admins:a[0].data,invites:a[1].data}})}
};
window.esc=function(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})};
window.slugify=function(s){return String(s).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')};
window.pubReviews=function(){return S.get().reviews.filter(function(r){return r.status==='published'}).sort(function(a,b){return b.chapter-a.chapter})};
window.reviewLink=function(r){return 'chapter-review.html?slug='+encodeURIComponent(r.slug)};
window.stars=function(v){v=parseFloat(v);return isNaN(v)?'':'<span class="stars" style="--v:'+v+'" role="img" aria-label="'+v+' out of 5"></span>'};
window.mins=function(r){return Math.max(1,Math.round(((r.recap||'')+' '+(r.analysis||'')).split(/\s+/).length/200))};
window.fmtDate=function(d){var x=new Date(d+'T00:00:00');return isNaN(x)?esc(d):x.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})};
})();
