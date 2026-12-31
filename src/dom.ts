export function setChildren(node: Element, children: Node[]): void {
  while (node.firstChild) node.removeChild(node.firstChild);
  for (let i = 0; i < children.length; i += 1) node.appendChild(children[i]);
}

export function recordFrom<K extends string, V>(keys: readonly K[], make: (key: K) => V): Record<K, V> {
  const out = {} as Record<K, V>;
  for (let i = 0; i < keys.length; i += 1) out[keys[i]] = make(keys[i]);
  return out;
}
