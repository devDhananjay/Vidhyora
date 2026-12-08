(async () => {
  const name = 'C_ring_90e0d6acca2249bf_2911-1252FK_REQ6Q6V8QAHK2.xls';
  if (!window.__fkB64 || window.__fkB64.filter(Boolean).length < 19) {
    return { err: 'INCOMPLETE_B64', n: (window.__fkB64||[]).filter(Boolean).length };
  }
  const b64 = window.__fkB64.join('');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const file = new File([bytes], name, { type: 'application/vnd.ms-excel' });

  // Prefer API with CSRF header from page token
  const csrf = (document.getElementById('seller_session_unique_token') || {}).value || '';
  const fd = new FormData();
  fd.append('file', file, name);
  const headers = {};
  if (csrf) {
    headers['X-CSRF-Token'] = csrf;
    headers['x-csrf-token'] = csrf;
    headers['csrf-token'] = csrf;
  }
  const res = await fetch('/napi/listing/uploadCatalogFileV2?vid=178', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: fd
  });
  const text = await res.text();
  if (res.status === 200) return { via: 'api', status: res.status, text, size: bytes.length };

  // Fallback UI inject
  let input = document.querySelector('#catalogue-file-upload-murv-collapsible-manual')
    || document.querySelector('input[type=file]');
  if (!input) {
    // create/find near Choose catalog
    const all = [...document.querySelectorAll('input')];
    input = all.find(i => i.type === 'file');
  }
  // Flipkart may hide file input under the readonly textbox - look in parent of Upload button
  if (!input) {
    const uploadBtn = [...document.querySelectorAll('button')].find(b => /Upload filled template/i.test(b.textContent||''));
    if (uploadBtn) {
      const root = uploadBtn.closest('[class]') || uploadBtn.parentElement;
      input = root && root.querySelector('input[type=file]');
      // search siblings
      let p = uploadBtn.parentElement;
      for (let i=0;i<5 && p && !input;i++) {
        input = p.querySelector('input[type=file]');
        p = p.parentElement;
      }
    }
  }
  if (!input) {
    // last resort: create hidden file input and trigger React? won't work
    return { via: 'api-fail', status: res.status, text: text.slice(0,300), csrfLen: csrf.length, err: 'NO_INPUT' };
  }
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
  return { via: 'ui', apiStatus: res.status, apiText: text.slice(0,200), name: input.files[0]?.name, size: input.files[0]?.size, usedReact: !!(props && props.onChange), id: input.id };
})()
