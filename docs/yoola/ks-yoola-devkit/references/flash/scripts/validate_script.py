#!/usr/bin/env python3
from __future__ import annotations

import argparse
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Set, Tuple


NODE_RE = re.compile(r"^##\s+节点[：:]\s*([a-z0-9][a-z0-9-]*)\s*$")
CHOICE_RE = re.compile(r"^###\s+选择[：:]\s*(.+?)\s*$")
FIELD_RE = re.compile(r"^(入口|类型|跳转|状态变化)[：:]\s*(.*?)\s*$")


@dataclass
class Choice:
    label: str
    target: str = ""
    state: str = ""


@dataclass
class Node:
    node_id: str
    kind: str = ""
    target: str = ""
    choices: List[Choice] = field(default_factory=list)


@dataclass
class ValidationReport:
    errors: List[str]
    node_count: int
    reachable_endings: Set[str]


def _parse(text: str) -> Tuple[str, Dict[str, Node], List[str]]:
    entry = ""
    nodes: Dict[str, Node] = {}
    errors: List[str] = []
    current_node: Node | None = None
    current_choice: Choice | None = None

    for line_number, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        if not line:
            continue
        node_match = NODE_RE.match(line)
        if node_match:
            node_id = node_match.group(1)
            if node_id in nodes:
                errors.append(f"第 {line_number} 行：节点 {node_id} 重复")
            current_node = Node(node_id)
            nodes[node_id] = current_node
            current_choice = None
            continue
        choice_match = CHOICE_RE.match(line)
        if choice_match:
            if current_node is None:
                errors.append(f"第 {line_number} 行：选择不属于任何节点")
                continue
            current_choice = Choice(choice_match.group(1))
            current_node.choices.append(current_choice)
            continue
        field_match = FIELD_RE.match(line)
        if not field_match:
            continue
        key, value = field_match.groups()
        if key == "入口" and current_node is None:
            entry = value
        elif current_node is None:
            errors.append(f"第 {line_number} 行：字段 {key} 不属于任何节点")
        elif key == "类型":
            current_node.kind = value
        elif key == "状态变化" and current_choice is not None:
            current_choice.state = value
        elif key == "跳转" and current_choice is not None:
            current_choice.target = value
        elif key == "跳转":
            current_node.target = value
    return entry, nodes, errors


def validate_text(text: str) -> ValidationReport:
    entry, nodes, errors = _parse(text)
    if not nodes:
        return ValidationReport(errors + ["未找到任何“## 节点：id”"], 0, set())
    if not entry:
        errors.append("缺少全局“入口：节点-id”")
    elif entry not in nodes:
        errors.append(f"入口节点 {entry} 不存在")

    adjacency: Dict[str, Set[str]] = {node_id: set() for node_id in nodes}
    endings: Set[str] = set()
    for node in nodes.values():
        if node.kind in {"结局", "ending", "结束"}:
            endings.add(node.node_id)
        if not node.kind:
            errors.append(f"节点 {node.node_id} 缺少类型")
        targets = [node.target] if node.target else []
        targets.extend(choice.target for choice in node.choices if choice.target)
        for target in targets:
            if target not in nodes:
                errors.append(f"节点 {node.node_id} 跳转目标 {target} 不存在")
            else:
                adjacency[node.node_id].add(target)
        if node.kind == "选择":
            if len(node.choices) < 2:
                errors.append(f"选择节点 {node.node_id} 至少需要两个选择")
            signatures: Set[Tuple[str, str]] = set()
            for choice in node.choices:
                if not choice.target:
                    errors.append(f"节点 {node.node_id} 的选择“{choice.label}”缺少跳转")
                signature = (choice.target, re.sub(r"\s+", "", choice.state))
                if choice.target and signature in signatures:
                    errors.append(f"节点 {node.node_id} 存在目标和状态完全相同的伪选择")
                signatures.add(signature)
        elif node.node_id not in endings and not node.target:
            errors.append(f"非结局节点 {node.node_id} 缺少跳转")

    reachable: Set[str] = set()
    pending = [entry] if entry in nodes else []
    while pending:
        node_id = pending.pop()
        if node_id in reachable:
            continue
        reachable.add(node_id)
        pending.extend(adjacency[node_id] - reachable)
    for node_id in sorted(set(nodes) - reachable):
        errors.append(f"节点 {node_id} 从入口不可达")

    reachable_endings = endings & reachable
    if not reachable_endings:
        errors.append("从入口无法到达任何结局")
    reverse: Dict[str, Set[str]] = {node_id: set() for node_id in nodes}
    for source, targets in adjacency.items():
        for target in targets:
            reverse[target].add(source)
    can_finish = set(endings)
    pending = list(endings)
    while pending:
        node_id = pending.pop()
        for source in reverse[node_id] - can_finish:
            can_finish.add(source)
            pending.append(source)
    for node_id in sorted(reachable - can_finish):
        errors.append(f"节点 {node_id} 进入后无法到达结局")
    return ValidationReport(errors, len(nodes), reachable_endings)


def main() -> int:
    parser = argparse.ArgumentParser(description="校验 Flash 剧游 SCRIPT.md 的节点、选择和可达性")
    parser.add_argument("script", type=Path)
    args = parser.parse_args()
    report = validate_text(args.script.read_text(encoding="utf-8"))
    if report.errors:
        for error in report.errors:
            print(f"错误：{error}")
        return 1
    endings = "、".join(sorted(report.reachable_endings))
    print(f"通过：{report.node_count} 个节点；可达结局：{endings}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
