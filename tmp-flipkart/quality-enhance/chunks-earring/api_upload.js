(() => {
  return (async () => {
    const name = 'E_earring_QUALITY_ENHANCE.xls';
    const parts = window.__fkB64 || [];
    if (!parts.length || parts.some(x => !x)) return { err: 'INCOMPLETE', n: parts.filter(Boolean).length, total: parts.length };
    const b64 = parts.join('');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const file = new File([bytes], name, { type: 'application/vnd.ms-excel' });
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
    return { status: res.status, csrfLen: csrf.length, size: bytes.length, text: text.slice(0, 800) };
  })();
})()