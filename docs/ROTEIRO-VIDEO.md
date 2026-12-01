# Roteiro do vídeo (≈ 5 min)

**Gravar no celular** (gravação de tela nativa do Android/iPhone) usando o **deploy em HTTPS**, e um trecho no desktop para mostrar o DevTools. Cada integrante apresenta a parte que desenvolveu.

| Tempo | Quem | O que mostrar | O que falar (resumo) |
|---|---|---|---|
| 0:00–0:20 | Todos | Tela inicial do app instalado | Nome do projeto, equipe, proposta (descoberta hiperlocal + Flash Food, offline-first) |
| 0:20–1:10 | PWA Architect | Instalar pelo navegador → abrir pelo ícone → **pressionar o ícone** e mostrar os 3 atalhos | Manifest: maskable icons, standalone, theme_color, shortcuts |
| | | Ativar **modo avião** → fechar e abrir o app → navegar nas 3 telas | Cache-First no App Shell, Stale-While-Revalidate em imagens e cardápio |
| | | Ainda offline, abrir `.../docs/qualquer.html` | Página de fallback customizada |
| 1:10–2:20 | UI & Motion | Rolar a Vitrine, arrastar o carrossel magnético | scroll-snap + scroll-driven animation |
| | | Tocar num card → foto "voa" para o detalhe → voltar | View Transitions API com elemento compartilhado (fallback FLIP) |
| | | Passar o dedo/cursor sobre os cards | Tilt 3D só com transform; sombra revelada por opacity |
| | | Puxar o topo da Vitrine | Pull-to-Refresh com Pointer Events + rAF + SVG; skeletons sem CLS |
| | | (desktop) DevTools → Rendering → *Paint flashing* + *FPS meter* durante o tilt | Mostrar que não há repaint e fica em ~60 FPS |
| 2:20–3:30 | Native APIs & CRUD | Cardápio → aba **Restaurantes** → Novo restaurante → "Usar minha localização" → salvar | CRUD de restaurantes com coordenadas reais |
| | | Aba **Pratos** → Novo prato → **Câmera** → foto → mostrar "antes/depois" do tamanho → escolher o restaurante | MediaDevices, preview em canvas, compressão WebP, prato ligado ao restaurante |
| | | Tentar excluir um restaurante que tem pratos | Integridade: o app impede e explica |
| | | Salvar → prato aparece na Vitrine, dentro de "Restaurantes próximos" | Geolocation + IndexedDB |
| | | Editar e excluir (com "Desfazer") | CRUD completo |
| | | Vitrine → "Usar localização" → ordem muda | Haversine |
| | | Detalhe → compartilhar no WhatsApp | Web Share API |
| 3:30–4:40 | Freemium & QA | Resgatar 2 cupons → 3º é bloqueado (vibra + treme) | Cota diária no IndexedDB, Vibration API |
| | | Detalhe → tabela com blur → cadeado → Modal PRO → ativar | Desbloqueio dinâmico sem recarregar |
| | | Zoom HD: pinça, lupa e 360° | Recurso PRO |
| | | Modo avião → montar sacola → confirmar → "Aguardando conexão" → desligar modo avião | Background Sync + notificação "Pedido enviado" |
| | | Aguardar a fila → notificação "Saiu para entrega! 🛵" | Notifications API |
| | | Aba Histórico (640 pedidos) rolando rápido | content-visibility: auto |
| 4:40–5:00 | Todos | README no GitHub + relatório do Lighthouse | Arquitetura, métricas e commits de todos |

## Dicas de gravação

- Antes de gravar: **Configurações do site → Notificações / Câmera / Localização → Permitir** para não perder tempo com pop-ups (ou mostre o pop-up uma vez, faz parte da demonstração).
- Para "zerar" o app entre ensaios: DevTools → Application → *Clear site data*.
- Gere GIFs curtos (transição, pull-to-refresh, tilt) para o README — no Android dá para converter a gravação com qualquer app de GIF; no desktop, ScreenToGif (Windows) ou Kap (macOS).
