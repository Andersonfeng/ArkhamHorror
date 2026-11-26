export function shortestSteps(
  borders: Record<string, Record<string, unknown>>, from: string, target: string,
) {
  if (from === target) return []
  const distance = new Map([[target, 0]])
  const queue = [target]
  for (const space of queue) {
    for (const neighbor of Object.keys(borders[space] ?? {})) {
      if (distance.has(neighbor)) continue
      distance.set(neighbor, distance.get(space)! + 1)
      queue.push(neighbor)
    }
  }
  const start = distance.get(from)
  return start === undefined ? [] : Object.keys(borders[from] ?? {})
    .filter(neighbor => distance.get(neighbor) === start - 1)
    .sort()
}
