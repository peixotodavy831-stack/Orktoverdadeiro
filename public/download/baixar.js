fetch('/download/app-version.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():null}).then(function(v){
  if(v&&v.versionName){document.getElementById('versao').textContent='Versão '+v.versionName+' · Android 8 ou mais novo';}
}).catch(function(){});
