# Divisão da equipe e ordem dos commits

O repositório é montado pelo terminal, em 4 partes e **nesta ordem**. Cada pessoa clona o repositório, copia os seus arquivos para dentro dele, faz os commits indicados e dá `git push`. A próxima só começa depois desse push. Cada um usa **a própria conta do GitHub**.

| Ordem | Parte | Arquivos |
|---|---|---|
| 1 | Dono do repositório · PWA & Performance | `.gitignore`, `.nojekyll`, `index.html`, `manifest.json`, `img/icons/`, `sw.js`, `offline.html`, `ping.txt`, `data/menu.json`, `img/pratos/` |
| 2 | APIs Nativas & CRUD | `js/idb-core.js`, `js/store.js`, `js/native.js`, `js/camera.js`, `js/views/cardapio.js` |
| 3 | Interface & Animações | `css/app.css`, `js/ui.js`, `js/effects.js`, `js/router.js`, `js/app.js`, `js/views/vitrine.js`, `js/views/detalhe.js`, `docs/prototipo.html` |
| 4 | Freemium & Documentação | `js/freemium.js`, `js/views/pedidos.js`, `README.md`, `docs/ROTEIRO-VIDEO.md`, `docs/DIVISAO-EQUIPE.md` |

Depois da Parte 4, o dono do repositório ativa o GitHub Pages e coloca o link do deploy no README.

**Equipe de 3:** o dono do repositório faz também a Parte 3. **Equipe de 2:** uma pessoa faz as Partes 1 e 3, a outra as Partes 2 e 4. A ordem 1 → 2 → 3 → 4 continua a mesma.
