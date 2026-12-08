(async () => {
  window.__fkUp=[];
  const XO=XMLHttpRequest.prototype.open, XS=XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open=function(m,u,...r){ this.__u=u; this.__m=m; return XO.call(this,m,u,...r); };
  XMLHttpRequest.prototype.send=function(b){
    this.addEventListener('load',()=>{
      if(/uploadCatalog/i.test(this.__u||'')) window.__fkUp.push({url:this.__u, status:this.status, text:String(this.responseText||'').slice(0,200)});
    });
    return XS.call(this,b);
  };
  const name="C_bangle-bracelet-armlet_90e0d6acca2249bf_2911-2309FK_REQLQQLL8NVHE.xls";
  const b64=window.__fkB64.join('');
  const bin=atob(b64); const bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  const file=new File([bytes], name, {type:'application/vnd.ms-excel'});
  const input=document.querySelector('#catalogue-file-upload');
  const dt=new DataTransfer(); dt.items.add(file); input.files=dt.files;
  const propsKey=Object.keys(input).find(k=>k.startsWith('__reactProps'));
  input[propsKey].onChange({target:input,currentTarget:input,bubbles:true,persist(){}, preventDefault(){}, stopPropagation(){}, isDefaultPrevented:()=>false, isPropagationStopped:()=>false, nativeEvent:{}});
  await new Promise(r=>setTimeout(r,3500));
  return { ups: window.__fkUp, hint: document.body.innerText.replace(/\s+/g,' ').match(/.{0,20}(File upload|Internal|success|failed).{0,40}/gi) };
})()