(async () => {
  const name='C_bangle-bracelet-armlet_90e0d6acca2249bf_3011-1042FK_REQJLYYNHAF3Q.xls';
  const need=10;
  if(!window.__fkB64||window.__fkB64.filter(Boolean).length<need){
    return {err:'INCOMPLETE_B64', n:(window.__fkB64||[]).filter(Boolean).length, need};
  }
  const b64=window.__fkB64.join('');
  const bin=atob(b64);
  const bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  const file=new File([bytes], name, {type:'application/vnd.ms-excel'});
  let input=document.querySelector('#catalogue-file-upload-murv-collapsible-manual')
    || document.querySelector('input[type=file]');
  if(!input) return {err:'NO_INPUT'};
  const dt=new DataTransfer(); dt.items.add(file); input.files=dt.files;
  const propsKey=Object.keys(input).find(k=>k.startsWith('__reactProps'));
  const props=propsKey?input[propsKey]:null;
  if(props && typeof props.onChange==='function'){
    props.onChange({target:input, currentTarget:input, bubbles:true, persist(){}});
  } else {
    input.dispatchEvent(new Event('change',{bubbles:true}));
  }
  await new Promise(r=>setTimeout(r,2000));
  const send=[...document.querySelectorAll('button')].find(b=>/Send to QC/i.test(b.innerText));
  return {ok:true, name:input.files[0]?.name, size:input.files[0]?.size, sendDisabled: !!send?.disabled, chunks:need};
})()