(() => {
  return (async () => {
    const name = "E_earring_90e0d6acca2249bf_0112-2353FK_QUALITYEDIT.xls";
    const parts = window.__fkB64 || [];
    if (!parts.length || parts.some(x => !x)) return { err: 'INCOMPLETE', n: parts.filter(Boolean).length };
    const b64 = parts.join('');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
    const file = new File([bytes], name, { type: 'application/vnd.ms-excel' });
    let input = document.querySelector('#upload-catalog-file');
    if (!input) {
      [...document.querySelectorAll('button')].find(b=>(b.textContent||'').trim()==='Uploads')?.click();
      await new Promise(r=>setTimeout(r,400));
      [...document.querySelectorAll('[class*="MenuItemWrapper"]')].find(el=>/Upload Catalog File/i.test(el.textContent||''))?.click();
      await new Promise(r=>setTimeout(r,1000));
      input = document.querySelector('#upload-catalog-file');
    }
    if (!input) return { err:'NO_INPUT' };
    window.__fkUp=[];
    const origFetch=window.fetch;
    window.fetch=async function(...args){
      const url=typeof args[0]==='string'?args[0]:(args[0]&&args[0].url)||'';
      const res=await origFetch.apply(this,args);
      if (/upload|bulk-edit/i.test(url)) {
        let text=''; try{text=await res.clone().text();}catch(e){}
        window.__fkUp.push({url:url.slice(0,160), status:res.status, text:text.slice(0,400)});
      }
      return res;
    };
    const dt=new DataTransfer(); dt.items.add(file); input.files=dt.files;
    const propsKey=Object.keys(input).find(k=>k.startsWith('__reactProps'));
    const props=propsKey?input[propsKey]:null;
    if (props?.onChange) props.onChange({target:input,currentTarget:input,bubbles:true,persist(){}});
    else input.dispatchEvent(new Event('change',{bubbles:true}));
    await new Promise(r=>setTimeout(r,1500));
    const dlg=[...document.querySelectorAll('dialog,[class*=Drawer],[class*=Modal],div')].find(d=>/Upload Catalog File/i.test(d.innerText||'') && (d.innerText||'').includes(name) && (d.innerText||'').length<800);
    const uploadBtn=dlg && [...dlg.querySelectorAll('button')].find(b=>(b.innerText||'').trim()==='Upload');
    if (uploadBtn) {
      const bp=Object.keys(uploadBtn).find(k=>k.startsWith('__reactProps'));
      if (bp && uploadBtn[bp]?.onClick) uploadBtn[bp].onClick({preventDefault(){},stopPropagation(){},target:uploadBtn,currentTarget:uploadBtn,bubbles:true,persist(){}});
      else uploadBtn.click();
    }
    await new Promise(r=>setTimeout(r,8000));
    return { ok:true, name, clicked:!!uploadBtn, net:window.__fkUp, body:document.body.innerText.split('\n').map(s=>s.trim()).filter(s=>/success|fail|error|upload|invalid/i.test(s)).slice(0,15) };
  })();
})()