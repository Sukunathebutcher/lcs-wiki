Store.ready().then(function(){
var d=Store.get(),S=d.settings||{},R=pubReviews(),arc='',$=function(i){return document.getElementById(i)};
function img(r,c){return r.hero?'<img class="'+(c||'')+'" style="object-position:'+({top:'center top',bottom:'center bottom'}[r.heroPos]||'center')+'" src="'+esc(r.hero)+'" alt="" loading="lazy">':'<div class="rv-ph '+(c||'')+'" aria-hidden="true"></div>'}
function avg(x){var n=x.map(function(r){return parseFloat(r.score)}).filter(function(v){return!isNaN(v)});return n.length?Math.round(n.reduce(function(a,b){return a+b})/n.length*10)/10:''}
function rate(v){return v===''||v==null?'':'<span class="rv-rate">'+stars(v)+' '+esc(v)+' / 5</span>'}
$('rv-banner').innerHTML=(S.banner?'<img class="rv-banner__img" src="'+esc(S.banner)+'" alt="">':'')+'<div class="wrap rv-banner__in"><p class="rv-kicker">LOOKISM</p><h1>'+esc(S.title||'Chapter Reviews')+'</h1><p>'+esc(S.lead||'In-depth reviews, analysis and breakdowns of every chapter.')+'</p></div>';
var l=R[0];
$('rv-latest').innerHTML=l?'<a class="rv-latest" href="'+reviewLink(l)+'"><div class="rv-media">'+img(l)+'</div><div class="rv-latest__body"><span class="rv-pill">Chapter '+esc(l.chapter)+'</span><h3>'+esc(l.title)+'</h3><p class="rv-tag">'+esc(l.tagline||'')+'</p><p class="rv-meta"><span>'+fmtDate(l.date)+'</span><span>'+mins(l)+' min read</span>'+rate(l.score)+'</p></div></a>':'<div class="empty">No reviews published yet.</div>';
$('rv-arcsum').innerHTML=d.arcs.map(function(a){var x=R.filter(function(r){return r.arc===a.name});return '<button type="button" class="rv-arc" data-arc="'+esc(a.name)+'"><div class="rv-media">'+(a.img?'<img src="'+esc(a.img)+'" alt="" loading="lazy">':'<div class="rv-ph"></div>')+'<span class="rv-badge">'+esc(a.name)+' Arc</span></div><div class="rv-arc__body"><b>'+esc(a.name)+' Arc</b><span>'+esc(a.summary||'Summary')+'</span>'+rate(avg(x))+'</div></button>'}).join('');
$('rv-byarc').innerHTML=d.arcs.map(function(a){var n=R.filter(function(r){return r.arc===a.name}).length;return '<button type="button" class="rv-arc rv-arc--s" data-arc="'+esc(a.name)+'"><div class="rv-media">'+(a.img?'<img src="'+esc(a.img)+'" alt="" loading="lazy">':'<div class="rv-ph"></div>')+'</div><div class="rv-arc__body"><b>'+esc(a.name)+' Arc</b><span>'+n+' review'+(n==1?'':'s')+'</span></div></button>'}).join('');
$('rv-side-arcs').innerHTML=d.arcs.map(function(a){return '<button type="button" data-arc="'+esc(a.name)+'">'+esc(a.name)+'<span aria-hidden="true">&rsaquo;</span></button>'}).join('');
function table(){var x=R.filter(function(r){return!arc||r.arc===arc});
 $('rv-note').innerHTML=arc?'Showing the '+esc(arc)+' arc <button type="button" class="rv-linkbtn" data-arc="">Show all</button>':'';
 $('rv-rows').innerHTML=x.map(function(r){return '<tr><td>'+esc(r.chapter)+'</td><td><a href="'+reviewLink(r)+'">'+esc(r.title)+'</a></td><td>'+esc(r.arc)+'</td><td>'+fmtDate(r.date)+'</td><td>'+rate(r.score)+'</td></tr>'}).join('')||'<tr><td colspan="5">No reviews here yet.</td></tr>'}
document.querySelector('.rvh').addEventListener('click',function(e){var b=e.target.closest('[data-arc]');if(!b)return;arc=b.dataset.arc;table();$('all').scrollIntoView({behavior:'smooth'})});
table();
});
