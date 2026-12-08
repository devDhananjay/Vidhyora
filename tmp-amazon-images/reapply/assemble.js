(() => {
  const input = document.querySelector('input[type=file]');
  if (!input) return {ok:false, err:'no input'};
  const propsKey = Object.keys(input).find(k => k.startsWith('__reactProps'));
  const props = propsKey ? input[propsKey] : null;
  if (!props?.onChange) return {ok:false, err:'no onChange', keys:Object.keys(input)};
  const dt = new DataTransfer();
  const built=[];
  for (const [name, meta] of Object.entries(window.__reDocs||{})) {
    const bin = atob(meta.b64);
    const bytes = new Uint8Array(bin.length);
    for (let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
    dt.items.add(new File([bytes], name, {type: meta.mime}));
    built.push(name+':'+bytes.length);
  }
  input.files = dt.files;
  props.onChange({
    target: input, currentTarget: input, type: 'change', bubbles: true,
    cancelable: false, defaultPrevented: false,
    preventDefault(){this.defaultPrevented=true;}, stopPropagation(){}, stopImmediatePropagation(){}, persist(){},
    isDefaultPrevented(){return !!this.defaultPrevented;}, isPropagationStopped(){return false;},
    nativeEvent: new Event('change', {bubbles:true}),
  });
  return {ok:true, built, names:[...(document.body.innerText.match(/VIDYORA[^\n]{0,40}\.(png|jpg)/gi)||[])].slice(0,5)};
})()