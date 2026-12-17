"""Gera galeria.html: abas por categoria e, dentro de cada uma, Fotos e Vídeos.

Uso: python3 _ferramentas/gerar_galeria.py   (rodar na pasta do site)
Para pôr fotos novas: otimize (sips -Z 1600, JPEG 75) em fotos/<pasta>/ e acrescente na lista do grupo.
Para vídeos: coloque o .mp4 e a capa .jpg com o mesmo nome em videos/ e acrescente em VIDEOS.
A pasta _ferramentas não é publicada pelo GitHub Pages (começa com "_").
"""
import html
import os
import subprocess

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def faixa(prefixo, *nums):
    return [f"{prefixo}-{n}" for n in nums]


# categoria: (rótulo, [(grupo, legenda à direita ou "", pasta, [arquivos sem .jpg])])
FOTOS = {
    "shows": ("Shows", [
        ("Gusttavo Lima", "", "shows", faixa("gusttavo-lima-f", 1, 2, 4, 5)),
        ("Wesley Safadão", "Areia Branca 2026", "shows", faixa("wesley-ab", *range(1, 16))),
        ("Henrique & Juliano", "", "shows", faixa("henrique-e-juliano-f", 1, 2, 3, 4, 5, 7, 8, 9, 10)),
        ("Mano Walter", "", "shows", faixa("mano-walter-f", 1, 2, 3, 4, 5, 6, 8, 9)),
        ("Nattan", "", "shows", faixa("nattan-f", *range(1, 9))),
        ("Zé Vaqueiro", "", "shows", faixa("ze-vaqueiro-f", *range(1, 11), 13, 14, 15)),
        ("Natanzinho Lima", "", "shows", faixa("natanzinho-lima-f", *range(1, 7))),
        ("Calcinha Preta", "Murici, AL", "shows", faixa("calcinha-preta-f", *range(1, 15))),
        ("Rodriguinho", "Pagode da Vovó, 15ª edição", "shows", faixa("rodriguinho-f", 1, 2, 4, 5, 7, 8, 9, 10, 11, 12, 14)),
        ("Tarcísio do Acordeon", "Parque das Palmeiras, Lagarto-SE", "shows",
         faixa("tarcisio-acordeon", 1, 4, 5, 7, 10, 11, 12, 15, 16, 17, 19, 20, 23, 24, 25)),
        ("Igor Kannário", "", "shows", faixa("igor-kannario", *range(1, 11))),
        ("Iguinho e Lulinha", "", "shows", faixa("iguinho-e-lulinha-f", *range(1, 11))),
        ("Deivinho Novaes", "", "shows", faixa("deivinho-novaes-f", *range(1, 10))),
        ("Silvânia e Ber", "", "shows", faixa("silvania-e-ber-f", *range(1, 6))),
        ("Toque Dez", "Areia Branca 2026", "shows", faixa("toque-dez-ab", *range(1, 15))),
        ("Henry Freitas", "Areia Branca 2026", "shows", faixa("henry-freitas-f", *range(1, 14))),
        ("F3 Produções", "shows produzidos pela F3", "shows", faixa("f3-shows", *range(1, 15))),
    ]),
    "casamentos": ("Casamentos", [
        ("Thales e Bruna", "", "casamentos", faixa("casamento-thales", *range(1, 16))),
        ("Ana e Edson", "", "casamentos", faixa("casamento-ana-edson", *range(1, 16))),
        ("Gabi e Luan", "", "casamentos", faixa("casamento-gabi-luan", *range(1, 26))),
        ("Ryan e Débora", "", "casamentos", faixa("casamento-ryan-debora", *range(1, 16))),
        ("Casamento do Popó", "na serra", "casamentos", faixa("casamento-popo", *range(1, 16))),
        ("Casamento Smith", "", "casamentos", faixa("casamento-smith", *range(1, 16))),
    ]),
    "eventos": ("Eventos", [
        ("Pagode da Vovó, 16ª edição", "palco e público", "eventos", faixa("pagode-vovo-16", 1, 31, *range(2, 31))),
        ("RELOAD 2026, evento de marketing digital", "", "eventos", faixa("reload", 1, 2, 3)),
        ("NTC, Outubro Rosa", "", "eventos", faixa("ntc", *range(1, 16))),
        ("Santorini Lounge", "Aracaju", "eventos", faixa("santorini", *range(1, 16))),
        ("Samba de Jorge", "", "eventos", faixa("samba-jorge", *range(1, 16))),
    ]),
    "esportes": ("Esportes", [
        ("Atena, campeonato de motocross", "Umbaúba", "esportes", faixa("atena-mx", *range(1, 16))),
    ]),
    "aniversarios": ("Aniversários", [
        ("Leonardo, 1 ano", "Safári do Leonardo", "aniversarios", faixa("aniv-leonardo", *range(1, 16))),
        ("Ana Liz, 1 ano", "", "aniversarios", faixa("aniv-ana-liz", *range(1, 16))),
        ("Liz Maria", "", "aniversarios", faixa("aniv-liz-maria", *range(1, 16))),
    ]),
    "turismo": ("Turismo", [
        ("Famtour, passeio de catamarã", "", "turismo", faixa("famtour", *range(1, 16))),
    ]),
}

