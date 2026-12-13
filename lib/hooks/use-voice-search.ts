"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
};

type SpeechRecognitionEventLike = {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
};

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export type VoiceSearchState = {
  listening: boolean;
  interim: string;
  error: string | null;
  start: () => boolean;
  stop: () => void;
  cancel: () => void;
};

/**
 * Browser Web Speech API voice search (Chrome / Edge best; Safari limited).
 * Requires localhost or HTTPS for microphone access.
 */
export function useVoiceSearch(options: {
  lang?: string;
  onFinal: (transcript: string) => void;
}): VoiceSearchState {
  const { lang = "en-IN", onFinal } = options;
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;

  const abort = useCallback(() => {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    try {
      recognition?.abort();
    } catch {
      // The browser can end a recognition session before abort runs.
    }
  }, []);

  useEffect(() => abort, [abort]);

  const cancel = useCallback(() => {
    abort();
    setListening(false);
    setInterim("");
    setError(null);
  }, [abort]);

  const stop = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setListening(false);
  }, []);

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError("Voice search is unavailable in this browser. You can use your keyboard’s microphone to dictate a search.");
      return false;
    }

    if (!window.isSecureContext) {
      setError("Open the secure site to use voice search.");
      return false;
    }

    abort();
    setError(null);
    setInterim("");
    setListening(false);

    try {
      const recognition = new Ctor();
      recognition.lang = lang;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        if (recognitionRef.current !== recognition) return;
        let interimText = "";
        let finalText = "";
        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript?.trim() ?? "";
          if (!text) continue;
          if (result.isFinal) finalText = text;
          else interimText = text;
        }
        setInterim(finalText ? "" : interimText);
        if (finalText) onFinalRef.current(finalText);
      };

      recognition.onerror = ({ error: code }) => {
        if (recognitionRef.current !== recognition) return;
        if (code === "aborted" || code === "no-speech") {
          setError(null);
        } else if (code === "not-allowed" || code === "service-not-allowed") {
          setError("Allow microphone access in your browser’s site settings, then try again.");
        } else if (code === "audio-capture") {
          setError("No microphone found. Connect a mic and try again.");
        } else {
          setError("Could not start voice search. Try again or use keyboard dictation.");
        }
        setListening(false);
      };

      recognition.onend = () => {
        if (recognitionRef.current !== recognition) return;
        recognitionRef.current = null;
        setListening(false);
      };

      // Start directly from the tap so the browser can request microphone permission.
      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
      return true;
    } catch {
      recognitionRef.current = null;
      setError("Could not start voice search. Try again.");
      return false;
    }
  }, [abort, lang]);

  return { listening, interim, error, start, stop, cancel };
}
