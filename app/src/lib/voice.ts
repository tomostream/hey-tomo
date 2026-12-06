import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'
import * as Speech from 'expo-speech'

import { LINE_AUDIO, LINE_TEXT, isLineKey, type LineKey } from './lines'
import { prefs } from './store'

let player: AudioPlayer | null = null
let chain = 0
let speaking = false
const listeners = new Set<(s: boolean) => void>()
function setSpeaking(s: boolean) {
  speaking = s
  listeners.forEach((l) => l(s))
}
export function onSpeaking(l: (s: boolean) => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
export const isSpeaking = () => speaking

setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false }).catch(() => undefined)

export function stop() {
  chain++
  halt()
}

function halt() {
  Speech.stop()
  if (player) {
    player.pause()
    player.remove()
    player = null
  }
  setSpeaking(false)
}

function playSource(src: number | { uri: string }): Promise<void> {
  halt()
  return new Promise((resolve) => {
    const p = createAudioPlayer(src)
    player = p
    setSpeaking(true)
    let started = false
    const sub = p.addListener('playbackStatusUpdate', (s) => {
      if (s.playing) started = true
      if (s.didJustFinish || (started && !s.playing && s.currentTime >= (s.duration || 0) - 0.05)) {
        sub.remove()
        if (player === p) {
          p.remove()
          player = null
          setSpeaking(false)
        }
        resolve()
      }
    })
    p.play()
  })
}

function deviceSpeak(text: string): Promise<void> {
  halt()
  return new Promise((resolve) => {
    setSpeaking(true)
    const done = () => {
      setSpeaking(false)
      resolve()
    }
    Speech.speak(text, { language: 'en-US', rate: 1.0, pitch: 1.0, onDone: done, onStopped: done, onError: done })
  })
}

/** A bundled line in Tomo's voice. Falls back to the device voice if voice is off. */
export function playLine(key: LineKey): Promise<void> {
  if (!prefs.tomoVoice()) return deviceSpeak(LINE_TEXT[key])
  return playSource(LINE_AUDIO[key])
}

/** Speak text in the phone's voice. Used for live numbers and names after a Tomo line. */
export function speak(text: string): Promise<void> {
  return deviceSpeak(text)
}

/**
 * Speak an answer: Tomo's bundled lead line, then the live sentence in the phone's voice, then an optional
 * Tomo tail line. Each step waits for the previous one; stop() at any point ends the chain.
 */
export async function speakAnswer(a: { lead?: string | null; spoken?: string | null; tail?: string | null }): Promise<void> {
  const token = ++chain
  if (isLineKey(a.lead)) await playLine(a.lead)
  if (token !== chain) return
  if (a.spoken) await deviceSpeak(a.spoken)
  if (token !== chain) return
  if (isLineKey(a.tail)) await playLine(a.tail)
}
