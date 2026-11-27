let runtime;

function loadEngine() {
  runtime ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = './emulator/emulators.js';
    script.onload = () => {
      const engine = globalThis.emulators;
      if (!engine?.dosboxWorker) {
        reject(new Error('The DOSBox runtime could not start.'));
        return;
      }
      engine.pathPrefix = new URL('./emulator/', document.baseURI).href;
      resolve(engine);
    };
    script.onerror = () => reject(new Error('The DOSBox runtime could not load.'));
    document.head.append(script);
  }).catch(error => {
    runtime = null;
    throw error;
  });
  return runtime;
}

export async function launchDos(game, file, save) {
  const response = file ? null : await fetch(game.bundle, { signal: AbortSignal.timeout(45_000) });
  if (response && !response.ok) throw new Error(`The game bundle could not be downloaded (HTTP ${response.status}).`);
  const bytes = new Uint8Array(await (file ?? response).arrayBuffer());
  if (bytes.length < 4 || bytes[0] !== 80 || bytes[1] !== 75) throw new Error('Choose a configured .jsdos bundle.');
  if (bytes.length > 96 * 1024 * 1024) throw new Error('Choose a bundle smaller than 96 MiB.');
  const engine = await loadEngine();
  const config = await engine.bundleConfig(bytes);
  if (!config?.dosboxConf) throw new Error('This archive needs a .jsdos DOSBox configuration.');
  return engine.dosboxWorker([bytes, ...(save?.files ?? [])]);
}

export function connectVideo(ci, canvas) {
  const context = canvas.getContext('2d', { alpha: false });
  let frame;
  function resize(width, height) {
    if (!width || !height) return;
    canvas.width = width;
    canvas.height = height;
    frame = context.createImageData(width, height);
    for (let i = 3; i < frame.data.length; i += 4) frame.data[i] = 255;
  }
  resize(ci.width(), ci.height());
  ci.events().onFrameSize(resize);
  ci.events().onFrame((rgb, rgba) => {
    if (!frame) return;
    if (rgba?.length === frame.data.length) frame.data.set(rgba);
    else if (rgb?.length === frame.width * frame.height * 3) {
      for (let src = 0, dest = 0; src < rgb.length; src += 3, dest += 4) {
        frame.data[dest] = rgb[src];
        frame.data[dest + 1] = rgb[src + 1];
        frame.data[dest + 2] = rgb[src + 2];
      }
    } else return;
    context.putImageData(frame, 0, 0);
  });
  ci.screenshot().then(image => {
    if (image.width === canvas.width && image.height === canvas.height) context.putImageData(image, 0, 0);
  }).catch(() => {});
}

export function openAudio() {
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Context) return null;
  const context = new Context({ latencyHint: 'interactive' });
  const gain = context.createGain();
  gain.connect(context.destination);
  context.resume().catch(() => {});
  let nextTime = 0;
  let muted = false;

  return {
    connect(ci) {
      ci.events().onSoundPush(samples => {
        if (context.state !== 'running' || muted || !samples.length) return;
        const rate = ci.soundFrequency();
        if (!rate || nextTime > context.currentTime + .25) return;
        const buffer = context.createBuffer(1, samples.length, rate);
        buffer.copyToChannel(samples, 0);
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(gain);
        nextTime = Math.max(nextTime, context.currentTime + .035);
        source.start(nextTime);
        nextTime += buffer.duration;
      });
    },
    toggle() {
      muted = !muted;
      gain.gain.value = muted ? 0 : 1;
      if (!muted) context.resume().catch(() => {});
      return muted;
    },
    close: () => context.close().catch(() => {}),
  };
}
