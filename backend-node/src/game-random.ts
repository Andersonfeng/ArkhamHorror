// AH3e uses a 64-bit StdGen, reinitialized from the saved Int before each draw.
// Keep the signed seed as decimal text so JSON never rounds its low bits.
const word = (value: bigint) => BigInt.asUintN(64, value)
const xorShift = (value: bigint, shift: bigint) => value ^ (value >> shift)
const goldenGamma = 0x9e3779b97f4a7c15n

function mixWord(value: bigint) {
  const first = word(xorShift(value, 33n) * 0xff51afd7ed558ccdn)
  const second = word(xorShift(first, 33n) * 0xc4ceb9fe1a85ec53n)
  return xorShift(second, 33n)
}

function mixGamma(value: bigint) {
  const first = word(xorShift(value, 30n) * 0xbf58476d1ce4e5b9n)
  const second = word(xorShift(first, 27n) * 0x94d049bb133111ebn)
  const odd = xorShift(second, 31n) | 1n
  let transitions = 0
  for (let bits = xorShift(odd, 1n); bits; bits &= bits - 1n) transitions++
  return transitions < 24 ? odd ^ 0xaaaaaaaaaaaaaaaan : odd
}

export function drawInt(seed: string, first: number, second: number) {
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(second)) throw new RangeError('Expected safe integer bounds')
  const input = word(BigInt(seed))
  let state = mixWord(input)
  const gamma = mixGamma(word(input + goldenGamma))
  const nextWord = () => {
    state = word(state + gamma)
    return mixWord(state)
  }
  const lower = BigInt(Math.min(first, second))
  const range = BigInt(Math.max(first, second)) - lower
  let offset = 0n
  if (range !== 0n) {
    let mask = 1n
    while (mask < range) mask = (mask << 1n) | 1n
    do {
      offset = nextWord() & mask
    } while (offset > range)
  }
  return { value: Number(lower + offset), seed: BigInt.asIntN(64, nextWord()).toString() }
}

export function shuffleCards<T>(seed: string, cards: readonly T[]) {
  const remaining = [...cards]
  const shuffled: T[] = []
  while (remaining.length) {
    const draw = drawInt(seed, 0, remaining.length - 1)
    shuffled.push(remaining.splice(draw.value, 1)[0])
    seed = draw.seed
  }
  return { cards: shuffled, seed }
}
