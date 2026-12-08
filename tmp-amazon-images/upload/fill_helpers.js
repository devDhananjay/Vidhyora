
(() => {
  function setNativeValue(el, value) {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    desc.set.call(el, value);
    el.dispatchEvent(new Event('input', {bubbles:true}));
    el.dispatchEvent(new Event('change', {bubbles:true}));
  }
  function fillByName(name, value) {
    const host = document.querySelector(`[name="${name}"], #${CSS.escape(name)}`);
    let input = document.querySelector(`input[name="${name}"], textarea[name="${name}"]`);
    if (!input && host) {
      input = host.shadowRoot?.querySelector('input,textarea') || host.querySelector?.('input,textarea');
    }
    if (!input) return {name, ok:false, err:'no input'};
    // focus
    input.focus();
    setNativeValue(input, value);
    // react props
    const propsKey = Object.keys(input).find(k => k.startsWith('__reactProps'));
    const props = propsKey ? input[propsKey] : null;
    if (props?.onChange) {
      props.onChange({target:input, currentTarget:input, type:'change', preventDefault(){}, stopPropagation(){}, persist(){}, isDefaultPrevented:()=>false, isPropagationStopped:()=>false, nativeEvent:new Event('change')});
    }
    if (host) {
      const hKey = Object.keys(host).find(k => k.startsWith('__reactProps'));
      const hp = hKey ? host[hKey] : null;
      if (hp?.onChange) {
        try { hp.onChange({target:{value}, detail:{value}, preventDefault(){}, stopPropagation(){}, persist(){}}); } catch(e){}
      }
      try { host.value = value; host.dispatchEvent(new Event('change',{bubbles:true})); } catch(e){}
    }
    return {name, ok:true, value:(input.value||'').slice(0,80)};
  }
  function pickDropdown(name, optionText) {
    const host = document.querySelector(`[name="${name}"], #${CSS.escape(name)}`);
    if (!host) return {name, ok:false, err:'no dropdown'};
    // open
    host.click();
    const opts = [...document.querySelectorAll('[role=option], kat-option, li')];
    const opt = opts.find(o => (o.textContent||'').trim().toLowerCase() === optionText.toLowerCase())
      || opts.find(o => (o.textContent||'').toLowerCase().includes(optionText.toLowerCase()));
    if (!opt) {
      // try set value directly
      try { host.value = optionText; host.dispatchEvent(new Event('change',{bubbles:true})); } catch(e){}
      return {name, ok:false, err:'option not found', sample:opts.slice(0,8).map(o=>(o.textContent||'').trim().slice(0,40))};
    }
    opt.click();
    return {name, ok:true, chosen:(opt.textContent||'').trim().slice(0,60)};
  }
  window.__amzFill = fillByName;
  window.__amzDrop = pickDropdown;
  return 'helpers ready';
})()
