
(async () => {
  const name = 'C_ring_90e0d6acca2249bf_2911-1621FK_REQXQHOLXTIH6.xls';
  if (!window.__fkB64 || window.__fkB64.filter(Boolean).length < 19) {
    return { err: 'INCOMPLETE_B64', n: (window.__fkB64||[]).filter(Boolean).length };
  }
  const b64 = window.__fkB64.join('');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const file = new File([bytes], name, { type: 'application/vnd.ms-excel' });
  let input = document.querySelector('#catalogue-file-upload-murv-collapsible-manual')
    || document.querySelector('input[type=file]');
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
  return { ok: true, name: input.files[0]?.name, size: input.files[0]?.size, usedReact: !!(props && props.onChange) };
})()
