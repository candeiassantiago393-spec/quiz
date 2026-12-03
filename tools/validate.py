"""Valida o banco de perguntas contra o contrato descrito em data/SCHEMA.md.

    python tools/validate.py            # valida tudo
    python tools/validate.py energia    # valida só alguns packs

Devolve código de saída 1 se houver erros. Avisos não fazem falhar.
"""

import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"

LEVELS = range(1, 11)
MODES = {"teorico", "pratico"}
PROFILES = {
    "eletrotecnia", "automacao", "robotica", "biomedica", "mecanica",
    "software", "telecom", "aeroespacial", "materiais", "energia",
}
SV_VARS = ("--sv-line", "--sv-dim", "--sv-accent", "--sv-warn", "--sv-text", "--sv-fill")
FORBIDDEN_SVG = [
    (r"<\s*script", "contém <script>"),
    (r"<\s*image\b", "contém <image> (referência externa)"),
    (r"xlink:href", "usa xlink:href"),
    (r'href\s*=\s*["\']https?:', "referencia um URL externo"),
    (r"url\(\s*['\"]?https?:", "referencia um URL externo em url()"),
    (r"@import", "usa @import"),
    (r'(?:fill|stroke)\s*=\s*["\'](?:black|#000(?:000)?)["\']', "usa preto explícito"),
]

errors: list[str] = []
warnings: list[str] = []


def err(where, msg):
    errors.append(f"{where}: {msg}")


def warn(where, msg):
    warnings.append(f"{where}: {msg}")


def check_svg(where, svg, alt):
    if not isinstance(svg, str) or not svg.strip():
        err(where, "visual svg vazio")
        return
    root_tag = svg[: svg.find(">") + 1] if ">" in svg else svg
    if "viewBox" not in root_tag:
        err(where, "<svg> sem viewBox")
    if re.search(r'\bwidth\s*=', root_tag) or re.search(r'\bheight\s*=', root_tag):
        warn(where, "<svg> declara width/height; devia escalar pelo CSS")
    if "role=" not in root_tag:
        warn(where, '<svg> sem role="img"')
    for pattern, label in FORBIDDEN_SVG:
        if re.search(pattern, svg, re.I):
            err(where, f"svg {label}")
    if not any(v in svg for v in SV_VARS):
        warn(where, "svg não usa a paleta var(--sv-*)")
    if not alt:
        err(where, "visual sem alt")
    if len(svg) > 6000:
        warn(where, f"svg com {len(svg)} caracteres (acima do recomendado)")
    try:
        ET.fromstring(svg)
    except ET.ParseError as exc:
        err(where, f"svg malformado ({exc})")


def check_question(pack_id, q, index, seen_ids):
    qid = q.get("id") or f"<sem id #{index}>"
    where = f"{pack_id}[{index}] {qid}"

    for field in ("id", "level", "type", "topic", "subtopic", "mode", "question", "answer", "explanation"):
        if field not in q:
            err(where, f"falta o campo obrigatório '{field}'")

    if not isinstance(q.get("id"), str) or not q["id"]:
        err(where, "id inválido")
    elif q["id"] in seen_ids:
        err(where, f"id duplicado (já usado em {seen_ids[q['id']]})")
    else:
        seen_ids[q["id"]] = pack_id
        if not q["id"].startswith(pack_id + "-"):
            warn(where, f"id não começa por '{pack_id}-'")

    level = q.get("level")
    if level not in LEVELS:
        err(where, f"level inválido: {level!r}")

    qtype = q.get("type")
    if qtype == "tf":
        if not isinstance(q.get("answer"), bool):
            err(where, "pergunta tf com answer que não é booleano")
        if "options" in q:
            warn(where, "pergunta tf não devia ter options")
    elif qtype == "mc":
        opts = q.get("options")
        if not isinstance(opts, list) or len(opts) != 4:
            err(where, f"mc precisa de exatamente 4 options (tem {len(opts) if isinstance(opts, list) else 'nenhuma'})")
        else:
            if any(not isinstance(o, str) or not o.strip() for o in opts):
                err(where, "mc com opção vazia ou não textual")
            if len({o.strip().lower() for o in opts}) != 4:
                err(where, "mc com opções repetidas")
            for o in opts:
                if re.search(r"(todas|nenhuma) das anteriores", o, re.I):
                    err(where, "mc usa 'todas/nenhuma das anteriores'")
                if len(o) > 110:
                    warn(where, f"opção com {len(o)} caracteres")
        ans = q.get("answer")
        if not isinstance(ans, int) or isinstance(ans, bool) or not 0 <= ans <= 3:
            err(where, f"mc com answer inválido: {ans!r}")
    else:
        err(where, f"type inválido: {qtype!r}")

    if q.get("topic") != pack_id:
        err(where, f"topic '{q.get('topic')}' não corresponde ao pack '{pack_id}'")

    if q.get("mode") not in MODES:
        err(where, f"mode inválido: {q.get('mode')!r}")

    profiles = q.get("profiles")
    if profiles is not None:
        if not isinstance(profiles, list):
            err(where, "profiles tem de ser uma lista")
        else:
            for p in profiles:
                if p not in PROFILES:
                    warn(where, f"perfil desconhecido '{p}'")

    question = q.get("question")
    if isinstance(question, str):
        if len(question) > 420:
            warn(where, f"enunciado com {len(question)} caracteres")
        if not question.strip():
            err(where, "enunciado vazio")
    explanation = q.get("explanation")
    if isinstance(explanation, str):
        if len(explanation) < 90:
            warn(where, f"explicação curta ({len(explanation)} caracteres)")
        if len(explanation) > 1400:
            warn(where, f"explicação muito longa ({len(explanation)} caracteres)")

    if isinstance(level, int) and level >= 7 and not q.get("hint"):
        err(where, f"nível {level} exige 'hint'")

    if re.search(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]", f"{question} {explanation}"):
        warn(where, "contém emoji no enunciado ou explicação")

    visual = q.get("visual")
    if visual is not None:
        if not isinstance(visual, dict):
            err(where, "visual tem de ser um objeto")
        elif visual.get("kind") == "svg":
            check_svg(where, visual.get("svg"), visual.get("alt"))
        elif visual.get("kind") == "img":
            src = visual.get("src", "")
            if not src:
                err(where, "visual img sem src")
            elif src.startswith(("http://", "https://")):
                warn(where, "visual img aponta para um URL externo (quebra o modo offline)")
            elif not (ROOT / src).exists():
                err(where, f"visual img não encontrado: {src}")
            if not visual.get("alt"):
                err(where, "visual sem alt")
        else:
            err(where, f"visual.kind inválido: {visual.get('kind')!r}")


