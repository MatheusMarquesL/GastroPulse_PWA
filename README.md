# GastroPulse PWA — Edição Gourmet & Delivery

> Progressive Web App instalável para descoberta gastronômica hiperlocal e pedidos rápidos ("Flash Food"). Funciona offline (offline-first), usa animações aceleradas por GPU e acessa recursos nativos do aparelho direto pelo navegador.

**Disciplina:** Programação para Dispositivos Móveis · **Professora:** Milena Alegre

| | |
|---|---|
| 🌐 **Deploy** | `https://SEU-USUARIO.github.io/gastropulse/` ← *substituir após publicar* |
| 🎬 **Vídeo** | `https://youtu.be/...` ← *substituir* |
| 🎨 **Protótipo & Design System** | [`docs/prototipo.html`](docs/prototipo.html) (abra pelo deploy) |

## Equipe

| Integrante | Papel | Responsável por |
|---|---|---|
| *Nome 1* (@github) | PWA & Performance Architect | `manifest.json`, `sw.js`, `offline.html`, ícones, Lighthouse |
| *Nome 2* (@github) | Native APIs & CRUD Engineer | Tela 3 (`views/cardapio.js`), `camera.js`, `native.js`, `idb-core.js` |
| *Nome 3* (@github) | Freemium Logic & QA Engineer | `freemium.js`, Tela 2 (`views/pedidos.js`), README e métricas |
| *Nome 4* (@github) | UI & Motion Engineer | `app.css`, `effects.js`, `router.js` (View Transitions), Tela 1 |

> Equipe de 3? O papel 4 é dividido entre os integrantes 1 e 3 (ver [`docs/DIVISAO-EQUIPE.md`](docs/DIVISAO-EQUIPE.md)).

---

## 1. Visão geral

| Tela | O que faz | Free | PRO (GastroPulse Pass) |
|---|---|---|---|
| **1 · Vitrine** | Restaurantes próximos ordenados por distância real, carrossel magnético de pratos, filtros, cupons | Carrossel, cardápio básico, tempo de preparo, 2 cupons/dia | Zoom HD / Lupa / Degustação 360°, tabela nutricional e alérgenos sem blur, cupons ilimitados |
| **2 · Meus Pedidos** | Sacola, fila em tempo real, histórico (640+ itens), salvos, cupons | Fila normal | Prioridade na fila (preparo 40% mais rápido na simulação) |
| **3 · Cardápio (CRUD)** | Dois cadastros ligados: **Restaurantes** (nome, tipo, endereço, coordenadas) e **Pratos** (nome, categoria, preço, tempo de preparo, foto e o restaurante a que pertence). Cadastrar, listar, buscar, editar e excluir os dois | ✓ | ✓ |

O plano PRO é ativado pelo **Modal de Assinatura** (abre ao tocar no selo `FREE`, no cadeado da tabela nutricional, no botão de Zoom ou ao estourar a cota de cupons). A assinatura é **simulada** — nenhum pagamento é processado.

---

## 2. Arquitetura do PWA

Projeto **sem framework e sem build**: HTML + CSS + JavaScript (ES Modules). Isso deixa o pacote pequeno (≈ 36 KB de JS+CSS com gzip, sem minificar, sem dependências) e roda direto no GitHub Pages.

```
gastropulse/
├── index.html              # App Shell (topbar, tabbar, <main id="view">, modal PRO)
├── manifest.json    # ícones maskable, standalone, theme_color, shortcuts, screenshots
├── sw.js                   # Service Worker: caches, fallback offline, API simulada, Background Sync
├── offline.html            # Página de fallback para rotas não cacheadas
├── ping.txt                # Usado pelo SW para testar conectividade real
├── img/pratos/*.webp       # Fotos reais dos pratos (Wikimedia Commons, WebP 1280×960)
├── css/app.css             # Design System + animações (só transform/opacity)
├── data/menu.json          # "API" do cardápio (Stale-While-Revalidate)
├── img/icons/*.png         # any + maskable + atalhos
├── js/
│   ├── app.js              # Boot, registro do SW, conectividade, vigia de pedidos
│   ├── router.js           # SPA por hash + View Transitions API (fallback FLIP)
│   ├── idb-core.js         # IndexedDB compartilhado entre página e Service Worker
│   ├── store.js            # Pratos, sacola, cupons, pedidos, outbox
│   ├── freemium.js         # Plano Free × PRO, cota diária, Modal PRO
│   ├── native.js           # Geolocation/Haversine, Vibration, Web Share, Notifications, instalação
│   ├── camera.js           # MediaDevices + <canvas> + compressão WebP/JPEG
│   ├── effects.js          # Tilt 3D, Pull-to-Refresh, FLIP, Skeletons
│   ├── ui.js               # Toasts, ripple, sheets, formatação
│   └── views/              # vitrine.js · detalhe.js · pedidos.js · cardapio.js
└── docs/                   # protótipo/design system, roteiro do vídeo, divisão da equipe, prints
```

