
import xlrd, re, os
from xlutils.copy import copy as xlcopy

def metal_color_from(color, plating):
    c=(color or '').lower(); p=(plating or '').lower()
    if 'rose' in c or 'rose' in p: return 'Rose Gold'
    if 'silver' in c or 'white' in c: return 'Silver'
    if 'gold' in c or 'gold' in p: return 'Gold'
    if 'black' in c: return 'Black'
    return 'Gold'

def ornament_from(name):
    n=(name or '').lower()
    if 'enamel' in n or 'leaf' in n or 'floral' in n or 'flower' in n or 'clover' in n: return 'Enamel Decoartions'
    if 'pearl' in n: return 'Beads'
    if any(x in n for x in ['stone','crystal','zircon','diamond','solitaire','ruby','sapphire']): return 'Stones'
    if 'heart' in n or 'charm' in n or 'star' in n or 'evil' in n: return 'Beads'
    return 'Beads'

def clean_model_name(name):
    n=re.sub(r'\bVIDYORA\b', '', name or '', flags=re.I)
    n=re.sub(r'\bVidyora\b', '', n)
    n=re.sub(r'\s{2,}',' ',n).strip(' -')
    return n or name

def make_description(model, typ, base_mat, plating, color, occasion):
    model=clean_model_name(model)
    plate = plating if plating and plating!='NA' else 'premium finish'
    return (
        f"Add a refined touch to your look with the Vidyora {model}. "
        f"Crafted in {base_mat.lower()} with {plate.lower()}, this {typ.lower()} is designed for {occasion.lower()} wear. "
        f"The {str(color).lower().replace('::',' and ')} tone pairs easily with both ethnic and western outfits. "
        f"Lightweight stainless steel construction makes it ideal for daily styling and gifting. "
        f"Store in a dry pouch and avoid perfume or water contact to keep the finish bright."
    )

def make_key_features(typ, base_mat, plating, color, back_type=None, clasp=None):
    feats=[
        f"Material: {base_mat}",
        f"Plating: {plating}" if plating and plating!='NA' else "Premium finish",
        f"Colour: {color}",
        f"Product type: {typ}",
        "Brand: Vidyora by Vidushi",
        "Suitable for everyday ethnic and western wear",
        "Lightweight and comfortable for long hours",
    ]
    if back_type and str(back_type).strip() not in ('','NA'):
        feats.append(f"Closure: {back_type}")
    if clasp and str(clasp).strip() not in ('','NA','None'):
        feats.append(f"Clasp: {clasp}")
    feats.append("Care: wipe with soft cloth; avoid perfume and moisture")
    return "\n".join(feats)

def make_keywords(model, typ, color, plating):
    bits=['Vidyora', clean_model_name(model), typ, color, plating, 'stainless steel jewellery', 'anti tarnish', 'women fashion jewellery', 'daily wear', 'gift for her']
    seen=set(); out=[]
    for b in bits:
        for part in re.split(r'[,|/]+', str(b)):
            p=part.strip()
            if p and p.lower() not in seen:
                seen.add(p.lower()); out.append(p)
    return ", ".join(out)[:250]

def is_real_sku_row(sku, brand, model):
    if not sku or len(sku)<3: return False
    if ' ' in sku and len(sku)>40: return False
    if sku.lower().startswith('text'): return False
    if 'seller sku' in sku.lower(): return False
    if not brand or brand.lower() in ('brand','mandatory','text',' '): return False
    if 'vidyora' in brand.lower(): return True
    if re.fullmatch(r'[A-Za-z0-9\-_]{4,40}', sku) and model and len(model)>3: return True
    return False

def enhance(src, out, sheet_name=None, defaults=None):
    defaults=defaults or {}
    wb=xlrd.open_workbook(src, formatting_info=True)
    if sheet_name is None:
        # pick largest data sheet excluding known helpers
        skip={'Summary Sheet','Index','Listing FAQ Sheet','Image GuideLines','MatchingAttributes','VariantAttributes','template_version','dropDown'}
        candidates=[]
        for sn in wb.sheet_names():
            if sn in skip or sn.startswith('DropDown'): continue
            sh=wb.sheet_by_name(sn)
            candidates.append((sh.nrows*sh.ncols, sn))
        candidates.sort(reverse=True)
        sheet_name=candidates[0][1]
    sh=wb.sheet_by_name(sheet_name)
    headers=[str(sh.cell_value(0,c)).strip() for c in range(sh.ncols)]
    hindex={h:i for i,h in enumerate(headers) if h}
    writable=xlcopy(wb)
    wsh=writable.get_sheet(wb.sheet_names().index(sheet_name))
    def setc(r, colname, val):
        if colname not in hindex: return
        wsh.write(r, hindex[colname], val)
    def get(r, colname):
        if colname not in hindex: return ''
        v=sh.cell_value(r, hindex[colname])
        if isinstance(v,float) and v==int(v): return str(int(v))
        return str(v).strip()
    updated=[]
    for r in range(1, min(sh.nrows, 300)):
        sku=get(r,'Seller SKU ID')
        brand=get(r,'Brand')
        model=get(r,'Model Name')
        if not is_real_sku_row(sku, brand, model):
            continue
        typ=get(r,'Type') or defaults.get('Type','Jewellery')
        base=get(r,'Base Material') or 'Stainless Steel'
        plating=get(r,'Plating') or 'Gold-plated'
        color=get(r,'Color') or 'Gold'
        occasion=get(r,'Occasion') or 'Everyday'
        back=get(r,'Earring Back Type')
        clasp=get(r,'Clasp Type') or get(r,'Clasp')
        setc(r,'Description', make_description(model, typ, base, plating, color, occasion))
        setc(r,'Key Features', make_key_features(typ, base, plating, color, back, clasp))
        if 'Search Keywords' in hindex: setc(r,'Search Keywords', make_keywords(model, typ, color, plating))
        if 'Items Included' in hindex: setc(r,'Items Included', '1 x ' + clean_model_name(model))
        if 'Net Quantity' in hindex and not get(r,'Net Quantity'): setc(r,'Net Quantity', '1')
        if 'Metal Color' in hindex and not get(r,'Metal Color'): setc(r,'Metal Color', metal_color_from(color, plating))
        if 'Ornamentation Type' in hindex and not get(r,'Ornamentation Type'): setc(r,'Ornamentation Type', ornament_from(model))
        if 'Style Type' in hindex and not get(r,'Style Type'): setc(r,'Style Type', defaults.get('Style Type','Contemporary'))
        if 'Pack of' in hindex and not get(r,'Pack of'): setc(r,'Pack of','1')
        if 'Warranty Summary' in hindex and not get(r,'Warranty Summary'):
            setc(r,'Warranty Summary','Manufacturer warranty against manufacturing defects only')
        if 'Covered in Warranty' in hindex and not get(r,'Covered in Warranty'):
            setc(r,'Covered in Warranty','Manufacturing defects')
        if 'Not Covered in Warranty' in hindex and not get(r,'Not Covered in Warranty'):
            setc(r,'Not Covered in Warranty','Normal wear and tear, damage due to improper handling, liquid or chemical contact')
        if model and re.search(r'VIDYORA', model, re.I):
            setc(r,'Model Name', clean_model_name(model))
        updated.append(sku)
    writable.save(out)
    return sheet_name, updated