# categoria: [(arquivo em videos/ sem extensão, legenda)]
VIDEOS = {
    "shows": [
        ("precaju-ivete-sangalo", "Ivete Sangalo, Pré-Caju 2026"),
        ("precaju-leo-santana", "Léo Santana, Pré-Caju 2026"),
        ("precaju-bell-marques", "Bell Marques, Pré-Caju 2026"),
        ("portfolio-pocket-show-bga", "Pocket show BGA, Tô Chegando"),
        ("portfolio-concerto", "Concerto"),
        ("portfolio-take-iguinho", "Iguinho, take com minha câmera"),
        ("portfolio-clipe-erick", "Clipe Erick"),
        ("portfolio-marcela-rubbya", "Marcela Rubbya, Verdadeiro Amor"),
    ],
    "casamentos": [("portfolio-casamento-a-r", "Filme de casamento A&R")],
    "eventos": [
        ("portfolio-where-have-u-been", "Where Have U Been, 28BC"),
        ("portfolio-revelacao-baby-vieira", "Revelação Baby Vieira"),
    ],
    "esportes": [
        ("portfolio-corrida-duque-de-caxias-2025", "Corrida Duque de Caxias 2025"),
        ("portfolio-corrida-duque-de-caxias-final", "Corrida Duque de Caxias, versão final"),
    ],
    "aniversarios": [("portfolio-maria-antonella", "Maria Antonella")],
    "turismo": [("turismo-passeio-das-ostras", "Passeio das Ostras, famtour")],
}


def proporcao(caminho):
    out = subprocess.run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", caminho], capture_output=True, text=True, check=True).stdout.split()
    return int(out[-3]) / int(out[-1])


