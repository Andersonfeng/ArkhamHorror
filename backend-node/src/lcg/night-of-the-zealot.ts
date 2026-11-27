export type LcgDifficulty = 'Easy' | 'Standard' | 'Hard' | 'Expert'
export type ScenarioSymbol = 'Skull' | 'Cultist' | 'Tablet'
export type ChaosToken = number | ScenarioSymbol | 'AutoFail' | 'ElderSign'

const numberedTokens: Record<LcgDifficulty, readonly number[]> = {
  Easy: [1, 1, 0, 0, 0, -1, -1, -1, -2, -2],
  Standard: [1, 0, 0, -1, -1, -1, -2, -2, -3, -4],
  Hard: [0, 0, 0, -1, -1, -2, -2, -3, -3, -4, -5],
  Expert: [0, -1, -1, -2, -2, -3, -3, -4, -4, -5, -6, -8],
}

export function nightOfTheZealotChaosBag(difficulty: LcgDifficulty): ChaosToken[] {
  return [...numberedTokens[difficulty], 'Skull', 'Skull', 'Cultist', 'Tablet', 'AutoFail', 'ElderSign']
}
