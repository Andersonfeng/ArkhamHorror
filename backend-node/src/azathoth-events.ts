// Printed neighborhoods and doom spaces from AH3e.Content.Core.ApproachOfAzathoth.
const entries = [
  ['aoa-event-01', 'easttown', 'hibbs-roadhouse'],
  ['aoa-event-02', 'rivertown', 'black-cave'],
  ['aoa-event-03', 'rivertown', 'graveyard'],
  ['aoa-event-04', 'easttown', 'velmas-diner'],
  ['aoa-event-05', 'downtown', 'independence-square'],
  ['aoa-event-06', 'northside', 'curiositie-shoppe'],
  ['aoa-event-07', 'easttown', 'velmas-diner'],
  ['aoa-event-08', 'merchant-district', 'unvisited-isle'],
  ['aoa-event-09', 'northside', 'arkham-advertiser'],
  ['aoa-event-10', 'merchant-district', 'unvisited-isle'],
  ['aoa-event-11', 'downtown', 'la-bella-luna'],
  ['aoa-event-12', 'merchant-district', 'tick-tock-club'],
  ['aoa-event-13', 'northside', 'curiositie-shoppe'],
  ['aoa-event-14', 'merchant-district', 'river-docks'],
  ['aoa-event-15', 'northside', 'train-station'],
  ['aoa-event-16', 'downtown', 'la-bella-luna'],
  ['aoa-event-17', 'northside', 'train-station'],
  ['aoa-event-18', 'rivertown', 'black-cave'],
  ['aoa-event-19', 'easttown', 'hibbs-roadhouse'],
  ['aoa-event-20', 'merchant-district', 'tick-tock-club'],
  ['aoa-event-21', 'rivertown', 'graveyard'],
  ['aoa-event-22', 'merchant-district', 'river-docks'],
  ['aoa-event-23', 'downtown', 'independence-square'],
  ['aoa-event-24', 'northside', 'arkham-advertiser'],
] as const

export type EventCode = typeof entries[number][0]

export const azathothEvents = Object.fromEntries(entries.map(([code, neighborhood, doomSpace]) =>
  [code, { neighborhood, doomSpace }],
)) as Record<EventCode, { neighborhood: string; doomSpace: string }>
