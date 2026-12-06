import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition'
import { useCallback, useRef, useState } from 'react'

export type SttState = 'idle' | 'listening' | 'error'

/** Push to talk with the phone's speech recognizer. Partial results stream in while the user speaks. */
export function useStt(onFinal: (text: string) => void) {
  const [state, setState] = useState<SttState>('idle')
  const [partial, setPartial] = useState('')
  const [error, setError] = useState<string | null>(null)
  const finalRef = useRef('')

  useSpeechRecognitionEvent('start', () => {
    finalRef.current = ''
    setPartial('')
    setError(null)
    setState('listening')
  })
  useSpeechRecognitionEvent('result', (e) => {
    const t = e.results[0]?.transcript ?? ''
    setPartial(t)
    if (e.isFinal) finalRef.current = t
  })
  useSpeechRecognitionEvent('end', () => {
    setState((s) => (s === 'error' ? s : 'idle'))
    const t = finalRef.current.trim()
    if (t) onFinal(t)
  })
  useSpeechRecognitionEvent('error', (e) => {
    setError(e.error === 'no-speech' || e.error === 'speech-timeout' ? "I didn't hear anything." : e.error === 'not-allowed' ? 'Microphone permission is off.' : 'Speech recognition is not available on this phone. Type instead.')
    setState('error')
  })

  const start = useCallback(async () => {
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
  }, [])

  const stop = useCallback(() => ExpoSpeechRecognitionModule.stop(), [])
  return { state, partial, error, start, stop, clearError: () => setError(null) }
}
