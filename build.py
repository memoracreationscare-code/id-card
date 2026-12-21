import pathlib
r=pathlib.Path(__file__).resolve().parent; s=r/'src'; n=r/'vendor'
js=lambda p: '<script>'+p.read_text().replace('</script','<\\/script')+'</script>'
html=('<!DOCTYPE html>\n<html lang="hi-Latn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ID Card Studio</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"><meta name="claude:search" content="ID card maker with templates, live front and back preview, drag and resize editing, QR and barcode, Excel or CSV bulk generation, and PDF, PNG and JPG export."><style>'+(s/'style.css').read_text()+'</style></head><body>'
 '<div class="app"><nav></nav><main></main></div><div id="toast" role="status"></div><div id="printArea"></div>'
 '<dialog id="confirm"><form method="dialog"><p></p><div class="row"><button class="btn" value="">Cancel</button><button class="btn p" value="ok">Haan</button></div></form></dialog>'
 +js(n/'pdf-lib.min.js')+js(n/'jszip.min.js')+''.join(js(s/f) for f in ['codes.js','render.js','cloud.js','cloud2.js','pages.js','extra.js','app.js'])+'</body></html>')
html=html.replace('\ufffd','\\uFFFD'); (r/'index.html').write_text(html); print(len(html))
