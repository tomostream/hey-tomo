import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition'
import { useCallback, useRef, useState } from 'react'

export type SttState = 'idle' | 'listening' | 'error'

/** Recognizer events are global; only the screen that started listening handles them. */
let owner = 0
let nextId = 1

/** Push to talk with the phone's speech recognizer. Partial results stream in while the user speaks. */
export function useStt(onFinal: (text: string) => void) {
  const [state, setState] = useState<SttState>('idle')
  const [partial, setPartial] = useState('')
  const [error, setError] = useState<string | null>(null)
  const finalRef = useRef('')
  const id = useRef(nextId++).current
  const mine = () => owner === id

  useSpeechRecognitionEvent('start', () => {
    if (!mine()) return
    finalRef.current = ''
    setPartial('')
    setError(null)
    setState('listening')
  })
  useSpeechRecognitionEvent('result', (e) => {
    if (!mine()) return
    const t = e.results[0]?.transcript ?? ''
    setPartial(t)
    if (e.isFinal) finalRef.current = t
  })
  useSpeechRecognitionEvent('end', () => {
    if (!mine()) return
    setState((s) => (s === 'error' ? s : 'idle'))
    const t = finalRef.current.trim()
    if (t) onFinal(t)
  })
  useSpeechRecognitionEvent('error', (e) => {
    if (!mine()) return
    setError(e.error === 'no-speech' || e.error === 'speech-timeout' ? "I didn't hear anything." : e.error === 'not-allowed' ? 'Microphone permission is off.' : 'Speech recognition is not available on this phone. Type instead.')
    setState('error')
  })

  const start = useCallback(async () => {
    owner = id
    const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync()
    if (!perm.granted) {
      setError('Microphone permission is off.')
      setState('error')
      return
    }
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
      setError('Speech recognition is not available on this phone. Type instead.')
      setState('error')
      return
    }
    ExpoSpeechRecognitionModule.start({
      lang: 'en-US',
      interimResults: true,
      continuous: false,
      contextualStrings: ['Tomo', 'BONK', 'WIF', 'JUP', 'SKR', 'Seeker', 'Tesla', 'xStock', 'Solana', 'Jupiter', 'Pyth'],
      androidIntentOptions: { EXTRA_LANGUAGE_MODEL: 'web_search' },
    })
  }, [id])

  const stop = useCallback(() => ExpoSpeechRecognitionModule.stop(), [])
  return { state, partial, error, start, stop, clearError: () => setError(null) }
}
