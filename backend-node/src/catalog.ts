import { investigatorDefs } from './investigators.ts'
import { azathothCardArt, azathothCode, azathothPreview } from './azathoth.ts'

const scenarios = [
  ['approach-of-azathoth', 'Approach of Azathoth', 'CoreSet', 'Temporal Fissure'],
  ['feast-of-umordhoth', 'Feast of Umôrdhoth', 'CoreSet', null],
  ['veil-of-twilight', 'Veil of Twilight', 'CoreSet', 'Fractured Reality'],
  ['echoes-of-the-deep', 'Echoes of the Deep', 'CoreSet', 'Nightmare Breach'],
  ['shots-in-the-dark', 'Shots in the Dark', 'DeadOfNight', null],
  ['silence-of-tsathoggua', 'Silence of Tsathoggua', 'DeadOfNight', 'Yuggoth Emergent'],
  ['the-pale-lantern', 'The Pale Lantern', 'UnderDarkWaves', 'Visions of the Moon'],
  ['dreams-of-rlyeh', "Dreams of R'lyeh", 'UnderDarkWaves', null],
  ['ithaquas-children', "Ithaqua's Children", 'UnderDarkWaves', null],
  ['tyrants-of-ruin', 'Tyrants of Ruin', 'UnderDarkWaves', null],
  ['the-dead-cry-out', 'The Dead Cry Out', 'SecretsOfTheOrder', null],
  ['bound-to-serve', 'Bound to Serve', 'SecretsOfTheOrder', 'Lost Souls'],
  ['the-key-and-the-gate', 'The Key and the Gate', 'SecretsOfTheOrder', 'Fractured Reality'],
] as const

export const catalog = {
  scenarios: scenarios.map(([code, name, expansion, anomalySet]) => ({
    code, name, expansion, playable: code === azathothCode, anomalySet,
    ...(code === azathothCode && { preview: azathothPreview }),
  })),
  expansions: ['CoreSet', 'DeadOfNight', 'UnderDarkWaves', 'SecretsOfTheOrder', 'RecursiveEchoes'],
  contentExpansions: [],
  investigatorNames: Object.fromEntries(Object.values(investigatorDefs).map(({ id, name }) => [id, name])),
  investigatorDefs,
  cardArt: azathothCardArt,
}
