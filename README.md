# EngQuiz — Micro-aprendizagem em Engenharia

PWA de quizzes de engenharia pensada para sessões curtas no telemóvel, em transportes públicos,
com funcionamento **100% offline** depois da primeira abertura. Sem build step, sem dependências,
sem servidor: HTML, CSS e JavaScript puros, prontos para o GitHub Pages.

---

## Correr localmente

A aplicação carrega os dados por `fetch`, por isso **não funciona aberta por duplo clique** (`file://`).
É preciso um servidor local, mas qualquer um serve:

```bash
python -m http.server 8000
# depois abre http://localhost:8000
```

## Publicar no GitHub Pages

```bash
git init
git add .
git commit -m "EngQuiz: PWA de micro-aprendizagem em engenharia"
git branch -M main
git remote add origin https://github.com/<utilizador>/<repo>.git
git push -u origin main
```

Depois, no GitHub: **Settings → Pages → Source: Deploy from a branch → `main` / `/ (root)`**.

Todos os caminhos no projeto são relativos (`./js/app.js`, `./data/…`), por isso funciona tanto em
`utilizador.github.io/repo/` como num domínio próprio, sem alterações.

### Instalar no ecrã principal

Com o site aberto no Chrome Android: menu → *Adicionar ao ecrã principal*.
No iOS Safari: botão de partilha → *Adicionar ao ecrã principal*.
Abre em ecrã completo (`standalone`), com ícone próprio, e a partir daí já não precisa de rede.

---

## Como está organizado

```
index.html                 estrutura dos cinco ecrãs
css/styles.css             tema escuro, mobile-first
js/app.js                  arranque, navegação, início, biblioteca, progresso, PWA
js/quiz.js                 motor da sessão: deck, gestos, cronómetro, explicações
js/bank.js                 carregamento dos packs e construção de baralhos
js/store.js                estado persistente em localStorage
js/srs.js                  repetição espaçada (variante de SM-2)
js/achievements.js         definição e avaliação das conquistas
js/ui.js                   ícones, notificações, folhas inferiores, formatação
sw.js                      service worker, stale-while-revalidate
manifest.webmanifest       instalação no ecrã principal
data/index.json            temas, níveis e curiosidades do dia
data/questions-*.json      um ficheiro por tema
data/SCHEMA.md             contrato de dados (ler antes de escrever conteúdo)
tools/validate.py          validador do banco de perguntas
tools/balance_options.py   redistribui a posição da resposta certa nas escolhas múltiplas
tools/make_icons.py        gera os ícones PNG da PWA
```

### Onde ficam os dados do utilizador

Tudo em `localStorage`, na chave `engquiz.v1`: progresso, agendamento de revisões, favoritos,
notas, conquistas e histórico. Nada sai do dispositivo. O ecrã de definições tem exportação e
importação em JSON, para o caso de limpares o browser ou mudares de telemóvel.

---

## Funcionalidades

**Seleção.** Onze temas combináveis, mais um atalho de *Modo Geral / Aleatório*. Dez patamares de
dificuldade, do *Curioso* ao *Ultra-Aprofundado*, selecionáveis em qualquer combinação. Sessões de
10, 20, 30 ou sem limite.

**Cartões.** Deck empilhado com dois cartões em segundo plano. Verdadeiro/Falso responde-se
deslizando o cartão (direita = verdade, esquerda = falso) ou pelos botões em baixo; escolha múltipla
tem quatro opções de toque direto. Cerca de 28% das perguntas trazem um diagrama SVG — circuitos,
esquemas pneumáticos, formas de onda, diagramas de blocos — desenhado para ser legível em modo
escuro. Teclado também funciona: `←`/`→` ou `F`/`V`, `1`–`4` ou `A`–`D`, `H` para pista, `Enter` para
continuar.

**Explicação.** Depois de responder, as opções coloram-se e o cartão revela um painel com a
justificação rigorosa: o princípio físico, a lei, o comportamento do sensor, a lógica de código ou a
prática industrial por trás da resposta, mais a referência normativa quando existe.

**Retenção.** As perguntas erradas são reagendadas pela repetição espaçada e voltam a aparecer; em
sessões de 12 ou mais cartões, uma pergunta falhada é reinserida no próprio baralho antes do fim.
Há um baralho instantâneo de *Aprender por erros*, lista de favoritos, notas pessoais por cartão e
pistas progressivas nos níveis 7 a 10.

**Consistência.** Contador de dias seguidos de estudo, 18 conquistas, mapa de calor dos últimos 14
dias e taxa de acerto por tema e por nível. Opcionalmente, modo cronometrado por cartão.

---

## Acrescentar perguntas

O banco é modular: cada tema é um ficheiro independente em `data/`, registado em `data/index.json`.
Para acrescentar conteúdo basta juntar objetos ao array `questions` de um pack — **nada no código
precisa de ser alterado**.

1. Lê `data/SCHEMA.md`. É o contrato: campos obrigatórios, as dez regras de SVG e a tabela de níveis.
2. Usa `data/questions-fundamentos.json` como referência de rigor e de estilo dos diagramas.
3. Valida sempre antes de publicar:

```bash
python tools/validate.py                 # tudo
python tools/validate.py eletronica      # só um pack
python tools/balance_options.py          # evita a resposta certa ficar sempre em A
```

O validador verifica esquema, IDs duplicados, intervalos de níveis, presença de pista nos níveis 7+,
proporção de diagramas, SVG malformado ou com referências externas (que quebrariam o modo offline),
equilíbrio das respostas em Verdadeiro/Falso e concentração da opção correta.

### Criar um tema novo

Acrescenta uma entrada em `data/index.json` → `topics` e cria o ficheiro correspondente. O ícone sai
do mapa `ICONS` em `js/ui.js` (`bolt`, `cap`, `sun`, `wave`, `chip`, `brain`, `plane`, `flask`,
`drop`, `code`, `factory`); o `accent` é a cor do tema em toda a interface. O service worker descobre
os ficheiros de perguntas a partir do índice, por isso também não precisa de ser tocado.

### Prompt para gerar lotes de perguntas

Para expandir o banco com um modelo de contexto largo, cola isto adaptando o tema e os níveis:

> Lê `data/SCHEMA.md` e `data/questions-fundamentos.json` deste projeto. Gera 50 perguntas novas em
> JSON válido para `data/questions-<tema>.json`, sobre \<tema\>, cobrindo os níveis 5 a 8, com
> explicações detalhadas de 3 a 5 frases em português europeu, `hint` obrigatória nos níveis 7+, e
> código SVG limpo e autocontido em cerca de 28% delas, cumprindo à letra as dez regras de SVG do
> schema. Verifica cada cálculo numérico. No fim, corre `python tools/validate.py <tema>` e corrige
> até passar sem erros.

---

## Atualizar a versão instalada

O service worker serve da cache primeiro (é isso que faz a app abrir instantaneamente num túnel) e
revalida em segundo plano. Depois de publicares alterações, sobe o `VERSION` no topo de `sw.js` — isso
invalida a cache antiga e garante que todos recebem a versão nova na abertura seguinte.
