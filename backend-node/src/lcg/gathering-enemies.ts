const enemies = {
  '01116': { fight: 4, evade: 4, health: 5, damage: 2, horror: 2, ghoul: true, hunter: true, retaliate: true, victory: 2 },
  '01118': { fight: 4, evade: 1, health: 4, damage: 1, horror: 2, ghoul: true, spawn: '01113', victory: 1 },
  '01119': { fight: 3, evade: 4, health: 4, damage: 2, horror: 1, ghoul: true, spawn: '01114', victory: 1 },
  '01159': { fight: 1, evade: 3, health: 1, damage: 1, horror: 0, hunter: true },
  '01160': { fight: 2, evade: 2, health: 2, damage: 1, horror: 1, ghoul: true },
  '01161': { fight: 3, evade: 3, health: 3, damage: 1, horror: 1, ghoul: true },
} satisfies Record<string, EnemyRules>

interface EnemyRules {
  fight: number
  evade: number
  health: number
  damage: number
  horror: number
  ghoul?: boolean
  hunter?: boolean
  retaliate?: boolean
  spawn?: string
  victory?: number
}

export function gatheringEnemy(code: string): EnemyRules | undefined {
  return (enemies as Partial<Record<string, EnemyRules>>)[code]
}
