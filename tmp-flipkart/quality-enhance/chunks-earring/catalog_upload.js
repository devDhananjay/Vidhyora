(() => {
  return (async () => {
    const name = 'E_earring_90e0d6acca2249bf_0112-0123FK_BLKNTXLEQXTKL.xls';
    const parts = window.__fkB64 || [];
    if (!parts.length || parts.some(x => !x)) return { err: 'INCOMPLETE', n: parts.filter(Boolean).length, total: parts.length };
    const b64 = parts.join('');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const file = new File([bytes], name, { type: 'application/vnd.ms-excel' });
    const input = document.querySelector('#upload-catalog-file') || document.querySelector('input[type=file][accept*="excel"], input[type=file][accept*="xls"]');
    if (!input) return { err: 'NO_INPUT' };

    // hook network
    window.__fkUp = [];
    if (!window.__fkXhrHooked) {
      window.__fkXhrHooked = true;
      const XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function(m,u,...r){ this.__m=m; this.__u=u; return XO.call(this,m,u,...r); };
      XMLHttpRequest.prototype.send = function(b){
        this.addEventListener('load', () => {
          if (/upload|catalog|bulk-edit|seller-products/i.test(this.__u||'')) {
            window.__fkUp.push({url:String(this.__u).slice(0,160), status:this.status, text:String(this.responseText||'').slice(0,500)});
          }
        });
        return XS.call(this,b);
      };
      const origFetch = window.fetch;
      window.fetch = async function(...args){
        const url = typeof args[0]==='string' ? args[0] : (args[0] && args[0].url) || '';
        const res = await origFetch.apply(this, args);
        if (/upload|catalog|bulk-edit|seller-products/i.test(url)) {
          let text=''; try{ text = await res.clone().text(); }catch(e){}
          window.__fkUp.push({url:url.slice(0,160), status:res.status, text:text.slice(0,500)});
        }
        return res;
      };
    }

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

    // click Upload / Submit / Confirm if present
    const btn = [...document.querySelectorAll('button')].find(b => /^(Upload|Submit|Confirm|Update|Save)/i.test((b.innerText||'').trim()) || /Upload Catalog|Submit File|Upload File/i.test(b.innerText||''));
    if (btn && !btn.disabled) {
      const bpropsKey = Object.keys(btn).find(k => k.startsWith('__reactProps'));
      const bprops = bpropsKey ? btn[bpropsKey] : null;
      if (bprops && typeof bprops.onClick === 'function') bprops.onClick({ preventDefault(){}, stopPropagation(){}, target: btn, currentTarget: btn, bubbles:true, persist(){} });
      else btn.click();
    }
    await new Promise(r => setTimeout(r, 8000));
    const btns = [...document.querySelectorAll('button')].map(b => (b.innerText||'').replace(/\s+/g,' ').trim()).filter(t => t && /upload|submit|confirm|cancel|close|ok/i.test(t)).slice(0,20);
    return { ok:true, name: input.files[0]?.name, size: input.files[0]?.size, clicked: !!(btn && !btn.disabled), btnText: btn && (btn.innerText||'').trim(), net: window.__fkUp, btns, body: document.body.innerText.split('\n').map(s=>s.trim()).filter(s=>/success|fail|error|upload|catalog|qc|request|processing|invalid|updated/i.test(s)).slice(0,30) };
  })();
})()