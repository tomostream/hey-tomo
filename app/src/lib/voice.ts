import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'
import * as Speech from 'expo-speech'

import { api } from './api'
import { LINE_AUDIO, LINE_TEXT, type LineKey } from './lines'
import { prefs } from './store'

let player: AudioPlayer | null = null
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
  Speech.stop()
  if (player) {
    player.pause()
    player.remove()
    player = null
  }
  setSpeaking(false)
}

function playSource(src: number | { uri: string }): Promise<void> {
  stop()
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
  stop()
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

/**
 * Speak a live answer. Tries Tomo's voice from the voice server first (cached per sentence), and uses the
 * phone's own text to speech when the server is cold or unavailable, so the answer is never held up.
 */
export async function speak(text: string, waitMs = 3500): Promise<'tomo' | 'device'> {
  if (prefs.tomoVoice()) {
    const url = api.voiceUrl(text)
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), waitMs)
    try {
      const r = await fetch(url, { method: 'GET', signal: ctl.signal })
      clearTimeout(t)
      if (r.ok) {
        await playSource({ uri: url })
        return 'tomo'
      }
    } catch {
      clearTimeout(t)
    }
  }
  await deviceSpeak(text)
  return 'device'
}
