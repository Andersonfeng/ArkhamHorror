const tiles = [
  ['Northside', 2, 0, 0, ['Arkham Advertiser', 'Train Station', 'Curiositie Shoppe']],
  ['Downtown', 2, 1, 0, ['Independence Square', 'La Bella Luna', 'Arkham Asylum']],
  ['Easttown', 1, 2, 0, ["Velma's Diner", "Hibb's Roadhouse", 'Police Station']],
  ['Merchant District', 2, 0.5, 1, ['Unvisited Isle', 'Tick-Tock Club', 'River Docks']],
  ['Rivertown', 1, 1.5, 1, ['Black Cave', 'Graveyard', 'General Store']],
] as const

const streets = [
  [0, 1, 0, 'Scenic'],
  [0, 3, 1, 'Scenic'],
  [1, 3, 2, 'Residential'],
  [1, 4, 1, 'Bridge'],
  [1, 2, 0, 'Residential'],
  [3, 4, 0, 'Residential'],
  [4, 2, 5, 'Bridge'],
] as const

const slotsByEdge = {
  1: [[1], [1, 2], [2], [2, 0], [0], [0, 1]],
  2: [[0, 1], [1], [1, 2], [2], [2, 0], [0]],
}
const slotAngles = { 1: [240, 0, 120], 2: [300, 60, 180] }
export const printedDoomSpaces = ['arkham-advertiser', 'independence-square', 'velmas-diner', 'unvisited-isle', 'black-cave']
const slug = (name: string) => name.toLowerCase().replaceAll("'", '').replaceAll(' ', '-')

export function azathothBoard() {
  const spaces: Record<string, {
    id: string
    name: string
    kind: { tag: string; contents?: string }
    neighborhood: string | null
    doom: number
    clues: number
    markers: { color: string; faceUp: boolean }[]
  }> = {}
  const neighborhoods: Record<string, {
    id: string; name: string; town: string; spaces: string[]
    clues: number; anomaly: boolean; terror: number; attachedTerror: []; markers: []
  }> = {}
  const borders: Record<string, Record<string, null>> = {}
  const anchors: { space: string; x: number; y: number }[] = []
  const tileStep = 1.3395
  const centres = tiles.map(([name, , col, row]) => ({
    neighborhood: slug(name), x: col * tileStep, y: row * tileStep * Math.sqrt(3) / 2,
  }))

  function connect(a: string, b: string) {
    const from = borders[a] ??= {}
    const to = borders[b] ??= {}
    from[b] = null
    to[a] = null
  }

  for (const [index, [name, variety, , , locations]] of tiles.entries()) {
    const { neighborhood, x, y } = centres[index]
    const ids = locations.map(slug)
    neighborhoods[neighborhood] = {
      id: neighborhood, name, town: 'Arkham', spaces: ids, clues: 0, anomaly: false,
      terror: 0, attachedTerror: [], markers: [],
    }
    for (const [slot, location] of locations.entries()) {
      const id = ids[slot]
      spaces[id] = {
        id, name: location, kind: { tag: 'LocationSpace' }, neighborhood,
        doom: 0, clues: 0, markers: [],
      }
      const radians = slotAngles[variety][slot] * Math.PI / 180
      anchors.push({ space: id, x: x + 0.3 * Math.cos(radians), y: y + 0.3 * Math.sin(radians) })
      for (const adjacent of ids.slice(slot + 1)) connect(id, adjacent)
    }
  }

  const streetPlacements = streets.map(([from, to, edge, kind]) => {
    const a = centres[from]
    const b = centres[to]
    const id = a.neighborhood + '--' + b.neighborhood
    spaces[id] = {
      id, name: tiles[from][0] + ' – ' + tiles[to][0] + ' street',
      kind: { tag: 'StreetSpace', contents: kind }, neighborhood: null, doom: 0, clues: 0, markers: [],
    }
    for (const slot of slotsByEdge[tiles[from][1]][edge]) connect(id, slug(tiles[from][4][slot]))
    for (const slot of slotsByEdge[tiles[to][1]][(edge + 3) % 6]) connect(id, slug(tiles[to][4][slot]))
    return {
      space: id, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
      angle: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI,
    }
  })
  return { spaces, neighborhoods, borders, layout: { tiles: centres, streets: streetPlacements, anchors } }
}
