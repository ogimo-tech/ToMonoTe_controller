import { load } from './js/tts.mjs';
import { relaxed } from './js/load.mjs';
let speaker, pitch = 0;
onmessage = async ({ data }) => {
  const start = performance.now();
  try {
    if (data.load) {
      speaker = await load('chibi-tts');
      // 声の高さは、部品の中にはあるが、speak() からは渡せない。単位は周波数の比の自然対数
      const inner = speaker.synthesizer;
      speaker.synthesizer = { synthesize: (ids, stress, voice, speed, _, ...rest) => inner.synthesize(ids, stress, voice, speed, pitch, ...rest) };
      postMessage({ ready: true, ms: performance.now() - start, relaxed });
    } else {
      pitch = data.pitch * Math.LN2 / 12;
      const { audio, sampleRate } = speaker.speak(data.text, { voice: data.voice });
      postMessage({ audio, sampleRate, ms: performance.now() - start }, [audio.buffer]);
    }
  } catch (e) {
    postMessage({ error: String(e?.message ?? e) });
  }
};
