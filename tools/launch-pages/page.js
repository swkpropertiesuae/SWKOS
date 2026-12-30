(function(){
'use strict';
var D=JSON.parse(document.getElementById('d').textContent),$=function(s,r){return(r||document).querySelector(s)},$$=function(s,r){return[].slice.call((r||document).querySelectorAll(s))};
var still=matchMedia('(prefers-reduced-motion: reduce)').matches,TEL='971551554680',aed=function(n){return'AED '+Math.round(n).toLocaleString('en-US')};

/* a staff member can share under their own name; the number stays the same */
var by=(new URLSearchParams(location.search).get('by')||'').normalize('NFC').replace(/[^\p{L}\p{M} .'’-]/gu,'').replace(/\s+/g,' ').trim().slice(0,40);
var who=by.length>1?by:'Shabib Siraj'; $$('[data-who]').forEach(function(e){e.textContent=who});

addEventListener('scroll',function(){$('.top').classList.toggle('on',scrollY>80)},{passive:true});

/* the WhatsApp message, built from what the visitor picks */
var pick={topic:'price',home:'',like:[]};
var ASK={price:'Please send me today’s price list and the units still available.',plan:'Please send me the current payment plan with dates.',visit:'I would like to book a viewing or a call.',loan:'I would like to know about a mortgage for this project.'};
function text(){var t=['Hello '+who+',','I am looking at '+D.title+' in '+D.area+'.',ASK[pick.topic]];if(pick.home)t.push('I like: '+pick.home+'.');if(pick.like.length)t.push('Important to me: '+pick.like.join(', ')+'.');return t.join('\n')}
function link(t){return'https://wa.me/'+TEL+'?text='+encodeURIComponent(t)}
function refresh(){var t=text();$('#msg').textContent=t;$$('[data-wa]').forEach(function(a){a.href=link(t)})}
$$('[data-topic]').forEach(function(b){b.onclick=function(){pick.topic=b.dataset.topic;$$('[data-topic]').forEach(function(x){x.setAttribute('aria-pressed',x===b)});refresh()}});
$$('[data-like]').forEach(function(b){b.onclick=function(){var on=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',on);pick.like=$$('[data-like][aria-pressed=true]').map(function(x){return x.dataset.like});refresh()}});

/* film: the tall version on phones */
var v=$('#film');
if(v){if(matchMedia('(max-width:820px)').matches){v.poster=D.reelPoster;v.src='reel.mp4'}else v.src='film.mp4';
 var box=$('.film .box'),go=function(){v.controls=true;v.play();box.classList.add('playing');if(document.activeElement&&document.activeElement.id==='play')v.focus()};
 $('#play').onclick=go;$('#watch').onclick=function(e){e.preventDefault();$('#see').scrollIntoView({behavior:still?'auto':'smooth',block:'center'});go()};
 v.onended=function(){box.classList.remove('playing')}}

/* budget */
var bud=$('#bud');
if(bud){var B=function(){var x=+bud.value,n=0;$$('.unit').forEach(function(u){if(u.hidden)return;var o=+u.dataset.price>x;u.classList.toggle('over',o);if(!o)n++});$('#budout').textContent=aed(x);$('#budn').textContent=n?'':'Nothing at this price here. Ask us for similar projects.'};bud.oninput=B;B();
 $$('[data-cat]').forEach(function(b){b.onclick=function(){$$('[data-cat]').forEach(function(x){x.setAttribute('aria-pressed',x===b)});$$('.unit').forEach(function(u){u.hidden=b.dataset.cat!=='all'&&u.dataset.kind!==b.dataset.cat});B()}})}
$$('[data-home]').forEach(function(b){b.onclick=function(){pick.home=b.dataset.home;refresh();var s=$('#sel');if(s&&D.plan.length){s.value=b.dataset.i;calc();$('#pay').scrollIntoView({behavior:still?'auto':'smooth'})}else $('#ask').scrollIntoView({behavior:still?'auto':'smooth'})}});

/* payment tower: 100 windows, one for each 1% */
var hold=false,W=$$('.tower rect.w'),price=$('#price'),sel=$('#sel'),ends=[],acc=0;D.plan.forEach(function(s){acc+=s.p;ends.push(acc)});
function light(to){W.forEach(function(w,i){var k=0;while(k<ends.length-1&&i>=ends[k])k++;w.classList.toggle('lit',D.plan[k].k==='hand'||D.plan[k].k==='after');w.classList.toggle('on',i<to)})}
function calc(){if(!price)return;var o=sel&&sel.selectedOptions[0];if(o&&o.dataset.price&&calc.last!==sel.value){price.value=(+o.dataset.price).toLocaleString('en-US');calc.last=sel.value;pick.home=o.dataset.name;refresh()}
 var n=+price.value.replace(/[^\d]/g,'')||0;$$('.steps button').forEach(function(b,i){var s=D.plan[i],a=n*s.p/100;$('.a',b).textContent=n?aed(a):'';var m=$('.m',b);if(m&&D.months>1)m.textContent=n?'About '+aed(a/D.months)+' a month if spread evenly over '+D.months+' months':''});
 $('#dld').textContent=n?aed(n*.04):'';$('#all').textContent=n?aed(n*1.04):''}
if(W.length&&D.plan.length){price.oninput=calc;price.onblur=function(){var n=+price.value.replace(/[^\d]/g,'');price.value=n?n.toLocaleString('en-US'):''};if(sel)sel.onchange=calc;calc();pick.home='';refresh();
 $$('.steps button').forEach(function(b,i){b.onclick=function(){hold=true;var on=b.getAttribute('aria-pressed')==='true';$$('.steps button').forEach(function(x){x.setAttribute('aria-pressed',false)});if(on)light(100);else{b.setAttribute('aria-pressed',true);light(ends[i])}}});
 if(still||!('IntersectionObserver'in window))light(100);else{light(0);var io=new IntersectionObserver(function(e){if(!e[0].isIntersecting)return;io.disconnect();var t0;requestAnimationFrame(function f(t){if(hold)return;t0=t0||t;var k=Math.min(1,(t-t0)/2400);light(Math.round(100*k*k*(3-2*k)));if(k<1)requestAnimationFrame(f)})},{threshold:.45});io.observe($('.tower svg'))}}

/* map */
$$('[data-trip]').forEach(function(b){var g=$('#t'+b.dataset.trip),on=function(){$$('.map g.on').forEach(function(x){x.classList.remove('on')});if(g)g.classList.add('on')};b.onmouseenter=b.onfocus=on;b.onclick=function(){$$('[data-trip]').forEach(function(x){x.setAttribute('aria-pressed',x===b)});on()}});

/* large pictures */
var dl=$('#big'),im=$('img',dl),set=[],at=0;
function show(i){at=(i+set.length)%set.length;im.src=set[at].src;im.alt=set[at].alt;$('#cnt').textContent=set[at].alt+(set.length>1?' ('+(at+1)+' of '+set.length+')':'')}
$$('[data-big]').forEach(function(b){b.onclick=function(){set=$$('[data-set="'+b.dataset.set+'"]').filter(function(x){return!x.closest('[hidden]')}).map(function(x){return{src:x.dataset.big,alt:x.dataset.alt}});var i=set.findIndex(function(s){return s.src===b.dataset.big});dl.showModal();show(i<0?0:i)}});
$('#prev').onclick=function(){show(at-1)};$('#next').onclick=function(){show(at+1)};$('#shut').onclick=function(){dl.close()};
dl.addEventListener('keydown',function(e){if(e.key==='ArrowRight')show(at+1);if(e.key==='ArrowLeft')show(at-1)});
var x0;dl.addEventListener('pointerdown',function(e){x0=e.clientX});dl.addEventListener('pointerup',function(e){if(e.target===im&&Math.abs(e.clientX-x0)>50)show(at+(e.clientX<x0?1:-1))});

/* share */
$('#share').onclick=function(){var u=location.origin+location.pathname+(by?'?by='+encodeURIComponent(by):'');if(navigator.share)navigator.share({title:D.title,url:u}).catch(function(){});else navigator.clipboard.writeText(u).then(function(){var t=document.createElement('div');t.className='toast';t.setAttribute('role','status');t.textContent='Link copied';document.body.append(t);setTimeout(function(){t.remove()},2200)})};
refresh();
})();
