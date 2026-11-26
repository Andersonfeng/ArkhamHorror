export interface EngineState<Message> {
  status: string
  phasesEntered: string[]
  questions: Record<string, { choices: readonly { messages: readonly Message[] }[] }>
  queue?: Message[]
}

export function runQueue<Message, State extends EngineState<Message>>(
  state: State, dispatch: (state: State, message: Message) => void,
) {
  for (let fuel = 100_000; fuel > 0; fuel--) {
    if (state.status !== 'InProgress' || Object.keys(state.questions).length > 0) return
    if (!state.queue?.length) return
    const message = state.queue.shift()!
    dispatch(state, message)
  }
  throw new Error('EngineStuck')
}

export function submitChoice<Message, State extends EngineState<Message>>(
  state: State, player: number, index: number, dispatch: (state: State, message: Message) => void,
) {
  if (!Number.isSafeInteger(index) || index < 0) return false
  const choice = state.questions[player]?.choices[index]
  if (!choice) return false
  state.questions = {}
  state.phasesEntered = []
  state.queue = [...choice.messages, ...state.queue ?? []]
  runQueue(state, dispatch)
  return true
}