def check_pack(topic, only):
    pack_id = topic["id"]
    path = DATA / topic["file"]
    if only and pack_id not in only:
        return None
    if not path.exists():
        err(pack_id, f"ficheiro ausente: {topic['file']}")
        return None
    try:
        pack = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        err(pack_id, f"JSON inválido ({exc})")
        return None

    if pack.get("pack") != pack_id:
        err(pack_id, f"campo 'pack' é '{pack.get('pack')}' mas o índice diz '{pack_id}'")
    if not pack.get("title"):
        warn(pack_id, "pack sem title")

    questions = pack.get("questions")
    if not isinstance(questions, list) or not questions:
        err(pack_id, "pack sem array 'questions'")
        return None
    return pack_id, questions


def main():
    only = set(sys.argv[1:])
    index_path = DATA / "index.json"
    if not index_path.exists():
        print("data/index.json não encontrado", file=sys.stderr)
        return 2
    index = json.loads(index_path.read_text(encoding="utf-8"))

    declared = {t["file"] for t in index.get("topics", [])}
    for stray in sorted(DATA.glob("questions-*.json")):
        if stray.name not in declared:
            warn("data/", f"{stray.name} existe mas não está em index.json")

    seen_ids: dict[str, str] = {}
    rows = []
    grand_total = 0

    for topic in index.get("topics", []):
        result = check_pack(topic, only)
        if not result:
            continue
        pack_id, questions = result
        for i, q in enumerate(questions):
            if isinstance(q, dict):
                check_question(pack_id, q, i, seen_ids)
            else:
                err(f"{pack_id}[{i}]", "entrada que não é um objeto")

        good = [q for q in questions if isinstance(q, dict)]
        levels = Counter(q.get("level") for q in good)
        types = Counter(q.get("type") for q in good)
        modes = Counter(q.get("mode") for q in good)
        visuals = sum(1 for q in good if q.get("visual"))
        tf = [q for q in good if q.get("type") == "tf"]
        trues = sum(1 for q in tf if q.get("answer") is True)
        vis_ratio = visuals / len(good) if good else 0

        if good and not 0.18 <= vis_ratio <= 0.45:
            warn(pack_id, f"{visuals}/{len(good)} com diagrama ({vis_ratio:.0%}); alvo 25–30%")
        if len(tf) >= 8 and not 0.3 <= trues / len(tf) <= 0.7:
            warn(pack_id, f"desequilíbrio em V/F: {trues} verdadeiras de {len(tf)}")
        missing_levels = [n for n in LEVELS if not levels.get(n)]
        if missing_levels:
            warn(pack_id, f"sem perguntas nos níveis {missing_levels}")

        mc = types.get("mc", 0)
        if mc:
            answers = Counter(q.get("answer") for q in good if q.get("type") == "mc")
            top = max(answers.values())
            if top / mc > 0.5:
                warn(pack_id, f"opção correta concentrada: {dict(sorted(answers.items(), key=lambda kv: str(kv[0])))}")

        grand_total += len(good)
        rows.append((
            pack_id, len(good), types.get("tf", 0), types.get("mc", 0),
            visuals, f"{vis_ratio:.0%}", modes.get("pratico", 0),
            "".join(str(min(levels.get(n, 0), 9)) for n in LEVELS),
        ))

    head = f"{'pack':<14}{'total':>6}{'V/F':>5}{'EM':>5}{'visuais':>9}{'%':>5}{'prático':>9}  níveis 1→10"
    print(head)
    print("─" * len(head))
    for r in rows:
        print(f"{r[0]:<14}{r[1]:>6}{r[2]:>5}{r[3]:>5}{r[4]:>9}{r[5]:>5}{r[6]:>9}  {r[7]}")
    print("─" * len(head))
    print(f"{'TOTAL':<14}{grand_total:>6}")

    if warnings:
        print(f"\n{len(warnings)} aviso(s):")
        for w in warnings[:80]:
            print(f"  ! {w}")
        if len(warnings) > 80:
            print(f"  … e {len(warnings) - 80} mais")

    if errors:
        print(f"\n{len(errors)} ERRO(S):")
        for e in errors[:80]:
            print(f"  x {e}")
        if len(errors) > 80:
            print(f"  … e {len(errors) - 80} mais")
        return 1

    print("\nBanco de perguntas válido.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
