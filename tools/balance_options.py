"""Redistribui a posição da resposta correta nas perguntas de escolha múltipla.

Quem escreve perguntas tende a pôr a opção certa em primeiro lugar, o que torna
o quiz adivinhável. Esta ferramenta reordena as opções de cada pergunta para que
as respostas corretas fiquem distribuídas por igual entre A, B, C e D.

    python tools/balance_options.py                  # todos os packs
    python tools/balance_options.py fundamentos      # só alguns
    python tools/balance_options.py --check          # não escreve, só relata
"""

import json
import random
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"


def balance(questions, rng):
    mc = [q for q in questions if q.get("type") == "mc" and isinstance(q.get("answer"), int)]
    if not mc:
        return 0

    # Posições-alvo em proporções iguais, embaralhadas para não ficar um padrão visível.
    targets = [i % 4 for i in range(len(mc))]
    rng.shuffle(targets)

    moved = 0
    for q, target in zip(mc, targets):
        opts = q["options"]
        current = q["answer"]
        if current == target:
            continue
        rest = [o for i, o in enumerate(opts) if i != current]
        rng.shuffle(rest)
        new = rest[:target] + [opts[current]] + rest[target:]
        q["options"] = new
        q["answer"] = target
        moved += 1
    return moved


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    check_only = "--check" in sys.argv
    index = json.loads((DATA / "index.json").read_text(encoding="utf-8"))
    rng = random.Random(20261203)

    for topic in index.get("topics", []):
        if args and topic["id"] not in args:
            continue
        path = DATA / topic["file"]
        if not path.exists():
            continue
        pack = json.loads(path.read_text(encoding="utf-8"))
        questions = pack.get("questions", [])
        before = Counter(q.get("answer") for q in questions if q.get("type") == "mc")

        if check_only:
            print(f"{topic['id']:<14} {dict(sorted(before.items()))}")
            continue

        moved = balance(questions, rng)
        after = Counter(q.get("answer") for q in questions if q.get("type") == "mc")
        if moved:
            path.write_text(json.dumps(pack, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"{topic['id']:<14} {dict(sorted(before.items()))} -> {dict(sorted(after.items()))}  ({moved} reordenadas)")


if __name__ == "__main__":
    main()
