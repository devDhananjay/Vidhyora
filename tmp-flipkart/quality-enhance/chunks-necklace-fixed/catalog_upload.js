(() => {
  return (async () => {
    const name = "E_necklace-chain_90e0d6acca2249bf_0212-2406FK_BLK3JF6JXEQ8H.xls";
    const parts = window.__fkB64 || [];
    if (!parts.length || parts.some(x => !x)) return { err: 'INCOMPLETE', n: parts.filter(Boolean).length };
    const b64 = parts.join('');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
    const file = new File([bytes], name, { type: 'application/vnd.ms-excel' });
    try { const iframe=document.createElement('iframe'); iframe.style.display='none'; document.body.appendChild(iframe); window.fetch=iframe.contentWindow.fetch.bind(window); } catch(e) {}
    let input = document.querySelector('#upload-catalog-file');
    if (!input) {
      for (const b of [...document.querySelectorAll('button')].filter(x=>(x.textContent||'').trim()==='Close')) b.click();
      document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      await new Promise(r=>setTimeout(r,400));
      [...document.querySelectorAll('button')].find(b=>(b.textContent||'').trim()==='Uploads')?.click();
      await new Promise(r=>setTimeout(r,500));
      [...document.querySelectorAll('[class*="MenuItemWrapper"]')].find(el=>/Upload Catalog File/i.test(el.textContent||''))?.click();
      await new Promise(r=>setTimeout(r,1200));
      input = document.querySelector('#upload-catalog-file');
    }
    if (!input) return { err:'NO_INPUT' };
    window.__fkUp=[];
    const origFetch=window.fetch;
    window.fetch=async function(...args){
      const url=typeof args[0]==='string'?args[0]:(args[0]&&args[0].url)||'';
      const res=await origFetch.apply(this,args);
      if (/upload|bulk-edit|catalog/i.test(url)) {
        let text=''; try{text=await res.clone().text();}catch(e){}
        window.__fkUp.push({url:String(url).slice(0,200), status:res.status, text:text.slice(0,500)});
      }
      return res;
    };
    try {
      const dt=new DataTransfer(); dt.items.add(file); input.files=dt.files;
      const propsKey=Object.keys(input).find(k=>k.startsWith('__reactProps'));
      const props=propsKey?input[propsKey]:null;
      if (props?.onChange) props.onChange({target:input,currentTarget:input,bubbles:true,persist(){}});
      else input.dispatchEvent(new Event('change',{bubbles:true}));
      await new Promise(r=>setTimeout(r,1800));
      const candidates=[...document.querySelectorAll('dialog,[class*=Drawer],[class*=Modal],div')].filter(d=>/Upload Catalog File/i.test(d.innerText||'') && (d.innerText||'').includes(name));
      const dlg=candidates.sort((a,b)=>a.innerText.length-b.innerText.length)[0];
      const uploadBtn=dlg && [...dlg.querySelectorAll('button')].find(b=>(b.innerText||'').trim()==='Upload');
      if (uploadBtn) {
        const bp=Object.keys(uploadBtn).find(k=>k.startsWith('__reactProps'));
        if (bp && uploadBtn[bp]?.onClick) uploadBtn[bp].onClick({preventDefault(){},stopPropagation(){},target:uploadBtn,currentTarget:uploadBtn,bubbles:true,persist(){}});
        else uploadBtn.click();
      }
      await new Promise(r=>setTimeout(r,9000));
      return { ok:true, name, clicked:!!uploadBtn, net:window.__fkUp, body:(document.body.innerText||'').split('\n').map(s=>s.trim()).filter(s=>/success|fail|error|upload|invalid|processing|feed/i.test(s)).slice(0,20) };
    } finally { window.fetch=origFetch; }
  })();
})()