import { shuffleCards } from './game-random.ts'

export function drawTop<T>(cards: readonly T[]) {
  return cards.length ? { card: cards[0], rest: cards.slice(1) } : null
}

export function drawBottom<T>(cards: readonly T[]) {
  return cards.length ? { card: cards[cards.length - 1], rest: cards.slice(0, -1) } : null
}

export function shuffleIntoTopTwo<T>(seed: string, card: T, deck: readonly T[]) {
  const shuffled = shuffleCards(seed, [card, ...deck.slice(0, 2)])
  return { cards: [...shuffled.cards, ...deck.slice(2)], seed: shuffled.seed }
}