e = html.escape
abas, secoes, total_f, total_v = [], [], 0, 0
for chave, (rotulo, grupos) in FOTOS.items():
    abas.append(f'<a href="#{chave}" data-cat="{chave}">{e(rotulo)}</a>')
    blocos = []
    for nome, meta, pasta, arquivos in grupos:
        itens = []
        for f in arquivos:
            src = f"fotos/{pasta}/{f}.jpg"
            r = proporcao(os.path.join(RAIZ, src))
            itens.append(f'<a href="{src}" target="_blank" rel="noopener" style="--r:{r:.3f}"><img src="{src}" alt="{e(nome)}" loading="lazy"></a>')
            total_f += 1
        meta_html = f'<span class="g-meta">{e(meta)}</span>' if meta else ""
        blocos.append(f'<div class="group"><div class="g-head"><h2>{e(nome)}</h2>{meta_html}</div>\n<div class="jg">\n' + "\n".join(itens) + "\n</div></div>")
    videos = []
    for nome, legenda in VIDEOS.get(chave, []):
        r = proporcao(os.path.join(RAIZ, f"videos/{nome}.jpg"))
        videos.append(f'<figure style="--r:{r:.3f}"><video src="videos/{nome}.mp4" poster="videos/{nome}.jpg" controls playsinline preload="none" aria-label="{e(legenda)}"></video><figcaption>{e(legenda)}</figcaption></figure>')
        total_v += 1
    nf = sum(len(g[3]) for g in grupos)
    if not nf and not videos:
        corpo = '<p class="vazio">Em breve: fotos e vídeos de passeios turísticos.</p>' if chave == "turismo" else '<p class="vazio">Em breve.</p>'
    else:
        botoes = []
        if nf:
            botoes.append(f'<button type="button" role="tab" data-tipo="fotos">Fotos <small>{nf}</small></button>')
        if videos:
            botoes.append(f'<button type="button" role="tab" data-tipo="videos">Vídeos <small>{len(videos)}</small></button>')
        corpo = f'<div class="tipo" role="tablist" aria-label="Fotos ou vídeos">{"".join(botoes)}</div>\n'
        if nf:
            corpo += '<div class="painel" data-tipo="fotos">\n' + "\n".join(blocos) + "\n</div>\n"
        if videos:
            corpo += '<div class="painel" data-tipo="videos">\n<div class="vgrid">\n' + "\n".join(videos) + "\n</div>\n</div>"
    # id diferente do endereço (#shows) para o navegador não pular até o bloco ao abrir
    secoes.append(f'<section class="cat" id="cat-{chave}" data-label="{e(rotulo)}" hidden>\n{corpo}\n</section>')

TEMA_BTN = ('<button class="tema" type="button" aria-label="Alternar entre modo dia e modo noite" aria-pressed="false">'
            '<svg class="sol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
            '<svg class="lua" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'
            '</button>')

