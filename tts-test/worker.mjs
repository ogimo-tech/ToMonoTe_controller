import { load } from './js/tts.mjs';
import { relaxed } from './js/load.mjs';
let speaker;
onmessage = async ({ data }) => {
  const start = performance.now();
  try {
    if (data.load) {
      speaker = await load('chibi-tts');
      postMessage({ ready: true, ms: performance.now() - start, relaxed });
    } else {
      const { audio, sampleRate } = speaker.speak(data.text, { voice: data.voice });
      postMessage({ audio, sampleRate, ms: performance.now() - start }, [audio.buffer]);
    }
  } catch (e) {
    postMessage({ error: String(e?.message ?? e) });
  }
};
