
(async () => {
  const b64 = window.__fkB64.join('');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const file = new File([bytes], 'vidyora-rings-filled.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const input = document.querySelector('#catalogue-file-upload-murv-collapsible-manual');
  if (!input) return 'NO_INPUT';
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return { name: input.files[0]?.name, size: input.files[0]?.size, count: input.files.length, b64len: b64.length };
})()