pagina = f"""<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Galeria · Marcone Otávio</title>
<meta name="description" content="Galeria de fotos e vídeos de shows, casamentos, eventos, esportes, aniversários e turismo por Marcone Otávio.">
<link rel="icon" type="image/png" sizes="32x32" href="logos/favicon-32.png">
<link rel="apple-touch-icon" href="logos/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=League+Gothic&family=Syne:wght@400..800&display=swap" rel="stylesheet">
<script>try{{if(localStorage.getItem('tema')==='claro')document.documentElement.dataset.tema='claro'}}catch(e){{}}</script>
<style>
:root{{--bg:#0a0a0a;--fg:#f2f2f2;--accent:#e72a33;--accent-rgb:231,42,51;--ink-rgb:255,255,255;--muted:rgba(var(--ink-rgb),.62);--line:rgba(var(--ink-rgb),.12);--glass:rgba(14,14,14,.6)}}
:root[data-tema="claro"]{{--bg:#f6f5f3;--fg:#0b0b0b;--ink-rgb:11,11,11;--glass:rgba(255,255,255,.72)}}
*{{box-sizing:border-box;margin:0;padding:0}}
html{{overflow-x:clip}}
body{{background:var(--bg);color:var(--fg);font:400 16px/1.6 Syne,system-ui,sans-serif;-webkit-font-smoothing:antialiased;overflow-x:clip}}
body::before{{content:"";position:fixed;inset:0;pointer-events:none;background:radial-gradient(40% 50% at 0% 30%,rgba(var(--accent-rgb),.16),transparent 70%);z-index:-1}}
a{{color:inherit;text-decoration:none}}
.wrap{{width:min(1200px,100% - 32px);margin-inline:auto}}
.top{{position:fixed;top:16px;left:50%;transform:translateX(-50%);width:min(1100px,100% - 32px);display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:8px 8px 8px 24px;border-radius:999px;background:var(--glass);backdrop-filter:blur(14px);border:1px solid var(--line);z-index:40}}
.top .links{{display:flex;gap:26px;font-size:14.5px;font-weight:600}}
.top .links a:hover{{color:var(--accent)}}
.brand img{{height:24px;width:auto;display:block}}
.brand .so-claro,[data-tema="claro"] .brand .so-escuro{{display:none}}
[data-tema="claro"] .brand .so-claro{{display:block}}
.top .right{{display:flex;justify-content:flex-end;align-items:center;gap:6px}}
.tema{{width:40px;height:40px;border-radius:50%;border:1px solid var(--line);background:transparent;color:var(--fg);display:grid;place-items:center;cursor:pointer;flex:none}}
.tema:hover{{border-color:var(--accent)}}
.tema svg{{width:18px;height:18px}}
.tema .lua,[data-tema="claro"] .tema .sol{{display:none}}
[data-tema="claro"] .tema .lua{{display:block}}
.btn{{display:inline-flex;align-items:center;gap:5px;background:var(--accent);color:#fff;font-size:13.5px;font-weight:700;padding:11px 20px;border-radius:999px;white-space:nowrap}}
main{{padding:140px 0 100px}}
h1{{font-family:"League Gothic",Oswald,"Arial Narrow",sans-serif;font-weight:400;text-transform:uppercase;font-size:clamp(70px,11vw,150px);line-height:.85}}
.tabs{{display:flex;flex-wrap:wrap;gap:8px 26px;margin:26px 0 34px;font-size:15px;color:var(--muted)}}
.tabs a{{padding-bottom:6px;border-bottom:2px solid transparent;transition:color .2s}}
.tabs a:hover{{color:var(--fg)}}
.tabs a.on{{color:var(--fg);border-color:var(--accent);font-weight:600}}
/* dentro da categoria: Fotos ou Vídeos */
.tipo{{display:inline-flex;gap:4px;padding:4px;border:1px solid var(--line);border-radius:999px;margin-bottom:44px;background:var(--glass)}}
.tipo button{{border:0;background:transparent;color:var(--muted);font:600 14px Syne,sans-serif;padding:9px 18px;border-radius:999px;cursor:pointer}}
.tipo button small{{font-size:11px;opacity:.7;margin-left:4px}}
.tipo button[aria-selected="true"]{{background:var(--accent);color:#fff}}
.group{{margin-bottom:64px;scroll-margin-top:110px}}
.g-head{{display:flex;justify-content:space-between;align-items:baseline;gap:16px;margin-bottom:16px}}
.g-head h2{{font-size:clamp(20px,2.2vw,26px);font-weight:600}}
.g-meta{{color:var(--muted);font-size:13px;white-space:nowrap}}
/* linhas justificadas: cada foto cresce na proporção dela, todas com a mesma altura */
.jg{{display:flex;flex-wrap:wrap;gap:10px}}
.jg::after{{content:"";flex-grow:999999}}
.jg a{{flex:var(--r) 1 calc(var(--r) * 300px);height:300px;border-radius:14px;overflow:hidden;display:block;background:rgba(var(--ink-rgb),.06)}}
.jg img{{width:100%;height:100%;object-fit:cover;display:block;transition:transform .5s}}
.jg a:hover img{{transform:scale(1.03)}}
/* vídeos: mesma ideia de linhas justificadas, respeitando vertical e horizontal */
.vgrid{{display:flex;flex-wrap:wrap;gap:14px}}
.vgrid::after{{content:"";flex-grow:999999}}
.vgrid figure{{position:relative;flex:var(--r) 1 calc(var(--r) * 380px);height:380px;margin:0}}
.vgrid video{{width:100%;height:100%;object-fit:cover;border-radius:14px;background:#000;display:block}}
.vgrid figcaption{{position:absolute;left:10px;top:10px;background:rgba(0,0,0,.65);color:#fff;font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;pointer-events:none}}
.vazio{{color:var(--muted);font-size:18px;padding:40px 0 80px}}
footer{{border-top:1px solid var(--line);padding:32px 0;color:var(--muted);font-size:13px}}
footer .wrap{{display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px}}
footer nav{{display:flex;flex-wrap:wrap;gap:10px 22px;color:var(--fg)}}
@media (max-width:900px){{.top .links{{display:none}}.top{{grid-template-columns:1fr auto}}.top .brand{{order:-1}}}}
@media (max-width:700px){{.top{{top:10px;padding-left:16px}}.brand img{{height:19px}}.btn{{font-size:12.5px;padding:9px 14px}}.jg a{{flex-basis:calc(var(--r) * 150px);height:150px}}.vgrid figure{{flex-basis:calc(var(--r) * 260px);height:260px}}.g-head{{flex-direction:column;gap:2px}}}}
@media (max-width:480px){{.so-largo{{display:none}}}}
</style>
</head>
<body>
<header class="top">
  <nav class="links"><a href="index.html#fotografia">Trabalhos</a><a href="index.html#video">Vídeo</a><a href="index.html#sobre">Sobre</a></nav>
  <a href="index.html" class="brand"><img class="so-escuro" src="logos/conemaker-horizontal.png" alt="coneMaker, de Marcone Otávio"><img class="so-claro" src="logos/conemaker-horizontal-escuro.png" alt=""></a>
  <div class="right">{TEMA_BTN}<a href="orcamento.html" class="btn">Orçar<span class="so-largo"> um projeto</span></a></div>
</header>
<main class="wrap">
  <h1 id="titulo">Shows</h1>
  <nav class="tabs">{"".join(abas)}</nav>
{chr(10).join(secoes)}
</main>
<footer>
  <div class="wrap">
    <span>© 2026 Marcone Otávio</span>
    <nav><a href="index.html">Início</a><a href="https://www.instagram.com/marcone.o/" target="_blank" rel="noopener">Instagram</a><a href="https://wa.me/5579996813130" target="_blank" rel="noopener">WhatsApp</a></nav>
  </div>
</footer>
<script>
  // tema: dia e noite, guardado no navegador
  document.querySelectorAll('.tema').forEach(bt => {{
    bt.setAttribute('aria-pressed', String(document.documentElement.dataset.tema === 'claro'));
    bt.addEventListener('click', () => {{
      const raiz = document.documentElement, claro = raiz.dataset.tema !== 'claro';
      if (claro) raiz.dataset.tema = 'claro'; else delete raiz.dataset.tema;
      try {{ localStorage.setItem('tema', claro ? 'claro' : 'escuro'); }} catch (e) {{}}
      bt.setAttribute('aria-pressed', String(claro));
    }});
  }});

  // abas: mostra só a categoria do endereço (#shows, #esportes...), Shows por padrão
  history.scrollRestoration = 'manual';
  const cats = [...document.querySelectorAll('.cat')];
  const tabs = [...document.querySelectorAll('.tabs a')];
  function mostrar() {{
    const chave = location.hash.slice(1);
    const cat = cats.find(c => c.id === 'cat-' + chave) || cats[0];
    cats.forEach(c => c.hidden = c !== cat);
    tabs.forEach(t => t.classList.toggle('on', 'cat-' + t.dataset.cat === cat.id));
    document.getElementById('titulo').textContent = cat.dataset.label;
    window.scrollTo(0, 0);
  }}
  addEventListener('hashchange', mostrar);
  mostrar();

  // Fotos ou Vídeos dentro de cada categoria; ao trocar, pausa o vídeo que estiver tocando
  for (const cat of cats) {{
    const botoes = [...cat.querySelectorAll('.tipo button')];
    const paineis = [...cat.querySelectorAll('.painel')];
    const escolher = tipo => {{
      botoes.forEach(b => b.setAttribute('aria-selected', String(b.dataset.tipo === tipo)));
      paineis.forEach(p => {{ p.hidden = p.dataset.tipo !== tipo; if (p.hidden) p.querySelectorAll('video').forEach(v => v.pause()); }});
    }};
    botoes.forEach(b => b.addEventListener('click', () => escolher(b.dataset.tipo)));
    if (botoes.length) escolher(botoes[0].dataset.tipo);
  }}
</script>
</body>
</html>
"""
open(os.path.join(RAIZ, "galeria.html"), "w").write(pagina)
print("galeria.html:", total_f, "fotos e", total_v, "vídeos em", len(FOTOS), "categorias")
