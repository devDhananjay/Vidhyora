(() => {
  const input = document.querySelector('#addImages') || document.querySelector('input[type=file]');
  if (!input) return {err:'no input', inputs: Array.from(document.querySelectorAll('input')).map(i=>({id:i.id,type:i.type,accept:i.accept}))};
  const files = window.__meeshoFiles || [];
  if (!files.length) return {err:'no files collected'};
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(f);
  try { input.files = dt.files; } catch(e) { return {err:'assign', detail:String(e)}; }
  input.dispatchEvent(new Event('input', {bubbles:true}));
  input.dispatchEvent(new Event('change', {bubbles:true}));
  return {ok:true, count:input.files.length, names:Array.from(input.files).map(f=>f.name)};
})()