```mermaid
flowchart LR
  subgraph Página
    R[router.js<br/>View Transitions] --> V[views/*]
    V --> S[store.js]
    V --> F[freemium.js]
    V --> N[native.js / camera.js]
  end
  S <--> IDB[(IndexedDB<br/>pratos · pedidos · outbox<br/>favoritos · cupons)]
  S -- fetch --> SW{{sw.js}}
  SW <--> C[(Cache Storage<br/>static · img · data)]
  SW <--> IDB
  SW -- rede --> NET[(GitHub Pages)]
```

### 2.1 Estratégias de cache (`sw.js`)

| Recurso | Estratégia | Cache |
|---|---|---|
| App Shell: HTML, CSS, JS, ícones, manifest | **Cache-First** (pré-cache no `install`) | `gp-static-v1.1.0` |
| Imagens (ícones e fotos dos pratos, inclusive as hospedadas no Wikimedia Commons) | **Stale-While-Revalidate**; as fotos do catálogo já são guardadas na instalação | `gp-img-v1.1.0` |
| Dados do cardápio (`data/menu.json`) | **Stale-While-Revalidate** + aviso à página quando muda | `gp-data-v1.1.0` |
| `data/menu.json?fresh=…` (pull-to-refresh) | Network-First com fallback ao cache | `gp-data-v1.1.0` |
| Navegação para rota não cacheada sem rede | **Fallback → `offline.html`** | — |
| `POST api/pedidos` | API **simulada** no próprio SW (o projeto não tem backend) | — |

No `activate`, caches de versões antigas são apagados. Quando há SW novo, o app mostra um toast **"Nova versão disponível → Atualizar"** (`SKIP_WAITING`).

### 2.2 Pedido offline com Background Sync

```mermaid
sequenceDiagram
  participant U as Usuário (modo avião)
  participant P as Página
  participant DB as IndexedDB
  participant SW as Service Worker
  U->>P: Confirmar pedido
  P->>SW: POST api/pedidos
  SW-->>P: erro (sem rede — ping.txt falhou)
  P->>DB: grava na "outbox"
  P->>SW: registration.sync.register('gp-sync-pedidos')
  Note over U,SW: … a internet volta …
  SW->>SW: evento "sync"
  SW->>DB: move outbox → pedidos (status recebido)
  SW-->>P: postMessage OUTBOX_FLUSHED
  SW-->>U: Notificação "Pedido enviado!"
```

Safari e Firefox não têm Background Sync: nesses navegadores a página escuta o evento `online` e pede ao SW que esvazie a outbox (mesmo resultado).

### 2.3 Banco local (IndexedDB `gastropulse`)

| Store | Chave | Conteúdo |
|---|---|---|
| `restaurantes` | `id` | nome, tipo de cozinha, endereço, lat/lng |
| `pratos` | `id` | nome, categoria, preço, tempoPreparo, `restauranteId` (endereço e coordenadas vêm do restaurante), `fotoBlob` (WebP/JPEG comprimido) ou `foto` (URL), nutrição, alérgenos |
| `pedidos` | `id` | itens, total, cupom, protocolo, posição na fila, plano, datas |
| `outbox` | `id` | pedidos feitos offline aguardando envio |
| `favoritos` | `id` | pratos salvos |
| `cupons` | `AAAA-MM-DD:cupom` | cupons resgatados por dia (base da cota Free) |

---

## 3. Performance, animações e engenharia de UI

