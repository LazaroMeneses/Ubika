import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
  length: number;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export interface UseVoiceDictationOptions {
  onFinalTranscript: (text: string) => void;
  lang?: string;
  autoRestart?: boolean;
}

export function useVoiceDictation({
  onFinalTranscript,
  lang = 'es-CO',
  autoRestart = false,
}: UseVoiceDictationOptions) {
  const [isSupported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const manualStopRef = useRef(false);
  const fatalErrorRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);
  const autoRestartRef = useRef(autoRestart);
  autoRestartRef.current = autoRestart;
  const callbackRef = useRef(onFinalTranscript);
  callbackRef.current = onFinalTranscript;

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    manualStopRef.current = true;
    clearRestartTimer();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore already stopped state
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    setInterimText('');
  }, [clearRestartTimer]);

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError('Tu navegador actual no soporta dictado por voz nativo (prueba Chrome o Edge).');
      return;
    }

    clearRestartTimer();
    manualStopRef.current = false;
    fatalErrorRef.current = false;
    setVoiceError(null);

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }

    try {
      const instance = new Ctor();
      instance.lang = lang;
      instance.continuous = true;
      instance.interimResults = true;

      instance.onresult = (event) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const transcript = result?.[0]?.transcript ?? '';
          if (result?.isFinal) {
            finalChunk += `${transcript} `;
          } else {
            interimChunk += transcript;
          }
        }
        setInterimText(interimChunk.trim());
        if (finalChunk.trim()) {
          callbackRef.current(finalChunk.trim());
        }
      };

      instance.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          fatalErrorRef.current = true;
          setVoiceError('Permiso de micrófono denegado para transcripción. Actívalo en el navegador.');
        } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
          setVoiceError('No se pudo capturar el audio para transcripción. Verifica tu micrófono.');
        }
        setIsListening(false);
        setInterimText('');
      };

      instance.onend = () => {
        recognitionRef.current = null;
        setIsListening(false);
        setInterimText('');

        if (autoRestartRef.current && !manualStopRef.current && !fatalErrorRef.current) {
          restartTimerRef.current = window.setTimeout(() => {
            if (autoRestartRef.current && !manualStopRef.current && !fatalErrorRef.current) {
              startListening();
            }
          }, 350);
        }
      };

      recognitionRef.current = instance;
      instance.start();
      setIsListening(true);
    } catch {
      setVoiceError('No fue posible iniciar el micrófono en este entorno.');
      setIsListening(false);
    }
  }, [clearRestartTimer, lang]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  useEffect(() => {
    return () => {
      manualStopRef.current = true;
      clearRestartTimer();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, [clearRestartTimer]);

  return {
    isSupported,
    isListening,
    interimText,
    voiceError,
    startListening,
    toggleListening,
    stopListening,
  };
}
