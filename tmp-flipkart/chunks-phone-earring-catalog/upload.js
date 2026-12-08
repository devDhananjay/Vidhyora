(async () => {
  const b64 = window.__fkB64;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  const file = new File([bytes], 'E_earring_90e0d6acca2249bf_0112-0123FK_BLKNTXLEQXTKL.xls', {type:'application/vnd.ms-excel'});
  const input = document.querySelector('input[type=file]');
  if (!input) return {ok:false, err:'no file input', ids: Array.from(document.querySelectorAll('input')).map(i=>i.id||i.accept)};
  const dt = new DataTransfer(); dt.items.add(file);
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'files').set.call(input, dt.files);
  input.dispatchEvent(new Event('change',{bubbles:true}));
  await new Promise(r=>setTimeout(r,1200));
  return {ok:true, size:bytes.length, name:file.name, inputId:input.id};
})()