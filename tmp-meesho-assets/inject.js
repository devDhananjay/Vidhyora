(async () => {
  const input = document.querySelector('#addImages');
  if (!input) return {err:'no input'};
  const items = [{"sku": "VD-RING-TULIP-01", "url": "https://vidyora.co.in/uploads/products/cmtn4sbbd0000sgxpsaesvrvr/1792505129505-whatsapp-image-2026-10-20-at-7-33-31-pm-.jpg"}, {"sku": "V-RNG-001", "url": "https://vidyora.co.in/uploads/products/cmtn4sbbd0000sgxpsaesvrvr/1792503432831-whatsapp-image-2026-10-20-at-7-02-38-pm.jpg"}, {"sku": "VDY-RING-BRAID-01", "url": "https://vidyora.co.in/uploads/products/cmtn4sbbd0000sgxpsaesvrvr/1792504737730-whatsapp-image-2026-10-20-at-7-28-24-pm-.jpg"}, {"sku": "VID-RNG-HRT-001", "url": "https://vidyora.co.in/uploads/products/cmtn4sbbd0000sgxpsaesvrvr/1792504603273-whatsapp-image-2026-10-20-at-7-22-29-pm.jpg"}, {"sku": "VID-RNG-001", "url": "https://vidyora.co.in/uploads/products/cmtn4sbbd0000sgxpsaesvrvr/1792504479867-whatsapp-image-2026-10-20-at-7-16-16-pm.jpg"}, {"sku": "VDY-RN-LEAF-01", "url": "https://vidyora.co.in/uploads/products/cmtn4sbbd0000sgxpsaesvrvr/1790705927222-whatsapp-image-2026-09-29-at-11-42-19-pm.jpg"}, {"sku": "VDY-RING-MOON-001", "url": "https://vidyora.co.in/uploads/products/cmtn4sbbd0000sgxpsaesvrvr/1790705399668-whatsapp-image-2026-09-29-at-11-31-37-pm.jpg"}, {"sku": "VDY-RNG-001", "url": "https://vidyora.co.in/uploads/products/cmtn4sbbd0000sgxpsaesvrvr/1790705520920-whatsapp-image-2026-09-29-at-11-36-42-pm.jpg"}, {"sku": "VDY-RING-001-ZQDYG1", "url": "https://vidyora.co.in/uploads/products/cmtn4sbbd0000sgxpsaesvrvr/1790705232962-whatsapp-image-2026-09-29-at-11-25-05-pm.jpg"}];
  const dt = new DataTransfer();
  const errors = [];
  for (const it of items) {
    try {
      const res = await fetch(it.url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const blob = await res.blob();
      dt.items.add(new File([blob], it.sku + '.jpg', { type: blob.type || 'image/jpeg' }));
    } catch (e) {
      errors.push(it.sku + ': ' + String(e));
    }
  }
  if (!dt.files.length) return {err:'no files', errors};
  try { input.files = dt.files; } catch (e) { return {err:'assign failed', detail:String(e), count:dt.files.length, errors}; }
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return {ok:true, count:input.files.length, names:Array.from(input.files).map(f=>f.name), errors};
})()