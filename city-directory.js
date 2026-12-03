(function(){
  "use strict";
  var input=document.getElementById("city-directory-search");
  var container=document.querySelector("[data-city-directory]");
  if(!input||!container)return;
  var groups=Array.from(container.querySelectorAll(".city-country-group"));
  var links=Array.from(container.querySelectorAll("a.city-directory-card"));
  var empty=document.createElement("p");
  empty.className="city-directory-empty";
  empty.setAttribute("role","status");
  empty.setAttribute("aria-live","polite");
  empty.textContent="No city maps match that search. Try another city, region or country.";
  empty.hidden=true;
  container.appendChild(empty);
  function apply(){
    var q=input.value.trim().toLocaleLowerCase();
    links.forEach(function(link){
      var haystack=(link.textContent+" "+(link.getAttribute("data-country")||"")).toLocaleLowerCase();
      link.hidden=!!q&&!haystack.includes(q);
    });
    var visible=0;
    groups.forEach(function(group){
      var count=group.querySelectorAll("a.city-directory-card:not([hidden])").length;
      group.hidden=count===0;
      visible+=count;
    });
    empty.hidden=visible!==0;
  }
  input.addEventListener("input",apply);
  apply();
})();