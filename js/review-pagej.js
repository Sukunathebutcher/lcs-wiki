(function(){
var slug=new URLSearchParams(location.search).get('slug'),R=pubReviews().sort(function(a,b){return a.chapter-b.chapter}),
i=R.findIndex(function(r){return r.slug===slug}),r=R[i],box=document.getElementById('review');
if(!r){box.innerHTML='<div class="empty">This review was not found. <a href="chapter-reviews.html">Back to all reviews</a></div>';return}
document.title='Chapter '+r.chapter+': '+r.title;
var body=(r.recap||'').split(/\n\s*\n/).map(function(p){p=p.trim();if(!p)return'';var m=p.match(/^img:\s*(\S+)/);return m?'<figure><img src="'+esc(m[1])+'" alt=""></figure>':'<p>'+esc(p).replace(/\n/g,'<br>')+'</p>'}).join('');
var g=(r.gallery||[]).map(function(u){return '<a href="'+esc(u)+'" target="_blank" rel="noopener"><img src="'+esc(u)+'" alt="" loading="lazy"></a>'}).join('');
function nav(x,t){return x?'<a class="btn btn--ghost btn--sm" href="'+reviewLink(x)+'">'+t+'</a>':'<span></span>'}
box.innerHTML='<p class="crumbs"><a href="chapter-reviews.html">Chapter Reviews</a> / '+esc(r.arc)+' arc / Chapter '+esc(r.chapter)+'</p>'+
'<header class="rv-head"><p class="label">Chapter '+esc(r.chapter)+'</p><h1 class="display title-xl">'+esc(r.title)+'</h1><p>'+esc(r.arc)+' arc &middot; '+esc(r.date)+'</p></header>'+
(r.hero?'<img class="rv-hero" src="'+esc(r.hero)+'" alt="">':'<div class="img-ph rv-hero" role="img" aria-label="No image yet"><span class="img-ph__label">Image placeholder</span></div>')+
'<div class="rv-body"><h2 class="section-head__title">What happens</h2>'+body+
(r.take?'<aside class="take panel" aria-label="Admin review"><h3 class="section-head__title">My take'+(r.score!==''&&r.score!=null?' &middot; '+esc(r.score)+'/10':'')+'</h3><p>'+esc(r.take).replace(/\n/g,'<br>')+'</p></aside>':'')+
(g?'<h2 class="section-head__title" style="margin-top:28px">Gallery</h2><div class="gallery">'+g+'</div>':'')+
'<div class="rv-nav">'+nav(R[i-1],'Previous chapter')+nav(R[i+1],'Next chapter')+'</div></div>';
})();
