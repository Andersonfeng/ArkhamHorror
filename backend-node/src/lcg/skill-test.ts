import { drawInt } from '../game-random.ts'
import type { ChaosToken } from './night-of-the-zealot.ts'

export interface SkillTest {
  skill: number
  difficulty: number
  available: ChaosToken[]
  revealed: ChaosToken[]
  modifier: number
  automaticFailure: boolean
}

export function beginSkillTest(skill: number, difficulty: number, bag: readonly ChaosToken[]): SkillTest {
  return { skill, difficulty, available: [...bag], revealed: [], modifier: 0, automaticFailure: false }
}

export function revealToken(test: SkillTest, seed: string) {
  if (test.available.length === 0) throw new Error('No chaos token available to reveal')
  const draw = drawInt(seed, 0, test.available.length - 1)
  const [token] = test.available.splice(draw.value, 1)
  test.revealed.push(token)
  return { token, seed: draw.seed }
}

export function skillTestResult(test: SkillTest) {
  const value = test.automaticFailure ? 0 : Math.max(0, test.skill + test.modifier)
  const success = !test.automaticFailure && value >= test.difficulty
  return { success, value, margin: Math.abs(value - test.difficulty), tokens: [...test.revealed] }
}
