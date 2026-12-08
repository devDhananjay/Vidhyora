(async () => {
  const name = 'C_ring_90e0d6acca2249bf_2911-1252FK_REQ6Q6V8QAHK2.xls';
  if (!window.__fkB64 || !window.__fkB64.length) return { err: 'NO_B64' };
  const b64 = window.__fkB64.join('');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const file = new File([bytes], name, { type: 'application/vnd.ms-excel' });

  // Find file input
  let input = document.querySelector('#catalogue-file-upload-murv-collapsible-manual')
    || document.querySelector('input[type=file]')
    || document.querySelector('input[accept*="xls"]');
  if (!input) {
    // try click Upload filled template to reveal input
    const btns = [...document.querySelectorAll('button')];
    const up = btns.find(b => /Upload filled template/i.test(b.textContent||''));
    if (up) up.click();
    await new Promise(r => setTimeout(r, 400));
    input = document.querySelector('#catalogue-file-upload-murv-collapsible-manual')
      || document.querySelector('input[type=file]');
  }
  if (!input) return { err: 'NO_INPUT', html: document.body.innerText.slice(0,500) };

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
  return { ok: true, name: input.files[0]?.name, size: input.files[0]?.size, usedReact: !!(props && props.onChange), id: input.id || input.name };
})()
