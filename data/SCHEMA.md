# Esquema do banco de perguntas

Cada tema vive num ficheiro próprio em `data/questions-<pack>.json`, registado em `data/index.json`.
Adicionar conteúdo = acrescentar objetos ao array `questions` de um pack existente, ou criar um pack novo
e registá-lo no `index.json`. Nada no código precisa de ser alterado.

## Ficheiro de pack

```json
{
  "pack": "fundamentos",
  "title": "Fundamentos & Base Académica",
  "version": 1,
  "questions": [ /* objetos Question */ ]
}
```

## Objeto Question

| Campo | Tipo | Obrigatório | Notas |
|---|---|---|---|
| `id` | string | sim | Único em todo o banco. Formato `<pack>-<slug>-<nnn>`, ex. `fundamentos-ohm-003`. |
| `level` | int 1–10 | sim | Patamar de dificuldade (ver tabela de níveis). |
| `type` | `"tf"` \| `"mc"` | sim | Verdadeiro/Falso ou escolha múltipla. |
| `topic` | string | sim | Igual ao `pack` do ficheiro. |
| `subtopic` | string | sim | Rótulo curto mostrado no cartão, ex. `"Leis de Kirchhoff"`. |
| `mode` | `"teorico"` \| `"pratico"` | sim | `teorico` = o que se aprende nas aulas; `pratico` = como se aplica no terreno/indústria. |
| `profiles` | string[] | não | Perfis curriculares: `eletrotecnia`, `automacao`, `robotica`, `biomedica`, `mecanica`, `software`, `telecom`, `aeroespacial`. |
| `question` | string | sim | Enunciado. Máx. ~280 caracteres para caber no cartão. |
| `options` | string[4] | só `mc` | Exatamente 4 opções, curtas (máx. ~90 caracteres cada). |
| `answer` | bool \| int | sim | `tf` → `true`/`false`. `mc` → índice 0–3 da opção correta. |
| `explanation` | string | sim | 2 a 5 frases. Rigorosa, com o princípio físico/norma/lógica por trás. Pode usar unidades e fórmulas em texto. |
| `hint` | string | níveis 7–10 | Pista subtil que orienta sem revelar. Obrigatória em `level >= 7`, opcional abaixo. |
| `visual` | object | ~28% | Elemento visual. Ver abaixo. |
| `tags` | string[] | não | Palavras-chave para busca futura. |
| `ref` | string | não | Norma, empresa ou fonte, ex. `"IEC 60038"`, `"EDP Distribuição"`. |

### Objeto `visual`

```json
"visual": {
  "kind": "svg",
  "alt": "Divisor de tensão resistivo com R1 e R2 em série",
  "svg": "<svg viewBox=\"0 0 320 190\">…</svg>"
}
```

ou, para ficheiros de imagem locais:

```json
"visual": { "kind": "img", "alt": "…", "src": "assets/img/exemplo.png" }
```

## Regras para SVG

As regras existem para os diagramas ficarem coerentes entre si e legíveis em modo escuro num telemóvel.

1. **Autocontido.** Sem `<image>`, sem `<script>`, sem `xlink:href` externo, sem fontes externas, sem `<style>` com `@import`.
2. **`viewBox` obrigatório, sem `width`/`height`.** Convenção: `viewBox="0 0 320 190"` (paisagem) ou `"0 0 320 260"` (retrato). O CSS escala.
3. **Paleta por variáveis CSS com fallback** — o SVG é injetado inline, por isso herda a cascata:
   - traço principal: `var(--sv-line,#e8eef5)`
   - traço secundário / grelha: `var(--sv-dim,#5a6b7d)`
   - destaque / resposta: `var(--sv-accent,#4cc9f0)`
   - alerta: `var(--sv-warn,#f4a261)`
   - texto e etiquetas: `var(--sv-text,#9fb3c6)`
   - preenchimento de blocos: `var(--sv-fill,#172230)`
4. **Nunca usar preto, nem `fill="white"` em áreas grandes.** O fundo do cartão é escuro.
5. **Traço:** `stroke-width="2"` para condutores e contornos, `1.25` para grelhas/cotas. Usar `stroke-linecap="round"` e `stroke-linejoin="round"`.
6. **Texto:** `font-family="system-ui,sans-serif"`, `font-size` entre `11` e `15` unidades, `fill="var(--sv-text,#9fb3c6)"`, `stroke="none"`. Evitar mais de ~10 etiquetas por diagrama.
7. **Não revelar a resposta no diagrama.** O visual dá contexto, não a solução.
8. **Tamanho:** idealmente < 2.5 KB de markup. Preferir `<path>` a dezenas de elementos.
9. **Acessibilidade:** `alt` descreve o diagrama em texto; o `<svg>` leva `role="img"`.
10. **Margem de segurança:** nada encostado às bordas; manter ~12 unidades de respiro.

Símbolos sugeridos (estilo IEC, traço simples):

- resistência: `<rect x="…" y="…" width="28" height="44" rx="3" fill="none"/>`
- condensador: duas placas paralelas separadas por ~8 unidades
- bobina: `<path d="M.. a 7 7 0 0 1 14 0 …"/>` com 3–4 arcos
- fonte DC: placa longa (32 un.) + placa curta (16 un.)
- terra: haste + 3 traços horizontais decrescentes (24 / 16 / 8)
- bloco funcional: `rect` com `rx="6"`, `fill="var(--sv-fill,#172230)"` e rótulo centrado
- díodo: triângulo + barra; MOSFET: canal + gate separado por ~5 un.
- forma de onda: `<path>` com curvas; eixos com `var(--sv-dim)`

## Níveis

| N | Nome | Âmbito |
|---|---|---|
| 1 | Curioso | Conceitos básicos e intuitivos do dia a dia |
| 2 | Iniciante | Primeiros passos teóricos, vocabulário |
| 3 | Aprendiz | Raciocínio lógico fundamental |
| 4 | Praticante | Aplicação direta de fórmulas e leis básicas |
| 5 | Técnico | Análise de circuitos, blocos funcionais, código padrão |
| 6 | Especialista | Problemas práticos, arquitetura intermédia |
| 7 | Engenheiro Júnior | Dimensionamento, otimização, falhas comuns |
| 8 | Engenheiro Sénior | Casos de estudo complexos, integração de sistemas |
| 9 | Mestre | Sensores específicos, fenómenos físicos complexos, baixo nível |
| 10 | Ultra-Aprofundado | Fabrico, edge cases de hardware, micro-arquitetura, debugging avançado |

## Qualidade do conteúdo

- Português europeu, tom académico e profissional. Sem emojis no enunciado nem na explicação.
- Valores numéricos têm de fechar: se o enunciado diz 12 V e 2 kΩ, a explicação mostra a conta e o resultado certo.
- Em Verdadeiro/Falso, evitar enunciados ambíguos ou com dupla negação. Equilibrar ~50/50 entre `true` e `false`.
- Em escolha múltipla, os 3 distratores têm de ser plausíveis (erros reais comuns), não absurdos. Não usar "Todas as anteriores" nem "Nenhuma das anteriores".
- Sem perguntas duplicadas dentro do pack nem reformulações triviais da mesma ideia.
- Unidades SI corretas e com espaço antes do símbolo: `12 V`, `2,2 kΩ`, `50 Hz`. Decimais com vírgula.

## Validação

```
python tools/validate.py
```

Verifica esquema, IDs duplicados, contagem de opções, intervalo de níveis, presença de `hint` nos níveis 7–10,
proporção de visuais, SVG malformado ou com referências externas, e equilíbrio de respostas em V/F.
