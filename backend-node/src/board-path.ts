type Borders = Record<string, Record<string, unknown>>

function distances(borders: Borders, origin: string) {
  const distance = new Map([[origin, 0]])
  const queue = [origin]
  for (const space of queue) {
    for (const neighbor of Object.keys(borders[space] ?? {})) {
      if (distance.has(neighbor)) continue
      distance.set(neighbor, distance.get(space)! + 1)
      queue.push(neighbor)
    }
  }
  return distance
}

export function closestSpaces(borders: Borders, from: string, targets: string[]) {
  const distance = distances(borders, from)
  const nearest = Math.min(...targets.map(target => distance.get(target) ?? Infinity))
  return targets.filter(target => distance.get(target) === nearest)
}

export function shortestSteps(borders: Borders, from: string, target: string) {
  if (from === target) return []
  const distance = distances(borders, target)
  const start = distance.get(from)
  return start === undefined ? [] : Object.keys(borders[from] ?? {})
    .filter(neighbor => distance.get(neighbor) === start - 1)
    .sort()
}
