(() => {
  return (async () => {
    const name = "E_earring_90e0d6acca2249bf_0112-0123FK_BLKNTXLEQXTKL.xls";
    const parts = window.__fkB64 || [];
    if (!parts.length || parts.some(x => !x)) return { err: 'INCOMPLETE', n: parts.filter(Boolean).length, total: parts.length };
    const b64 = parts.join('');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const file = new File([bytes], name, { type: 'application/vnd.ms-excel' });
    let input = document.querySelector('#catalogue-file-upload-murv-collapsible-manual')
      || document.querySelector('#catalogue-file-upload')
      || [...document.querySelectorAll('input[type=file]')].find(i => (i.accept||'').includes('excel') || (i.accept||'').includes('.xls') || (i.accept||'').includes('sheet'));
    if (!input) {
      // prefer xls accept; else last file input near Upload filled
      const uploadBtn = [...document.querySelectorAll('button')].find(b => /Upload filled template/i.test(b.innerText||''));
      let root = uploadBtn;
      for (let i=0;i<8 && root;i++) {
        const cand = root.querySelector && root.querySelector('input[type=file]');
        if (cand) { input = cand; break; }
        root = root.parentElement;
      }
    }
    if (!input) return { err:'NO_INPUT', accepts:[...document.querySelectorAll('input[type=file]')].map(i=>i.accept) };
    const dt = new DataTransfer(); dt.items.add(file);
    input.files = dt.files;
    const propsKey = Object.keys(input).find(k => k.startsWith('__reactProps'));
    const props = propsKey ? input[propsKey] : null;
    if (props && typeof props.onChange === 'function') {
      props.onChange({ target: input, currentTarget: input, bubbles: true, persist() {} });
    } else {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    await new Promise(r => setTimeout(r, 2000));
    const btns = [...document.querySelectorAll('button')].filter(b => /Upload filled|Send to QC|Remove selected/i.test(b.innerText||'')).map(b => ({text:(b.innerText||'').replace(/\s+/g,' ').trim().slice(0,50), disabled:b.disabled, aria:b.getAttribute('aria-disabled')}));
    const choose = [...document.querySelectorAll('input')].find(i => /catalog|excel|Choose/i.test(i.placeholder||i.value||''));
    return { ok:true, name: input.files[0]?.name, size: input.files[0]?.size, id: input.id||null, accept: input.accept, chooseVal: choose && choose.value, btns };
  })();
})()