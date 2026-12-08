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
  const csrf = (document.getElementById('seller_session_unique_token') || {}).value || '';

  // Try XMLHttpRequest like the app
  const tryXhr = (headerName) => new Promise((resolve) => {
    const fd = new FormData();
    fd.append('file', file, name);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/napi/listing/uploadCatalogFileV2?vid=178', true);
    xhr.withCredentials = true;
    if (headerName && csrf) xhr.setRequestHeader(headerName, csrf);
    xhr.onload = () => resolve({ headerName, status: xhr.status, text: (xhr.responseText||'').slice(0,300) });
    xhr.onerror = () => resolve({ headerName, err: 'network' });
    xhr.send(fd);
  });

  const attempts = [];
  for (const h of [null, 'X-CSRF-Token', 'x-csrf-token', 'CSRF-Token', 'X-XSRF-TOKEN', 'x-xsrf-token']) {
    const r = await tryXhr(h);
    attempts.push(r);
    if (r.status === 200) return { ok: true, attempts, size: bytes.length };
  }

  // Also try appending token as form field
  const fd2 = new FormData();
  fd2.append('file', file, name);
  fd2.append('_csrf', csrf);
  fd2.append('csrf', csrf);
  fd2.append('seller_session_unique_token', csrf);
  const r2 = await new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/napi/listing/uploadCatalogFileV2?vid=178', true);
    xhr.withCredentials = true;
    if (csrf) xhr.setRequestHeader('X-CSRF-Token', csrf);
    xhr.onload = () => resolve({ status: xhr.status, text: (xhr.responseText||'').slice(0,300) });
    xhr.onerror = () => resolve({ err: 'network' });
    xhr.send(fd2);
  });
  attempts.push({ formFields: true, ...r2 });

  return { ok: false, csrfLen: csrf.length, attempts, size: bytes.length };
})()
