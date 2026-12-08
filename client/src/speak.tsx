import { useEffect, useState, type ReactNode } from "react";

function hasSpeechSynthesis() {
  if (typeof window === "undefined") {
    return false;
  }
  return "speechSynthesis" in window;
}

function getSpeechSynthesis(): SpeechSynthesis | null {
  if (typeof window === "undefined") {
    return null;
  }
  const synth: SpeechSynthesis | null | undefined = window.speechSynthesis;
  if (synth === undefined || synth === null) {
    return null;
  }
  return synth;
}

function voiceLang(courseCode?: string) {
  if (courseCode === "pl") {
    return "pl-PL";
  }
  return "en-GB";
}

function pickVoice(lang: string) {
  const synth = getSpeechSynthesis();
  if (synth === null) {
    return null;
  }
  const prefix = lang.slice(0, 2).toLowerCase();
  const voices = synth.getVoices();
  const exact = voices.find((voice) => voice.lang === lang);
  if (exact !== undefined) {
    return exact;
  }
  const partial = voices.find((voice) => voice.lang.toLowerCase().startsWith(prefix));
  if (partial !== undefined) {
    return partial;
  }
  return null;
}

export function speak(text: string, courseCode?: string, rate = 0.92) {
  const value = text.trim();
  const synth = getSpeechSynthesis();
  if (value === "" || synth === null) {
    return Promise.resolve();
  }
  synth.cancel();
  try {
    synth.resume();
  } catch {}
  const utterance = new SpeechSynthesisUtterance(value);
  utterance.lang = voiceLang(courseCode);
  utterance.rate = rate;
  const voice = pickVoice(utterance.lang);
  if (voice !== null) {
    utterance.voice = voice;
  }
  return new Promise<void>((resolve) => {
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    synth.speak(utterance);
    if (synth.paused === true) {
      try {
        synth.resume();
      } catch {
        resolve();
      }
    }
  });
}

export function SpeakButton({
  text,
  courseCode,
  label = "Listen",
}: {
  text: string;
  courseCode?: string;
  label?: string;
}) {
  const [ready, setReady] = useState(hasSpeechSynthesis);

  useEffect(() => {
    const synth = getSpeechSynthesis();
    if (synth === null) {
      setReady(false);
      return;
    }
    const refresh = () => setReady(true);
    refresh();
    synth.addEventListener("voiceschanged", refresh);
    return () => synth.removeEventListener("voiceschanged", refresh);
  }, []);

  if (ready === false || text.trim() === "") {
    return null;
  }

  return (
    <button
      type="button"
      className="speak-btn"
      title={label}
      aria-label={`${label}: ${text}`}
      onClick={() => speak(text, courseCode)}
    >
      🔊
    </button>
  );
}

export function Pronounce({
  word,
  ipa,
  courseCode,
  large = false,
}: {
  word: string;
  ipa?: string;
  courseCode?: string;
  large?: boolean;
}) {
  let className = "pronounce";
  if (large === true) {
    className = "pronounce pronounce-lg";
  }

  let ipaNode: ReactNode = null;
  if (ipa !== undefined && ipa !== "") {
    ipaNode = <span className="ipa">{ipa}</span>;
  }

  return (
    <span className={className}>
      <SpeakButton text={word} courseCode={courseCode} />
      {ipaNode}
    </span>
  );
}
