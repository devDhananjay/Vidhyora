export function createWorkspaceViews(ui) {
  const { element: el, api, apiBase, button, link, field, title, panel, table, badge, selection,
    date, number, fileZone, setBusy, feedback, placeholder, showReport, icon } = ui;
  const swap = (node, ...children) => node.replaceChildren(...children.filter((child) => child != null && child !== false));
  const marketplaces = { amazon_in: 'Amazon India', flipkart: 'Flipkart / Shopsy', myntra: 'Myntra', meesho: 'Meesho' };
  const marketOptions = Object.entries(marketplaces);
  const categories = () => ui.workspace().categories;
  const owner = () => ui.workspace().workspace.role === 'owner';
  const input = (attrs = {}) => el('input', attrs);
  const textArea = (attrs = {}) => el('textarea', { rows: 4, ...attrs });
  const form = (...children) => el('div', { class: 'padded stacked' }, children);
  const actions = (...children) => el('div', { class: 'actions' }, children);
  const download = (label, path) => el('a', { href: new URL(path, apiBase).href, class: 'button secondary' }, icon('download'), label);
  const errorEmpty = (message, symbol = 'layers') => el('div', { class: 'empty empty-soft' },
    el('div', { class: 'tile-icon violet' }, icon(symbol)), el('p', {}, message));
  const skuList = (value) => value.split(/[\n,]+/).map((sku) => sku.trim()).filter(Boolean);

  function goButton(label, fn, style = 'primary', symbol) {
    const node = button(label, null, style, symbol);
    node.onclick = setBusy(node, fn);
    return node;
  }

  function guarded(control, fn) {
    control.onchange = async () => {
      try { await fn(); } catch (error) { feedback(error.message, true); }
    };
  }

  function requestFile(file, extra = {}) {
    if (!file) throw new Error('Choose a file before continuing.');
    const data = new FormData();
    data.append('file', file);
    for (const [key, value] of Object.entries(extra)) data.append(key, value);
    return data;
  }

  async function findProduct(identifier, sku) {
    if (identifier) return (await api('products/' + identifier)).product;
    return (await api('catalogue/find?' + new URLSearchParams({ sku: sku.trim() }))).product;
  }

  function productSearch(id, callback, explanation) {
    const area = el('div', { class: 'workspace-section' });
    const sku = input({ placeholder: 'Exact seller SKU', maxlength: 80, 'aria-label': 'Seller SKU' });
    const search = goButton('Open product', async () => callback(area, await findProduct(null, sku.value)));
    const output = el('div', { class: 'stacked' });
    if (!id) {
      const formNode = el('form', { class: 'compact-form', onsubmit: (event) => { event.preventDefault(); search.click(); } },
        field('Seller SKU', sku), search);
      output.append(panel('Choose a product', form(formNode, explanation && el('small', { class: 'muted' }, explanation))));
    }
    output.append(area);
    if (id) findProduct(id).then((product) => callback(area, product)).catch((error) => feedback(error.message, true));
    return output;
  }

  function manageMapping(area, model) {
    const editable = model.settings.fields.map((fieldSpec) => {
      const specs = { ...ui.workspace().common, ...categories()[model.category]?.fields };
      const options = [['', 'Unmapped'], ...Object.entries(specs).map(([key]) => [key, ui.labelFor(key)]),
        ['sku', 'Seller SKU'], ['category', 'Marketplace category leaf'],
        ['portal_category', 'Portal category'], ['portal_subcategory', 'Portal subcategory'],
        ...Array.from({ length: 8 }, (_, i) => ['image_' + (i + 1), 'Image URL ' + (i + 1)])];
      return {
        spec: fieldSpec, target: selection(options, fieldSpec.target, { 'aria-label': 'Map ' + fieldSpec.label }),
        required: input({ type: 'checkbox', 'aria-label': 'Require ' + fieldSpec.label }),
        length: input({ type: 'number', min: 1, max: 32767, value: fieldSpec.max_length, 'aria-label': 'Max characters for ' + fieldSpec.label }),
      };
    });
    const portalDefault = (ui.workspace()?.portal_categories || {})[model.category]?.defaults?.[model.marketplace];
    const suggestedLabel = model.settings.category_label || portalDefault?.category_label || '';
    const marketplaceCategory = input({
      value: suggestedLabel, maxlength: 140,
      placeholder: portalDefault?.category_label || 'Value from the seller template',
    });
    editable.forEach(({ spec, required }) => { required.checked = spec.required; required.disabled = !!spec.required_by_template; });
    const save = goButton('Save reviewed mapping', async () => {
      const result = await api('templates/' + model.id, { method: 'PATCH', body: {
        revision: model.revision, category_label: marketplaceCategory.value,
        fields: editable.map(({ spec, target, required, length }) => ({
          column: spec.column, target: target.value, required: required.checked, max_length: length.value ? Number(length.value) : null,
        })),
      } });
      manageMapping(area, result.template);
      feedback('Template mapping saved.');
    }, 'primary', 'check');
    const presetKey = model.marketplace + ':' + model.category;
    const presetMeta = (ui.workspace()?.template_presets || []).find((item) =>
      item.key === presetKey || (item.marketplace === model.marketplace && item.category === model.category));
    const applyPreset = presetMeta && goButton('Apply Vidyora ' + marketplaces[model.marketplace] + ' preset', async () => {
      const result = await api('templates/' + model.id + '/apply-preset', {
        method: 'POST', body: { preset_id: presetMeta.id },
      });
      manageMapping(area, result.template);
      feedback((result.filled || 0) + ' columns filled from ' + (presetMeta.label || 'preset') + ' — mapping marked reviewed.');
    }, 'secondary', 'bolt');
    const rows = editable.map(({ spec, target, required, length }) => {
      const known = spec.rules.flatMap((rule) => rule.options || []);
      const help = known.length ? el('details', {}, el('summary', {}, number.format(known.length) + ' options'),
        el('p', { class: 'option-values' }, known.join(', '))) : spec.rules.length ? 'Workbook rule' : '—';
      return [el('div', { class: 'product-name' }, spec.label, spec.suggestion && el('small', {}, spec.suggestion)), target, required, length, help];
    });
    const portalHint = portalDefault
      ? el('p', { class: 'muted' },
        'Portal path: ', el('strong', {}, portalDefault.path_label || [portalDefault.category, portalDefault.subcategory].filter(Boolean).join(' › ')),
        portalDefault.product_type ? ` · Amazon type ${portalDefault.product_type}` : '')
      : null;
    area.replaceChildren(panel(model.label + ' · ' + marketplaces[model.marketplace], form(
      el('p', { class: 'muted' }, `Template v${model.version} · Mapping ${model.revision} · ${model.settings.sheet}`),
      portalHint,
      presetMeta
        ? el('p', { class: 'muted' },
          '1-click mapping: ', el('strong', {}, presetMeta.label),
          presetMeta.portal_hint ? ' · ' + presetMeta.portal_hint : '')
        : null,
      field('Marketplace category value', marketplaceCategory),
      table(['Template column', 'Master field', 'Required', 'Max characters', 'Workbook options'], rows, 'Marketplace column mapping'),
      actions(save, applyPreset, download('Original template', `templates/${model.id}/original`),
        link('Open export centre', 'listing/' + model.id, 'button secondary')))));
  }

  async function templateManager(content, parameter) {
    const [templateId, context] = (parameter || '').split('?');
    const params = new URLSearchParams(context);
    const returnTo = params.get('product');
    const contextQuery = context ? '?' + context : '';
    const data = await api('templates');
    const modelArea = el('div', { class: 'workspace-section' });
    const previewArea = el('div', { class: 'stacked' });
    const picker = fileZone('marketplace-template', '.xlsx,.xlsm,.xls,.csv,.tsv', false, 'XLSX, XLSM, XLS, CSV or TSV from your seller panel.',
      () => previewArea.replaceChildren());
    const market = selection(marketOptions, marketplaces[params.get('market')] ? params.get('market') : marketOptions[0][0]);
    const category = selection([['', 'Choose a master category'], ...Object.entries(categories())
      .filter(([key]) => key !== 'other').map(([key, entry]) => [key, entry.label])], params.get('category') || '');
    const name = input({ maxlength: 100, placeholder: 'e.g. Rings bulk listing' });
    const categoryValue = input({ maxlength: 140, placeholder: 'Auto-filled from portal registry if blank' });

    function syncPortalCategoryHint() {
      const hint = (ui.workspace()?.portal_categories || {})[category.value]?.defaults?.[market.value];
      if (hint && !categoryValue.value.trim()) categoryValue.placeholder = hint.category_label || hint.path_label || 'Portal leaf category';
      return hint;
    }
    guarded(market, syncPortalCategoryHint);
    guarded(category, syncPortalCategoryHint);

    async function inspect(sheet) {
      const file = picker.files()[0];
      const result = await api('templates/preview', { method: 'POST', body: requestFile(file, sheet ? { sheet } : {}) });
      if (file !== picker.files()[0]) return;
      const selected = selection(result.sheets.filter((entry) => entry.state === 'visible').map((entry) => [entry.name, entry.name]), result.sheet);
      guarded(selected, () => inspect(selected.value));
      const header = input({ type: 'number', min: 1, max: 100, value: result.header });
      const first = input({ type: 'number', min: 2, max: 101, value: result.first });
      const portal = syncPortalCategoryHint();
      const save = goButton('Add template version', async () => {
        const extras = { marketplace: market.value, category: category.value, sheet: selected.value,
          header: header.value, first: first.value,
          category_label: categoryValue.value.trim() || portal?.category_label || '' };
        if (name.value.trim()) extras.label = name.value;
        const response = await api('templates', { method: 'POST', body: requestFile(file, extras) });
        location.hash = 'templates/' + response.template.id + contextQuery;
        if (templateId === response.template.id) manageMapping(modelArea, response.template);
        feedback('Template version and suggested mapping saved.');
      });
      const previewRow = result.preview[result.header - 1] || [];
      previewArea.replaceChildren(el('div', { class: 'form-row' }, field('Sheet', selected),
        field('Header row', header), field('First listing row', first)),
        portal ? el('p', { class: 'muted' }, 'Portal path: ', el('strong', {}, portal.path_label || portal.category_label)) : null,
        el('p', { class: 'muted option-values' },
        previewRow.filter(Boolean).slice(0, 12).join(' · ')), actions(save));
    }

    const rows = data.templates.map((item) => [
      link(item.label, 'templates/' + item.id), marketplaces[item.marketplace], categories()[item.category]?.label,
      'v' + item.version, date(item.created_at), link('Use template', 'listing/' + item.id),
    ]);
    content.replaceChildren(title('Marketplace templates', 'Upload seller-panel templates and review how their columns map to your master catalogue.',
      returnTo && link('Back to marketplace launch', 'publish/' + returnTo + '?market=' + encodeURIComponent(market.value), 'button secondary'), 'layers'),
      panel('Template library', rows.length ? table(['Template', 'Marketplace', 'Master category', 'Version', 'Added', 'Export'],
        rows, 'Marketplace template library') : errorEmpty('No marketplace templates uploaded yet. Add your first seller workbook below.'), null, 'box'),
      modelArea, panel('Upload a seller template', form(
        el('div', { class: 'form-row form-row-upload' },
          field('Marketplace', market, null, 'store'),
          field('Master category', category, null, 'tag'),
          field('Template name', name, null, 'file'),
          field('Marketplace category', categoryValue, null, 'map')),
        picker.zone, actions(goButton('Inspect template', () => inspect(), 'primary', 'search')), previewArea), null, 'upload'));
    if (templateId) manageMapping(modelArea, (await api('templates/' + templateId)).template);
  }

  function jsonReport(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: filename });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function correction(product, market, target) {
    if (/^image_[1-8]$/.test(target || '')) return link('Review image URLs', 'imageDelivery/' + product.id);
    const params = new URLSearchParams({ market });
    if (target) params.set('field', target);
    return link(target ? 'Review ' + ui.labelFor(target) : 'Review product', 'studio/' + product.id + '?' + params);
  }

  function amazonFindings(issues, product) {
    const fields = {
      item_name: 'name', brand: 'brand', product_description: 'description', color: 'colour', size: 'size',
      externally_assigned_product_identifier: 'gtin', country_of_origin: 'country_of_origin',
      main_product_image_locator: 'image_1',
    };
    return issues?.length ? table(['Severity', 'Amazon finding', 'Action'], issues.map((issue) => {
      const attributes = issue.attributes || [];
      const target = attributes.map((attribute) => Object.hasOwn(fields, attribute) && fields[attribute]).find(Boolean);
      return [issue.severity || '—', el('div', { class: 'stacked' }, el('span', {}, issue.message),
        el('small', { class: 'muted' }, [issue.code, ...attributes].filter(Boolean).join(' · '))),
      correction(product, 'amazon_in', target)];
    }), 'Amazon listing issues') : null;
  }

  function amazonLiveStatus(outcome, product) {
    const labels = {
      buyable: 'Available to buy', discoverable: 'Visible on Amazon, currently unavailable to buy',
      unavailable: 'Unavailable to buy', not_found: 'Amazon did not find a listing for this SKU',
      unknown: 'Amazon has not reported availability',
    };
    return [
      el('strong', {}, labels[outcome.state]),
      el('small', { class: 'muted' }, 'Checked ' + date(outcome.checked_at)),
      amazonFindings(outcome.issues, product),
    ];
  }

  function historyReplaceMarket(productId, market) {
    const url = new URL(location.href);
    url.hash = 'publish/' + productId + '?' + new URLSearchParams({ market });
    window.history.replaceState(null, '', url);
  }

  function currentTemplateVersions(templates) {
    return templates.filter((item) => !templates.some((candidate) =>
      candidate.marketplace === item.marketplace && candidate.label === item.label &&
      candidate.category === item.category && candidate.version > item.version));
  }

  function portalMap(product, market) {
    const maps = ui.workspace()?.portal_categories || {};
    const tree = maps[product.category] || maps.other;
    if (!tree) return null;
    const kind = String(product.attrs?.jewellery_type?.value || '').trim();
    const nameBlob = [
      product.attrs?.name?.value, product.attrs?.description?.value, product.attrs?.package_contents?.value,
    ].filter(Boolean).join(' ').toLowerCase();
    const embellishment = /latkan|applique|embroidered leaf|decorative leaf|embellishment|felt/.test(nameBlob);
    const base = tree.defaults?.[market] || null;
    // Client preview; server resolve() applies jewellery_type + cues on export.
    if (!base) return null;
    if (kind && tree.jewellery_types?.includes(kind)) {
      return {
        ...base,
        subcategory: kind,
        category_label: kind,
        path_label: [...(base.path || [base.category]).slice(0, -1), kind].filter(Boolean).join(' › '),
        jewellery_type: kind,
        embellishment,
      };
    }
    if (embellishment) {
      return {
        ...base,
        category: 'Jewellery',
        subcategory: 'Brooches',
        category_label: 'Brooch',
        path_label: 'Jewellery › Brooches',
        embellishment: true,
      };
    }
    return { ...base, embellishment };
  }

  function portalPathText(product, market) {
    const entry = portalMap(product, market);
    if (!entry) return '';
    if (entry.jewellery_type) {
      const root = (entry.path && entry.path.length) ? entry.path.slice(0, -1).concat(entry.jewellery_type) : [entry.category, entry.jewellery_type];
      return root.filter(Boolean).join(' › ');
    }
    return entry.path_label || [entry.category, entry.subcategory].filter(Boolean).join(' › ');
  }

  function pickTemplate(templates, market, product) {
    const matches = currentTemplateVersions(templates).filter((item) =>
      item.marketplace === market && item.category === product.category);
    if (!matches.length) return null;
    const kind = String(product.attrs?.jewellery_type?.value || product.attrs?.decor_type?.value || '').toLowerCase();
    const portal = portalMap(product, market);
    const scored = matches.map((item) => {
      const label = item.label.toLowerCase();
      let score = item.reviewed ? 12 : 0;
      if (kind.includes('set') && label.includes('jewellery set')) score += 30;
      if (kind.includes('ring') && label.includes('ring') && !label.includes('jewellery set')) score += 28;
      if (kind.includes('earring') && label.includes('earring')) score += 24;
      if (kind.includes('brooch') && label.includes('brooch')) score += 26;
      if (kind.includes('pendant') && label.includes('pendant')) score += 24;
      if (kind.includes('necklace') && label.includes('necklace')) score += 22;
      if (kind.includes('bangle') && label.includes('bangle')) score += 22;
      if (kind.includes('bracelet') && label.includes('bracelet')) score += 22;
      if (portal?.category_label && label.includes(String(portal.category_label).toLowerCase())) score += 16;
      if (portal?.subcategory && label.includes(String(portal.subcategory).toLowerCase())) score += 10;
      if (label.includes('official')) score += 6;
      if (label.includes('reference')) score -= 4;
      return { item, score };
    }).sort((left, right) => right.score - left.score || right.item.version - left.item.version);
    return scored[0].item;
  }

  async function ensureTemplateReady(template) {
    if (!template) throw new Error('Add a seller template for this category first.');
    if (template.reviewed) return template;
    const confirmed = await api('templates/' + template.id + '/confirm', { method: 'POST', body: {} });
    return { ...template, ...confirmed.template, reviewed: true };
  }

  async function prepareListingFile({ template, skus, product, market, progress, acceptWarnings = false }) {
    const ready = await ensureTemplateReady(template);
    const batch = { template_id: ready.id, skus };
    const preview = await api('listing/preview', { method: 'POST', body: batch });
    const critical = preview.issues.filter((issue) => issue.level === 'critical');
    if (critical.length) return { ready, preview, critical, exports: null };
    if (preview.issues.some((issue) => issue.level === 'warning') && !acceptWarnings) {
      return { ready, preview, critical: [], exports: null, needsAck: true };
    }
    const response = await api('listing/export', {
      method: 'POST',
      body: {
        batches: [{
          ...batch,
          expected_revision: preview.revision,
          expected_versions: preview.product_versions,
        }],
        accept_warnings: preview.issues.some((issue) => issue.level === 'warning'),
      },
    });
    if (progress && market) {
      progress[market] = {
        portal: progress[market]?.portal,
        connection: progress[market]?.connection,
        stage: 'file_ready',
        export_id: response.exports[0].id,
        filename: response.exports[0].filename,
      };
    }
    return { ready, preview, critical: [], exports: response.exports };
  }

  async function publish(content, parameter) {
    const [productId, context] = (parameter || '').split('?');
    const targets = ['meesho', 'flipkart', 'amazon_in', 'myntra'];
    const stageLabels = {
      not_started: 'Ready', file_ready: 'File ready', uploaded: 'Uploaded',
      qc_pending: 'Awaiting QC', qc_passed: 'QC passed', qc_failed: 'QC failed',
      active: 'Active', live_confirmed: 'Buyer visible',
    };

    async function renderHub(area) {
      const [{ products }, { templates }] = await Promise.all([
        api('products?' + new URLSearchParams({ status: 'approved', page: '1' })),
        api('templates'),
      ]);
      const approved = (products || []).filter((row) => row.status === 'approved');
      const jewellery = approved.filter((row) => row.category === 'jewellery');
      const current = currentTemplateVersions(templates);
      const meeshoJewellery = pickTemplate(current, 'meesho', {
        category: 'jewellery',
        attrs: { jewellery_type: { value: 'Jewellery Set' } },
      });
      const bulkOut = el('div', { class: 'stacked launch-bulk-out', 'aria-live': 'polite' });
      const bulk = goButton('Prepare Meesho files for all jewellery (' + jewellery.length + ')', async () => {
        if (!jewellery.length) throw new Error('No approved jewellery products yet.');
        if (!meeshoJewellery) throw new Error('Upload a Meesho jewellery template first (Templates & mapping).');
        bulkOut.replaceChildren(el('p', { class: 'muted' }, 'Preparing Meesho listing workbook…'));
        const result = await prepareListingFile({
          template: meeshoJewellery,
          skus: jewellery.map((row) => row.sku),
        });
        if (result.critical?.length) {
          swap(bulkOut, el('p', { role: 'alert' }, 'Fix these before export:'),
            ...result.critical.map((issue) => el('p', {}, badge(issue.level), ' ', issue.message)),
            actions(link('Open Meesho template', 'templates/' + meeshoJewellery.id + '?market=meesho&category=jewellery', 'button secondary')));
          return;
        }
        if (result.needsAck) {
          const ack = input({ type: 'checkbox' });
          const again = goButton('Export with warnings acknowledged', async () => {
            if (!ack.checked) throw new Error('Tick the box after reviewing warnings.');
            const exported = await prepareListingFile({
              template: result.ready, skus: jewellery.map((row) => row.sku), acceptWarnings: true,
            });
            swap(bulkOut,
              el('p', {}, 'Meesho workbook ready for ' + jewellery.length + ' jewellery SKUs.'),
              el('ol', { class: 'launch-steps' },
                el('li', {}, 'Download the workbook'),
                el('li', {}, 'Upload in Meesho Supplier Panel'),
                el('li', {}, 'Record QC under Seller-panel uploads')),
              ...exported.exports.map((entry) => actions(
                download(entry.filename, 'listing/exports/' + entry.id + '/download'),
                el('a', { href: 'https://supplier.meesho.com/', target: '_blank', rel: 'noopener noreferrer', class: 'button primary' },
                  icon('store'), 'Open Meesho panel'),
                link('Record upload / QC', 'portal/' + entry.id, 'button secondary'))));
            feedback('Meesho jewellery listing file is ready.');
          }, 'primary', 'download');
          swap(bulkOut, el('p', {}, 'Listing check found warnings. Review, then export.'),
            ...result.preview.issues.map((issue) => el('p', {}, badge(issue.level), ' ', issue.message)),
            el('label', { class: 'verify' }, ack, 'I reviewed the warnings'),
            actions(again));
          return;
        }
        swap(bulkOut,
          el('p', {}, 'One Meesho file with ' + jewellery.length + ' jewellery products is ready.'),
          el('ol', { class: 'launch-steps' },
            el('li', {}, 'Download the workbook'),
            el('li', {}, 'Upload it in Meesho Supplier Panel → catalogue / bulk upload'),
            el('li', {}, 'Come back and record QC under Seller-panel uploads')),
          ...result.exports.map((entry) => actions(
            download(entry.filename, 'listing/exports/' + entry.id + '/download'),
            el('a', { href: 'https://supplier.meesho.com/', target: '_blank', rel: 'noopener noreferrer', class: 'button primary' },
              icon('store'), 'Open Meesho panel'),
            link('Record upload / QC', 'portal/' + entry.id, 'button secondary'))));
        feedback('Meesho jewellery listing file is ready.');
      }, 'primary', 'download');
      bulk.disabled = !jewellery.length || !meeshoJewellery;

      const cards = approved.map((row) => {
        const name = row.attrs?.name?.value || row.sku;
        const readyMarkets = targets.filter((market) => pickTemplate(current, market, row));
        return el('article', { class: 'launch-product-card' },
          el('div', { class: 'launch-product-copy' },
            el('strong', {}, name),
            el('span', { class: 'muted' }, row.sku + ' · ' + (categories()[row.category]?.label || row.category)),
            el('span', { class: 'launch-ready-pill' },
              readyMarkets.length
                ? readyMarkets.length + ' marketplace template' + (readyMarkets.length === 1 ? '' : 's')
                : 'Add a template to launch')),
          actions(
            link('Go Live', 'publish/' + row.id + (readyMarkets.includes('meesho') ? '?market=meesho' : ''), 'button primary', 'store'),
            link('Studio', 'studio/' + row.id, 'button secondary')));
      });

      const sku = input({ placeholder: 'Or type exact seller SKU', maxlength: 80, 'aria-label': 'Seller SKU' });
      const openSku = goButton('Open SKU', async () => {
        const product = await findProduct(null, sku.value);
        location.hash = 'publish/' + product.id;
      }, 'secondary');

      swap(area,
        el('section', { class: 'launch-hero panel padded' },
          el('p', { class: 'page-kicker' }, icon('store'), 'Marketplace listing AI'),
          el('h2', {}, 'Photos → price/stock → Go Live'),
          el('ol', { class: 'launch-steps launch-steps-hero' },
            el('li', {}, el('strong', {}, 'Approve'), ' product (price + stock pehle)'),
            el('li', {}, el('strong', {}, 'Prepare & open panel'), ' — Flipkart / Meesho QC-ready file'),
            el('li', {}, el('strong', {}, 'Upload'), ' seller panel mein, QC report wapas yahan')),
          el('p', { class: 'muted' },
            'In-app 1-click = approve + prepare workbook + portal handoff. Silent auto-upload abhi nahi (partner API pending).')),
        panel('Fast path · Meesho jewellery', form(
          el('p', {}, jewellery.length
            ? 'Saare ' + jewellery.length + ' approved jewellery SKUs ke liye ek Meesho file.'
            : 'Pehle jewellery approve karo — phir bulk Meesho prepare unlock.'),
          meeshoJewellery
            ? el('p', { class: 'muted' }, 'Template: ' + meeshoJewellery.label + (meeshoJewellery.reviewed ? '' : ' · prepare pe auto-confirm'))
            : el('p', { class: 'muted' }, 'Meesho jewellery template nahi — Templates pe blank workbook add karke Vidyora preset apply karo.'),
          actions(bulk, link('Templates & mapping', 'templates', 'button secondary')),
          bulkOut), null, 'store'),
        panel('Approved products', form(
          approved.length ? el('div', { class: 'launch-product-grid' }, ...cards) :
            errorEmpty('Abhi koi approved product nahi. Pehle price + stock daalo, studio mein Approve, phir Go Live.', 'box'),
          el('form', { class: 'compact-form', onsubmit: (event) => { event.preventDefault(); openSku.click(); } },
            field('Seller SKU', sku), openSku)), null, 'box'));
    }

    const lifecycleSteps = ['Ready', 'File ready', 'Uploaded', 'QC Pass', 'Live'];
    function lifecycleIndex(stage) {
      if (stage === 'live_confirmed') return 4;
      if (stage === 'qc_passed' || stage === 'active') return 3;
      if (stage === 'uploaded' || stage === 'qc_pending' || stage === 'qc_failed') return 2;
      if (stage === 'file_ready') return 1;
      return 0;
    }
    function attrValue(product, key) {
      const record = product.attrs?.[key];
      return record && record.value != null ? String(record.value) : '';
    }
    function handoffSteps(market, portal) {
      const names = {
        meesho: ['Supplier Panel kholo', 'Catalog Upload → Add Bulk Catalog → ye file upload karo', 'QC report download karke yahan drop karo'],
        flipkart: ['Seller Hub kholo', 'Listings / Bulk → ye file upload karo', 'QC report download → yahan drop (fail field yahin open)'],
        amazon_in: ['Seller Central kholo', 'Bulk upload → ye file', 'Processing report yahan attach karo'],
        myntra: ['Partner Portal kholo', 'Bulk upload → ye file', 'Validation report yahan attach karo'],
      };
      return el('ol', { class: 'launch-steps handoff-steps' },
        ...(names[market] || ['Seller panel kholo', 'Ye file upload karo', 'QC report yahan attach karo']).map((step) => el('li', {}, step)),
        portal?.guidance ? el('li', { class: 'muted' }, portal.guidance) : null);
    }

    const selected = productSearch(productId, async (area, product) => {
      const edit = link('Studio mein fix', 'studio/' + product.id, 'button secondary');
      if (product.status !== 'approved') {
        swap(area, panel(product.attrs.name?.value || product.sku, form(badge(product.status),
          el('p', {}, 'Pehle studio mein Approve karo — phir Go Live se Flipkart / Meesho file banegi.'),
          el('p', { class: 'muted' }, 'Pehle price + stock daalo, phir Approve.'),
          actions(edit, link('Back to Go Live hub', 'publish', 'button secondary')))));
        return;
      }
      const [{ templates }, { marketplaces: progress }, readyPayload] = await Promise.all([
        api('templates?' + new URLSearchParams({ category: product.category })),
        api(`products/${product.id}/listing-progress`),
        api(`products/${product.id}/channel-readiness`),
      ]);
      let readiness = readyPayload.readiness || {};
      let priceSuggestions = readyPayload.price_suggestions || [];
      const currentTemplates = currentTemplateVersions(templates);
      const host = el('div', { class: 'stacked' });
      const marketButtons = new Map();
      const primaryMarkets = ['meesho', 'flipkart'];
      const secondaryMarkets = targets.filter((market) => !primaryMarkets.includes(market));

      function updateCard(market) {
        const item = progress[market];
        const picked = pickTemplate(currentTemplates, market, product);
        const path = portalPathText(product, market);
        const channel = readiness[market];
        let copy = item.stale ? 'Product updated' : stageLabels[item.stage];
        if (item.stage === 'not_started') {
          if (channel && !channel.ready) copy = channel.label;
          else if (!picked) copy = 'Add template';
          else if (!picked.reviewed) copy = '1-click ready';
          else copy = 'Ready';
        }
        const node = marketButtons.get(market);
        node.replaceChildren(
          el('strong', {}, marketplaces[market]),
          el('span', {}, copy),
          channel ? el('span', { class: 'go-live-ready-pill ' + (channel.ready ? 'is-ready' : 'is-blocked') },
            channel.ready ? (market === 'flipkart' ? 'Flipkart-ready' : market === 'meesho' ? 'Meesho-ready' : 'Ready') : channel.label) : null,
          path ? el('small', { class: 'muted portal-path' }, path) : null,
        );
        node.setAttribute('aria-label', marketplaces[market] + ' · ' + copy + (path ? ' · ' + path : ''));
      }

      async function refreshReadiness() {
        const payload = await api(`products/${product.id}/channel-readiness`);
        readiness = payload.readiness || {};
        priceSuggestions = payload.price_suggestions || [];
        for (const market of targets) updateCard(market);
        return payload;
      }

      async function openMarket(market) {
        if (location.hash.startsWith('#publish/')) historyReplaceMarket(product.id, market);
        for (const [key, control] of marketButtons) control.setAttribute('aria-pressed', key === market ? 'true' : 'false');
        await refreshReadiness();
        const detail = (await api('products/' + product.id)).product;
        Object.assign(product, detail);
        const history = progress[market];
        const matches = currentTemplates.filter((item) => item.marketplace === market && item.category === product.category);
        const best = pickTemplate(currentTemplates, market, product);
        const channel = readiness[market] || { ready: false, critical: [], issues: [], label: 'Check blockers' };
        const templateContext = '?' + new URLSearchParams({ market, category: product.category, product: product.id });
        const portalContext = '?' + new URLSearchParams({ product: product.id, market });
        const portalLink = (label, style = 'button secondary') => el('a', {
          href: history.portal.url, target: '_blank', rel: 'noopener noreferrer', class: style,
        }, icon('store'), label);
        const uploadActions = (entry) => actions(
          download(entry.filename.endsWith('-legacy-handoff.zip') ? 'Download XLS handoff' : 'Download listing file',
            `listing/exports/${entry.export_id || entry.id}/download`),
          portalLink('Open ' + marketplaces[market] + ' panel', 'button primary'),
          link('Record upload / QC', 'portal/' + (entry.export_id || entry.id) + portalContext, 'button secondary'));

        const strip = el('div', { class: 'go-live-strip', 'aria-label': 'Listing lifecycle' },
          ...lifecycleSteps.map((label, index) => {
            const current = lifecycleIndex(history.stage);
            const state = index < current ? 'done' : index === current ? 'current' : '';
            return el('span', { class: 'go-live-step ' + state }, label);
          }));

        const pricingHost = el('div', { class: 'go-live-pricing stacked' });
        const costInput = input({ type: 'number', min: 0, step: 'any', value: attrValue(product, 'cost_price') });
        const sellInput = input({ type: 'number', min: 0, step: 'any', value: attrValue(product, 'selling_price') });
        const mrpInput = input({ type: 'number', min: 0, step: 'any', value: attrValue(product, 'mrp') });
        const stockInput = input({ type: 'number', min: 0, step: 1, value: attrValue(product, 'stock') });
        const chipRow = el('div', { class: 'suggestion-chips pricing-suggestions' });

        function redrawChips(suggestions) {
          const tips = suggestions?.length ? suggestions : [];
          chipRow.replaceChildren(...tips.map((tip) => button(tip.label, () => {
            if (tip.key === 'selling_price') sellInput.value = tip.value;
            if (tip.key === 'mrp') mrpInput.value = tip.value;
            if (tip.key === 'cost_price') costInput.value = tip.value;
          }, 'chip-button')));
        }
        redrawChips(priceSuggestions);

        const savePrices = goButton('Save price + stock', async () => {
          const fields = {};
          if (sellInput.value === '' || mrpInput.value === '' || stockInput.value === '') {
            throw new Error('Pehle selling price, MRP aur stock daalo.');
          }
          fields.selling_price = { value: Number(sellInput.value), verify: true };
          fields.mrp = { value: Number(mrpInput.value), verify: true };
          fields.stock = { value: Number(stockInput.value), verify: true };
          if (costInput.value !== '') fields.cost_price = { value: Number(costInput.value), verify: true };
          const saved = await api('products/' + product.id, {
            method: 'PATCH',
            body: {
              version: product.version,
              sku: product.sku,
              notes: product.notes || '',
              category: product.category,
              status: product.status,
              fields,
            },
          });
          Object.assign(product, saved.product);
          const payload = await refreshReadiness();
          redrawChips(payload.price_suggestions);
          feedback('Price + stock saved — Go Live blockers refresh ho gaye.');
          openMarket(market);
        }, 'secondary', 'check');

        pricingHost.replaceChildren(
          el('p', { class: 'muted' }, 'Pehle price + stock daalo — bina inke Prepare block rahega.'),
          el('div', { class: 'form-row' },
            field('Cost (optional)', costInput),
            field('Selling price', sellInput),
            field('MRP', mrpInput),
            field('Stock', stockInput)),
          chipRow,
          actions(savePrices));

        const blockers = (channel.critical || []).length
          ? table(['Field', 'Severity', 'What to fix', 'Action'], channel.critical.map((issue) => [
            issue.column || issue.target || 'Listing', badge(issue.level), issue.message,
            issue.target ? correction(product, market, issue.target) : edit,
          ]), 'Go Live blockers')
          : el('p', { class: 'go-live-clear' }, marketplaces[market] + ' ke liye price / stock / HSN blockers clear hain.');

        const qcFix = history.stage === 'qc_failed' && (history.fix_target || history.finding)
          ? el('div', { class: 'go-live-qc-fix' },
            el('strong', {}, 'QC fail — yahin se fix'),
            el('p', {}, history.finding || 'Portal ne listing reject ki.'),
            actions(
              history.fix_target
                ? correction(product, market, history.fix_target)
                : edit,
              history.export_id && link('QC report', 'portal/' + history.export_id + portalContext, 'button secondary')))
          : null;

        const nextStep = history.stale ? 'Product badla — neeche naya file prepare karo.' : {
          file_ready: 'File ready → panel mein upload → QC yahan drop.',
          uploaded: 'Upload recorded. QC report attach karo.',
          qc_pending: 'QC report refresh / attach karo.',
          qc_passed: 'QC Pass. Shopper URL confirm karo.',
          active: 'Active. Shopper URL confirm karo.',
          qc_failed: 'QC fail — field fix karke naya file prepare karo.',
          live_confirmed: 'Buyer-visible listing confirmed.',
        }[history.stage];
        const activity = history.export_id && panel('Status', form(
          strip,
          el('strong', {}, stageLabels[history.stage] || history.stage),
          el('p', {}, nextStep),
          history.finding && el('p', { class: 'muted' }, history.finding),
          qcFix,
          history.stale
            ? actions(link('Earlier upload', 'portal/' + history.export_id + portalContext, 'button secondary'))
            : uploadActions(history)), null, 'store');

        const portalPath = portalPathText(product, market);
        const portalInfo = portalPath
          ? el('p', { class: 'portal-category-callout' },
            el('strong', {}, 'Portal category'),
            el('span', {}, portalPath),
            el('small', { class: 'muted' },
              marketplaces[market] + ' leaf — export category columns auto-fill.'))
          : null;

        if (!matches.length) {
          const preset = (ui.workspace()?.template_presets || []).find((item) =>
            item.marketplace === market && item.category === product.category);
          swap(host, activity, panel('Go Live · ' + marketplaces[market], form(
            strip,
            portalInfo,
            el('p', {}, 'Abhi ' + (categories()[product.category]?.label || product.category) +
              ' ka ' + marketplaces[market] + ' template nahi hai.'),
            el('p', { class: 'muted' },
              preset
                ? 'Seller panel se blank workbook download karo, Templates pe add karo, phir “Apply Vidyora preset” dabao (' + preset.label + ').'
                : 'Seller panel se blank workbook download karke Templates & mapping mein add karo.'),
            actions(portalLink('Open seller panel', 'button primary'),
              link('Add template', 'templates/' + templateContext, 'button secondary')))), null, 'store');
          return;
        }

        const choices = matches.map((item) => [
          item.id,
          item.label + ' · v' + item.version + (item.reviewed ? '' : ' · auto-confirm on prepare')
            + (item.settings?.preset_id || item.preset_id ? ' · preset' : ''),
        ]);
        const template = selection(
          matches.length > 1 ? [['', 'Choose template'], ...choices] : choices,
          best?.id || (matches.length === 1 ? matches[0].id : ''),
        );
        const results = el('div', { class: 'stacked', 'aria-live': 'polite' });
        const xlsMode = selection([['native', 'Native XLS'], ['handoff', 'Manual paste into original workbook']], 'native');
        const legacyFormat = field('Legacy XLS output', xlsMode);
        const updateFormat = () => {
          legacyFormat.hidden = !matches.find((item) => item.id === template.value)?.filename.toLowerCase().endsWith('.xls');
          results.replaceChildren();
        };
        template.addEventListener('change', updateFormat);
        xlsMode.addEventListener('change', () => results.replaceChildren());
        updateFormat();

        function showExportReady(entry) {
          const fileId = entry.export_id || entry.id;
          swap(results,
            el('div', { class: 'launch-success' },
              el('strong', {}, marketplaces[market] + ' file ready — panel mein upload karo'),
              handoffSteps(market, history.portal),
              uploadActions({ ...entry, export_id: fileId, id: fileId })));
        }

        const prepare = goButton('Prepare & open panel', async () => {
          if (!template.value) throw new Error('Seller template choose karo.');
          if (!(channel.ready)) {
            const missing = (channel.critical || []).map((issue) => issue.target || issue.column).filter(Boolean);
            throw new Error('Pehle blockers fix karo: ' + (missing.join(', ') || 'price + stock'));
          }
          if (!sellInput.value || !mrpInput.value || stockInput.value === '') {
            throw new Error('Pehle selling price, MRP aur stock daalo.');
          }
          const selectedTemplate = matches.find((item) => item.id === template.value);
          results.replaceChildren(el('p', { class: 'muted' }, 'Listing check + file prepare…'));
          const outcome = await prepareListingFile({
            template: selectedTemplate,
            skus: [product.sku],
            product,
            market,
            progress,
          });
          const selectedStill = matches.find((item) => item.id === template.value);
          if (selectedStill) Object.assign(selectedStill, { reviewed: true });
          if (outcome.critical.length) {
            swap(results,
              el('p', { role: 'alert' }, 'Ye required items fix karke phir Prepare dabao.'),
              table(['Field', 'Severity', 'What to fix', 'Action'], outcome.critical.map((issue) => [
                issue.column || 'Listing', badge(issue.level), issue.message,
                issue.target && issue.target !== 'category'
                  ? correction(product, market, issue.target)
                  : link('Open template', 'templates/' + outcome.ready.id + templateContext, 'button secondary'),
              ]), 'Listing blockers'),
              actions(edit.cloneNode(true),
                link('Template mapping', 'templates/' + outcome.ready.id + templateContext, 'button secondary')));
            return;
          }
          if (outcome.needsAck) {
            const confirm = input({ type: 'checkbox' });
            const exportAnyway = goButton('Prepare with warnings + open panel', async () => {
              if (!confirm.checked) throw new Error('Warnings review karke tick karo.');
              const exported = await prepareListingFile({
                template: outcome.ready, skus: [product.sku], product, market, progress, acceptWarnings: true,
              });
              updateCard(market);
              showExportReady(exported.exports[0]);
              window.open(history.portal.url, '_blank', 'noopener,noreferrer');
              feedback(marketplaces[market] + ' file ready — seller panel open.');
            }, 'primary', 'download');
            swap(results,
              el('p', {}, 'Almost ready — warnings dekh lo, phir prepare.'),
              table(['Field', 'Severity', 'Note'], outcome.preview.issues.map((issue) => [
                issue.column || 'Listing', badge(issue.level), issue.message,
              ]), 'Listing warnings'),
              el('label', { class: 'verify' }, confirm, 'Warnings review kar liye'),
              actions(exportAnyway));
            return;
          }
          updateCard(market);
          showExportReady(outcome.exports[0]);
          window.open(history.portal.url, '_blank', 'noopener,noreferrer');
          feedback(marketplaces[market] + ' file ready — seller panel open.');
        }, 'primary', 'download');
        prepare.disabled = !channel.ready;

        swap(host, activity || panel('Lifecycle', form(strip), null, 'store'),
          panel('Go Live · ' + marketplaces[market], form(
            portalInfo,
            el('p', { class: 'muted' },
              'Photos → price/stock → Prepare & open panel. Auto-upload API nahi — QC-ready file + handoff.'),
            blockers,
            pricingHost,
            field('Seller template', template),
            legacyFormat,
            actions(prepare,
              button('Fine-tune mapping', () => {
                if (!template.value) { feedback('Pehle template choose karo.', true); return; }
                location.hash = 'templates/' + template.value + templateContext;
              }, 'secondary'),
              portalLink('Open seller panel')),
            results), null, 'store'));
      }

      for (const market of [...primaryMarkets, ...secondaryMarkets]) {
        const control = el('button', {
          type: 'button',
          class: 'market-choice' + (primaryMarkets.includes(market) ? ' market-choice-primary' : ''),
          onclick: () => openMarket(market),
        });
        marketButtons.set(market, control);
        updateCard(market);
      }
      const from = new URLSearchParams(context).get('market');
      const initial = targets.includes(from) ? from
        : primaryMarkets.find((market) => progress[market]?.export_id)
        || primaryMarkets.find((market) => pickTemplate(currentTemplates, market, product))
        || targets.find((market) => progress[market]?.export_id)
        || targets.find((market) => pickTemplate(currentTemplates, market, product))
        || 'meesho';
      swap(area,
        panel(product.attrs.name?.value || product.sku, form(
          el('p', {}, product.sku + ' · ' + (categories()[product.category]?.label || product.category)),
          el('p', { class: 'muted' }, 'Flipkart / Meesho pehle — Myntra / Amazon secondary export-ready.'),
          el('div', { class: 'market-choices', role: 'group', 'aria-label': 'Choose a marketplace' },
            [...marketButtons.values()]),
          actions(edit, link('All products', 'publish', 'button secondary'))), null, 'store'),
        host);
      openMarket(initial);
    });

    if (!productId) {
      const hub = el('div', { class: 'workspace-section' });
      swap(content,
        title('Go Live', 'Photos → price/stock → Flipkart/Meesho QC-ready file + “yahan upload karo” guide.', null, 'store'),
        hub);
      renderHub(hub).catch((error) => feedback(error.message, true));
      return;
    }
    swap(content, title('Go Live', 'Blockers clear karo, Prepare & open panel — QC report wapas yahin.',
      link('All products', 'publish', 'button secondary'), 'store'), selected);
  }

  async function listing(content, parameter) {
    const [templateId, context] = (parameter || '').split('?');
    const copyFrom = new URLSearchParams(context).get('from');
    const { templates } = await api('templates');
    const models = templates.map((template) => [template.id, marketplaces[template.marketplace] + ' · ' + template.label + ' v' + template.version]);
    if (!models.length) {
      content.replaceChildren(title('Marketplace export centre', 'Validate verified catalogue data against seller templates.', null, 'download'),
        panel('Export centre', placeholder('Add a marketplace template', 'Upload a seller-panel workbook to start mapping and validation.', 'templates', 'Open templates', 'layers'), null, 'download'));
      return;
    }
    const selectedTemplate = selection(models, models.some(([id]) => id === templateId) ? templateId : models[0][0]);
    const xlsMode = selection([['native', 'Native XLS'], ['handoff', 'Original workbook and separate values CSV']], 'native');
    const legacyFormat = field('Legacy XLS output', xlsMode);
    const updateFormat = () => { legacyFormat.hidden = !templates.find((item) => item.id === selectedTemplate.value)?.filename.toLowerCase().endsWith('.xls'); };
    selectedTemplate.addEventListener('change', updateFormat);
    updateFormat();
    const skus = textArea({ rows: 4, placeholder: 'Enter seller SKUs separated by commas or new lines' });
    if (copyFrom) {
      const history = await api('listing/exports');
      const saved = history.exports.find((item) => item.id === copyFrom && item.template_id === templateId);
      if (saved) skus.value = saved.selection.join('\n');
    }
    const warning = input({ type: 'checkbox' });
    const shown = el('div', { class: 'stacked' });
    const queued = el('div', { class: 'stacked' });
    const outputs = el('div', { class: 'stacked' });
    const batches = [];
    let preview;

    function selectionBatch() {
      if (!skuList(skus.value).length) throw new Error('Enter at least one seller SKU.');
      return { template_id: selectedTemplate.value, skus: skuList(skus.value),
        ...(!legacyFormat.hidden ? { xls_mode: xlsMode.value } : {}) };
    }
    function drawBatch() {
      swap(queued, batches.length ? table(['Template', 'Products', 'Action'], batches.map((batch, index) => [
        models.find(([id]) => id === batch.template_id)?.[1], batch.skus.length,
        button('Remove', () => { batches.splice(index, 1); drawBatch(); }, 'text-button'),
      ]), 'Export batches') : null);
    }
    const generate = goButton('Generate listing files', async () => {
      const requested = batches.length ? batches : [selectionBatch()];
      const outcome = await api('listing/export', { method: 'POST', body: { batches: requested, accept_warnings: warning.checked } });
      const zip = new URLSearchParams();
      for (const row of outcome.exports) zip.append('id', row.id);
      outputs.replaceChildren(actions(...outcome.exports.map((item) => download(item.filename, `listing/exports/${item.id}/download`)),
        outcome.exports.length > 1 && download('Download ZIP', 'listing/zip?' + zip),
        link('Export history', 'exports', 'button secondary'),
        link('Record seller-panel upload', 'portal/' + outcome.exports[0].id, 'button secondary')));
      feedback('Listing files generated.');
    }, 'primary', 'download');
    const validate = goButton('Preview and validate', async () => {
      const batch = selectionBatch();
      preview = await api('listing/preview', { method: 'POST', body: batch });
      const columns = [...new Set(preview.rows.flatMap((row) => Object.keys(row.values)))].slice(0, 12);
      const errors = preview.issues.filter((issue) => issue.level === 'critical').length;
      const warnings = preview.issues.filter((issue) => issue.level === 'warning').length;
      const notes = preview.issues.filter((issue) => issue.level === 'info').length;
      swap(shown, el('p', { class: 'validation-summary' },
        `${errors} critical · ${warnings} warnings · ${notes} notes · ${preview.rows.length} products`),
        preview.issues.length ? table(['SKU', 'Row', 'Column', 'Severity', 'Finding'], preview.issues.slice(0, 150).map((issue) => [
          issue.sku || '—', issue.row || '—', issue.column || '—', badge(issue.level), issue.message,
        ]), 'Listing issues') : null,
        table(['SKU', ...columns], preview.rows.slice(0, 50).map((row) =>
          [row.sku, ...columns.map((key) => row.values[key] == null ? '—' : String(row.values[key]))]), 'Listing preview'),
        actions(goButton('Download validation report', () => jsonReport(preview, 'vidyora-listing-validation.json'), 'secondary'),
          !errors && button('Add batch to export', () => {
            if (batches.length === 6) { feedback('An export can contain up to six batches.', true); return; }
            batches.push(batch);
            drawBatch();
          }, 'secondary', 'plus')));
    }, 'secondary', 'search');
    content.replaceChildren(title('Marketplace export centre', 'Validate verified catalogue data against the selected seller template.',
      [link('Amazon connection', 'amazon', 'button secondary'), link('Flipkart connection', 'flipkart', 'button secondary')], 'download'),
      panel('Listing selection', form(
        field('Marketplace template', selectedTemplate, null, 'layers'),
        legacyFormat,
        field('Seller SKUs', skus, null, 'tag'),
        actions(validate), shown), null, 'layers'),
      panel('Export files', form(queued,
        el('label', { class: 'verify' }, warning, 'I reviewed any validation warnings.'),
        actions(generate, link('Export history', 'exports', 'button secondary')), outputs), null, 'download'));
  }

  async function portalUploads(content, parameter) {
    const [exportId, context] = (parameter || '').split('?');
    const params = new URLSearchParams(context);
    const returnTo = params.get('product');
    const { exports } = await api('portal-uploads');
    const exportRows = exports.map((entry) => [
      entry.filename, entry.portal.name, date(entry.created_at),
      link('Track seller upload', 'portal/' + entry.id, 'button secondary'),
    ]);
    content.replaceChildren(title('Seller-panel uploads', 'Download the listing file, submit it on the official seller panel, then import the resulting QC report.',
      returnTo && link('Back to marketplace launch', 'publish/' + returnTo + '?market=' + encodeURIComponent(params.get('market') || ''), 'button secondary'), 'store'),
      panel('Generated exports', exports.length ? table(['Export', 'Marketplace', 'Created', 'Action'], exportRows, 'Seller-panel uploads') :
        errorEmpty('Generate a listing export before recording a seller-panel upload.', 'store'), null, 'store'),
      el('div', { class: 'stacked', id: 'portal-evidence' }));
    if (!exportId) return;
    const detail = await api('portal-uploads/' + exportId);
    const host = content.querySelector('#portal-evidence');
    const reference = input({ maxlength: 150, placeholder: 'Copy the upload ID, job ID or receipt reference from the seller panel' });
    const submittedFile = input({ type: 'file', accept: '.xls,.xlsx,.xlsm,.csv,.tsv' });
    const upload = goButton('Record portal reference', async () => {
      const file = submittedFile.files[0];
      if (detail.manual_paste && !file) throw new Error('Select the completed workbook you uploaded to the seller panel.');
      const entry = file ? requestFile(file, { reference: reference.value }) : { reference: reference.value };
      await api('portal-uploads/' + exportId + '/receipts', { method: 'POST', body: entry });
      await portalUploads(content, parameter);
      feedback('Seller-panel upload reference recorded.');
    });

    function receiptPanel(receipt) {
      const file = fileZone('report-' + receipt.id, '.xls,.xlsx,.xlsm,.csv,.tsv', false, 'Upload the QC or processing report from the portal.');
      const controls = el('div', { class: 'stacked' });
      async function inspect(sheetName) {
        const source = file.files()[0];
        const result = await api('portal-receipts/' + receipt.id + '/preview', {
          method: 'POST', body: requestFile(source, sheetName ? { sheet: sheetName } : {}),
        });
        if (source !== file.files()[0]) return;
        const sheet = selection(result.sheets.map((name) => [name, name]), result.sheet);
        guarded(sheet, () => inspect(sheet.value));
        const row = input({ type: 'number', min: 1, max: 200, value: result.header });
        const first = input({ type: 'number', min: 2, max: 202, value: result.first });
        const sku = input({ type: 'number', min: 1, max: 256, value: result.columns.sku });
        const state = input({ type: 'number', min: 1, max: 256, value: result.columns.status });
        const message = input({ type: 'number', min: 1, max: 256, value: result.columns.message });
        controls.replaceChildren(el('div', { class: 'form-row' },
          field('Report tab', sheet), field('Header row', row), field('First product row', first), field('SKU column', sku),
          field('Status column', state), field('Error message column', message)),
          el('p', { class: 'muted option-values' }, result.headers.map((label, index) => label && `${index + 1} ${label}`).filter(Boolean).slice(0, 22).join(' · ')),
          actions(goButton('Import QC evidence', async () => {
            const extra = { sheet: sheet.value, header: row.value, first: first.value, sku: sku.value };
            if (state.value) extra.status = state.value;
            if (message.value) extra.message = message.value;
            const saved = await api('portal-receipts/' + receipt.id + '/reports', { method: 'POST', body: requestFile(source, extra) });
            feedback(saved.duplicate ? 'This report mapping is already recorded.' : 'Seller QC evidence attached.');
            await portalUploads(content, parameter);
          })));
      }
      const reports = receipt.reports.map((report) => {
        const counts = report.outcomes.rows.reduce((sum, entry) => {
          sum[entry.outcome] = (sum[entry.outcome] || 0) + 1;
          return sum;
        }, {});
        const summary = Object.entries(counts).map(([outcome, count]) => `${count} ${outcome}`).join(' · ');
        return el('details', { class: 'document-preview' }, el('summary', {}, report.filename + ' · ' + summary),
          el('p', { class: 'muted' }, report.outcomes.all_reported_passed ?
            'This report contains a passing status for every submitted SKU.' :
            'Review unresolved or unreported SKUs before considering this upload verified.'),
          report.outcomes.outside_export ? el('p', { class: 'muted' }, `${report.outcomes.outside_export} report rows did not match the exported SKU selection.`) : null,
          table(['Exported SKU', 'QC evidence', 'Portal status', 'Finding', 'Fix'], report.outcomes.rows.map((entry) => {
            const target = entry.target || null;
            const productLink = returnTo && (entry.outcome === 'failed' || entry.outcome === 'review')
              ? (target
                ? link('Fix ' + (ui.labelFor(target) || target), 'studio/' + returnTo + '?' + new URLSearchParams({
                  market: params.get('market') || '', field: target,
                }), 'button secondary')
                : link('Open Go Live', 'publish/' + returnTo + (params.get('market') ? '?market=' + encodeURIComponent(params.get('market')) : ''), 'button secondary'))
              : (entry.outcome === 'failed' || entry.outcome === 'review')
                ? el('span', { class: 'muted' }, target || 'Studio mein fix')
                : '—';
            return [entry.sku, badge(entry.outcome), entry.portal_status || '—', entry.message || '—', productLink];
          }), 'Marketplace QC report'), actions(
            download('Original report', 'portal-reports/' + report.id + '/download'),
            returnTo && link('Back to Go Live', 'publish/' + returnTo + (params.get('market') ? '?market=' + encodeURIComponent(params.get('market')) : ''), 'button secondary')));
      });
      return panel('Upload reference ' + receipt.provider_reference, form(el('p', { class: 'muted' }, receipt.uploaded_filename), file.zone, actions(goButton('Inspect QC report', () => inspect(), 'secondary')),
        controls, ...reports));
    }
    host.replaceChildren(panel(detail.filename, form(
      el('p', { class: 'muted' }, detail.portal.guidance),
      detail.manual_paste ? el('p', { class: 'muted' }, 'Paste the mapped CSV values into the original XLS, then upload the completed workbook.') : null,
      actions(download('Download original export', 'listing/exports/' + exportId + '/download'),
        el('a', { class: 'button primary', href: detail.portal.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open ' + detail.portal.name)),
      field('Seller panel upload reference', reference),
      field(detail.manual_paste ? 'Completed workbook submitted' : 'Submitted file if different from the generated export', submittedFile),
      actions(upload))), ...detail.receipts.map(receiptPanel));
  }

  async function amazonConnection(content, productId) {
    const connection = await api('amazon');
    if (!connection.enabled) {
      content.replaceChildren(title('Amazon India connection'), panel(null, errorEmpty(
        'An operator must configure an authorized Amazon India seller connection for this workspace.')));
      return;
    }
    const selectionPanel = productSearch(productId, (area, product) => {
      const source = textArea({ rows: 12, spellcheck: 'false', placeholder: 'Paste the listing payload structure from your Amazon seller schema.' });
      const result = el('div', { class: 'stacked' });
      const confirmed = input({ placeholder: product.sku, maxlength: 80 });
      const inventoryResult = el('div', { class: 'stacked', 'aria-live': 'polite' });
      const inventory = goButton('Compare Amazon stock', async () => {
        inventoryResult.replaceChildren();
        const preview = await api('amazon/inventory', { method: 'POST', body: { product_id: product.id } });
        inventoryResult.append(el('p', {}, `Amazon stock ${preview.before} · Vidyora AI stock ${preview.after}`));
        if (!preview.live || preview.before === preview.after) return;
        const verify = input({ maxlength: 80, placeholder: product.sku });
        inventoryResult.append(field('Confirm seller SKU to sync this stock', verify),
          goButton('Sync stock to Amazon', async () => {
            if (verify.value !== product.sku) throw new Error('Enter the exact seller SKU.');
            const outcome = await api('amazon/inventory', { method: 'POST', body: {
              product_id: product.id, version: preview.version, confirm_sku: verify.value, submit: true,
            } });
            swap(inventoryResult, el('p', {}, outcome.status === 'matched' ? 'Amazon already reports this stock.' :
              outcome.status === 'accepted' ? 'Amazon accepted the stock update. Check again to confirm the reported quantity.' :
                'Amazon stock update · ' + outcome.status), amazonFindings(outcome.result?.issues, product));
          }));
      }, 'secondary');
      const show = (data) => {
        swap(result, el('p', {}, 'Amazon outcome · ' + (data.status || 'received')),
          data.result?.submission_id ? el('small', { class: 'muted' }, 'Submission ' + data.result.submission_id) : null,
          amazonFindings(data.result?.issues, product));
      };
      const validate = goButton('Run Amazon validation preview', async () => {
        let template;
        try { template = JSON.parse(source.value); } catch { throw new Error('Enter a valid JSON payload template.'); }
        const response = await api('amazon/validate', { method: 'POST', body: { product_id: product.id, template } });
        show(response);
        if (connection.live && response.status === 'accepted') {
          result.append(field('Confirm exact SKU for live submission', confirmed),
            actions(goButton('Submit live listing to Amazon', async () => {
              if (confirmed.value !== product.sku || !window.confirm('Submit this listing to Amazon India?')) {
                throw new Error('Confirm the exact SKU before submitting.');
              }
              confirmed.value = '';
              show(await api('amazon/publish', { method: 'POST', body: { validation_id: response.id, confirm_sku: product.sku } }));
            })));
        }
      }, 'primary');
      const status = goButton('Read Amazon listing status', async () => {
        const outcome = await api('amazon/status', { method: 'POST', body: { product_id: product.id } });
        swap(result, ...amazonLiveStatus(outcome, product));
      }, 'secondary');
      area.replaceChildren(panel(product.sku, form(
        field('Amazon payload template (JSON)', source, 'Use the actual category schema. Reference a verified master field with {"$field":"name"}.'),
        actions(validate, status, link('Back to marketplace launch', 'publish/' + product.id + '?market=amazon_in', 'button secondary')), result,
        el('hr'), actions(inventory), inventoryResult)));
    });
    swap(content, title('Amazon India connection', connection.live ?
      'Seller-authorized validation and explicit live submission.' : 'Seller-authorized validation preview and listing status.'),
    selectionPanel, panel('Submission history', connection.reports.length ?
      table(['SKU', 'Operation', 'Outcome', 'Created'], connection.reports.map((row) => [
        row.sku, row.mode, badge(row.status), date(row.created_at),
      ]), 'Amazon submission history') : errorEmpty('No Amazon operations recorded.')));
  }

  async function amazonBatch(content) {
    const connector = await api('amazon');
    if (!connector.enabled) {
      swap(content, title('Amazon batches'), panel('Connection needed',
        form(el('p', {}, 'Connect your authorized Amazon India seller account to validate and queue a batch.'))));
      return;
    }
    const queue = await api('amazon/batches');
    const selection = queue.eligible.map((entry) => [entry, input({ type: 'checkbox', 'aria-label': 'Select ' + entry.sku })]);
    const confirm = input({ type: 'checkbox' });
    let requestId;
    let lastChoice;
    const submit = goButton('Queue live Amazon batch', async () => {
      const ids = selection.filter(([, checked]) => checked.checked).map(([entry]) => entry.validation_id);
      if (!confirm.checked || !ids.length || ids.length > queue.maximum) {
        throw new Error(`Select 1–${queue.maximum} validated SKUs and confirm live publishing.`);
      }
      const choice = ids.join(',');
      if (choice !== lastChoice) {
        requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
        lastChoice = choice;
      }
      await api('amazon/batches', { method: 'POST', body: { request_id: requestId, validation_ids: ids, confirm_live: true } });
      feedback('Amazon batch queued.');
      await amazonBatch(content);
    });
    const recent = queue.batches.map((batch, index) => el('details', { open: index === 0 },
      el('summary', {}, `${date(batch.created_at)} · ${batch.entries.length} SKUs`),
      table(['SKU', 'Outcome', 'Amazon message', 'Action'], batch.entries.map((entry) => [
        entry.sku, entry.status === 'accepted' ? 'Accepted for processing' : entry.status,
        (entry.remote_result?.issues || []).map((issue) => issue.message).join(' · ') || '—',
        link('Open listing', 'publish/' + entry.product_id + '?market=amazon_in'),
      ]), 'Batch listing outcomes'), batch.entries.some((entry) => entry.status === 'queued') ? actions(
        goButton('Cancel queued listings', async () => {
          const result = await api('amazon/batches/' + batch.id + '/cancel', { method: 'POST', body: {} });
          feedback(`${result.cancelled} queued listings cancelled.`);
          await amazonBatch(content);
        }, 'secondary')) : null));
    swap(content, title('Amazon batches', 'Queue reviewed listings together and track each SKU.', goButton('Refresh', () => amazonBatch(content), 'secondary'), 'layers'),
      panel('Eligible listings', form(selection.length ? table(['Select', 'SKU'], selection.map(([entry, control]) => [control, entry.sku]),
        'Validated Amazon listings') : el('p', {}, 'Run Amazon validation on approved products to make them available here.'),
      queue.live && selection.length ? el('label', { class: 'verify' }, confirm, 'Submit these listings to the live Amazon India account.') : null,
      queue.live && selection.length ? actions(submit) : el('p', { class: 'muted' }, queue.live ? '' : 'Live publishing is disabled.'),
      actions(link('Open Amazon validation', 'amazon', 'button secondary')))),
      panel('Recent batches', form(recent.length ? recent : el('p', {}, 'No Amazon batches recorded yet.'))));
  }

  async function flipkartConnection(content, productId) {
    const connection = await api('flipkart');
    if (!connection.enabled) {
      content.replaceChildren(title('Flipkart connection'), panel(null, errorEmpty(
        'An operator must configure an authorized Flipkart seller connection for this workspace.')));
      return;
    }
    const selected = productSearch(productId, (area, product) => {
      const operation = selection([['inventory', 'Stock at one location'], ['price', 'Selling price and MRP']], 'inventory');
      const pid = input({ minlength: 13, maxlength: 16, placeholder: 'From the authorized listing' });
      const location = selection([['', 'Choose a fulfillment location'], ...connection.locations.map((key) => [key, key])], '');
      const viewed = el('div', { class: 'stacked' });
      const previewed = el('div', { class: 'stacked' });
      const read = goButton('Read Flipkart listing', async () => {
        const result = await api('flipkart/listing', { method: 'POST', body: { product_id: product.id } });
        if (result.listing?.product_id) pid.value = result.listing.product_id;
        viewed.replaceChildren(result.listing ? el('pre', { class: 'api-result' }, JSON.stringify(result.listing, null, 2)) :
          el('p', { class: 'muted' }, 'No listing returned for this SKU.'));
      }, 'secondary');
      const preview = goButton('Preview from verified data', async () => {
        const values = { product_id: product.id, operation: operation.value, marketplace_product_id: pid.value, location: location.value };
        const result = await api('flipkart/reconcile', { method: 'POST', body: values });
        previewed.replaceChildren(el('pre', { class: 'api-result' }, JSON.stringify(result.payload, null, 2)));
        if (connection.live) {
          const confirm = input({ placeholder: product.sku });
          previewed.append(field('Confirm exact SKU for a live update', confirm),
            actions(goButton('Send update to Flipkart', async () => {
              if (confirm.value !== product.sku || !window.confirm('Update this listing on Flipkart?')) {
                throw new Error('Confirm the exact SKU before sending this update.');
              }
              const reply = await api('flipkart/reconcile', { method: 'POST', body: {
                ...values, product_version: result.product_version, confirm_sku: confirm.value, submit: true,
              } });
              previewed.replaceChildren(el('p', {}, 'Flipkart outcome · ' + reply.status), el('pre', { class: 'api-result' },
                JSON.stringify(reply.response, null, 2)));
            })));
        }
      });
      area.replaceChildren(panel(product.sku, form(actions(read,
        link('Back to marketplace launch', 'publish/' + product.id + '?market=flipkart', 'button secondary')), viewed, el('div', { class: 'form-row' }, field('Operation', operation),
        field('Marketplace product ID', pid), field('Stock location', location)), actions(preview), previewed)));
    });
    content.replaceChildren(title('Flipkart connection', connection.live ? 'Authorized price and inventory reconciliation.' : 'Authorized status and local sync previews.'),
      selected, panel('Sync history', connection.history.length ?
        table(['SKU', 'Operation', 'Outcome', 'Created'], connection.history.map((entry) => [
          entry.sku, entry.operation, badge(entry.status), date(entry.created_at),
        ]), 'Flipkart synchronization history') : errorEmpty('No updates sent.')));
  }

  async function imageDelivery(content, identifier) {
    const selected = productSearch(identifier, async (area, product) => {
      const settings = await api(`products/${product.id}/image-delivery`);
      const urlField = textArea({ rows: 3, placeholder: 'One HTTPS image URL per line' });
      const shared = el('div', { class: 'stacked' });
      const image = selection(product.images.map((item) => [item.digest, item.filename]), product.images[0]?.digest || '');
      const days = input({ type: 'number', min: 1, max: 365, value: 90 });
      const links = settings.links.map((entry) => [
        product.images.find((item) => item.digest === entry.image_digest)?.filename || 'Product preview',
        date(new Date(entry.expires * 1000).toISOString()),
        entry.revoked_at ? 'Revoked' : entry.expires * 1000 <= Date.now() ? 'Expired' : 'Active',
        !entry.revoked_at && goButton('Revoke', async () => {
          if (!window.confirm('Revoke this marketplace image link?')) return;
          await api(`products/${product.id}/image-delivery/${entry.id}/revoke`, { method: 'POST' });
          await imageDelivery(content, product.id);
        }, 'secondary'),
      ]);
      swap(area,
        panel('Approved CDN intake', form(settings.cdn_hosts.length ?
          el('p', { class: 'muted' }, settings.cdn_hosts.join(', ')) : el('p', { class: 'muted' }, 'An operator must configure approved CDN hosts.'),
        settings.cdn_hosts.length ? field('Product image URLs', urlField) : null,
        settings.cdn_hosts.length ? actions(goButton('Attach images from CDN', async () => {
          await api(`products/${product.id}/images/from-url`, { method: 'POST', body: { urls: skuList(urlField.value) } });
          await imageDelivery(content, product.id);
          feedback('Images added to the product.');
        })) : null)),
        panel('Marketplace image links', form(settings.sharing && product.images.length ?
          el('div', { class: 'form-row' }, field('Product image', image), field('Expiry in days', days)) : null,
        settings.sharing && product.images.length ? actions(goButton('Create public image link', async () => {
          if (!window.confirm('Make this image preview accessible to anyone who has its link?')) return;
          const data = await api(`products/${product.id}/image-delivery`, { method: 'POST',
            body: { image_digest: image.value, days: Number(days.value) } });
          const url = input({ value: data.url, readonly: true });
          shared.replaceChildren(field('Copy image link', url), el('small', { class: 'muted' }, 'Copy this URL now. The full token is only shown once.'));
          url.select();
        })) : el('small', { class: 'muted' }, settings.sharing ? 'Attach a product image first.' : 'Configure the public HTTPS app URL to create marketplace links.'),
        shared, links.length ? table(['Image', 'Expiry', 'Status', 'Action'], links, 'Marketplace image links') : null)));
    });
    content.replaceChildren(title('Product image delivery', 'Attach images from approved sources or generate explicitly shared marketplace previews.'), selected);
  }

  async function exportHistory(content) {
    const { exports } = await api('listing/exports');
    content.replaceChildren(title('Marketplace export history', 'Review previously generated listing files.', link('New export', 'listing', 'button primary', 'download'), 'clock'),
      panel('Export archive', exports.length ? table(['File', 'Mapping revision', 'Warnings', 'Created', 'Download'], exports.map((entry) => [
        entry.filename, entry.mapping_revision, entry.findings.length, date(entry.created_at),
        actions(download('Download', `listing/exports/${entry.id}/download`),
          entry.selection.length ? link('Regenerate', `listing/${entry.template_id}?from=${entry.id}`, 'button secondary') : null),
      ]), 'Marketplace export history') : errorEmpty('No marketplace listing exports yet.', 'clock'), null, 'clock'));
  }

  async function library(content) {
    const { images } = await api('images');
    content.replaceChildren(title('Image library', 'Browse uploaded product images and their originals.', null, 'image'),
      panel('Product imagery', images.length ? el('div', { class: 'asset-grid padded' }, images.map((image) => {
        const assetPath = `products/${image.product_id}/images/${image.digest}`;
        return el('article', { class: 'asset-item' }, el('img', { src: new URL(assetPath, apiBase).href, alt: image.filename, loading: 'lazy' }),
          el('div', { class: 'stacked' }, link(image.sku, 'studio/' + image.product_id),
            el('small', { class: 'muted' }, `${image.width} × ${image.height}${image.position === 0 ? ' · Primary' : ''}`),
            download('Original', assetPath + '?original=1')));
      })) : errorEmpty('No images uploaded.', 'image'), null, 'image'));
  }

  async function variants(content, productId) {
    const selected = productSearch(productId, async (area, product) => {
      const result = await api(`products/${product.id}/variants`);
      const axes = ['size', 'colour', 'material', 'style', 'pack_quantity', 'storage', 'ring_size'];
      const axisControls = axes.map((key) => [key, input({ placeholder: 'Comma-separated values' })]);
      const listing = result.variants.map((entry) => {
        const price = input({ type: 'number', min: 0, step: '0.01', value: entry.price, 'aria-label': 'Price for ' + entry.sku });
        const stock = input({ type: 'number', min: 0, value: entry.stock, 'aria-label': 'Stock for ' + entry.sku });
        const image = selection([['', 'No variant image'], ...product.images.map((item) => [item.digest, item.filename])],
          entry.image_digest || '', { 'aria-label': 'Image for ' + entry.sku });
        return [entry.sku, Object.entries(entry.combination).map(([key, value]) => ui.labelFor(key) + ' ' + value).join(' · '), price, stock, image,
          goButton('Save', async () => {
            await api(`products/${product.id}/variants/${encodeURIComponent(entry.sku)}`, {
              method: 'PATCH', body: { price: price.value, stock: stock.value, image_digest: image.value },
            });
            feedback('Variant saved.');
          }, 'secondary')];
      });
      area.replaceChildren(panel(product.sku, form(actions(link('Mapping studio', 'studio/' + product.id, 'button secondary')),
        result.variants.length ? table(['Variant SKU', 'Combination', 'Price', 'Stock', 'Image', 'Action'], listing, 'Product variants') :
          el('p', { class: 'muted' }, 'No variants generated.'))),
      panel('Generate variant combinations', form(el('div', { class: 'form-row' }, axisControls.map(([key, node]) => field(ui.labelFor(key), node))),
        actions(goButton('Generate variants', async () => {
          const dimensions = Object.fromEntries(axisControls.map(([key, node]) =>
            [key, skuList(node.value)]).filter(([, values]) => values.length));
          const generated = await api(`products/${product.id}/variants`, { method: 'POST', body: { dimensions } });
          feedback(`${generated.created} of ${generated.attempted} combinations added.`);
          if (productId === product.id) await variants(content, product.id);
          else location.hash = 'variants/' + product.id;
        })))));
    });
    content.replaceChildren(title('Variant manager', 'Generate child SKUs from seller-supplied combinations.'), selected);
  }

  async function sources(content, productId) {
    const catalogue = el('div', { class: 'stacked' });
    const file = fileZone('pdf-catalogue', '.pdf', false, 'PDF up to 35 pages. Split image-only scans into batches of eight pages.', () => catalogue.replaceChildren());
    const sourcePanel = productSearch(productId, async (area, product) => {
      const list = el('div', { class: 'stacked' });
      async function load() {
        const data = await api(`products/${product.id}/documents`);
        list.replaceChildren(...data.documents.map((document) => el('details', { class: 'document-preview' },
          el('summary', {}, document.filename), el('pre', {}, document.text_content),
          download('Original PDF', `products/${product.id}/documents/${document.digest}`))));
      }
      const attachment = fileZone('product-pdf', '.pdf', false, 'PDF evidence becomes available to the analysis worker.');
      area.replaceChildren(panel(product.sku, form(link('Mapping studio', 'studio/' + product.id, 'button secondary'),
        attachment.zone, actions(goButton('Attach PDF', async () => {
          await api(`products/${product.id}/documents`, { method: 'POST', body: requestFile(attachment.files()[0]) });
          attachment.clear();
          await load();
          feedback('Source document attached.');
        })), list)));
      await load();
    }, 'Attach a supplier PDF or specification to an existing master product.');
    const inspect = goButton('Preview PDF', async () => {
      const selected = file.files()[0];
      const result = await api('pdf/preview', { method: 'POST', body: requestFile(selected) });
      if (selected !== file.files()[0]) return;
      const rows = result.pages.filter((row) => row.text).map((row) => ({
        page: row.number, text: row.text, sku: input({ placeholder: 'Leave blank to skip', maxlength: 80, 'aria-label': 'SKU for PDF page ' + row.number }),
      }));
      const report = el('div', { class: 'import-report' });
      catalogue.replaceChildren(table(['Page', 'Source text', 'Seller SKU'], rows.map((row) => [
        row.page, el('details', {}, el('summary', {}, row.text.slice(0, 95)), el('pre', {}, row.text)), row.sku,
      ]), 'PDF catalogue pages'), actions(goButton('Import selected pages', async () => {
        const assignments = rows.filter((row) => row.sku.value.trim()).map((row) => ({ page: row.page, sku: row.sku.value.trim() }));
        const outcome = await api('pdf/import', { method: 'POST', body: requestFile(selected, { assignments: JSON.stringify(assignments) }) });
        showReport(report, outcome);
      })), report);
    }, 'secondary', 'search');
    content.replaceChildren(title('Source documents', 'Attach product evidence or turn selected PDF pages into catalogue drafts.'),
      productId && sourcePanel, panel('Import supplier catalogue PDF', form(file.zone, actions(inspect), catalogue)),
      !productId && sourcePanel);
  }

  async function contentStudio(content, identifier) {
    const selected = productSearch(identifier, async (area, product) => {
      const market = selection(marketOptions, marketOptions[0][0]);
      const language = selection([['en', 'English'], ['hi', 'Hindi']], 'en');
      const tone = selection([['concise', 'Concise'], ['informative', 'Informative'], ['premium', 'Premium']], 'informative');
      const output = el('div', { class: 'stacked' });
      const history = el('div', { class: 'stacked' });
      const renderContent = (draft) => {
        const value = draft.content;
        const headline = input({ value: value.title, readonly: true });
        const description = textArea({ readonly: true, rows: 6 });
        description.value = value.description;
        output.replaceChildren(el('p', { class: 'muted' }, draft.provider === 'development' ? 'Development draft from verified fields' : 'AI draft · Review before publishing'),
          field('Title', headline), field('Description', description),
          field('Bullet points', el('textarea', { readonly: true, rows: 5 }, value.bullets.join('\n'))),
          field('Search keywords', el('textarea', { readonly: true, rows: 3 }, value.keywords.join(', '))),
          actions(goButton('Copy listing content', async () => {
            await navigator.clipboard.writeText([value.title, value.description, ...value.bullets, value.keywords.join(', ')].join('\n\n'));
            feedback('Listing content copied.');
          }, 'secondary')));
      };
      async function load() {
        const data = await api(`products/${product.id}/content`);
        history.replaceChildren(...data.history.map((draft) => button(
          `${marketplaces[draft.marketplace]} · ${draft.language.toUpperCase()} · ${date(draft.created_at)}`,
          () => renderContent(draft), 'secondary')));
      }
      area.replaceChildren(panel(product.sku, form(
        link('Verify attributes in mapping studio', 'studio/' + product.id, 'text-link'),
        el('div', { class: 'form-row' },
          field('Marketplace', market, null, 'store'),
          field('Language', language, null, 'file'),
          field('Tone', tone, null, 'spark')),
        actions(goButton('Generate listing draft', async () => {
          const draft = await api(`products/${product.id}/content`, { method: 'POST',
            body: { marketplace: market.value, language: language.value, tone: tone.value } });
          renderContent(draft);
          await load();
        }, 'primary', 'bolt')), output), null, 'spark'), panel('Previous drafts', form(history), null, 'clock'));
      await load();
    });
    content.replaceChildren(title('AI content studio', 'Create listing drafts using verified product attributes.', null, 'spark'), selected);
  }

  async function bulkEdit(content) {
    const edits = el('div', { class: 'stacked' });
    const fieldNames = ['name', 'colour', 'brand', 'stock', 'selling_price', 'mrp'];
    const q = input({ type: 'search', placeholder: 'Name or exact SKU', maxlength: 120 });
    const confirm = input({ type: 'checkbox' });
    async function openSheet() {
      const data = await api('products?' + new URLSearchParams({ q: q.value, page: '1' }));
      const rows = data.products.map((row) => ({
        row, controls: fieldNames.map((fieldName) => {
          const spec = ui.workspace().common[fieldName];
          const original = row.attrs[fieldName]?.value ?? '';
          const control = input({ value: original, type: spec.type === 'number' || spec.type === 'integer' ? 'number' : 'text',
            step: spec.type === 'integer' ? '1' : 'any', 'aria-label': ui.labelFor(fieldName) + ' for ' + row.sku });
          return { fieldName, original: String(original), control };
        }),
      }));
      const messages = el('div', { class: 'stacked' });
      const save = goButton('Save edited rows', async () => {
        const changes = rows.flatMap(({ row, controls }) => {
          const fields = Object.fromEntries(controls.filter(({ control, original }) => control.value !== original)
            .map(({ fieldName, control }) => [fieldName, { value: control.value, verify: confirm.checked }]));
          return Object.keys(fields).length ? [{ row, fields }] : [];
        });
        if (!changes.length) throw new Error('Edit at least one value before saving.');
        const errors = [];
        let success = 0;
        for (const { row, fields } of changes) {
          try {
            const result = await api('products/' + row.id, { method: 'PATCH', body: {
              version: row.version, sku: row.sku, category: row.category, notes: row.notes, status: 'review', fields,
            } });
            row.version = result.product.version;
            const entry = rows.find((candidate) => candidate.row.id === row.id);
            entry.controls.forEach((cell) => { cell.original = cell.control.value; });
            success++;
          } catch (error) { errors.push([row.sku, error.message]); }
        }
        swap(messages, el('p', { class: 'muted' }, `${success} products saved for review.`),
          errors.length ? table(['SKU', 'Reason'], errors, 'Unsuccessful bulk edits') : null);
      });
      swap(edits, rows.length ? table(['SKU', ...fieldNames.map(ui.labelFor)], rows.map(({ row, controls }) => [
        link(row.sku, 'studio/' + row.id), ...controls.map(({ control }) => control),
      ]), 'Spreadsheet-style catalogue editor') : errorEmpty('No matching products.'),
      rows.length ? actions(save) : null, messages,
      data.total > rows.length ? el('small', { class: 'muted' }, 'Use a narrower search to edit a different set of up to 25 products.') : null);
    }
    content.replaceChildren(title('Bulk catalogue editing', 'Update common fields across the first 25 matching products.'),
      panel('Catalogue sheet', form(el('div', { class: 'compact-form' }, field('Filter catalogue', q), goButton('Load products', openSheet, 'secondary')),
        el('label', { class: 'verify' }, confirm, 'I verified the entered values.'), edits)));
    await openSheet();
  }

  async function groupedImages(content) {
    const folder = input({ type: 'file', webkitdirectory: true, multiple: true, accept: 'image/jpeg,image/png,image/webp' });
    const archive = fileZone('grouped-zip', '.zip', false, 'ZIP with one subfolder per SKU, or one image per SKU at the archive root.');
    const report = el('div', { class: 'import-report' });
    const folderButton = goButton('Import folder', async () => {
      const picks = [...folder.files].filter((file) => /\.(png|jpe?g|webp)$/i.test(file.name));
      if (!picks.length) throw new Error('Choose a folder containing product images.');
      const data = new FormData();
      for (const pick of picks) data.append('files', pick);
      data.append('paths', JSON.stringify(picks.map((pick) => pick.webkitRelativePath || pick.name)));
      showReport(report, await api('bulk-image-groups', { method: 'POST', body: data }));
    });
    const zipButton = goButton('Import ZIP', async () => {
      if (!archive.files().length) throw new Error('Choose an image ZIP first.');
      const data = new FormData();
      data.append('archive', archive.files()[0]);
      showReport(report, await api('bulk-image-groups', { method: 'POST', body: data }));
    });
    content.replaceChildren(title('Grouped image import', 'Create product drafts from folders of images organised by SKU.'),
      panel('Import a folder', form(field('Product image folder', folder), actions(folderButton))),
      panel('Import a ZIP archive', form(archive.zone, actions(zipButton), report)));
  }

  async function trendIntelligence(content) {
    const market = selection([['', 'All marketplaces'], ...marketOptions], '');
    const metrics = ['orders', 'impressions', 'clicks', 'search_volume', 'units_sold'];
    const metric = selection([['', 'All metrics'], ...metrics.map((key) => [key, ui.labelFor(key)])], '');
    const observations = el('div', { class: 'stacked' });
    const report = fileZone('trend-report', '.csv', false, 'Use keyword, category, metric, period and value columns.');
    const source = input({ maxlength: 140, placeholder: 'e.g. Seller panel report, December 2026' });
    const provider = selection(marketOptions, 'amazon_in');
    async function refresh() {
      const data = await api('trends?' + new URLSearchParams({ marketplace: market.value, metric: metric.value }));
      observations.replaceChildren(data.observations.length ? table(
        ['Keyword', 'Category', 'Marketplace', 'Metric', 'Period', 'Value', 'Change', 'Seller report'],
        data.observations.map((row) => [
          row.keyword, row.category, marketplaces[row.marketplace], ui.labelFor(row.metric), row.period, number.format(row.value),
          row.change_pct == null ? '—' : `${number.format(row.change_pct)}% vs ${row.previous_period}`, row.source,
        ]), 'Imported trend observations') : errorEmpty('No seller report observations match these filters.'));
    }
    guarded(market, refresh);
    guarded(metric, refresh);
    content.replaceChildren(title('Trend intelligence', 'Compare observations from marketplace reports you are authorized to use.'),
      panel('Reported observations', form(el('div', { class: 'form-row' }, field('Marketplace filter', market), field('Metric filter', metric)), observations)),
      panel('Import report', form(el('div', { class: 'form-row' }, field('Marketplace', provider), field('Report source', source)),
        report.zone, actions(goButton('Import report', async () => {
          const result = await api('trends/import', { method: 'POST', body: requestFile(report.files()[0], {
            marketplace: provider.value, source: source.value,
          }) });
          feedback(result.duplicate ? 'This report is already in the workspace.' : `${result.imported} observations imported.`);
          market.value = provider.value;
          metric.value = '';
          await refresh();
        })))));
    await refresh();
  }

  async function reconciliation(content) {
    const results = el('div', { class: 'stacked' });
    const report = fileZone('reconcile-report', '.csv', false, 'Required SKU column. Add stock, selling_price and/or mrp.',
      () => results.replaceChildren());
    const preview = goButton('Preview changes', async () => {
      const data = await api('reconcile/preview', { method: 'POST', body: requestFile(report.files()[0]) });
      const issueList = data.errors.length ? table(['CSV row', 'Issue'], data.errors.map((item) => [item.row, item.message]),
        'Price and inventory report issues') : null;
      const apply = goButton('Apply confirmed changes', async () => {
        const outcome = await api('reconcile/apply', { method: 'POST', body: { rows: data.rows } });
        results.replaceChildren(el('p', { class: 'muted' }, `${outcome.updated} catalogue products updated.`));
      });
      const rows = data.rows.map((row) => [
        row.sku, ...['stock', 'selling_price', 'mrp'].map((key) => key in row.next ? `${row.previous[key] ?? '—'} → ${row.next[key]}` : '—'),
      ]);
      swap(results, issueList, rows.length ? table(['SKU', 'Stock', 'Selling price', 'MRP'], rows, 'Proposed catalogue changes') :
        el('p', { class: 'muted' }, 'No valid changes found.'), !data.errors.length && rows.length ? actions(apply) : null);
    }, 'secondary', 'search');
    content.replaceChildren(title('Price and inventory reconciliation', 'Review stock and price updates from a seller report before applying them to the master catalogue.'),
      panel('Upload a seller report', form(report.zone, actions(preview), results)));
  }

  async function orderStock(content) {
    const { changes, deliveries } = await api('order-stock');
    const inbox = owner() ? await api('order-stock/amazon-inbox') : { enabled: false };
    const marketplace = selection(marketOptions, 'amazon_in');
    const results = el('div', { class: 'stacked', 'aria-live': 'polite' });
    const report = fileZone('order-stock-report', '.csv', false, 'Choose a normalized order CSV.',
      () => results.replaceChildren());
    marketplace.addEventListener('change', () => results.replaceChildren());
    function showPreview(target, data, channel, source) {
      const fresh = data.rows.filter((row) => row.state === 'new').length;
      const confirm = input({ type: 'checkbox' });
      const apply = goButton('Apply order stock changes', async () => {
        if (!confirm.checked) throw new Error('Confirm the stock changes before applying them.');
        const applied = await api('order-stock/apply', { method: 'POST', body: { marketplace: channel, rows: data.rows, confirm: true, source } });
        await orderStock(content);
        feedback(`${applied.recorded} order lines recorded · ${applied.changes.length} SKUs updated.`);
      });
      swap(target, el('p', {}, `${fresh} new order lines · ${data.rows.length - fresh} already recorded or superseded`),
        data.changes.length ? table(['SKU', 'Current stock', 'After reconciliation'], data.changes.map((row) => [
          row.sku, row.previous_stock, row.stock,
        ]), 'Proposed order stock changes') : el('p', {}, 'Available stock stays at the current quantity.'),
        fresh ? el('label', { class: 'verify' }, confirm, 'These order quantities are not already reflected in my catalogue stock.') : null,
        fresh ? actions(apply) : null);
    }
    const preview = goButton('Preview order stock changes', async () => {
      const channel = marketplace.value;
      const file = report.files()[0];
      const data = await api('order-stock/preview', { method: 'POST', body: requestFile(file, { marketplace: channel }) });
      if (channel === marketplace.value && file === report.files()[0]) showPreview(results, data, channel);
    }, 'primary', 'search');
    const inboxResults = el('div', { class: 'stacked', 'aria-live': 'polite' });
    const picked = (inbox.orders || []).map((line) => [line, input({
      type: 'checkbox', disabled: line.reserved_units == null, 'aria-label': 'Select Amazon order line ' + line.line_id,
    })]);
    const inboxPanel = inbox.enabled ? panel('Amazon order inbox', form(
      el('p', {}, inbox.sync.problem || (inbox.sync.last_success ? 'Last fetched ' + date(inbox.sync.last_success) : 'Waiting for the order worker.')),
      picked.length ? table(['Select', 'SKU', 'Order', 'Committed units'], picked.map(([line, control]) =>
        [control, line.sku, line.order_id, line.finding || line.reserved_units]), 'Amazon order snapshots') :
        el('p', {}, 'No new order lines to review.'),
      actions(goButton('Refresh inbox', () => orderStock(content), 'secondary'), picked.length ? goButton('Preview selected orders', async () => {
        const rows = picked.filter(([, control]) => control.checked).map(([line]) => line);
        if (!rows.length) throw new Error('Select an Amazon order line.');
        const data = await api('order-stock/amazon-inbox/preview', { method: 'POST', body: { rows } });
        showPreview(inboxResults, data, 'amazon_in', 'amazon_inbox');
      }) : null), inboxResults)) : null;
    swap(content, title('Orders and stock', 'Reconcile sold and cancelled units against the master catalogue.'),
      inboxPanel,
      owner() ? panel('Import order snapshots', form(field('Order marketplace', marketplace), report.zone,
        el('p', { class: 'muted' }, 'CSV columns: order_id, line_id, sku, source_version, reserved_units. Use the total committed units for the line and a newer version for partial or full cancellations.'),
        actions(preview), results)) : null,
      panel('Recent order stock changes', form(changes.length ? table(['SKU', 'Change', 'Current verified stock', 'Recorded', 'Action'],
        changes.map((row) => [row.sku, `${row.previous_stock} → ${row.stock}`,
          row.stock_status === 'verified' ? row.current_stock : 'Review required', date(row.created_at),
          row.variant ? link('Review variant stock', 'variants/' + row.product_id) :
            link('Open marketplace stock', 'publish/' + row.product_id)]), 'Order stock history') : el('p', {}, 'No order stock changes recorded.'))),
      deliveries.length ? panel('Marketplace stock delivery', form(actions(goButton('Refresh stock delivery', () => orderStock(content), 'secondary')),
        table(['SKU', 'Marketplace', 'Stock', 'Outcome', 'Finding'], deliveries.map((row) => [
          row.sku, marketplaces[row.marketplace], row.quantity, row.status === 'accepted' ? 'Accepted for processing' : row.status,
          row.detail || '—',
        ]), 'Stock delivery outcomes'))) : null);
  }

  async function workspaceSettings(content) {
    const [team, workspaces, supportData, defaultsData] = await Promise.all([
      api('team'), api('workspaces'), api('support'), api('workspace/defaults'),
    ]);
    const defaults = defaultsData.defaults || {};
    const workspace = selection(workspaces.workspaces.map((item) => [item.id, item.name]), workspaces.current);
    const brand = input({ value: defaults.brand || '', maxlength: 200, placeholder: 'VIDYORA' });
    const manufacturer = input({ value: defaults.manufacturer || '', maxlength: 200 });
    const manufacturerAddress = textArea({ value: defaults.manufacturer_address || '', maxlength: 800, rows: 2 });
    const manufacturerPin = input({ value: defaults.manufacturer_pincode || '', maxlength: 20, placeholder: 'PIN' });
    const packer = input({ value: defaults.packer || '', maxlength: 200 });
    const packerAddress = textArea({ value: defaults.packer_address || '', maxlength: 800, rows: 2 });
    const packerPin = input({ value: defaults.packer_pincode || '', maxlength: 20, placeholder: 'PIN' });
    const gst = input({ type: 'number', min: 0, max: 100, step: 'any', value: defaults.default_gst ?? '' });
    const stock = input({ type: 'number', min: 0, step: 1, value: defaults.default_stock ?? 5 });
    const meeshoFloor = input({ type: 'number', min: 1, step: 1, value: defaults.meesho_stock_floor ?? 2 });
    const flipkartFloor = input({ type: 'number', min: 1, step: 1, value: defaults.flipkart_stock_floor ?? 5 });
    const costMarkup = input({ type: 'number', min: 1, step: '0.1', value: defaults.cost_to_sell_markup ?? 1.6 });
    const mrpMarkup = input({ type: 'number', min: 1, step: '0.1', value: defaults.sell_to_mrp_markup ?? 2.5 });
    const saveDefaults = goButton('Save catalogue defaults', async () => {
      const saved = await api('workspace/defaults', {
        method: 'PUT',
        body: {
          defaults: {
            brand: brand.value,
            manufacturer: manufacturer.value,
            manufacturer_address: manufacturerAddress.value,
            manufacturer_pincode: manufacturerPin.value,
            packer: packer.value,
            packer_address: packerAddress.value,
            packer_pincode: packerPin.value,
            country_of_origin: 'India',
            default_gst: gst.value === '' ? null : Number(gst.value),
            default_stock: Number(stock.value || 0),
            meesho_stock_floor: Number(meeshoFloor.value || 2),
            flipkart_stock_floor: Number(flipkartFloor.value || 5),
            cost_to_sell_markup: Number(costMarkup.value || 1.6),
            sell_to_mrp_markup: Number(mrpMarkup.value || 2.5),
          },
        },
      });
      Object.assign(defaults, saved.defaults || {});
      if (ui.workspace()) ui.workspace().defaults = saved.defaults;
      feedback('Catalogue defaults saved — new drafts auto-fill manufacturer, stock and price markups.');
    }, 'primary');
    const email = input({ type: 'email', maxlength: 254, placeholder: 'name@example.com' });
    const invitation = el('div', { class: 'stacked' });
    const actionPassword = input({ type: 'password', autocomplete: 'current-password' });
    const closeConfirmation = input({ maxlength: 140 });
    const editors = team.members.filter((member) => member.role === 'editor');
    const transfer = selection([['', 'Choose an editor'], ...editors.map((member) => [member.id, member.email])], '');
    const deleteAccountWithWorkspace = input({ type: 'checkbox' });
    const subject = input({ maxlength: 120 });
    const message = textArea({ maxlength: 4000 });
    const memberRows = team.members.map((member) => [member.email, ui.labelFor(member.role), owner() && member.role === 'editor' &&
      goButton('Remove editor', async () => {
        if (!window.confirm(`Remove ${member.email} from this workspace?`)) return;
        await api(`team/${member.id}/remove`, { method: 'POST' });
        await workspaceSettings(content);
        feedback('Editor access removed.');
      }, 'secondary')]);
    swap(content, title('Workspace and team', 'Ek baar defaults set karo — phir photo drafts pe manufacturer / stock / price suggestions auto aa jayenge.', owner() ? download('Export workspace data', 'data-export') : null),
      panel('1-click catalogue defaults', form(
        el('p', { class: 'muted' },
          'Pehle manufacturer + address + stock floors save karo. Har naya draft marketplace-ready fields se bharta hai.'),
        field('Brand', brand),
        field('Manufacturer name', manufacturer),
        field('Manufacturer address', manufacturerAddress),
        field('Manufacturer PIN', manufacturerPin),
        field('Packer name', packer),
        field('Packer address', packerAddress),
        field('Packer PIN', packerPin),
        field('Default GST % (optional)', gst),
        field('Default stock', stock),
        field('Meesho min stock', meeshoFloor),
        field('Flipkart soft stock floor', flipkartFloor),
        field('Cost → selling markup', costMarkup),
        field('Selling → MRP markup', mrpMarkup),
        actions(saveDefaults)), null, 'spark'),
      panel('Workspaces', form(field('Active workspace', workspace),
        workspaces.workspaces.length > 1 && actions(goButton('Switch workspace', async () => {
          await api('workspaces/switch', { method: 'POST', body: { id: workspace.value } });
          location.reload();
        })))),
      panel('Team members', form(table(['Email', 'Role', 'Action'], memberRows, 'Workspace team'),
        el('small', { class: 'muted' }, `${memberRows.length} of ${team.plan.team_seats} seats in use`),
        owner() && el('div', { class: 'compact-form' }, field('Invite editor by email', email), goButton('Create invitation', async () => {
          const result = await api('team/invite', { method: 'POST', body: { email: email.value } });
          const address = new URL(result.path, location.origin).href;
          const url = input({ value: address, readonly: true });
          invitation.replaceChildren(field('Invitation link', url), el('small', { class: 'muted' }, 'Share this link privately. It expires in 72 hours.'));
          url.select();
        })), invitation,
        team.pending.length ? table(['Pending invitation', 'Expires'], team.pending.map((row) => [
          row.email, date(new Date(row.expires * 1000).toISOString()),
        ]), 'Pending invitations') : null)),
      panel('Support', form(field('Subject', subject), field('Message', message), actions(goButton('Open support request', async () => {
        await api('support', { method: 'POST', body: { subject: subject.value, message: message.value } });
        await workspaceSettings(content);
        feedback('Support request opened.');
      })), supportData.requests.length ? table(['Request', 'Status', 'Created'], supportData.requests.map((entry) => [
        entry.subject, badge(entry.state), date(entry.created_at),
      ]), 'Support requests') : null)),
      panel('Manage access and data', form(el('details', {}, el('summary', {}, 'Account and workspace actions'),
        el('div', { class: 'stacked padded' }, field('Account password', actionPassword),
          owner() && editors.length ? el('div', { class: 'compact-form' }, field('New workspace owner', transfer),
            goButton('Transfer ownership', async () => {
              if (!transfer.value || !window.confirm('Transfer ownership to this editor?')) return;
              await api('team/transfer', { method: 'POST', body: { user_id: transfer.value, password: actionPassword.value } });
              location.reload();
            }, 'secondary')) : null,
          owner() ? field('Current workspace name', closeConfirmation) :
            field('Type DELETE MY ACCOUNT', closeConfirmation),
          owner() && el('label', { class: 'verify' }, deleteAccountWithWorkspace, 'Delete my account too if this is my only workspace.'),
          actions(goButton(owner() ? 'Close workspace permanently' : 'Delete my account', async () => {
            if (!window.confirm('This removes access and deletes the selected data. Continue?')) return;
            await api(owner() ? 'workspaces/close' : 'account/delete', { method: 'POST', body: {
              confirmation: closeConfirmation.value, password: actionPassword.value, close_account: deleteAccountWithWorkspace.checked,
            } });
            location.assign('#dashboard');
            location.reload();
          }, 'danger')))))));

  }

  async function billing(content) {
    const [data, sandbox, live] = await Promise.all([api('billing'), api('billing/test'), api('billing/live')]);
    const price = data.plan.monthly_paise === null ? '—' : new Intl.NumberFormat('en-IN', {
      style: 'currency', currency: 'INR',
    }).format(data.plan.monthly_paise / 100);
    const sandboxPlan = selection((sandbox.plans || []).map((item) => [item.id, item.name]), sandbox.plans?.[0]?.id || '');
    const checkout = el('div', { class: 'stacked' });
    const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
    const livePlan = selection((live.plans || []).map((item) => [item.id, item.name + ' · ' + inr.format(item.monthly_paise / 100) + ' per month']),
      live.plans?.[0]?.id || '');
    const confirm = input({ type: 'checkbox' });
    livePlan.addEventListener('change', () => { confirm.checked = false; });
    const liveCheckout = el('div', { class: 'stacked' });
    function openCheckout(url) {
      return el('a', { href: url, class: 'button primary', target: '_blank', rel: 'noopener noreferrer' }, 'Open live Razorpay checkout');
    }
    const livePanel = live.enabled || live.subscriptions.length ? panel('Razorpay Live billing', form(
      live.enabled && owner() && live.plans.length ? form(field('Monthly plan', livePlan),
        el('label', { class: 'verify' }, confirm, `I authorize opening a checkout for up to ${live.cycles} monthly payments at the selected price.`),
        actions(goButton('Create live checkout', async () => {
          if (!confirm.checked) throw new Error('Confirm the recurring plan before opening live checkout.');
          const selected = live.plans.find((item) => item.id === livePlan.value);
          const reply = await api('billing/live', { method: 'POST', body: {
            plan: selected.id, monthly_paise: selected.monthly_paise, cycles: live.cycles, confirm_recurring: true,
          } });
          liveCheckout.replaceChildren(openCheckout(reply.checkout.checkout_url));
        })), liveCheckout) : null,
      live.subscriptions.length ? table(['Plan', 'Live status', 'Paid through', 'Action'], live.subscriptions.map((row) => [
        row.plan_id, row.cancel_scheduled ? 'Cancellation scheduled' : badge(row.status),
        row.paid_through ? date(new Date(row.paid_through * 1000).toISOString()) : '—',
        row.checkout_url || (owner() && !row.cancel_scheduled && ['created', 'authenticated', 'active', 'pending', 'halted', 'paused'].includes(row.status))
          ? actions(row.checkout_url ? openCheckout(row.checkout_url) : null,
            goButton('Refresh status', async () => {
              await api('billing/live/' + row.id + '/refresh', { method: 'POST', body: {} });
              await billing(content);
            }, 'secondary'),
            goButton('Cancel subscription', async () => {
              if (!window.confirm('Stop future payments for this subscription?')) return;
              await api('billing/live/' + row.id + '/cancel', { method: 'POST', body: { confirm_cancel: true } });
              await billing(content);
            }, 'secondary')) : '—',
      ]), 'Live subscriptions') : null)) : null;
    swap(content, title('Plan and credits', 'View workspace limits and the AI credit ledger.'),
      panel(data.plan.name, form(el('dl', { class: 'detail-grid' },
        el('dt', {}, 'Status'), el('dd', {}, badge(data.plan.status)),
        el('dt', {}, 'Monthly price'), el('dd', {}, price),
        el('dt', {}, 'Daily analysis limit'), el('dd', {}, number.format(data.plan.daily_jobs)),
        el('dt', {}, 'Team seats'), el('dd', {}, number.format(data.plan.team_seats)),
        el('dt', {}, 'Remaining credits'), el('dd', {}, data.remaining == null ? 'Usage-based local workspace' : number.format(data.remaining))))),
      panel('Credit activity', data.credits.length ? table(['Adjustment', 'Reason', 'Time'], data.credits.map((entry) => [
        (entry.delta > 0 ? '+' : '') + entry.delta, entry.note, date(entry.created_at),
      ]), 'Credit ledger') : errorEmpty('No credit adjustments recorded.')),
      livePanel,
      sandbox.enabled ? panel('Razorpay Test Mode', form(
        sandbox.plans.length && owner() ? el('div', { class: 'compact-form' }, field('Sandbox plan', sandboxPlan),
          goButton('Create test checkout', async () => {
            const result = await api('billing/test', { method: 'POST', body: { plan: sandboxPlan.value } });
            checkout.replaceChildren(el('a', { class: 'button primary', href: result.checkout.checkout_url,
              target: '_blank', rel: 'noopener noreferrer' }, 'Open Razorpay test checkout'));
          })) : null, checkout,
        sandbox.subscriptions.length ? table(['Plan', 'Test status', 'Updated'],
          sandbox.subscriptions.map((item) => [item.plan_id, badge(item.status), date(item.updated_at)]), 'Test subscriptions') : null)) : null);
  }

  async function taxonomyManager(content) {
    const { categories: available } = await api('admin/taxonomy');
    const chooser = selection([['', 'Add category'], ...Object.entries(available).filter(([key]) => key !== 'other')
      .map(([key, category]) => [key, category.label])], '');
    const key = input({ maxlength: 64, placeholder: 'lowercase_category_id' });
    const label = input({ maxlength: 140 });
    const aliases = input({ placeholder: 'Comma-separated aliases' });
    const schema = textArea({ rows: 12 });
    schema.value = '{}';
    guarded(chooser, () => {
      const selected = available[chooser.value];
      key.value = chooser.value;
      key.readOnly = !!selected;
      label.value = selected?.label || '';
      aliases.value = selected?.aliases.join(', ') || '';
      schema.value = JSON.stringify(selected?.fields || {}, null, 2);
    });
    content.replaceChildren(title('Category and attribute manager', 'Manage the shared taxonomy and category-specific form rules.'),
      panel('Category schema', form(field('Category', chooser),
        el('div', { class: 'form-row' }, field('Category identifier', key), field('Label', label), field('Aliases', aliases)),
        field('Attribute schema (JSON)', schema, 'Use type, required, manual, options, unit, min, max or a required_if rule.'),
        actions(goButton('Save category schema', async () => {
          if (!key.value.trim()) throw new Error('Enter a category identifier.');
          let fields;
          try { fields = JSON.parse(schema.value); } catch { throw new Error('Enter a valid JSON attribute schema.'); }
          await api('admin/taxonomy/' + encodeURIComponent(key.value), { method: 'PUT', body: {
            label: label.value, aliases: skuList(aliases.value), fields,
          } });
          location.reload();
        }), link('Platform administration', 'admin', 'button secondary')))));
  }

  async function releaseChecks(content) {
    const result = await api('admin/release-checks');
    content.replaceChildren(title('Release readiness',
      'Review configuration here. Run the authenticated staging probes from the operator terminal.'),
      panel(null, table(['Integration', 'State', 'Details'], result.checks.map((check) => [
        check.check, badge(check.status), check.detail,
      ]), 'Release readiness checks')));
  }

  async function platformAdmin(content) {
    if (!ui.workspace().is_admin) throw new Error('Platform administrator access is required.');
    const data = await api('admin');
    const planKey = input({ maxlength: 40 });
    const planName = input({ maxlength: 80 });
    const planJobs = input({ type: 'number', min: 1, max: 10000, value: 100 });
    const planSeats = input({ type: 'number', min: 1, max: 1000, value: 5 });
    const planPrice = input({ type: 'number', min: 0, max: 100000000 });
    const planSelect = selection(data.plans.map((plan) => [plan.id, plan.name]), 'local');
    guarded(planSelect, () => {
      const chosen = data.plans.find((plan) => plan.id === planSelect.value);
      if (!chosen) return;
      planKey.value = chosen.id;
      planName.value = chosen.name;
      planJobs.value = chosen.daily_jobs;
      planSeats.value = chosen.team_seats;
      planPrice.value = chosen.monthly_paise ?? '';
    });
    const rows = data.organizations.map((org) => {
      const plan = selection(data.plans.map((item) => [item.id, item.name]), org.plan.id, { 'aria-label': 'Plan for ' + org.name });
      const state = selection([['active', 'Active'], ['paused', 'Paused']], org.plan.status, { 'aria-label': 'Status for ' + org.name });
      const credit = input({ type: 'number', min: -100000, max: 100000, 'aria-label': 'Credit adjustment for ' + org.name });
      return [org.name, org.seats, org.products, org.failed_jobs, org.ai_attempts,
        org.estimated_usd == null ? '—' : '$' + number.format(org.estimated_usd), plan, state, org.credits ?? '—', credit,
        goButton('Save', async () => {
          await api('admin/workspaces/' + org.id, { method: 'POST', body: { plan: plan.value, status: state.value,
            credit_delta: credit.value ? Number(credit.value) : null } });
          await platformAdmin(content);
          feedback('Workspace entitlement saved.');
        }, 'secondary')];
    });
    content.replaceChildren(title('Platform administration', 'Manage local plans, workspace entitlements and support requests.',
      [link('Category manager', 'taxonomy', 'button secondary'), link('Release readiness', 'releaseChecks', 'button secondary')]),
      panel('Workspaces', table(['Workspace', 'Seats', 'Products', 'Failed jobs', 'AI attempts', 'Estimated cost',
        'Plan', 'Status', 'Credits', 'Adjust credits', 'Action'], rows, 'Platform workspaces')),
      panel('Plan settings', form(field('Existing plan', planSelect),
        el('div', { class: 'form-row' }, field('Plan identifier', planKey), field('Plan name', planName),
          field('Daily jobs', planJobs), field('Team seats', planSeats), field('Monthly price in paise', planPrice)),
        actions(goButton('Save plan', async () => {
          await api('admin/plans', { method: 'POST', body: { id: planKey.value, name: planName.value,
            daily_jobs: Number(planJobs.value), team_seats: Number(planSeats.value),
            monthly_paise: planPrice.value ? Number(planPrice.value) : null } });
          await platformAdmin(content);
          feedback('Plan saved.');
        })))),
      panel('Support queue', data.support.length ? table(['Subject', 'Message', 'Status', 'Action'], data.support.map((item) => [
        item.subject, item.message, badge(item.state), item.state === 'open' && goButton('Resolve', async () => {
          await api(`admin/support/${item.org_id}/${item.id}/resolve`, { method: 'POST' });
          await platformAdmin(content);
        }, 'secondary'),
      ]), 'Platform support queue') : errorEmpty('No support requests.')),
      panel('Administrative activity', data.audit.length ? table(['Action', 'Details', 'Time'], data.audit.map((item) => [
        item.action, item.summary, date(item.created_at),
      ]), 'Platform audit log') : errorEmpty('No administrative events.')));
  }

  async function accountLinks(container, token) {
    let data;
    const password = input({ type: 'password', minlength: 12, maxlength: 160, autocomplete: 'new-password' });
    try {
      data = await api('account/inspect', { method: 'POST', body: { token } });
    } catch (error) {
      container.replaceChildren(el('p', { class: 'muted' }, error.message), link('Return to sign in', 'dashboard', 'button secondary'));
      return;
    }
    const submit = el('button', { type: 'submit', class: 'button primary' }, data.kind === 'invite' ? 'Join workspace' : 'Save password');
    container.replaceChildren(el('h1', {}, data.kind === 'reset' ? 'Reset password' : 'Set up your account'),
      el('p', { class: 'muted' }, data.email),
      el('form', { class: 'login-form', onsubmit: setBusy(submit, async () => {
        await api('account/complete', { method: 'POST', body: { token, password: password.value } });
        location.hash = 'dashboard';
        feedback('Account updated. Sign in to continue.');
      }) }, field('Password', password, data.kind === 'invite' ? 'Use your existing account password or choose one for a new account.' : 'Use at least 12 characters.'), submit));
  }

  async function accountOptions(container) {
    const settings = await api('account/capabilities');
    if (!settings.email_links) return;
    function requestLink(kind) {
      const email = input({ type: 'email', required: true, autocomplete: 'email', maxlength: 254 });
      const name = input({ maxlength: 120, required: kind === 'register' });
      const submit = el('button', { type: 'submit', class: 'button primary' }, 'Send email link');
      container.replaceChildren(el('form', { class: 'login-form', onsubmit: setBusy(submit, async () => {
        const result = await api('account/request', { method: 'POST', body: { kind, email: email.value, workspace: name.value } });
        container.replaceChildren(el('p', {}, result.message), link('Return to sign in', 'dashboard', 'button secondary'));
      }) }, field('Email', email), kind === 'register' && field('Workspace name', name), submit));
    }
    container.replaceChildren(actions(button('Create workspace', () => requestLink('register'), 'text-button'),
      button('Forgot password?', () => requestLink('reset'), 'text-button')));
  }

  return {
    templates: templateManager, publish, listing, portal: portalUploads, amazon: amazonConnection, amazonBatch, flipkart: flipkartConnection, imageDelivery, exports: exportHistory, variants, library, sources, content: contentStudio,
    groups: groupedImages, bulkEdit, trends: trendIntelligence, reconcile: reconciliation, orderStock, settings: workspaceSettings, billing, taxonomy: taxonomyManager, admin: platformAdmin, releaseChecks,
    accountLinks, accountOptions,
  };
}
