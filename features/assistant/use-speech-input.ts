'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/** The parts of the browser's SpeechRecognition used here. TypeScript does not ship its types. */
interface Recognition {
  lang: string
  interimResults: boolean
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  abort(): void
}

const ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow it in your browser settings.',
  'service-not-allowed': 'Microphone access is blocked. Allow it in your browser settings.',
  'audio-capture': 'No microphone was found.',
  'no-speech': "I didn't hear anything. Try again.",
}

function getRecognition(): (new () => Recognition) | undefined {
  if (typeof window === 'undefined') return undefined
  const browser = window as unknown as Record<string, (new () => Recognition) | undefined>
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition
}

/**
 * Speech to text through the browser. Listening ends by itself after a pause.
 *
 * @param onText - receives everything heard so far each time it changes
 */
export function useSpeechInput(onText: (text: string) => void) {
  const [isListening, setIsListening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const active = useRef<Recognition | null>(null)

  /** Stop and ignore anything still being recognized. */
  const stop = useCallback(() => {
    const recognition = active.current
    active.current = null
    setIsListening(false)
    recognition?.abort()
  }, [])

  useEffect(() => stop, [stop])

  const start = () => {
    const Recognizer = getRecognition()
    if (!Recognizer || active.current) return
    const recognition = new Recognizer()
    const isCurrent = () => active.current === recognition

    recognition.lang = navigator.language
    recognition.interimResults = true
    recognition.onresult = (event) => {
      if (isCurrent()) onText(Array.from(event.results, (result) => result[0].transcript).join(''))
    }
    recognition.onerror = (event) => {
      if (isCurrent()) setError(ERRORS[event.error] ?? 'Speech input is not available right now.')
    }
    recognition.onend = () => {
      if (!isCurrent()) return
      active.current = null
      setIsListening(false)
    }

    setError(null)
    active.current = recognition
    setIsListening(true)
    try {
      recognition.start()
    } catch {
      stop()
      setError('Speech input is not available right now.')
    }
  }

  return { isSupported: Boolean(getRecognition()), isListening, error, start, stop }
}
