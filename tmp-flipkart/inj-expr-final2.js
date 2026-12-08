(async () => {
  if (!window.__fkB64 || window.__fkB64.length < 9) return { err: 'missing b64', n: (window.__fkB64||[]).length };
  const b64 = window.__fkB64.join('');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const file = new File([bytes], 'vidyora-rings-filled.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const input = document.querySelector('#catalogue-file-upload-murv-collapsible-manual');
  if (!input) return { err: 'NO_INPUT' };
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  const propsKey = Object.keys(input).find(k => k.startsWith('__reactProps'));
  const props = propsKey ? input[propsKey] : null;
  if (props && typeof props.onChange === 'function') {
    props.onChange({ target: input, currentTarget: input, bubbles: true, persist() {} });
  } else {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  return { name: input.files[0]?.name, size: input.files[0]?.size, usedReact: !!(props && props.onChange) };
})()