Regra do projeto: **nenhuma animação em `width`, `height`, `top`, `left`, `box-shadow` ou `filter`**. Tudo anima `transform` e `opacity` (camada do compositor/GPU), com escrita de estilos dentro de `requestAnimationFrame`.

| Requisito | Como foi feito | Onde |
|---|---|---|
| **Transição de telas** (shared element) | `document.startViewTransition()`; a foto do card e o hero do detalhe recebem o mesmo `view-transition-name: dish-hero`, então a foto "voa" do card para o topo. Sem suporte → **FLIP** com Web Animations API | `router.js`, `effects.js#flip`, `app.css` (`::view-transition-*`) |
| **Micro-interação de card** (Tilt 3D) | Pointer Events → variáveis CSS `--rx/--ry` escritas em rAF → `transform: rotateX/rotateY`. A sombra de elevação é **pré-renderizada** num `::before` e revelada só com `opacity` (sem repaint). Brilho especular via `transform` | `effects.js#initTilt`, `.card-3d` |
| **Pull-to-Refresh** customizado | Pointer Events + rAF; resistência elástica; ícone **SVG** (arco `stroke-dashoffset` + garfo girando) e spinner via `transform: rotate`. `touch-action` dinâmico (`pan-x pan-down` só quando a página está no topo) e `overscroll-behavior-y: contain` para desligar o PTR nativo | `effects.js#initPullToRefresh` |
| **Skeleton Screens** | Shimmer feito com `transform: translateX` num pseudo-elemento (não `background-position`). Esqueletos com **o mesmo `aspect-ratio` dos cards** → CLS = 0 | `app.css .skeleton`, `effects.js` |
| **Lista longa (Tela 2)** | 640+ pedidos no histórico com `content-visibility: auto` + `contain-intrinsic-size: auto 72px` em cada linha | `pedidos.js`, `.history-row` |
| **Carrossel magnético** | `scroll-snap-type: x mandatory` + `scroll-snap-stop: always`; onde suportado, *scroll-driven animation* (`animation-timeline: view()`) escala o card central no compositor | `.carousel` |
| **Feedback imediato** | Ripple (`transform: scale` + `opacity`) no `pointerdown`, `:active` com `scale(.96)`, toasts, badge da sacola com "bump", vibração | `ui.js`, `native.js` |
| **Zoom HD / Lupa / 360°** | Pinça com 2 ponteiros, roda do mouse, toque duplo; lupa 3× e rotação 360° — tudo `translate3d/scale/rotate`. As fotos têm 1280×960 px, então a lupa de 3× continua nítida | `detalhe.js#openZoom` |
| **Acessibilidade** | `prefers-reduced-motion` desliga animações e View Transitions; foco visível; `aria-*` nos controles | `app.css` |

### 3.1 Métricas de performance

**Medição local** (Chrome headless via Playwright, `localhost`, CPU com **lentidão 4×** emulando um celular intermediário, viewport 390×844):

| Cenário | FCP | LCP | CLS | TBT (aprox.) |
|---|---|---|---|---|
| Mobile — 1ª visita (rede) | 168 ms | 956 ms | **0.000** | 147 ms |
| Mobile — visita repetida (via Service Worker) | 116 ms | 492 ms | **0.000** | 0 ms |
| Desktop 1280×800 — 1ª visita | 164 ms | 1224 ms | **0.000** | 171 ms |
| Desktop — visita repetida (via SW) | 192 ms | 732 ms | **0.000** | 0 ms |

Outros números medidos: **~60 FPS** durante o tilt 3D; histórico de **640 pedidos renderizado em ~85 ms** com `content-visibility`; foto da câmera/galeria **comprimida em ~87–96%** (ex.: 336 KB → 13 KB em WebP 780×585).

> Medições feitas antes da troca das ilustrações por fotos reais. Refaça no deploy, porque as fotos vindas da internet mudam o LCP.

**Lighthouse no deploy** — *preencher após publicar* (Chrome → DevTools → Lighthouse → Mobile → Analyze):

| Performance | Accessibility | Best Practices | SEO | PWA instalável |
|---|---|---|---|---|
| __ | __ | __ | __ | ✓ / ✗ |

