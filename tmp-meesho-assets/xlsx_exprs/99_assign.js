(() => {
  const b64 = window.__xb || '';
  if (!b64) return {err:'empty'};
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  const file = new File([bytes], 'VIDYORA_Rings_Meesho_Bulk_UPLOAD.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const input = document.querySelector('input[type=file]');
  if (!input) return {err:'no input'};
  const dt = new DataTransfer();
  dt.items.add(file);
  try { input.files = dt.files; } catch(e) { return {err:'assign', detail:String(e)}; }
  input.dispatchEvent(new Event('input', {bubbles:true}));
  input.dispatchEvent(new Event('change', {bubbles:true}));
  return {ok:true, name:input.files[0]?.name, size:input.files[0]?.size};
})()
