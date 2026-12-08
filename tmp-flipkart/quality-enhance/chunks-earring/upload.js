
(async () => {
  const b64 = (window.__fkParts||[]).join('');
  if (!b64) return {ok:false, err:'no parts', n:(window.__fkParts||[]).length};
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  const file = new File([bytes], 'E_earring_QUALITY_ENHANCE.xls', {type:'application/vnd.ms-excel'});
  const inputs = [...document.querySelectorAll('input[type=file]')];
  if (!inputs.length) return {ok:false, err:'no file input', html:document.body.innerText.slice(0,500)};
  const input = inputs[0];
  const dt = new DataTransfer(); dt.items.add(file);
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'files').set.call(input, dt.files);
  input.dispatchEvent(new Event('change',{bubbles:true}));
  input.dispatchEvent(new Event('input',{bubbles:true}));
  await new Promise(r=>setTimeout(r,1500));
  return {ok:true, size:bytes.length, name:file.name, inputs:inputs.length, accept:input.accept};
})()
