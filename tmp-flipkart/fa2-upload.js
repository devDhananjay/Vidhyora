(async () => {
  const name = 'C_ring_90e0d6acca2249bf_2911-1252FK_REQ6Q6V8QAHK2.xls';
  const b64 = window.__fkB64.join('');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const file = new File([bytes], name, { type: 'application/vnd.ms-excel' });
  // Prefer API upload for reliability
  const fd = new FormData();
  fd.append('file', file, name);
  const res = await fetch('/napi/listing/uploadCatalogFileV2?vid=178', {
    method: 'POST',
    credentials: 'include',
    body: fd
  });
  const text = await res.text();
  return { status: res.status, text, size: bytes.length, name };
})()
