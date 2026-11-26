export const azathothMonsters = {
  'abyssal-servant': { name: 'Abyssal Servant', copies: 1, health: 4 },
  'eyeless-watcher': { name: 'Eyeless Watcher', copies: 1, health: 3 },
  'high-priest': { name: 'High Priest', copies: 1, health: 2 },
  'hooded-stalker': { name: 'Hooded Stalker', copies: 2, health: 1 },
  'occult-ritualist': { name: 'Occult Ritualist', copies: 2, health: 1 },
  'robed-figure': { name: 'Robed Figure', copies: 3, health: 1 },
  'swift-byakhee': { name: 'Swift Byakhee', copies: 1, health: 3 },
} as const

// The scenario also lists four Secrets of the Order Hounds. The Haskell
// setup filters them out when the Core Set is the only selected expansion.
export type AzathothMonsterCode = keyof typeof azathothMonsters
