(function(){
  "use strict";
  var input=document.getElementById("city-directory-search");
  var container=document.querySelector("[data-city-directory]");
  if(!input||!container)return;
  var links=Array.from(container.querySelectorAll("a"));
  input.addEventListener("input",function(){
    var q=input.value.trim().toLocaleLowerCase("en-IN");
    links.forEach(function(link){
      link.hidden=q!==""&&!link.textContent.toLocaleLowerCase("en-IN").includes(q);
    });
  });
})();