> Cole aqui o print do relatório (`docs/img/lighthouse.png`). As medições acima foram feitas em `localhost`; números do deploy variam com a rede.

---

## 4. PWA & recursos nativos

| # | API | Uso no app |
|---|---|---|
| 1 | **Service Worker + Cache Storage** *(obrigatório)* | Cache-First / SWR / fallback offline / API simulada / Background Sync |
| 2 | **Web App Manifest** *(obrigatório)* | Ícones `any` + `maskable`, `display: standalone`, `theme_color`, 3 **shortcuts** (Pedidos, Cupons, Novo prato) |
| 3 | **MediaDevices (câmera)** *(obrigatório)* | Foto no cadastro com preview em `<canvas>`, recorte 4:3, redimensionamento para 1024 px e **compressão WebP** (fallback JPEG); também aceita galeria |
| 4 | **Geolocation** | Ordena restaurantes pela distância real (**Haversine**) e preenche lat/lng no cadastro |
| 5 | **Vibration** | `navigator.vibrate(50)` ao resgatar cupom/favoritar; padrão de erro ao estourar a cota Free |
| 6 | **Web Share** | Compartilha o prato (texto + link, e o arquivo da foto quando o navegador permite) no WhatsApp/Instagram |
| 7 | **Notifications** | "Seu pedido saiu para entrega! 🛵" via `registration.showNotification` e aviso quando a outbox é sincronizada |
| + | Background Sync, IndexedDB, View Transitions, `beforeinstallprompt` | ver acima |

---

## 5. Lógica Freemium

- **Plano** salvo em `localStorage` (`gp.plan`); o selo no topo alterna `FREE`/`PRO` com animação.
- **Cota diária**: até **2 cupons/dia** no Free (contados no IndexedDB por data local). No 3º: vibração de erro, card treme (`.shake`) e toast com atalho para o PRO.
- **Bloqueios visuais**: tabela nutricional e alérgenos com `filter: blur(7px)` estático + cadeado; Zoom HD com cadeado.
- **Desbloqueio dinâmico**: ao ativar no modal, a tela atual reage na hora (evento `plan`) — o blur some com animação e o zoom abre direto.
- **Prioridade**: pedidos PRO entram em 1º na fila e o preparo simulado é mais rápido.

---

## 6. Como rodar

O Service Worker só funciona em **HTTPS** ou **localhost**.

```bash
# na pasta do projeto
python3 -m http.server 8080
# ou
npx serve .
```

Abra `http://localhost:8080`. Para testar no celular, use o deploy (HTTPS) — a câmera e a instalação exigem HTTPS fora do localhost.

### Deploy no GitHub Pages

1. Suba o projeto para um repositório **público**.
2. *Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)`*.
3. Aguarde ~1 min e acesse `https://SEU-USUARIO.github.io/NOME-DO-REPO/`.

Todos os caminhos são relativos (`./`), então funciona em subpasta sem ajustes.

### Roteiro de testes

- [ ] **Instalar**: Android/Chrome → botão "Instalar" no topo; iPhone → Compartilhar → "Adicionar à Tela de Início"; desktop → ícone na barra de endereço.
- [ ] **Atalhos**: pressione o ícone instalado → Pedidos / Cupons / Novo prato.
- [ ] **Offline**: DevTools → Application → Service Workers → *Offline* (ou modo avião) → recarregar: o app abre e navega pelas 3 telas.
- [ ] **Fallback**: offline, abra `/docs/qualquer-coisa.html` → aparece `offline.html`.
- [ ] **Background Sync**: offline, monte a sacola e confirme → card "Aguardando conexão" → volte a conexão → pedido enviado + notificação.
- [ ] **Câmera**: Cardápio → Novo prato → Câmera → foto → veja o tamanho antes/depois.
- [ ] **Freemium**: resgate 3 cupons no Free; abra um prato e toque no cadeado; ative o PRO.
- [ ] **Animações**: DevTools → Rendering → *Paint flashing* e *Frame Rendering Stats* enquanto usa tilt, pull-to-refresh e transições.

---

## 7. Compatibilidade e limitações

