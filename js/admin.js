(function(){
var d=Store.get(),cur=null,hero='',gal=[],$=function(i){return document.getElementById(i)};
function msg(t){$('msg').textContent=t}
function persist(){try{Store.put(d);return true}catch(e){msg('Could not save: browser storage is full. Remove some images.');return false}}
function shrink(f,cb){var r=new FileReader();r.onload=function(){var i=new Image();i.onload=function(){var s=Math.min(1,1200/i.width),c=document.createElement('canvas');c.width=i.width*s;c.height=i.height*s;c.getContext('2d').drawImage(i,0,0,c.width,c.height);cb(c.toDataURL('image/jpeg',.8))};i.src=r.result};r.readAsDataURL(f)}
function list(){var f=$('flt').value;$('list').innerHTML=d.reviews.filter(function(r){return!f||r.status===f}).sort(function(a,b){return b.chapter-a.chapter}).map(function(r){return '<button type="button" class="item" data-id="'+r.id+'"'+(cur&&cur.id===r.id?' aria-current="true"':'')+'>Ch. '+esc(r.chapter)+' '+esc(r.title)+'<small>'+r.status+'</small></button>'}).join('')||'<div class="empty">No reviews yet. Start with New review.</div>'}
function arcs(){$('arc').innerHTML=d.arcs.map(function(a){return '<option>'+esc(a.name)+'</option>'}).join('');$('arcs').innerHTML=d.arcs.map(function(a,i){return '<div class="item">'+esc(a.name)+'<small><a href="#" data-rm="'+i+'">Remove</a></small></div>'}).join('')}
function thumbs(){$('heroBox').innerHTML=hero?'<div><img src="'+esc(hero)+'" alt=""><button type="button" data-h="1" aria-label="Remove top image">x</button></div>':'';$('galBox').innerHTML=gal.map(function(u,i){return '<div><img src="'+esc(u)+'" alt=""><button type="button" data-g="'+i+'" aria-label="Remove image">x</button></div>'}).join('')}
function load(r){cur=r;var o=r||{};hero=o.hero||'';gal=(o.gallery||[]).slice();$('ch').value=o.chapter==null?'':o.chapter;$('ti').value=o.title||'';$('dt').value=o.date||new Date().toISOString().slice(0,10);$('arc').value=o.arc||(d.arcs[0]||{}).name||'';$('st').value=o.status||'draft';$('recap').value=o.recap||'';$('take').value=o.take||'';$('score').value=o.score==null?'':o.score;$('arch').textContent=o.status==='archived'?'Unarchive':'Archive';$('arch').disabled=$('del').disabled=!r;msg('');thumbs();list()}
$('new').onclick=function(){load(null)};$('flt').onchange=list;
$('list').onclick=function(e){var b=e.target.closest('[data-id]');if(b)load(d.reviews.filter(function(r){return r.id===b.dataset.id})[0])};
$('heroFile').onchange=function(e){if(e.target.files[0])shrink(e.target.files[0],function(u){hero=u;thumbs()});e.target.value=''};
$('galFile').onchange=function(e){Array.prototype.forEach.call(e.target.files,function(f){shrink(f,function(u){gal.push(u);thumbs()})});e.target.value=''};
$('heroBox').onclick=function(e){if(e.target.dataset.h){hero='';thumbs()}};
$('galBox').onclick=function(e){if(e.target.dataset.g!=null){gal.splice(+e.target.dataset.g,1);thumbs()}};
function read(){return{chapter:+$('ch').value,title:$('ti').value.trim(),arc:$('arc').value,date:$('dt').value,status:$('st').value,hero:hero,recap:$('recap').value,take:$('take').value,score:$('score').value,gallery:gal}}
$('save').onclick=function(){var o=read();if($('ch').value===''||!o.title){msg('Enter a chapter number and a title.');return}
 o.slug='chapter-'+o.chapter;if(d.reviews.some(function(r){return r.slug===o.slug&&(!cur||r.id!==cur.id)})){msg('Chapter '+o.chapter+' already has a review. Edit that one instead.');return}
 if(cur)Object.assign(cur,o);else{o.id='r'+Date.now();d.reviews.push(o);cur=o}
 if(persist()){load(cur);msg('Saved.')}};
$('arch').onclick=function(){if(!cur)return;cur.status=cur.status==='archived'?'published':'archived';if(persist()){load(cur);msg(cur.status==='archived'?'Archived.':'Unarchived and published.')}};
$('del').onclick=function(){if(!cur||!confirm('Delete this review permanently?'))return;d.reviews=d.reviews.filter(function(r){return r.id!==cur.id});if(persist()){load(null);msg('Deleted.')}};
$('addArc').onclick=function(){var n=$('an').value.trim();if(!n)return;if(d.arcs.some(function(a){return a.name===n}))return;d.arcs.push({name:n,summary:$('as').value.trim()});$('an').value=$('as').value='';persist();arcs()};
$('arcs').onclick=function(e){var i=e.target.dataset.rm;if(i==null)return;e.preventDefault();var a=d.arcs[i];if(d.reviews.some(function(r){return r.arc===a.name})){msg('Move or delete the reviews in "'+a.name+'" before removing it.');return}d.arcs.splice(i,1);persist();arcs()};
arcs();load(null);
})();
