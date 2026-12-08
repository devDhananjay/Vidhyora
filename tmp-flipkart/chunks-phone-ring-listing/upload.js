(async () => {
  const b64 = window.__fkB64;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  const file = new File([bytes], 'S_listing--ui--group_90e0d6acca2249bf_0112-013032_default.xls', {type:'application/vnd.ms-excel'});
  const input = document.querySelector('#upload-listing-file, input[type=file]');
  if (!input) return {ok:false, err:'no file input'};
  const dt = new DataTransfer(); dt.items.add(file);
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'files').set.call(input, dt.files);
  input.dispatchEvent(new Event('change',{bubbles:true}));
  await new Promise(r=>setTimeout(r,1000));
  return {ok:true, size:bytes.length, name:file.name};
})()