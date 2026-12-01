# GastroPulse PWA — Gourmet & Delivery

PWA instalável para descobrir pratos de restaurantes próximos e fazer pedidos rápidos. Funciona offline, usa animações aceleradas por GPU e recursos nativos do celular.

**Disciplina:** Programação para Dispositivos Móveis · **Professora:** Milena Alegre

## Equipe

| Integrante | Papel |
|---|---|
| Matheus | PWA & Performance (manifest, Service Worker, offline) |
| Andrey | APIs Nativas & CRUD (IndexedDB, câmera, geolocalização, cadastro) |
| Airton | Interface & Animações (design system, View Transitions, tilt 3D, pull-to-refresh) |
| Pedro | Freemium & Documentação (planos Free/PRO, tela de pedidos, README) |

## Funcionalidades

| Tela | Free | PRO (GastroPulse Pass) |
|---|---|---|
| **Vitrine** | Restaurantes próximos por distância real, carrossel de pratos, 2 cupons por dia | Zoom HD com lupa e 360°, tabela nutricional sem blur, cupons ilimitados |
| **Meus Pedidos** | Sacola, fila em tempo real, histórico, pedidos offline | Prioridade na fila |
| **Cardápio** | Cadastro de restaurantes e pratos (com foto pela câmera) | — |

A assinatura PRO é simulada (nenhum pagamento é processado).

## Arquitetura

HTML, CSS e JavaScript puros (ES Modules), sem frameworks e sem bibliotecas.

```
index.html          App Shell
manifest.json       Ícones maskable, standalone, theme_color e atalhos
sw.js               Service Worker (cache, fallback offline, Background Sync)
offline.html        Página exibida em rota não cacheada sem internet
data/menu.json      Restaurantes e pratos iniciais
css/app.css         Design system e animações
js/                 Lógica do app (banco local, câmera, APIs nativas, freemium, rotas)
js/views/           Telas: vitrine, detalhe, pedidos e cardápio
```

| Recurso | Estratégia |
|---|---|
| HTML, CSS e JS | Cache-First |
| Imagens e cardápio | Stale-While-Revalidate |
| Rota não cacheada offline | Página `offline.html` |
| Pedido feito sem internet | Salvo no IndexedDB e enviado com Background Sync quando a conexão volta |

**Banco local (IndexedDB):** restaurantes, pratos, pedidos, pedidos pendentes, favoritos e cupons.

## Animações e desempenho

Todas as animações usam só `transform` e `opacity` (GPU), sem animar largura, altura ou posição.

- **View Transitions API:** a foto do card expande para o detalhe do prato.
- **Tilt 3D:** os cards inclinam com o cursor ou o toque.
- **Pull-to-Refresh:** feito com Pointer Events, `requestAnimationFrame` e ícone SVG.
- **Skeleton Screens:** esqueletos com o mesmo tamanho dos cards (sem layout shift).
- **`content-visibility: auto`:** histórico com mais de 600 pedidos sem queda de FPS.

## Recursos nativos

| API | Uso |
|---|---|
| Service Worker + Cache Storage | Funcionamento offline |
| Web App Manifest | Instalação, ícone e atalhos |
| MediaDevices (câmera) | Foto do prato com preview em canvas e compressão para WebP |
| Geolocation | Restaurantes ordenados por distância (Haversine) |
| Vibration | Vibração ao resgatar cupom, favoritar e no limite do plano Free |
| Web Share | Compartilhar prato no WhatsApp/Instagram |
| Notifications | "Seu pedido saiu para entrega!" |

## Métricas de performance

Lighthouse (Mobile), medido no deploy:

| Performance | Accessibility | Best Practices | SEO |
|---|---|---|---|
| __ | __ | __ | __ |

Medições locais: CLS = 0, cerca de 60 FPS no tilt 3D, fotos da câmera comprimidas em cerca de 90%.

## Como rodar

- **Online:** abra o link do deploy e toque em "Instalar" (no iPhone: Compartilhar → "Adicionar à Tela de Início").
- **Local:** abra a pasta no VS Code e use a extensão Live Server no `index.html`. Não é preciso `npm install`.