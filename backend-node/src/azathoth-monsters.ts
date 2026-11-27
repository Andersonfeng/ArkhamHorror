interface MonsterDefinition {
  name: string
  copies: number
  health: number
  speed: number
  damage: number
  horror: number
  attackModifier: number
  evadeModifier: number
  remnant?: boolean
  spawn: 'unstable' | 'most-doom' | 'nearest-street'
  activation: 'hunter' | 'patrol' | 'doom-here' | 'doom-adjacent'
  cultist?: boolean
  watcher?: boolean
  elusive?: boolean
}

export const azathothMonsters = {
  'abyssal-servant': { name: 'Abyssal Servant', copies: 1, health: 4, speed: 2,
    attackModifier: -1, evadeModifier: -2, remnant: true, damage: 1, horror: 2, spawn: 'nearest-street', activation: 'hunter' },
  'eyeless-watcher': { name: 'Eyeless Watcher', copies: 1, health: 3, speed: 2,
    attackModifier: 0, evadeModifier: -2, remnant: true, damage: 0, horror: 1, spawn: 'unstable', activation: 'hunter', watcher: true },
  'high-priest': { name: 'High Priest', copies: 1, health: 2, speed: 0,
    attackModifier: -1, evadeModifier: -1, damage: 1, horror: 0, spawn: 'most-doom', activation: 'doom-here', cultist: true },
  'hooded-stalker': { name: 'Hooded Stalker', copies: 2, health: 1, speed: 2,
    attackModifier: 0, evadeModifier: -1, damage: 1, horror: 0, spawn: 'most-doom', activation: 'hunter', cultist: true },
  'occult-ritualist': { name: 'Occult Ritualist', copies: 2, health: 1, speed: 0,
    attackModifier: 0, evadeModifier: 1, damage: 0, horror: 1, spawn: 'nearest-street', activation: 'doom-adjacent', cultist: true, elusive: true },
  'robed-figure': { name: 'Robed Figure', copies: 3, health: 1, speed: 2,
    attackModifier: 0, evadeModifier: 0, damage: 1, horror: 0, spawn: 'unstable', activation: 'patrol', cultist: true },
  'swift-byakhee': { name: 'Swift Byakhee', copies: 1, health: 3, speed: 3,
    attackModifier: 0, evadeModifier: -1, remnant: true, damage: 1, horror: 1, spawn: 'most-doom', activation: 'hunter' },
} satisfies Record<string, MonsterDefinition>

// The scenario also lists four Secrets of the Order Hounds. The Haskell
// setup filters them out when the Core Set is the only selected expansion.
export type AzathothMonsterCode = keyof typeof azathothMonsters

export function monsterDefinition(code: string): MonsterDefinition {
  if (!Object.hasOwn(azathothMonsters, code)) throw new Error('Unknown monster: ' + code)
  return azathothMonsters[code as AzathothMonsterCode]
}