- **View Transitions**: em navegadores sem suporte, a transição do prato usa **FLIP** (mesmo efeito visual).
- **Background Sync**: só Chromium; nos outros, envio pelo evento `online`.
- **Vibration**: não existe no iOS (falha silenciosamente).
- **Notifications no iPhone**: só com o app **instalado** na tela de início (iOS 16.4+).
- **Backend e pagamento simulados**: o "servidor" de pedidos roda dentro do Service Worker e a assinatura PRO não cobra nada — o foco do projeto é o front-end/PWA.
- Linha do tempo dos pedidos é **acelerada** (segundos em vez de minutos) para caber na demonstração.

---

## 8. Mapa da rubrica

| Critério | Pts | Onde ver |
|---|---|---|
| Prototipação & Design System | 1,5 | [`docs/prototipo.html`](docs/prototipo.html): fluxo, app ao vivo em moldura mobile e desktop, Free × PRO lado a lado, tokens e componentes |
| Engenharia de PWA & Offline | 2,5 | `manifest.json`, `sw.js`, `offline.html`, seção 2 e 3.1 |
| Animações & Fluidez (60 FPS) | 2,0 | `app.css`, `effects.js`, `router.js`, seção 3 |
| Recursos Nativos & CRUD | 2,0 | `views/cardapio.js` (restaurantes + pratos), `camera.js`, `native.js`, `idb-core.js`, seção 4 |
| Lógica Freemium & Estado | 1,0 | `freemium.js`, seção 5 |
| GitHub, Commits & README | 1,0 | histórico do repositório, este README, `docs/img/` |

## 9. Prints

Tire os prints no deploy e salve em `docs/img/` (ex.: `vitrine.png`, `detalhe-free.png`, `detalhe-pro.png`, `fila.png`, `offline.png`, `cardapio.png`, `desktop.png`), depois liste aqui:

| Vitrine | Detalhe (Free) | Detalhe (PRO) | Fila em tempo real |
|---|---|---|---|
| ![](docs/img/vitrine.png) | ![](docs/img/detalhe-free.png) | ![](docs/img/detalhe-pro.png) | ![](docs/img/fila.png) |

## 10. Créditos das fotos

Fotos dos pratos do catálogo: [Wikimedia Commons](https://commons.wikimedia.org), sob licenças livres (Creative Commons / domínio público). Autor e licença de cada uma estão na página do arquivo:

- Chipa: [Chipa paraguaya recién horneada.jpg](https://commons.wikimedia.org/wiki/File:Chipa_paraguaya_reci%C3%A9n_horneada.jpg)
- Sopa paraguaia: [Sopa paraguaya (servida en tabla de madera).jpg](https://commons.wikimedia.org/wiki/File:Sopa_paraguaya_(servida_en_tabla_de_madera).jpg)
- Arroz carreteiro: [Arroz carreteiro.jpg](https://commons.wikimedia.org/wiki/File:Arroz_carreteiro.jpg)
- Pizza Margherita: [Pizza Margherita in Naples 2015.JPG](https://commons.wikimedia.org/wiki/File:Pizza_Margherita_in_Naples_2015.JPG)
- Tonkotsu Ramen: [Tonkotsu ramen ichiran.jpg](https://commons.wikimedia.org/wiki/File:Tonkotsu_ramen_ichiran.jpg)
- Tsukemen: [Tsukemen at a Tokyo restaurant.jpg](https://commons.wikimedia.org/wiki/File:Tsukemen_at_a_Tokyo_restaurant.jpg)
- Burger Artesanal: [RedDot Burger.jpg](https://commons.wikimedia.org/wiki/File:RedDot_Burger.jpg)
- Açaí na Tigela: [Açaí bowl (6469934187).jpg](https://commons.wikimedia.org/wiki/File:A%C3%A7a%C3%AD_bowl_(6469934187).jpg)

As fotos ficam dentro do projeto, em `img/pratos/`, recortadas em 4:3 e convertidas para WebP 1280×960 (de 88 KB a 355 KB cada). Assim carregam rápido, funcionam offline e não dependem de nenhum site externo.

Os restaurantes e endereços do catálogo de exemplo são fictícios, posicionados no centro de Aquidauana (MS) para a demonstração da distância real.

O detalhe de cada prato no app também mostra o link "Foto: Wikimedia Commons".
