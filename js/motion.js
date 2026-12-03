(function(){
  "use strict";
  var root=document.documentElement;
  var nodes=[].slice.call(document.querySelectorAll("[data-reveal]"));
  var reduce=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if(reduce||!window.IntersectionObserver){
    nodes.forEach(function(node){node.classList.add("is-inview");});
    return;
  }
  root.classList.add("motion-ready");
  var observer=new IntersectionObserver(function(entries){
    entries.forEach(function(entry){
      if(!entry.isIntersecting)return;
      entry.target.classList.add("is-inview");
      observer.unobserve(entry.target);
    });
  },{threshold:.12,rootMargin:"0px 0px -7% 0px"});
  nodes.forEach(function(node,index){
    node.style.setProperty("--reveal-delay",Math.min(index%4,3)*70+"ms");
    observer.observe(node);
  });
})();