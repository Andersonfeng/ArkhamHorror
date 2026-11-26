export const darkPacts = {
  'dark-pact-an-alliance-of-evil': 'An Alliance of Evil',
  'dark-pact-dark-destiny': 'Dark Destiny',
  'dark-pact-forbidden-knowledge': 'Forbidden Knowledge',
  'dark-pact-pact-of-sacrifice': 'Pact of Sacrifice',
  'dark-pact-the-ultimate-price': 'The Ultimate Price',
  'dark-pact-the-world-undone': 'The World Undone',
} as const

export type DarkPactCode = keyof typeof darkPacts

export function isDarkPact(code: string): code is DarkPactCode {
  return Object.hasOwn(darkPacts, code)
}
