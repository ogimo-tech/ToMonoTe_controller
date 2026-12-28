// 文字から声を作る Worker。tools/get_speech_parts.mjs が speech-1/ に写し、画面 (index.html) は、そちらを動かす。
//   受ける: { load: true }、{ id, text, voice, pitch } (pitch は半音)
//   返す: { part } (取れた割合 0〜1。データを取りに行ったときだけ)、{ alive: true } (ほかの部品が、少し届いた)、
//         { ready: true }、{ id, audio, rate }、{ id, error }、{ fatal } (準備できない)
const base = new URL('models', import.meta.url).href;
let speaker, pitch = 0;

// データを置けないスマホ (いっぱい・使わせない) では、部品は、取ったデータを捨てて失敗する。置けなくても、取ったもので進める。
// 次に開いたときは、もう一度取りに行く
const real = globalThis.caches;
if (real) Object.defineProperty(globalThis, 'caches', { configurable: true, value: { async open(name) {
  const store = await real.open(name).catch(() => null), quiet = (what) => async (...a) => store?.[what](...a).catch(() => undefined);
  return { match: quiet('match'), put: quiet('put'), delete: quiet('delete') };
} } });

// 部品は、サーバーが長さを言ったときしか、進みを教えない。縮めて送られたときは、長さも合わない。
// 届いた分を、ここで数えて知らせる。画面は、30 秒何も届かなければ、あきらめる
// sizes: データの宛先と、その大きさ、got: そのうち、手元にある分
const sizes = new Map(), got = new Map(), ask = globalThis.fetch;
function tell(url) {
  if (!sizes.has(url)) return postMessage({ alive: true });
  let all = 0, here = 0;
  for (const [at, size] of sizes) {
    all += size;
    here += Math.min(size, got.get(at) ?? 0);
  }
  postMessage({ part: here / all });
}
globalThis.fetch = async (...a) => {
  const answer = await ask(...a), url = String(a[0]);
  if (!answer.ok || !answer.body) return answer;
  const reader = answer.body.getReader(), chunks = [];
  let size = 0, at = 0;
  got.set(url, 0);
  tell(url);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    got.set(url, size);
    tell(url);
  }
  const bytes = new Uint8Array(size);
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return new Response(bytes, answer);
};

async function prepare() {
  // 初めに import と書くと、途中で切れたときに、理由が画面に届かない
  const [{ load }, yomi, { fetchModel, resolve, urlOf }] = await Promise.all([import('./js/tts.mjs'), import('./js/yomi.mjs'), import('./js/fetch.mjs')]);
  // 割合が 1 つになるように、データを全部先に取って、中身で渡す。取ったものは、部品が Cache Storage に置く
  const names = ['chibi-tts', 'chibi-yomi', 'chibi-yomi:words'];
  for (const name of names) sizes.set(urlOf(name, { base }), resolve(name).file.size);
  const [tts, reading, words] = await Promise.all(names.map(async (name) => {
    const bytes = await fetchModel(name, { base });
    got.set(urlOf(name, { base }), bytes.length);
    return bytes;
  }));
  speaker = await load(tts, { reader: yomi.load(reading, { words: new TextDecoder().decode(words) }) });
  // 声の高さは、部品の中にはあるが、speak() からは渡せない。単位は周波数の比の自然対数
  const inner = speaker.synthesizer;
  speaker.synthesizer = { synthesize: (ids, stress, voice, speed, _, ...rest) => inner.synthesize(ids, stress, voice, speed, pitch, ...rest) };
}

onmessage = async ({ data }) => {
  const why = (e) => String(e?.message ?? e);
  if (data.load) return prepare().then(() => postMessage({ ready: true }), (e) => postMessage({ fatal: why(e) }));
  try {
    pitch = data.pitch * Math.LN2 / 12;
    const { audio, sampleRate } = speaker.speak(data.text, { voice: data.voice });
    postMessage({ id: data.id, audio, rate: sampleRate }, [audio.buffer]);
  } catch (e) {
    postMessage({ id: data.id, error: why(e) });
  }
};
