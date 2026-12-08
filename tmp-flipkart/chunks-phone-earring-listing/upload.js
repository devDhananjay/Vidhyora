(async () => {
  const b64 = window.__fkB64;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  const file = new File([bytes], 'S_listing--ui--group_90e0d6acca2249bf_0112-010937_default.xls', {type:'application/vnd.ms-excel'});
  const input = document.querySelector('input[type=file]');
  if (!input) return {ok:false, err:'no file input', inputs: Array.from(document.querySelectorAll('input')).map(i=>i.type)};
  const dt = new DataTransfer();
  dt.items.add(file);
  const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'files');
  if (proto && proto.set) { proto.set.call(input, dt.files); }
  else { input.files = dt.files; }
  input.dispatchEvent(new Event('change', {bubbles:true}));
  input.dispatchEvent(new Event('input', {bubbles:true}));
  await new Promise(r=>setTimeout(r,1500));
  return {ok:true, size:bytes.length, name:file.name, pageHasName: (document.body.innerText||'').includes(file.name)};
})()