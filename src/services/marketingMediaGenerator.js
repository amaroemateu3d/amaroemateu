// ============================================================================
// MOTOR CRIATIVO FULL-BLEED EDITORIAL (CANVAS + MEDIARECORDER) — A&M 3D
// - ZERO quadradinho / moldura artificial
// - ZERO corte no produto (mostra a peça inteira respeitando a proporção real)
// - Feed & Carrossel em 1080x1350 (4:5 padrão oficial do Instagram)
// - Story em 1080x1920 (9:16) e Vídeo Reels Animado em 720x1280 (9:16 • 12s)
// ============================================================================

const fmtBRL = (v) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const CREATIVE_THEMES = {
  dark_premium: {
    label: 'Editorial Noite (Roxo & Escuro)',
    bg1: '#0f172a',
    bg2: '#1e1b4b',
    bg3: '#3b0764',
    gradBottom: 'rgba(15, 23, 42, 0.96)',
    gradMid: 'rgba(30, 27, 75, 0.72)',
    accent: '#a855f7',
    accent2: '#ec4899',
    textMain: '#ffffff',
    textSub: '#e2e8f0',
    pixBg: '#10b981',
  },
  clean_light: {
    label: 'Editorial Claro (Sofisticado)',
    bg1: '#faf8ff',
    bg2: '#f1f5f9',
    bg3: '#ede9fe',
    gradBottom: 'rgba(15, 23, 42, 0.92)',
    gradMid: 'rgba(30, 41, 59, 0.58)',
    accent: '#7c3aed',
    accent2: '#db2777',
    textMain: '#ffffff',
    textSub: '#e2e8f0',
    pixBg: '#059669',
  },
  warm_promo: {
    label: 'Editorial Quente (Âmbar & Terroso)',
    bg1: '#1c1917',
    bg2: '#431407',
    bg3: '#7c2d12',
    gradBottom: 'rgba(28, 25, 23, 0.96)',
    gradMid: 'rgba(67, 20, 7, 0.70)',
    accent: '#f97316',
    accent2: '#eab308',
    textMain: '#ffffff',
    textSub: '#fed7aa',
    pixBg: '#10b981',
  },
};

// ============================================================================
// MOTOR DE TRILHAS SONORAS (WEB AUDIO API — 100% LIVRE DE DIREITOS + MP3)
// ============================================================================
export const REELS_AUDIO_TRACKS = {
  none: {
    label: '🔇 Sem áudio (p/ colocar Áudio Viral no Instagram)',
    shortLabel: 'Sem áudio (p/ Áudio Viral)',
    vibe: 'Ideal para subir no app do Instagram e escolher uma música com setinha ↗ (Em Alta).',
  },
  pop_vitrine: {
    label: '🛍️ Pop Vitrine & Moderno (112 BPM • Animado)',
    shortLabel: 'Pop Vitrine & Moderno',
    vibe: 'Batida leve e moderna para lançamentos, presentes, porta-batom e acessórios.',
  },
  lofi_chic: {
    label: '✨ Lo-Fi Estético & Elegante (82 BPM • Calmo)',
    shortLabel: 'Lo-Fi Estético & Elegante',
    vibe: 'Piano elétrico suave e aconchegante para decoração e peças minimalistas.',
  },
  tech_3d: {
    label: '🚀 Tech 3D & Inovação (118 BPM • Futurista)',
    shortLabel: 'Tech 3D & Inovação',
    vibe: 'Arpejo eletrônico limpo destacando detalhes e precisão da impressão 3D.',
  },
  upbeat_presente: {
    label: '🎉 Alegre & Alto-Astral (108 BPM • Presentes)',
    shortLabel: 'Alegre & Alto-Astral',
    vibe: 'Melodia solar tipo marimba para lembrancinhas, kits e datas comemorativas.',
  },
  suave_emocional: {
    label: '💜 Suave & Emocional (76 BPM • Delicado)',
    shortLabel: 'Suave & Emocional',
    vibe: 'Piano suave e pad quente para peças religiosas e presentes afetivos.',
  },
  custom: {
    label: '📂 Meu próprio áudio (.mp3 / .wav / .m4a)',
    shortLabel: 'Áudio próprio',
    vibe: 'Envie uma narração ou música livre de direitos do seu computador.',
  },
};

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function createNoiseBuffer(audioCtx, durationSec = 0.25) {
  const sampleRate = audioCtx.sampleRate;
  const len = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = audioCtx.createBuffer(1, len, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function playWarmChord(audioCtx, dest, startTime, duration, midiNotes, { wave = 'triangle', gain = 0.12, filterHz = 1800, attack = 0.06 } = {}) {
  const chordGain = audioCtx.createGain();
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(filterHz, startTime);

  const perNote = gain / Math.max(1, midiNotes.length);
  chordGain.gain.setValueAtTime(0.0001, startTime);
  chordGain.gain.linearRampToValueAtTime(perNote, startTime + attack);
  chordGain.gain.exponentialRampToValueAtTime(Math.max(0.0001, perNote * 0.55), startTime + duration * 0.72);
  chordGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  filter.connect(chordGain);
  chordGain.connect(dest);

  midiNotes.forEach((m, idx) => {
    const osc = audioCtx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(midiToHz(m), startTime);
    osc.detune.setValueAtTime((idx % 2 === 0 ? -4 : 4), startTime);
    osc.connect(filter);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.04);
  });
}

function playPluckNote(audioCtx, dest, startTime, duration, midi, { wave = 'sine', gain = 0.14, filterHz = 3200 } = {}) {
  const osc = audioCtx.createOscillator();
  const osc2 = audioCtx.createOscillator();
  const filter = audioCtx.createBiquadFilter();
  const g = audioCtx.createGain();

  osc.type = wave;
  osc.frequency.setValueAtTime(midiToHz(midi), startTime);
  osc2.type = 'sine';
  osc2.frequency.setValueAtTime(midiToHz(midi + 12), startTime);

  const g2 = audioCtx.createGain();
  g2.gain.setValueAtTime(0.18, startTime);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(filterHz, startTime);
  filter.frequency.exponentialRampToValueAtTime(Math.max(400, filterHz * 0.28), startTime + duration);

  g.gain.setValueAtTime(0.0001, startTime);
  g.gain.linearRampToValueAtTime(gain, startTime + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(filter);
  osc2.connect(g2);
  g2.connect(filter);
  filter.connect(g);
  g.connect(dest);

  osc.start(startTime);
  osc2.start(startTime);
  osc.stop(startTime + duration + 0.03);
  osc2.stop(startTime + duration + 0.03);
}

function playSubBass(audioCtx, dest, startTime, duration, midi, gain = 0.18) {
  const osc = audioCtx.createOscillator();
  const filter = audioCtx.createBiquadFilter();
  const g = audioCtx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(midiToHz(midi), startTime);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(240, startTime);

  g.gain.setValueAtTime(0.0001, startTime);
  g.gain.linearRampToValueAtTime(gain, startTime + 0.025);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain * 0.65), startTime + duration * 0.8);
  g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(filter);
  filter.connect(g);
  g.connect(dest);

  osc.start(startTime);
  osc.stop(startTime + duration + 0.03);
}

function playKick(audioCtx, dest, startTime, gain = 0.24) {
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(140, startTime);
  osc.frequency.exponentialRampToValueAtTime(45, startTime + 0.11);

  g.gain.setValueAtTime(0.0001, startTime);
  g.gain.linearRampToValueAtTime(gain, startTime + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.22);

  osc.connect(g);
  g.connect(dest);
  osc.start(startTime);
  osc.stop(startTime + 0.25);
}

function playSnare(audioCtx, dest, noiseBuf, startTime, gain = 0.10) {
  const src = audioCtx.createBufferSource();
  src.buffer = noiseBuf;
  const bp = audioCtx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1600, startTime);
  bp.Q.setValueAtTime(1.1, startTime);

  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0.0001, startTime);
  g.gain.linearRampToValueAtTime(gain, startTime + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.14);

  src.connect(bp);
  bp.connect(g);
  g.connect(dest);
  src.start(startTime);
  src.stop(startTime + 0.16);
}

function playHat(audioCtx, dest, noiseBuf, startTime, gain = 0.045, open = false) {
  const src = audioCtx.createBufferSource();
  src.buffer = noiseBuf;
  const hp = audioCtx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(6500, startTime);

  const dur = open ? 0.12 : 0.045;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0.0001, startTime);
  g.gain.linearRampToValueAtTime(gain, startTime + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

  src.connect(hp);
  hp.connect(g);
  g.connect(dest);
  src.start(startTime);
  src.stop(startTime + dur + 0.02);
}

function scheduleProceduralTrack(audioCtx, outputNode, trackKey, durationSec = 12, volume = 0.78) {
  const t0 = audioCtx.currentTime + 0.04;
  const endTime = t0 + durationSec;

  // Master bus com compressor suave + leve eco espacial para som comercial agradável
  const master = audioCtx.createGain();
  const compressor = audioCtx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-14, t0);
  compressor.ratio.setValueAtTime(3.5, t0);

  const delay = audioCtx.createDelay(0.6);
  delay.delayTime.setValueAtTime(0.26, t0);
  const delayFb = audioCtx.createGain();
  delayFb.gain.setValueAtTime(0.22, t0);
  const delayWet = audioCtx.createGain();
  delayWet.gain.setValueAtTime(0.20, t0);
  const delayFilter = audioCtx.createBiquadFilter();
  delayFilter.type = 'lowpass';
  delayFilter.frequency.setValueAtTime(2200, t0);

  const dryBus = audioCtx.createGain();
  dryBus.gain.setValueAtTime(1.0, t0);

  dryBus.connect(compressor);
  dryBus.connect(delay);
  delay.connect(delayFilter);
  delayFilter.connect(delayFb);
  delayFb.connect(delay);
  delayFilter.connect(delayWet);
  delayWet.connect(compressor);

  compressor.connect(master);
  master.connect(outputNode);

  // Fade-in inicial suave + fade-out limpo no encerramento do vídeo
  master.gain.setValueAtTime(0.0001, t0);
  master.gain.linearRampToValueAtTime(volume, t0 + 0.35);
  master.gain.setValueAtTime(volume, Math.max(t0 + 0.4, endTime - 1.15));
  master.gain.linearRampToValueAtTime(0.0001, endTime);

  const noiseBuf = createNoiseBuffer(audioCtx, 0.25);

  if (trackKey === 'lofi_chic') {
    // 82 BPM — Fmaj7 -> Em7 -> Dm9 -> Cmaj7 (Rhodes quente + batida Lo-Fi relaxante)
    const beat = 60 / 82;
    const bar = beat * 4;
    const chords = [
      { root: 41, notes: [53, 57, 60, 64, 67] }, // Fmaj9
      { root: 40, notes: [52, 55, 59, 62, 67] }, // Em7
      { root: 38, notes: [50, 53, 57, 60, 64] }, // Dm9
      { root: 36, notes: [48, 52, 55, 59, 64] }, // Cmaj7
    ];
    const mel = [72, 74, 76, 72, 71, 69, 67, 69];
    for (let barIdx = 0; barIdx * bar < durationSec + 0.2; barIdx++) {
      const bt = t0 + barIdx * bar;
      if (bt >= endTime) break;
      const ch = chords[barIdx % chords.length];
      playWarmChord(audioCtx, dryBus, bt, bar * 0.96, ch.notes, { wave: 'triangle', gain: 0.24, filterHz: 1450, attack: 0.08 });
      playSubBass(audioCtx, dryBus, bt, bar * 0.92, ch.root, 0.20);
      // Groove lo-fi suave
      playKick(audioCtx, dryBus, bt, 0.22);
      playKick(audioCtx, dryBus, bt + beat * 2.5, 0.16);
      playSnare(audioCtx, dryBus, noiseBuf, bt + beat * 1, 0.09);
      playSnare(audioCtx, dryBus, noiseBuf, bt + beat * 3, 0.09);
      for (let i = 0; i < 8; i++) {
        playHat(audioCtx, dryBus, noiseBuf, bt + i * (beat / 2), i % 2 === 0 ? 0.032 : 0.02, false);
      }
      // Notas delicadas de melodia
      playPluckNote(audioCtx, dryBus, bt + beat * 0.5, beat * 1.4, mel[(barIdx * 2) % mel.length], { wave: 'sine', gain: 0.09, filterHz: 2000 });
      playPluckNote(audioCtx, dryBus, bt + beat * 2.75, beat * 1.1, mel[(barIdx * 2 + 1) % mel.length], { wave: 'sine', gain: 0.08, filterHz: 1900 });
    }
    return;
  }

  if (trackKey === 'tech_3d') {
    // 118 BPM — Am -> F -> C -> G (Arpejo eletrônico elegante + pulso moderno)
    const beat = 60 / 118;
    const bar = beat * 4;
    const chords = [
      { root: 45, notes: [57, 60, 64, 67], arp: [69, 72, 76, 72, 79, 76, 72, 69] },
      { root: 41, notes: [53, 57, 60, 64], arp: [65, 69, 72, 69, 76, 72, 69, 65] },
      { root: 48, notes: [60, 64, 67, 71], arp: [72, 76, 79, 76, 83, 79, 76, 72] },
      { root: 43, notes: [55, 59, 62, 67], arp: [67, 71, 74, 71, 79, 74, 71, 67] },
    ];
    for (let barIdx = 0; barIdx * bar < durationSec + 0.2; barIdx++) {
      const bt = t0 + barIdx * bar;
      if (bt >= endTime) break;
      const ch = chords[barIdx % chords.length];
      playWarmChord(audioCtx, dryBus, bt, bar * 0.94, ch.notes, { wave: 'sawtooth', gain: 0.10, filterHz: 1100, attack: 0.05 });
      for (let b = 0; b < 4; b++) {
        playKick(audioCtx, dryBus, bt + b * beat, 0.24);
        playSubBass(audioCtx, dryBus, bt + b * beat + beat * 0.5, beat * 0.45, ch.root, 0.19);
        playHat(audioCtx, dryBus, noiseBuf, bt + b * beat + beat * 0.5, 0.04, true);
      }
      playSnare(audioCtx, dryBus, noiseBuf, bt + beat * 1, 0.10);
      playSnare(audioCtx, dryBus, noiseBuf, bt + beat * 3, 0.10);
      ch.arp.forEach((note, idx) => {
        const nt = bt + idx * (beat / 2);
        if (nt < endTime) {
          playPluckNote(audioCtx, dryBus, nt, beat * 0.55, note, { wave: 'triangle', gain: 0.10, filterHz: 3200 });
        }
      });
    }
    return;
  }

  if (trackKey === 'upbeat_presente') {
    // 108 BPM — C -> G -> Am -> F (Solar, alegre, marimba/kalimba)
    const beat = 60 / 108;
    const bar = beat * 4;
    const chords = [
      { root: 48, notes: [60, 64, 67, 72], riff: [72, 76, 79, 76, 84, 79] },
      { root: 43, notes: [55, 59, 62, 67], riff: [71, 74, 79, 74, 83, 79] },
      { root: 45, notes: [57, 60, 64, 69], riff: [72, 76, 81, 76, 84, 81] },
      { root: 41, notes: [53, 57, 60, 65], riff: [69, 72, 77, 72, 81, 77] },
    ];
    const riffBeats = [0, 0.5, 1.25, 2, 2.5, 3.25];
    for (let barIdx = 0; barIdx * bar < durationSec + 0.2; barIdx++) {
      const bt = t0 + barIdx * bar;
      if (bt >= endTime) break;
      const ch = chords[barIdx % chords.length];
      playWarmChord(audioCtx, dryBus, bt, bar * 0.9, ch.notes, { wave: 'triangle', gain: 0.18, filterHz: 2200, attack: 0.03 });
      playSubBass(audioCtx, dryBus, bt, beat * 1.8, ch.root, 0.19);
      playSubBass(audioCtx, dryBus, bt + beat * 2, beat * 1.8, ch.root, 0.16);
      playKick(audioCtx, dryBus, bt, 0.22);
      playKick(audioCtx, dryBus, bt + beat * 2, 0.20);
      playSnare(audioCtx, dryBus, noiseBuf, bt + beat * 1, 0.08);
      playSnare(audioCtx, dryBus, noiseBuf, bt + beat * 3, 0.08);
      for (let i = 0; i < 8; i++) {
        playHat(audioCtx, dryBus, noiseBuf, bt + i * (beat / 2), 0.028, false);
      }
      riffBeats.forEach((rb, idx) => {
        const nt = bt + rb * beat;
        if (nt < endTime) {
          playPluckNote(audioCtx, dryBus, nt, beat * 0.7, ch.riff[idx], { wave: 'sine', gain: 0.13, filterHz: 3400 });
        }
      });
    }
    return;
  }

  if (trackKey === 'suave_emocional') {
    // 76 BPM — Gmaj7 -> D/F# -> Em7 -> Cmaj9 (Delicado, piano/pad afetivo sem bateria forte)
    const beat = 60 / 76;
    const bar = beat * 4;
    const chords = [
      { root: 43, notes: [55, 59, 62, 66], arp: [67, 71, 74, 78, 74, 71] },
      { root: 42, notes: [54, 57, 62, 66], arp: [66, 69, 74, 78, 74, 69] },
      { root: 40, notes: [52, 55, 59, 62], arp: [64, 67, 71, 74, 71, 67] },
      { root: 36, notes: [48, 55, 59, 62, 64], arp: [64, 67, 71, 74, 76, 74] },
    ];
    for (let barIdx = 0; barIdx * bar < durationSec + 0.2; barIdx++) {
      const bt = t0 + barIdx * bar;
      if (bt >= endTime) break;
      const ch = chords[barIdx % chords.length];
      playWarmChord(audioCtx, dryBus, bt, bar * 0.98, ch.notes, { wave: 'sine', gain: 0.24, filterHz: 1500, attack: 0.16 });
      playSubBass(audioCtx, dryBus, bt, bar * 0.95, ch.root, 0.16);
      ch.arp.forEach((note, idx) => {
        const nt = bt + idx * (bar / ch.arp.length);
        if (nt < endTime) {
          playPluckNote(audioCtx, dryBus, nt, beat * 1.4, note, { wave: 'sine', gain: 0.10, filterHz: 2200 });
        }
      });
    }
    return;
  }

  // Padrão: 'pop_vitrine' (112 BPM — Dmaj7 -> Bm7 -> Gmaj7 -> A6 — moderno, comercial, vitrine Reels)
  const beat = 60 / 112;
  const bar = beat * 4;
  const chords = [
    { root: 50, notes: [62, 66, 69, 73], mel: [78, 76, 73, 74] },
    { root: 47, notes: [59, 62, 66, 69], mel: [74, 73, 71, 73] },
    { root: 43, notes: [55, 59, 62, 66], mel: [74, 76, 78, 76] },
    { root: 45, notes: [57, 61, 64, 66], mel: [76, 74, 73, 71] },
  ];
  for (let barIdx = 0; barIdx * bar < durationSec + 0.2; barIdx++) {
    const bt = t0 + barIdx * bar;
    if (bt >= endTime) break;
    const ch = chords[barIdx % chords.length];
    // Acordes rítmicos estilo pop vitrine
    playWarmChord(audioCtx, dryBus, bt, beat * 1.4, ch.notes, { wave: 'triangle', gain: 0.20, filterHz: 2400, attack: 0.025 });
    playWarmChord(audioCtx, dryBus, bt + beat * 1.5, beat * 1.1, ch.notes, { wave: 'triangle', gain: 0.16, filterHz: 2200, attack: 0.025 });
    playWarmChord(audioCtx, dryBus, bt + beat * 3.0, beat * 0.95, ch.notes, { wave: 'triangle', gain: 0.16, filterHz: 2200, attack: 0.025 });
    // Baixo groovy
    playSubBass(audioCtx, dryBus, bt, beat * 1.4, ch.root, 0.21);
    playSubBass(audioCtx, dryBus, bt + beat * 1.5, beat * 1.2, ch.root, 0.18);
    playSubBass(audioCtx, dryBus, bt + beat * 3.0, beat * 0.9, ch.root + 2, 0.16);
    // Bateria pop limpa
    playKick(audioCtx, dryBus, bt, 0.24);
    playKick(audioCtx, dryBus, bt + beat * 1.5, 0.18);
    playKick(audioCtx, dryBus, bt + beat * 2.5, 0.18);
    playSnare(audioCtx, dryBus, noiseBuf, bt + beat * 1, 0.11);
    playSnare(audioCtx, dryBus, noiseBuf, bt + beat * 3, 0.11);
    for (let i = 0; i < 8; i++) {
      playHat(audioCtx, dryBus, noiseBuf, bt + i * (beat / 2), i % 2 === 1 ? 0.045 : 0.025, i === 7);
    }
    // Hook cintilante
    ch.mel.forEach((m, idx) => {
      const nt = bt + idx * beat;
      if (nt < endTime) {
        playPluckNote(audioCtx, dryBus, nt, beat * 0.75, m, { wave: 'sine', gain: 0.11, filterHz: 3500 });
      }
    });
  }
}

async function scheduleCustomAudioFile(audioCtx, outputNode, file, durationSec = 12, volume = 0.82) {
  const arrayBuf = await file.arrayBuffer();
  const decoded = await audioCtx.decodeAudioData(arrayBuf.slice(0));
  const src = audioCtx.createBufferSource();
  src.buffer = decoded;
  src.loop = decoded.duration < durationSec;

  const t0 = audioCtx.currentTime + 0.04;
  const endTime = t0 + durationSec;
  const master = audioCtx.createGain();
  master.gain.setValueAtTime(0.0001, t0);
  master.gain.linearRampToValueAtTime(volume, t0 + 0.35);
  master.gain.setValueAtTime(volume, Math.max(t0 + 0.4, endTime - 1.1));
  master.gain.linearRampToValueAtTime(0.0001, endTime);

  src.connect(master);
  master.connect(outputNode);
  src.start(t0);
  src.stop(endTime + 0.05);
  return src;
}

export async function startAudioPreview({
  trackKey = 'pop_vitrine',
  customAudioFile = null,
  volume = 0.75,
  durationSec = 8,
  onEnded = () => {},
} = {}) {
  if (!trackKey || trackKey === 'none') {
    onEnded();
    return { stop: () => {} };
  }
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Seu navegador não suporta reprodução Web Audio.');
  }
  const audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }
  if (trackKey === 'custom') {
    if (!customAudioFile) {
      await audioCtx.close().catch(() => {});
      throw new Error('Escolha primeiro um arquivo .mp3 ou .wav.');
    }
    await scheduleCustomAudioFile(audioCtx, audioCtx.destination, customAudioFile, durationSec, volume);
  } else {
    scheduleProceduralTrack(audioCtx, audioCtx.destination, trackKey, durationSec, volume);
  }

  let closed = false;
  const stop = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    audioCtx.close().catch(() => {});
    onEnded();
  };
  const timer = setTimeout(stop, durationSec * 1000 + 180);
  return { stop };
}

function drawRoundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapTextLines(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
      if (lines.length === maxLines - 1) break;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  const usedWords = lines.join(' ').split(/\s+/).length;
  if (usedWords < words.length && lines.length > 0) {
    let last = lines[lines.length - 1];
    while (last.length > 4 && ctx.measureText(`${last}...`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[lines.length - 1] = `${last.trim()}...`;
  }
  return lines.slice(0, maxLines);
}

function drawCoverImage(ctx, img, x, y, w, h, zoom = 1, panX = 0, panY = 0) {
  if (!img) return;
  const baseScale = Math.max(w / img.width, h / img.height);
  const scale = baseScale * zoom;
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, x + (w - dw) / 2 + panX, y + (h - dh) / 2 + panY, dw, dh);
}

function drawContainImage(ctx, img, x, y, w, h) {
  if (!img) return;
  const scale = Math.min(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

// Detecta se os cantos da foto são fundo branco/claro uniforme (foto de catálogo/estúdio)
function analyzePhotoBackground(img) {
  try {
    const probe = document.createElement('canvas');
    probe.width = 24;
    probe.height = 24;
    const pctx = probe.getContext('2d');
    pctx.drawImage(img, 0, 0, 24, 24);
    const pts = [
      pctx.getImageData(1, 1, 1, 1).data,
      pctx.getImageData(22, 1, 1, 1).data,
      pctx.getImageData(1, 22, 1, 1).data,
      pctx.getImageData(22, 22, 1, 1).data,
    ];
    const avgR = Math.round(pts.reduce((a, p) => a + p[0], 0) / 4);
    const avgG = Math.round(pts.reduce((a, p) => a + p[1], 0) / 4);
    const avgB = Math.round(pts.reduce((a, p) => a + p[2], 0) / 4);
    const spread = Math.max(
      ...pts.map((p) => Math.abs(p[0] - avgR) + Math.abs(p[1] - avgG) + Math.abs(p[2] - avgB))
    );
    const luminance = 0.299 * avgR + 0.587 * avgG + 0.114 * avgB;
    return {
      isCleanLightStudio: luminance >= 225 && spread < 45,
      edgeCss: `rgb(${avgR}, ${avgG}, ${avgB})`,
    };
  } catch {
    return { isCleanLightStudio: false, edgeCss: '#ffffff' };
  }
}

// Desenha a foto do produto em TELA CHEIA (full-bleed), SEM quadradinho e SEM cortar a peça!
function drawFullBleedSmartPhoto(ctx, img, W, H, { zoom = 1, panX = 0, panY = 0, topSafe = 0.06, bottomSafe = 0.26 } = {}) {
  if (!img) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, W, H);
    return { isLightTop: false };
  }

  const info = analyzePhotoBackground(img);
  const availH = H * (1 - topSafe - bottomSafe);
  const availY = H * topSafe;
  const imgRatio = img.width / img.height;
  const canvasRatio = W / H;

  if (info.isCleanLightStudio) {
    // Fundo contínuo com a cor exata da foto (zero borda / zero quadradinho!)
    ctx.fillStyle = info.edgeCss;
    ctx.fillRect(0, 0, W, H);

    // Desenha o produto INTEIRO em escala máxima na área nobre (sem cortar cabeça nem base)
    const padX = W * 0.04;
    const targetW = W - padX * 2;
    const baseScale = Math.min(targetW / img.width, availH / img.height);
    const scale = baseScale * zoom;
    const dw = img.width * scale;
    const dh = img.height * scale;
    const dx = (W - dw) / 2 + panX;
    const dy = availY + (availH - dh) / 2 + panY;
    ctx.drawImage(img, dx, dy, dw, dh);
    return { isLightTop: true };
  }

  // Foto de ambiente/cenário: se a proporção já for próxima da tela, usa cover suave;
  // se for muito diferente (evita cortar a peça!), usa fundo full-bleed desfocado + produto inteiro no centro sem borda!
  const ratioDiff = Math.max(imgRatio / canvasRatio, canvasRatio / imgRatio);
  if (ratioDiff <= 1.38) {
    drawCoverImage(ctx, img, 0, 0, W, H, zoom, panX, panY);
    return { isLightTop: false };
  }

  // Fundo full-bleed desfocado cinematográfico
  ctx.save();
  ctx.filter = 'blur(26px) brightness(0.75) saturate(1.15)';
  drawCoverImage(ctx, img, -30, -30, W + 60, H + 60, 1.08);
  ctx.restore();

  // Foto principal INTEIRA (contain) ocupando quase toda a largura/altura sem cortar nada
  const padX = W * 0.03;
  const targetW = W - padX * 2;
  const baseScale = Math.min(targetW / img.width, (H * 0.78) / img.height);
  const scale = baseScale * zoom;
  const dw = img.width * scale;
  const dh = img.height * scale;
  const dx = (W - dw) / 2 + panX;
  const dy = availY + (availH - dh) / 2 + panY;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 42;
  drawRoundRect(ctx, dx, dy, dw, dh, 22);
  ctx.clip();
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();

  return { isLightTop: false };
}

// Overlay gradiente editorial sofisticado na base (garante leitura perfeita do texto sobre qualquer foto)
function drawEditorialScrim(ctx, W, H, theme, startRatio = 0.56) {
  const grad = ctx.createLinearGradient(0, H * startRatio, 0, H);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
  grad.addColorStop(0.38, theme.gradMid);
  grad.addColorStop(1, theme.gradBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, H * startRatio, W, H * (1 - startRatio));
}

function drawTopPillAndLogo(ctx, W, logoImg, badgeText, isLightTop, theme) {
  // Selo clean no canto superior esquerdo
  if (badgeText) {
    ctx.font = '800 22px Inter, sans-serif';
    const padX = 24;
    const pillW = Math.min(W - 220, ctx.measureText(badgeText).width + padX * 2);
    const pillH = 46;
    drawRoundRect(ctx, 44, 42, pillW, pillH, 23);
    ctx.fillStyle = isLightTop ? 'rgba(15, 23, 42, 0.84)' : 'rgba(15, 23, 42, 0.62)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, 44 + padX, 42 + pillH / 2);
    ctx.textBaseline = 'alphabetic';
  }

  // Logo no canto superior direito SEM quadrado branco feio
  if (logoImg) {
    if (isLightTop) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      drawContainImage(ctx, logoImg, W - 178, 30, 134, 68);
      ctx.restore();
    } else {
      ctx.save();
      drawRoundRect(ctx, W - 182, 34, 140, 62, 16);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.fill();
      drawContainImage(ctx, logoImg, W - 172, 40, 120, 50);
      ctx.restore();
    }
  }
}

function drawDotsIndicator(ctx, W, y, activeIdx, total = 3, theme) {
  const gap = 20;
  const startX = W / 2 - ((total - 1) * gap) / 2;
  for (let i = 0; i < total; i++) {
    ctx.beginPath();
    ctx.arc(startX + i * gap, y, i === activeIdx ? 7 : 5, 0, Math.PI * 2);
    ctx.fillStyle = i === activeIdx ? theme.accent : 'rgba(255,255,255,0.35)';
    ctx.fill();
  }
}

function paintBrandBg(ctx, W, H, theme) {
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, theme.bg1);
  grad.addColorStop(0.55, theme.bg2);
  grad.addColorStop(1, theme.bg3);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = 'rgba(168, 85, 247, 0.18)';
  ctx.beginPath();
  ctx.arc(W * 0.85, H * 0.14, W * 0.34, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(236, 72, 153, 0.14)';
  ctx.beginPath();
  ctx.arc(W * 0.14, H * 0.88, W * 0.30, 0, Math.PI * 2);
  ctx.fill();
}

export async function loadSafeImage(url) {
  if (!url) return null;
  const tryLoad = (src) =>
    new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  if (url.startsWith('/') || url.startsWith('data:')) {
    return await tryLoad(url);
  }
  const direct = await tryLoad(url);
  if (direct) return direct;
  return await tryLoad(`/api/instagram-publish?img_proxy=${encodeURIComponent(url)}`);
}

function canvasToBlob(canvas, type = 'image/png', quality = 0.95) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

// Desenha um coração vetorial suave (preenchido ou só contorno)
function drawHeart(ctx, cx, cy, size, { fill = null, stroke = null, lineWidth = 4 } = {}) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  const s = size;
  ctx.moveTo(0, s * 0.32);
  ctx.bezierCurveTo(-s * 0.65, -s * 0.25, -s * 0.62, -s * 0.78, 0, -s * 0.34);
  ctx.bezierCurveTo(s * 0.62, -s * 0.78, s * 0.65, -s * 0.25, 0, s * 0.32);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

// Desenha o ícone oficial do Instagram vetorial (alta resolução, sem pixelar)
function drawInstagramIcon(ctx, x, y, size) {
  ctx.save();
  const r = size * 0.24;
  const igGrad = ctx.createLinearGradient(x, y + size, x + size, y);
  igGrad.addColorStop(0, '#feda75');
  igGrad.addColorStop(0.28, '#fa7e1e');
  igGrad.addColorStop(0.58, '#d62976');
  igGrad.addColorStop(0.82, '#962fbf');
  igGrad.addColorStop(1, '#4f5bd5');

  drawRoundRect(ctx, x, y, size, size, r);
  ctx.fillStyle = igGrad;
  ctx.fill();

  // Contorno interno branco arredondado
  const pad = size * 0.16;
  drawRoundRect(ctx, x + pad, y + pad, size - pad * 2, size - pad * 2, size * 0.16);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = size * 0.085;
  ctx.stroke();

  // Lente central
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size * 0.17, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = size * 0.085;
  ctx.stroke();

  // Pontinho flash superior direito
  ctx.beginPath();
  ctx.arc(x + size * 0.71, y + size * 0.29, size * 0.048, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
}

// ============================================================================
// SLIDE 3 REUTILIZÁVEL: IDENTIDADE OFICIAL A&M 3D (ESTILO CARTÃO DA MARCA)
// - Fundo branco clean + moldura degradê (lilás -> azul -> menta) + tracejado
// - Logo A&M 3D grande no topo + título roxo com raios + fita rosa pastel
// - Ícone Instagram + @aem3d_ + coraçãozinho no rodapé (100% GRÁTIS — R$ 0,00!)
// ============================================================================
// ============================================================================
// MOTOR DE DESENHO DO CARTÃO OFICIAL FIXO A&M 3D (SEMPRE IGUAL E SIMÉTRICO)
// Funciona em 4:5 (Carrossel 1080x1350) e 9:16 (Encerramento Reels 720x1280)
// ============================================================================
function paintBrandClosingCard(ctx, W, H, { logoImg, igUsername = 'aem3d_' } = {}) {
  const s = W / 1080;

  // 1) Fundo branco puro clean
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // 2) Moldura externa degradê pastel (lilás -> azul celeste -> menta)
  const outerMargin = Math.round(26 * s);
  const outerBorderW = Math.max(8, Math.round(14 * s));
  const borderGrad = ctx.createLinearGradient(0, 0, W, H);
  borderGrad.addColorStop(0, '#c084fc');
  borderGrad.addColorStop(0.35, '#a78bfa');
  borderGrad.addColorStop(0.68, '#7dd3fc');
  borderGrad.addColorStop(1, '#5eead4');

  ctx.save();
  drawRoundRect(
    ctx,
    outerMargin,
    outerMargin,
    W - outerMargin * 2,
    H - outerMargin * 2,
    Math.round(46 * s)
  );
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = outerBorderW;
  ctx.stroke();
  ctx.restore();

  // 3) Moldura interna tracejada delicada
  const innerMargin = outerMargin + Math.round(26 * s);
  const innerX = innerMargin;
  const innerY = innerMargin;
  const innerW = W - innerMargin * 2;
  const innerH = H - innerMargin * 2;

  ctx.save();
  drawRoundRect(ctx, innerX, innerY, innerW, innerH, Math.round(30 * s));
  ctx.setLineDash([Math.round(16 * s), Math.round(12 * s)]);
  ctx.strokeStyle = 'rgba(139, 92, 246, 0.36)';
  ctx.lineWidth = Math.max(2, Math.round(3 * s));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Cálculo simétrico da pilha vertical inteira para centralização milimétrica
  const cropXRatio = 0.13;
  const cropWRatio = 0.74;
  const cropHRatio = 0.72;
  const logoAspect = logoImg
    ? (logoImg.height * cropHRatio) / Math.max(1, logoImg.width * cropWRatio)
    : 0.58;

  const logoDrawW = Math.round(Math.min(innerW - 84 * s, 810 * s));
  const logoDrawH = Math.round(Math.min(logoDrawW * logoAspect, innerH * 0.39));
  const finalLogoW = Math.round(logoDrawH / Math.max(0.2, logoAspect));

  const gapLogoToTitle = Math.round(52 * s);
  const titleH = Math.round(74 * s);
  const gapTitleToRibbon = Math.round(34 * s);
  const ribH = Math.round(94 * s);
  const gapRibbonToMsg = Math.round(54 * s);
  const msgBlockH = Math.round(124 * s);
  const gapMsgToShare = Math.round(52 * s);
  const shareH = Math.round(38 * s);
  const gapShareToIg = Math.round(36 * s);
  const igH = Math.round(64 * s);
  const gapIgToFoot = Math.round(36 * s);
  const footH = Math.round(50 * s);

  const totalStackH =
    logoDrawH +
    gapLogoToTitle +
    titleH +
    gapTitleToRibbon +
    ribH +
    gapRibbonToMsg +
    msgBlockH +
    gapMsgToShare +
    shareH +
    gapShareToIg +
    igH +
    gapIgToFoot +
    footH;

  let curY = innerY + Math.round((innerH - totalStackH) / 2);

  // 4) Logo oficial A&M 3D recortada da área útil (grande, centralizada e fundida 100% no branco!)
  if (logoImg) {
    const sx = Math.round(logoImg.width * cropXRatio);
    const sy = 0;
    const sw = Math.round(logoImg.width * cropWRatio);
    const sh = Math.round(logoImg.height * cropHRatio);
    const dx = Math.round((W - finalLogoW) / 2);
    const dy = curY;

    ctx.save();
    drawRoundRect(ctx, innerX + 8 * s, innerY + 8 * s, innerW - 16 * s, innerH - 16 * s, Math.round(24 * s));
    ctx.clip();
    ctx.filter = 'brightness(1.038) contrast(1.04)';
    ctx.drawImage(logoImg, sx, sy, sw, sh, dx, dy, finalLogoW, logoDrawH);
    ctx.filter = 'none';

    // Esfumaça as 4 bordas da logo para eliminar 100% qualquer marca retangular off-white
    const fade = Math.round(56 * s);
    const leftG = ctx.createLinearGradient(dx, 0, dx + fade, 0);
    leftG.addColorStop(0, '#ffffff');
    leftG.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = leftG;
    ctx.fillRect(dx - 2, dy - 2, fade + 2, logoDrawH + 4);

    const rightG = ctx.createLinearGradient(dx + finalLogoW - fade, 0, dx + finalLogoW, 0);
    rightG.addColorStop(0, 'rgba(255,255,255,0)');
    rightG.addColorStop(1, '#ffffff');
    ctx.fillStyle = rightG;
    ctx.fillRect(dx + finalLogoW - fade, dy - 2, fade + 2, logoDrawH + 4);

    const botG = ctx.createLinearGradient(0, dy + logoDrawH - fade, 0, dy + logoDrawH);
    botG.addColorStop(0, 'rgba(255,255,255,0)');
    botG.addColorStop(1, '#ffffff');
    ctx.fillStyle = botG;
    ctx.fillRect(dx - 2, dy + logoDrawH - fade, finalLogoW + 4, fade + 2);

    const topFade = Math.round(22 * s);
    const topG = ctx.createLinearGradient(0, dy, 0, dy + topFade);
    topG.addColorStop(0, '#ffffff');
    topG.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = topG;
    ctx.fillRect(dx - 2, dy - 2, finalLogoW + 4, topFade + 2);
    ctx.restore();
  } else {
    ctx.fillStyle = '#5b3b8c';
    ctx.font = `900 ${Math.round(84 * s)}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('A&M 3D', W / 2, curY + logoDrawH / 2);
  }
  curY += logoDrawH + gapLogoToTitle;

  // 5) Título fixo oficial "Garanta o seu!" com 3 raios roxos perfeitamente simétricos
  const titleCy = curY + Math.round(titleH / 2);
  const fixedTitle = 'Garanta o seu!';
  ctx.save();
  ctx.fillStyle = '#5b3b8c';
  ctx.font = `900 ${Math.round(74 * s)}px "Segoe UI", "Trebuchet MS", Inter, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(fixedTitle, W / 2, titleCy);

  const titleHalfW = Math.min(ctx.measureText(fixedTitle).width / 2, W * 0.34);
  const drawSideRays = (side) => {
    const bx = W / 2 + side * (titleHalfW + 32 * s);
    ctx.strokeStyle = '#6d44a6';
    ctx.lineWidth = Math.max(5, Math.round(8.5 * s));
    ctx.lineCap = 'round';
    const rays = [
      { dx1: 0, dy1: -32 * s, dx2: 24 * s, dy2: -46 * s },
      { dx1: 4 * s, dy1: 0, dx2: 32 * s, dy2: 0 },
      { dx1: 0, dy1: 32 * s, dx2: 24 * s, dy2: 46 * s },
    ];
    rays.forEach((r) => {
      ctx.beginPath();
      ctx.moveTo(bx + side * r.dx1, titleCy + r.dy1);
      ctx.lineTo(bx + side * r.dx2, titleCy + r.dy2);
      ctx.stroke();
    });
  };
  drawSideRays(-1);
  drawSideRays(1);
  ctx.restore();
  curY += titleH + gapTitleToRibbon;

  // 6) Fita/Ribbon rosa pastel com pontinhas em "V" + corações (aem3d.com.br)
  const ribW = Math.round(680 * s);
  const ribCy = curY + Math.round(ribH / 2);
  ctx.save();
  ctx.translate(W / 2, ribCy);
  ctx.rotate(-0.018);

  const ribGrad = ctx.createLinearGradient(-ribW / 2, 0, ribW / 2, 0);
  ribGrad.addColorStop(0, '#f9a8d4');
  ribGrad.addColorStop(0.5, '#f472b6');
  ribGrad.addColorStop(1, '#f9a8d4');

  const hw = ribW / 2;
  const hh = ribH / 2;
  const notch = Math.round(24 * s);
  ctx.beginPath();
  ctx.moveTo(-hw, -hh);
  ctx.lineTo(hw, -hh);
  ctx.lineTo(hw - notch, 0);
  ctx.lineTo(hw, hh);
  ctx.lineTo(-hw, hh);
  ctx.lineTo(-hw + notch, 0);
  ctx.closePath();
  ctx.fillStyle = ribGrad;
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${Math.round(46 * s)}px "Segoe UI", Inter, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('aem3d.com.br', 0, Math.round(2 * s));

  drawHeart(ctx, hw - 16 * s, 15 * s, Math.round(44 * s), { fill: '#f472b6' });
  drawHeart(ctx, hw + 10 * s, -10 * s, Math.round(28 * s), { fill: '#ec4899' });
  ctx.restore();
  curY += ribH + gapRibbonToMsg;

  // 7) Mensagem carinhosa / diferenciais perfeitamente centralizada
  ctx.save();
  ctx.fillStyle = '#4c2c7a';
  ctx.font = `600 ${Math.round(32 * s)}px "Segoe UI", Inter, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('Produção própria em impressão 3D', W / 2, curY);

  const line2Text = 'feita com muito amor e dedicação';
  const line2W = ctx.measureText(line2Text).width;
  const heartR = Math.round(32 * s);
  const line2Gap = Math.round(10 * s);
  const line2TotalW = line2W + line2Gap + heartR;
  const line2StartX = (W - line2TotalW) / 2;
  ctx.textAlign = 'left';
  ctx.fillText(line2Text, line2StartX, curY + Math.round(44 * s));
  drawHeart(
    ctx,
    line2StartX + line2W + line2Gap + heartR / 2,
    curY + Math.round(62 * s),
    heartR,
    { fill: '#7c3aed' }
  );

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = `600 ${Math.round(25 * s)}px Inter, sans-serif`;
  ctx.fillText('5% OFF no Pix  •  Envio seguro para todo o Brasil', W / 2, curY + Math.round(94 * s));
  ctx.restore();
  curY += msgBlockH + gapMsgToShare;

  // 8) Linha de engajamento com medição EXATA da fonte bold em "novidades" (sem sobrepor o "!")
  const shareCy = curY + Math.round(shareH / 2);
  const part1 = 'Siga a gente e confira as ';
  const part2 = 'novidades';
  const part3 = '!';
  const fontNormal = `600 ${Math.round(30 * s)}px "Segoe UI", Inter, sans-serif`;
  const fontBold = `800 ${Math.round(30 * s)}px "Segoe UI", Inter, sans-serif`;

  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.font = fontNormal;
  const w1 = ctx.measureText(part1).width;
  const w3 = ctx.measureText(part3).width;
  ctx.font = fontBold;
  const w2 = ctx.measureText(part2).width;

  const heartSize = Math.round(40 * s);
  const heartGap = Math.round(52 * s);
  const totalShareW = heartGap + w1 + w2 + w3;
  const startX = (W - totalShareW) / 2;

  const heartGrad = ctx.createLinearGradient(startX, shareCy - 18 * s, startX + heartSize, shareCy + 18 * s);
  heartGrad.addColorStop(0, '#5eead4');
  heartGrad.addColorStop(0.5, '#60a5fa');
  heartGrad.addColorStop(1, '#c084fc');
  drawHeart(ctx, startX + heartSize / 2, shareCy + 1 * s, heartSize, {
    stroke: heartGrad,
    lineWidth: Math.max(3, Math.round(4.5 * s)),
  });

  ctx.textAlign = 'left';
  ctx.font = fontNormal;
  ctx.fillStyle = '#4c2c7a';
  ctx.fillText(part1, startX + heartGap, shareCy);
  ctx.font = fontBold;
  ctx.fillStyle = '#ec4899';
  ctx.fillText(part2, startX + heartGap + w1, shareCy);
  ctx.font = fontNormal;
  ctx.fillStyle = '#4c2c7a';
  ctx.fillText(part3, startX + heartGap + w1 + w2 + Math.round(2 * s), shareCy);
  ctx.restore();
  curY += shareH + gapShareToIg;

  // 9) Ícone oficial do Instagram + @aem3d_ grande e centralizado
  const igCy = curY + Math.round(igH / 2);
  const igHandle = `@${igUsername || 'aem3d_'}`;
  ctx.save();
  ctx.font = `800 ${Math.round(54 * s)}px "Segoe UI", Inter, sans-serif`;
  const handleW = ctx.measureText(igHandle).width;
  const iconSize = Math.round(62 * s);
  const igGap = Math.round(18 * s);
  const igTotalW = iconSize + igGap + handleW;
  const igStartX = (W - igTotalW) / 2;

  drawInstagramIcon(ctx, igStartX, igCy - iconSize / 2, iconSize);
  ctx.fillStyle = '#4c2c7a';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(igHandle, igStartX + iconSize + igGap, igCy + Math.round(2 * s));
  ctx.restore();
  curY += igH + gapIgToFoot;

  // 10) Coraçãozinho rosa vazado no rodapé com risquinhos menta perfeitamente simétricos
  const footCy = curY + Math.round(footH / 2);
  drawHeart(ctx, W / 2, footCy + Math.round(2 * s), Math.round(48 * s), {
    stroke: '#f472b6',
    lineWidth: Math.max(3.5, Math.round(5 * s)),
  });

  ctx.save();
  ctx.strokeStyle = '#5eead4';
  ctx.lineWidth = Math.max(3, Math.round(4.8 * s));
  ctx.lineCap = 'round';
  [-1, 1].forEach((side) => {
    ctx.beginPath();
    ctx.moveTo(W / 2 + side * 46 * s, footCy - 9 * s);
    ctx.lineTo(W / 2 + side * 64 * s, footCy - 14 * s);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(W / 2 + side * 46 * s, footCy + 9 * s);
    ctx.lineTo(W / 2 + side * 62 * s, footCy + 13 * s);
    ctx.stroke();
  });
  ctx.restore();
}

export async function generateBrandClosingSlide({
  product,
  logoUrl = '/logo.png',
  igUsername = 'aem3d_',
  width = 1080,
  height = 1350,
}) {
  const W = width;
  const H = height;
  const logoImg = await loadSafeImage(logoUrl);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  paintBrandClosingCard(ctx, W, H, { logoImg, igUsername });

  const blob = await canvasToBlob(canvas);
  return {
    index: 3,
    label: 'Slide 3 — Logo & Site',
    filename: `AM3D_${product?.ft_id || 'post'}_carrossel_3_site.png`,
    dataUrl: canvas.toDataURL('image/png'),
    blob,
  };
}

// ============================================================================
// 1. CARROSSEL FULL-BLEED EDITORIAL (3 SLIDES 1080x1350 • PROPORÇÃO 4:5)
// ============================================================================
export async function generateCarouselSlides({
  product,
  headline,
  scene1Sub = '',
  scene2Text = '',
  scene3Text = '',
  showPrice = false,
  badgeTop = '✨ IMPRESSÃO 3D EXCLUSIVA',
  photos = [],
  logoUrl = '/logo.png',
  themeKey = 'dark_premium',
  igUsername = 'aem3d_',
}) {
  const theme = CREATIVE_THEMES[themeKey] || CREATIVE_THEMES.dark_premium;
  const W = 1080;
  const H = 1350; // 4:5 retrato oficial do Instagram Feed (muito mais impacto e zero corte!)

  const photoList = (photos.length > 0 ? photos : product?.fotos || []).filter(Boolean);
  const [img1, img2, logoImg] = await Promise.all([
    loadSafeImage(photoList[0]),
    loadSafeImage(photoList[1] || photoList[0]),
    loadSafeImage(logoUrl),
  ]);

  const title = (headline || product?.titulo || 'Peça Exclusiva em Impressão 3D').trim();
  const preco = Number(product?.preco || 0);
  const pixPrice = preco * 0.95;
  const variacoes = Array.isArray(product?.variacoes)
    ? product.variacoes.map((v) => v.nome).filter(Boolean)
    : [];
  const customScene2 = (
    scene2Text ||
    'Produção própria camada por camada com acabamento fino para transformar seu espaço ou presentear com criatividade.'
  ).trim();

  const slides = [];

  // ── SLIDE 1: CAPA FULL-BLEED EDITORIAL ───────────────────────────────────
  {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const { isLightTop } = drawFullBleedSmartPhoto(ctx, img1, W, H, {
      zoom: 1.0,
      topSafe: 0.08,
      bottomSafe: 0.25,
    });
    drawEditorialScrim(ctx, W, H, theme, 0.56);
    drawTopPillAndLogo(ctx, W, logoImg, badgeTop, isLightTop, theme);

    // Barra vertical de destaque editorial
    const textX = 58;
    const textMaxW = W - 116;
    ctx.fillStyle = theme.accent;
    drawRoundRect(ctx, textX, H - 318, 96, 8, 4);
    ctx.fill();

    // Título editorial grande
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 56px Inter, sans-serif';
    ctx.textAlign = 'left';
    const lines = wrapTextLines(ctx, title, textMaxW, 2);
    let ty = H - 246;
    lines.forEach((ln) => {
      ctx.fillText(ln, textX, ty);
      ty += 66;
    });

    // Subtítulo limpo
    ctx.fillStyle = theme.textSub;
    ctx.font = '600 28px Inter, sans-serif';
    const sub1 =
      scene1Sub.trim() ||
      (showPrice && preco > 0
        ? `A partir de ${fmtBRL(pixPrice)} no Pix (5% OFF) • Envio p/ todo o Brasil`
        : 'Design exclusivo em impressão 3D • Conheça mais no nosso site');
    const subLines = wrapTextLines(ctx, sub1, textMaxW, 2);
    subLines.forEach((ln, i) => ctx.fillText(ln, textX, ty + 8 + i * 36));

    // Rodapé
    drawDotsIndicator(ctx, W, H - 46, 0, 3, theme);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 24px Inter, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('Arraste para ver mais 👉', W - 52, H - 38);

    const blob = await canvasToBlob(canvas);
    slides.push({
      index: 1,
      label: 'Slide 1 — Capa (4:5)',
      filename: `AM3D_${product?.ft_id || 'post'}_carrossel_1_capa.png`,
      dataUrl: canvas.toDataURL('image/png'),
      blob,
    });
  }

  // ── SLIDE 2: DETALHE FULL-BLEED + MENSAGEM / OFERTA ─────────────────────
  {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const { isLightTop } = drawFullBleedSmartPhoto(ctx, img2, W, H, {
      zoom: photoList.length >= 2 ? 1.0 : 1.12,
      topSafe: 0.08,
      bottomSafe: 0.30,
    });
    drawEditorialScrim(ctx, W, H, theme, 0.50);
    drawTopPillAndLogo(
      ctx,
      W,
      logoImg,
      showPrice ? '🔥 CONDIÇÃO ESPECIAL NO SITE' : '✨ FEITO NOS MÍNIMOS DETALHES',
      isLightTop,
      theme
    );

    const textX = 58;
    const textMaxW = W - 116;

    if (variacoes.length > 0) {
      ctx.font = '700 24px Inter, sans-serif';
      const varTxt = `🎨 Cores disponíveis: ${variacoes.slice(0, 4).join(' • ')}`;
      ctx.fillStyle = '#e9d5ff';
      ctx.textAlign = 'left';
      ctx.fillText(varTxt, textX, H - 340);
    }

    if (showPrice && preco > 0) {
      drawRoundRect(ctx, textX, H - 310, textMaxW, 198, 28);
      ctx.fillStyle = theme.pixBg;
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = '700 24px Inter, sans-serif';
      ctx.fillText('5% OFF NO PIX DIRETO NO SITE', W / 2, H - 262);
      ctx.font = '900 72px Inter, sans-serif';
      ctx.fillText(fmtBRL(pixPrice), W / 2, H - 186);
      ctx.font = '600 25px Inter, sans-serif';
      ctx.fillStyle = '#ecfdf5';
      ctx.fillText(`ou ${fmtBRL(preco)} no cartão • Pronta entrega`, W / 2, H - 138);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 38px Inter, sans-serif';
      ctx.textAlign = 'left';
      const s2Lines = wrapTextLines(ctx, customScene2, textMaxW, 4);
      let sy = H - 295;
      s2Lines.forEach((ln) => {
        ctx.fillText(ln, textX, sy);
        sy += 50;
      });
    }

    drawDotsIndicator(ctx, W, H - 46, 1, 3, theme);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 24px Inter, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('Acesse o site 👉', W - 52, H - 38);

    const blob = await canvasToBlob(canvas);
    slides.push({
      index: 2,
      label: 'Slide 2 — Destaque (4:5)',
      filename: `AM3D_${product?.ft_id || 'post'}_carrossel_2_destaque.png`,
      dataUrl: canvas.toDataURL('image/png'),
      blob,
    });
  }

  // ── SLIDE 3: LOGO OFICIAL A&M 3D + SITE aem3d.com.br ────────────────────
  const slide3 = await generateBrandClosingSlide({
    product,
    scene3Text,
    logoUrl,
    themeKey,
    igUsername,
    width: W,
    height: H,
  });
  slides.push(slide3);

  return slides;
}

// ============================================================================
// 2. ARTE ÚNICA FULL-BLEED (STORY 1080x1920 OU FEED 1080x1350)
// ============================================================================
export async function generateSingleArt({
  product,
  headline,
  scene2Text = '',
  showPrice = false,
  format = 'story',
  photos = [],
  logoUrl = '/logo.png',
  themeKey = 'dark_premium',
  igUsername = 'aem3d_',
}) {
  const theme = CREATIVE_THEMES[themeKey] || CREATIVE_THEMES.dark_premium;
  const isStory = format === 'story';
  const W = 1080;
  const H = isStory ? 1920 : 1350;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const photoList = (photos.length > 0 ? photos : product?.fotos || []).filter(Boolean);
  const [prodImg, logoImg] = await Promise.all([
    loadSafeImage(photoList[0]),
    loadSafeImage(logoUrl),
  ]);

  const { isLightTop } = drawFullBleedSmartPhoto(ctx, prodImg, W, H, {
    zoom: 1.0,
    topSafe: isStory ? 0.09 : 0.08,
    bottomSafe: isStory ? 0.28 : 0.26,
  });
  drawEditorialScrim(ctx, W, H, theme, isStory ? 0.56 : 0.54);
  drawTopPillAndLogo(ctx, W, logoImg, '✨ A&M 3D • IMPRESSÃO 3D', isLightTop, theme);

  const textX = 60;
  const textMaxW = W - 120;
  const title = (headline || product?.titulo || '').trim();

  ctx.fillStyle = theme.accent;
  drawRoundRect(ctx, textX, H - (isStory ? 480 : 340), 96, 8, 4);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${isStory ? 60 : 54}px Inter, sans-serif`;
  ctx.textAlign = 'left';
  const lines = wrapTextLines(ctx, title, textMaxW, 2);
  let ty = H - (isStory ? 404 : 268);
  lines.forEach((ln) => {
    ctx.fillText(ln, textX, ty);
    ty += isStory ? 72 : 64;
  });

  const preco = Number(product?.preco || 0);
  if (showPrice && preco > 0) {
    const pixVal = preco * 0.95;
    drawRoundRect(ctx, textX, ty + 16, textMaxW, 118, 24);
    ctx.fillStyle = theme.pixBg;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '900 46px Inter, sans-serif';
    ctx.fillText(`${fmtBRL(pixVal)} no Pix (5% OFF)`, W / 2, ty + 72);
    ctx.font = '600 24px Inter, sans-serif';
    ctx.fillStyle = '#ecfdf5';
    ctx.fillText(`ou ${fmtBRL(preco)} no cartão • Pronta entrega`, W / 2, ty + 112);
  } else {
    ctx.fillStyle = theme.textSub;
    ctx.font = `600 ${isStory ? 32 : 28}px Inter, sans-serif`;
    const subLines = wrapTextLines(
      ctx,
      scene2Text || 'Conheça esse e outros modelos exclusivos no nosso site oficial!',
      textMaxW,
      2
    );
    subLines.forEach((ln, idx) => ctx.fillText(ln, textX, ty + 16 + idx * (isStory ? 42 : 36)));
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${isStory ? 32 : 26}px Inter, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(`🛍️ aem3d.com.br   •   📸 @${igUsername || 'aem3d_'}`, textX, H - (isStory ? 96 : 44));

  const blob = await canvasToBlob(canvas);
  return {
    dataUrl: canvas.toDataURL('image/png'),
    blob,
    filename: `AM3D_${product?.ft_id || 'arte'}_${format}.png`,
  };
}

// ============================================================================
// 3. VÍDEO REELS ANIMADO FULL-BLEED (9:16 • 720x1280 • 12s • GRÁTIS)
// ============================================================================
export async function generateReelsVideo({
  product,
  headline,
  scene1Sub = '',
  scene2Text = '',
  scene3Text = '',
  showPrice = false,
  badgeTop = '✨ IMPRESSÃO 3D EXCLUSIVA',
  photos = [],
  logoUrl = '/logo.png',
  themeKey = 'dark_premium',
  igUsername = 'aem3d_',
  audioTrackKey = 'none',
  customAudioFile = null,
  audioVolume = 0.78,
  onProgress = () => {},
}) {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('Seu navegador não suporta gravação de vídeo (use Chrome ou Edge atualizado).');
  }

  const theme = CREATIVE_THEMES[themeKey] || CREATIVE_THEMES.dark_premium;
  const W = 720;
  const H = 1280;
  const FPS = 30;
  const DURATION_MS = 12000;

  // Abre AudioContext logo no clique do usuário (antes dos awaits) para o navegador não bloquear
  const wantsAudio = Boolean(audioTrackKey && audioTrackKey !== 'none' && (audioTrackKey !== 'custom' || customAudioFile));
  const AudioCtx = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
  let audioCtx = null;
  let audioDest = null;
  if (wantsAudio && AudioCtx) {
    try {
      audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      audioDest = audioCtx.createMediaStreamDestination();
    } catch (e) {
      console.warn('[ReelsAudio] Falha ao iniciar AudioContext:', e);
      audioCtx = null;
      audioDest = null;
    }
  }

  const photoList = (photos.length > 0 ? photos : product?.fotos || []).filter(Boolean);
  const [img1, img2, logoImg] = await Promise.all([
    loadSafeImage(photoList[0]),
    loadSafeImage(photoList[1] || photoList[0]),
    loadSafeImage(logoUrl),
  ]);

  const title = (headline || product?.titulo || 'Peça Exclusiva 3D').trim();
  const sub1 = (scene1Sub || 'Design exclusivo em impressão 3D • A&M 3D').trim();
  const customScene2 = (
    scene2Text ||
    'Produção própria camada por camada com acabamento fino para destacar o seu ambiente.'
  ).trim();
  const customScene3 = (scene3Text || 'Conheça esse e outros modelos no site!').trim();
  const preco = Number(product?.preco || 0);
  const pixPrice = preco * 0.95;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Pré-decodifica áudio customizado (se escolhido) antes de iniciar o gravador
  let hasActiveAudio = false;
  if (audioCtx && audioDest) {
    try {
      if (audioTrackKey === 'custom' && customAudioFile) {
        await scheduleCustomAudioFile(audioCtx, audioDest, customAudioFile, DURATION_MS / 1000, audioVolume);
        hasActiveAudio = true;
      } else if (audioTrackKey && audioTrackKey !== 'none') {
        scheduleProceduralTrack(audioCtx, audioDest, audioTrackKey, DURATION_MS / 1000, audioVolume);
        hasActiveAudio = true;
      }
    } catch (e) {
      console.warn('[ReelsAudio] Falha ao preparar trilha, seguindo mudo:', e);
      hasActiveAudio = false;
    }
  }

  const mimeCandidates = hasActiveAudio
    ? [
        { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
        { mime: 'video/mp4', ext: 'mp4' },
        { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
        { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
        { mime: 'video/webm', ext: 'webm' },
      ]
    : [
        { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
        { mime: 'video/mp4', ext: 'mp4' },
        { mime: 'video/webm;codecs=vp9', ext: 'webm' },
        { mime: 'video/webm;codecs=vp8', ext: 'webm' },
        { mime: 'video/webm', ext: 'webm' },
      ];
  const chosen = mimeCandidates.find((c) => MediaRecorder.isTypeSupported(c.mime)) || {
    mime: '',
    ext: 'webm',
  };

  const canvasStream = canvas.captureStream(FPS);
  const stream = hasActiveAudio && audioDest
    ? new MediaStream([...canvasStream.getVideoTracks(), ...audioDest.stream.getAudioTracks()])
    : canvasStream;

  const recorderOpts = chosen.mime
    ? {
        mimeType: chosen.mime,
        videoBitsPerSecond: 4_500_000,
        ...(hasActiveAudio ? { audioBitsPerSecond: 128_000 } : {}),
      }
    : undefined;
  const recorder = recorderOpts ? new MediaRecorder(stream, recorderOpts) : new MediaRecorder(stream);

  const chunks = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const easeOutCubic = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);

  const renderFrame = (elapsedMs) => {
    const totalProgress = Math.min(1, elapsedMs / DURATION_MS);

    if (elapsedMs < 4000) {
      // CENA 1: PRODUTO INTEIRO FULL-BLEED COM ZOOM SUAVE
      const p = elapsedMs / 4000;
      const enter = easeOutCubic(Math.min(1, p * 3));
      const { isLightTop } = drawFullBleedSmartPhoto(ctx, img1, W, H, {
        zoom: 1.0 + p * 0.08,
        panY: -p * 10,
        topSafe: 0.09,
        bottomSafe: 0.28,
      });
      drawEditorialScrim(ctx, W, H, theme, 0.56);

      ctx.save();
      ctx.globalAlpha = enter;
      drawTopPillAndLogo(ctx, W, logoImg, badgeTop, isLightTop, theme);

      const tx = 44;
      const maxW = W - 88;
      ctx.fillStyle = theme.accent;
      drawRoundRect(ctx, tx, H - 332 + (1 - enter) * 20, 74, 6, 3);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 40px Inter, sans-serif';
      ctx.textAlign = 'left';
      const lines = wrapTextLines(ctx, title, maxW, 2);
      let ty = H - 274 + (1 - enter) * 20;
      lines.forEach((ln) => {
        ctx.fillText(ln, tx, ty);
        ty += 48;
      });

      ctx.fillStyle = theme.textSub;
      ctx.font = '600 22px Inter, sans-serif';
      wrapTextLines(ctx, sub1, maxW, 2).forEach((ln, i) => {
        ctx.fillText(ln, tx, ty + 8 + i * 30);
      });
      ctx.restore();
    } else if (elapsedMs < 8000) {
      // CENA 2: DETALHE FULL-BLEED + TEXTO DE DIVULGAÇÃO (OU PREÇO)
      const p = (elapsedMs - 4000) / 4000;
      const enter = easeOutCubic(Math.min(1, p * 3));
      const { isLightTop } = drawFullBleedSmartPhoto(ctx, img2, W, H, {
        zoom: photoList.length >= 2 ? 1.08 - p * 0.07 : 1.12 - p * 0.06,
        panX: p * 10,
        topSafe: 0.09,
        bottomSafe: 0.30,
      });
      drawEditorialScrim(ctx, W, H, theme, 0.52);

      ctx.save();
      ctx.globalAlpha = enter;
      drawTopPillAndLogo(
        ctx,
        W,
        logoImg,
        showPrice ? '🔥 5% OFF NO PIX' : '✨ DETALHES QUE ENCANTAM',
        isLightTop,
        theme
      );

      const tx = 44;
      const maxW = W - 88;

      if (showPrice && preco > 0) {
        drawRoundRect(ctx, tx, H - 305 + (1 - enter) * 22, maxW, 172, 22);
        ctx.fillStyle = theme.pixBg;
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.font = '700 18px Inter, sans-serif';
        ctx.fillText('OFERTA NO SITE (5% OFF NO PIX)', W / 2, H - 264 + (1 - enter) * 22);
        ctx.font = '900 50px Inter, sans-serif';
        ctx.fillText(fmtBRL(pixPrice), W / 2, H - 196 + (1 - enter) * 22);
        ctx.font = '600 19px Inter, sans-serif';
        ctx.fillStyle = '#ecfdf5';
        ctx.fillText(`ou ${fmtBRL(preco)} no cartão • Pronta entrega`, W / 2, H - 156 + (1 - enter) * 22);
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 30px Inter, sans-serif';
        ctx.textAlign = 'left';
        const s2Lines = wrapTextLines(ctx, customScene2, maxW, 4);
        let sy = H - 295 + (1 - enter) * 20;
        s2Lines.forEach((ln) => {
          ctx.fillText(ln, tx, sy);
          sy += 40;
        });
      }

      ctx.fillStyle = theme.textSub;
      ctx.font = '700 20px Inter, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`🛍️ aem3d.com.br  •  @${igUsername || 'aem3d_'}`, tx, H - 62);
      ctx.restore();
    } else {
      // CENA 3: ENCERRAMENTO DE MARCA COM LOGO OFICIAL A&M 3D + SITE
      const p = (elapsedMs - 8000) / 4000;
      const enter = easeOutCubic(Math.min(1, p * 2.8));
      paintBrandBg(ctx, W, H, theme);

      ctx.save();
      ctx.globalAlpha = enter;
      const sc = 0.90 + enter * 0.10;
      const cardW = 360 * sc;
      const cardH = 210 * sc;
      const cardX = (W - cardW) / 2;
      const cardY = 230 + (210 - cardH) / 2;

      drawRoundRect(ctx, cardX, cardY, cardW, cardH, 30);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      if (logoImg) {
        drawContainImage(ctx, logoImg, cardX + 26, cardY + 20, cardW - 52, cardH - 40);
      }

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 38px Inter, sans-serif';
      ctx.textAlign = 'center';
      const c3Lines = wrapTextLines(ctx, customScene3, W - 90, 2);
      let c3y = c3Lines.length > 1 ? 520 : 548;
      c3Lines.forEach((ln) => {
        ctx.fillText(ln, W / 2, c3y);
        c3y += 46;
      });

      ctx.fillStyle = theme.textSub;
      ctx.font = '600 23px Inter, sans-serif';
      ctx.fillText('Acesse nossa loja oficial no link da bio:', W / 2, 622);

      const btnW = 540;
      const btnH = 90;
      const btnX = (W - btnW) / 2;
      const btnY = 662;
      const btnGrad = ctx.createLinearGradient(btnX, btnY, btnX + btnW, btnY + btnH);
      btnGrad.addColorStop(0, theme.accent);
      btnGrad.addColorStop(1, theme.accent2);
      drawRoundRect(ctx, btnX, btnY, btnW, btnH, 45);
      ctx.fillStyle = btnGrad;
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 35px Inter, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('🛍️  aem3d.com.br', W / 2, btnY + btnH / 2);
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 23px Inter, sans-serif';
      ctx.fillText('✨ Impressão 3D  •  📦 Envio p/ todo o Brasil', W / 2, 825);
      ctx.fillStyle = theme.textSub;
      ctx.font = '800 25px Inter, sans-serif';
      ctx.fillText(`📸 @${igUsername || 'aem3d_'}`, W / 2, 888);
      ctx.restore();
    }

    // Barra discreta de progresso no topo
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(36, 18, W - 72, 4);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(36, 18, (W - 72) * totalProgress, 4);
  };

  const cleanupAudio = () => {
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  };

  return await new Promise((resolve, reject) => {
    recorder.onerror = (err) => {
      cleanupAudio();
      reject(err?.error || new Error('Erro durante a gravação do vídeo.'));
    };
    recorder.onstop = () => {
      cleanupAudio();
      const blob = new Blob(chunks, { type: chosen.mime || 'video/webm' });
      const url = URL.createObjectURL(blob);
      onProgress(100);
      const trackInfo = REELS_AUDIO_TRACKS[audioTrackKey] || REELS_AUDIO_TRACKS.none;
      resolve({
        blob,
        url,
        mimeType: blob.type,
        ext: chosen.ext,
        durationSec: Math.round(DURATION_MS / 1000),
        hasAudio: hasActiveAudio,
        audioTrackKey: hasActiveAudio ? audioTrackKey : 'none',
        audioTrackLabel: hasActiveAudio
          ? (audioTrackKey === 'custom' && customAudioFile?.name ? customAudioFile.name : trackInfo.shortLabel)
          : trackInfo.shortLabel,
        filename: `AM3D_${product?.ft_id || 'reels'}_reels.${chosen.ext}`,
      });
    };

    recorder.start(250);
    const startPerf = performance.now();
    const step = () => {
      const elapsed = performance.now() - startPerf;
      if (elapsed >= DURATION_MS) {
        renderFrame(DURATION_MS);
        onProgress(99);
        setTimeout(() => {
          if (recorder.state !== 'inactive') recorder.stop();
        }, 120);
        return;
      }
      renderFrame(elapsed);
      onProgress(Math.min(98, Math.round((elapsed / DURATION_MS) * 100)));
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

// ============================================================================
// OTIMIZADOR JPEG 88% + NORMALIZADOR DE PROPORÇÃO INSTAGRAM
// - Converte .webp / .png -> JPEG puro (obrigatório na Graph API do Instagram!)
// - Reduz ~1.5 MB PNG -> ~180 KB JPEG sem perda visível
// - Garante proporção 100% aceita pelo Instagram (4:5 = 0.80 até 1.91:1)
// ============================================================================
export async function convertImageToOptimizedJpegBlob(
  source,
  {
    maxWidth = 1080,
    maxHeight = 1920,
    quality = 0.88,
    exactSize = null, // ex: { width: 1080, height: 1350 } para todos os slides do carrossel terem exatamente 4:5
    enforceInstagramFeedRatio = false,
  } = {}
) {
  let objUrl = null;
  try {
    let imgSrc = source;
    if (source instanceof Blob) {
      objUrl = URL.createObjectURL(source);
      imgSrc = objUrl;
    }
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Falha ao carregar imagem para otimização.'));
      el.src = imgSrc;
    });

    const natW = img.naturalWidth || img.width || 1080;
    const natH = img.naturalHeight || img.height || 1350;

    if (exactSize && exactSize.width > 0 && exactSize.height > 0) {
      const outW = Math.round(exactSize.width);
      const outH = Math.round(exactSize.height);
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);

      // Center-cover suave (mantém a imagem em tela cheia sem distorcer)
      const coverScale = Math.max(outW / natW, outH / natH);
      const drawW = natW * coverScale;
      const drawH = natH * coverScale;
      const dx = (outW - drawW) / 2;
      const dy = (outH - drawH) / 2;
      ctx.drawImage(img, dx, dy, drawW, drawH);

      return await new Promise((resolve, reject) => {
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('Falha ao converter imagem para JPEG.'))),
          'image/jpeg',
          quality
        );
      });
    }

    const ratio = natW / natH;
    // Instagram Feed/Carousel exige estritamente entre 0.80 (4:5) e 1.91 (1.91:1)
    if (enforceInstagramFeedRatio && (ratio < 0.801 || ratio > 1.905)) {
      const targetRatio = ratio < 0.801 ? 0.8 : 1.9;
      const outW = 1080;
      const outH = Math.round(outW / targetRatio);
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      // Fundo suavizado com a própria imagem desfocada + imagem inteira centralizada (zero corte!)
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, outW, outH);
      ctx.save();
      ctx.filter = 'blur(26px) brightness(0.75)';
      const bgScale = Math.max(outW / natW, outH / natH) * 1.08;
      ctx.drawImage(img, (outW - natW * bgScale) / 2, (outH - natH * bgScale) / 2, natW * bgScale, natH * bgScale);
      ctx.restore();

      const fitScale = Math.min(outW / natW, outH / natH);
      const fw = natW * fitScale;
      const fh = natH * fitScale;
      ctx.drawImage(img, (outW - fw) / 2, (outH - fh) / 2, fw, fh);

      return await new Promise((resolve, reject) => {
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('Falha ao converter imagem para JPEG.'))),
          'image/jpeg',
          quality
        );
      });
    }

    const scale = Math.min(1, maxWidth / natW, maxHeight / natH);
    const outW = Math.max(1, Math.round(natW * scale));
    const outH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, 0, 0, outW, outH);

    return await new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Falha ao converter imagem para JPEG.'));
        },
        'image/jpeg',
        quality
      );
    });
  } finally {
    if (objUrl) URL.revokeObjectURL(objUrl);
  }
}

// ============================================================================
// EXPORTADOR DE FOTO BASE VERTICAL 9:16 (1080x1920) PARA MESHY IMAGE-TO-VIDEO
// Garante que o Seedance / Meshy gere o vídeo nativamente na vertical (Reels)!
// ============================================================================
export async function exportVerticalMeshyBasePhoto(imageUrl) {
  if (!imageUrl) throw new Error('Nenhuma foto selecionada para exportar.');
  const img = await loadSafeImage(imageUrl);
  if (!img) throw new Error('Não foi possível carregar a foto selecionada.');

  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Amostra cor média das bordas superior e inferior para extensão limpa sem tarja preta
  let topColor = '#f8fafc';
  let botColor = '#f1f5f9';
  try {
    const sample = document.createElement('canvas');
    sample.width = 24;
    sample.height = 24;
    const sctx = sample.getContext('2d');
    sctx.drawImage(img, 0, 0, 24, 24);
    const data = sctx.getImageData(0, 0, 24, 24).data;
    const avgRow = (y) => {
      let r = 0, g = 0, b = 0;
      for (let x = 0; x < 24; x++) {
        const idx = (y * 24 + x) * 4;
        r += data[idx];
        g += data[idx + 1];
        b += data[idx + 2];
      }
      return `rgb(${Math.round(r / 24)}, ${Math.round(g / 24)}, ${Math.round(b / 24)})`;
    };
    topColor = avgRow(1);
    botColor = avgRow(22);
  } catch {
    // fallback branco suave
  }

  // Se a imagem já for vertical (9:16 ou próxima), preenche cover limpo
  const ratio = img.width / Math.max(1, img.height);
  if (ratio <= 0.68) {
    const sc = Math.max(W / img.width, H / img.height);
    const dw = img.width * sc;
    const dh = img.height * sc;
    ctx.fillStyle = topColor;
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  } else {
    // Fundo gradiente harmonioso com a cor real das bordas + blur sutil da imagem ao fundo
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, topColor);
    bgGrad.addColorStop(0.5, topColor);
    bgGrad.addColorStop(1, botColor);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Desenha a foto inteira centralizada (sem cortar nenhum detalhe do produto!)
    const targetW = W;
    const targetH = Math.min(H * 0.72, Math.round(targetW / ratio));
    const finalW = Math.round(targetH * ratio);
    const dx = Math.round((W - finalW) / 2);
    const dy = Math.round((H - targetH) / 2);
    ctx.drawImage(img, dx, dy, finalW, targetH);

    // Suaviza levemente as junções superior e inferior para transição invisível pro Meshy
    const fadeH = 60;
    const topFade = ctx.createLinearGradient(0, dy, 0, dy + fadeH);
    topFade.addColorStop(0, topColor);
    topFade.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = topFade;
    ctx.fillRect(dx, dy, finalW, fadeH);

    const botFade = ctx.createLinearGradient(0, dy + targetH - fadeH, 0, dy + targetH);
    botFade.addColorStop(0, 'rgba(255,255,255,0)');
    botFade.addColorStop(1, botColor);
    ctx.fillStyle = botFade;
    ctx.fillRect(dx, dy + targetH - fadeH, finalW, fadeH);
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error('Falha ao gerar foto 9:16.'));
        resolve(blob);
      },
      'image/jpeg',
      0.94
    );
  });
}

// ============================================================================
// IMPORTADOR DE VÍDEO EXTERNO (MESHY .MP4) + ENCERRAMENTO OFICIAL A&M 3D (+3s)
// ============================================================================
export async function composeMeshyVideoWithOutro({
  videoFile,
  product,
  scene3Text = 'Conheça esse e outros modelos no site!',
  logoUrl = '/logo.png',
  themeKey = 'dark_premium',
  igUsername = 'aem3d_',
  addOutro = true,
  audioTrackKey = 'none',
  customAudioFile = null,
  audioVolume = 0.78,
  onProgress = () => {},
}) {
  if (!videoFile) throw new Error('Selecione um arquivo de vídeo (.mp4 ou .webm) do Meshy.');

  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('Seu navegador não suporta composição de vídeo (use Chrome ou Edge).');
  }

  const theme = CREATIVE_THEMES[themeKey] || CREATIVE_THEMES.dark_premium;
  const W = 720;
  const H = 1280;
  const FPS = 30;
  const OUTRO_MS = addOutro ? 3200 : 0;

  const srcUrl = URL.createObjectURL(videoFile);
  const videoEl = document.createElement('video');
  videoEl.src = srcUrl;
  videoEl.playsInline = true;
  videoEl.crossOrigin = 'anonymous';

  const [logoImg] = await Promise.all([
    loadSafeImage(logoUrl),
    new Promise((resolve, reject) => {
      videoEl.onloadedmetadata = () => resolve();
      videoEl.onerror = () => reject(new Error('Não foi possível ler o arquivo de vídeo selecionado.'));
    }),
  ]);

  const srcW = videoEl.videoWidth || W;
  const srcH = videoEl.videoHeight || H;
  const isWideVideo = srcW / Math.max(1, srcH) > 0.72;

  // Se já for vertical, sem encerramento e sem troca de trilha, usa o .mp4 original direto (zero reencode!)
  if (!isWideVideo && !addOutro && (!audioTrackKey || audioTrackKey === 'none')) {
    const ext = (videoFile.name?.split('.').pop() || 'mp4').toLowerCase();
    onProgress(100);
    return {
      blob: videoFile,
      url: srcUrl,
      mimeType: videoFile.type || 'video/mp4',
      ext,
      durationSec: Math.round(videoEl.duration || 6),
      hasAudio: true,
      audioTrackKey: 'none',
      audioTrackLabel: 'Original do Meshy',
      filename: `AM3D_${product?.ft_id || 'meshy'}_reels.${ext}`,
    };
  }

  const wantsSynthOrCustomAudio = Boolean(
    audioTrackKey && audioTrackKey !== 'none' && (audioTrackKey !== 'custom' || customAudioFile)
  );
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  let audioCtx = null;
  let audioDest = null;
  let hasActiveAudio = false;

  const rawDurMs = Math.round((videoEl.duration || 6) * 1000);
  const mainMs = Math.max(1500, Math.min(30000, rawDurMs));
  const totalMs = mainMs + OUTRO_MS;

  if (AudioCtx) {
    try {
      audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      audioDest = audioCtx.createMediaStreamDestination();
      if (wantsSynthOrCustomAudio) {
        videoEl.muted = true;
        if (audioTrackKey === 'custom' && customAudioFile) {
          await scheduleCustomAudioFile(audioCtx, audioDest, customAudioFile, totalMs / 1000, audioVolume);
          hasActiveAudio = true;
        } else if (audioTrackKey && audioTrackKey !== 'none') {
          scheduleProceduralTrack(audioCtx, audioDest, audioTrackKey, totalMs / 1000, audioVolume);
          hasActiveAudio = true;
        }
      } else {
        // Preserva o áudio original gerado pelo Meshy (silencioso nos alto-falantes, gravado direto no MediaStream!)
        videoEl.muted = false;
        const vidSource = audioCtx.createMediaElementSource(videoEl);
        vidSource.connect(audioDest);
        hasActiveAudio = true;
      }
    } catch {
      videoEl.muted = true;
      audioCtx = null;
      audioDest = null;
      hasActiveAudio = false;
    }
  } else {
    videoEl.muted = true;
  }

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const mimeCandidates = hasActiveAudio
    ? [
        { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
        { mime: 'video/mp4', ext: 'mp4' },
        { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
        { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
        { mime: 'video/webm', ext: 'webm' },
      ]
    : [
        { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
        { mime: 'video/mp4', ext: 'mp4' },
        { mime: 'video/webm;codecs=vp9', ext: 'webm' },
        { mime: 'video/webm;codecs=vp8', ext: 'webm' },
        { mime: 'video/webm', ext: 'webm' },
      ];
  const chosen = mimeCandidates.find((c) => MediaRecorder.isTypeSupported(c.mime)) || { mime: '', ext: 'webm' };

  const canvasStream = canvas.captureStream(FPS);
  const stream = hasActiveAudio && audioDest
    ? new MediaStream([...canvasStream.getVideoTracks(), ...audioDest.stream.getAudioTracks()])
    : canvasStream;

  const recorder = chosen.mime
    ? new MediaRecorder(stream, {
        mimeType: chosen.mime,
        videoBitsPerSecond: 5_000_000,
        ...(hasActiveAudio ? { audioBitsPerSecond: 128_000 } : {}),
      })
    : new MediaRecorder(stream);

  const chunks = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const easeOutCubic = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
  const customScene3 = (scene3Text || 'Conheça esse e outros modelos no site!').trim();

  const drawVideoCover = () => {
    const vw = videoEl.videoWidth || W;
    const vh = videoEl.videoHeight || H;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, H);

    if (isWideVideo) {
      // Modo Cinema Blur 9:16: preenche topo e base com o próprio vídeo desfocado + peça inteira nítida no centro sem cortar!
      const coverScale = Math.max(W / vw, H / vh);
      const cw = vw * coverScale;
      const ch = vh * coverScale;
      ctx.save();
      ctx.filter = 'blur(28px) brightness(0.65) saturate(1.12)';
      ctx.drawImage(videoEl, (W - cw) / 2 - 16, (H - ch) / 2 - 16, cw + 32, ch + 32);
      ctx.restore();

      // Vídeo original inteiro nítido ocupando 100% da largura (zero corte lateral!)
      const fitScale = Math.min(W / vw, (H * 0.78) / vh);
      const fw = Math.round(vw * fitScale);
      const fh = Math.round(vh * fitScale);
      const fx = Math.round((W - fw) / 2);
      const fy = Math.round((H - fh) / 2);

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 32;
      ctx.drawImage(videoEl, fx, fy, fw, fh);
      ctx.restore();

      // Selo discreto da marca no rodapé inferior (área segura do Reels)
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.font = '700 22px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`@${igUsername}  •  aem3d.com.br`, W / 2, H - 150);
      ctx.restore();
    } else {
      const scale = Math.max(W / vw, H / vh);
      const dw = vw * scale;
      const dh = vh * scale;
      ctx.drawImage(videoEl, (W - dw) / 2, (H - dh) / 2, dw, dh);
    }
  };

  // Pré-renderiza o mesmo Cartão Oficial Fixo A&M 3D em 9:16 para encerramento idêntico e ultra-fluido!
  const outroCanvas = document.createElement('canvas');
  outroCanvas.width = W;
  outroCanvas.height = H;
  paintBrandClosingCard(outroCanvas.getContext('2d'), W, H, { logoImg, igUsername });

  const drawOutroFrame = (outroElapsed) => {
    const p = Math.min(1, outroElapsed / Math.max(1, OUTRO_MS));
    const enter = easeOutCubic(Math.min(1, p * 2.8));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = enter;
    const sc = 0.96 + enter * 0.04;
    const dw = W * sc;
    const dh = H * sc;
    ctx.drawImage(outroCanvas, (W - dw) / 2, (H - dh) / 2, dw, dh);
    ctx.restore();
  };

  const cleanup = () => {
    videoEl.pause();
    URL.revokeObjectURL(srcUrl);
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  };

  return await new Promise((resolve, reject) => {
    recorder.onerror = (err) => {
      cleanup();
      reject(err?.error || new Error('Erro ao compor vídeo do Meshy.'));
    };
    recorder.onstop = () => {
      cleanup();
      const blob = new Blob(chunks, { type: chosen.mime || 'video/webm' });
      const url = URL.createObjectURL(blob);
      onProgress(100);
      const trackInfo = REELS_AUDIO_TRACKS[audioTrackKey] || REELS_AUDIO_TRACKS.none;
      resolve({
        blob,
        url,
        mimeType: blob.type,
        ext: chosen.ext,
        durationSec: Math.round(totalMs / 1000),
        hasAudio: hasActiveAudio,
        audioTrackKey: hasActiveAudio ? audioTrackKey : 'none',
        audioTrackLabel: hasActiveAudio
          ? (audioTrackKey === 'custom' && customAudioFile?.name ? customAudioFile.name : trackInfo.shortLabel)
          : 'Sem áudio (p/ Áudio Viral)',
        filename: `AM3D_${product?.ft_id || 'meshy'}_reels.${chosen.ext}`,
      });
    };

    videoEl.currentTime = 0;
    videoEl.play().catch(() => {});
    recorder.start(250);
    const startPerf = performance.now();

    const step = () => {
      const elapsed = performance.now() - startPerf;
      if (elapsed >= totalMs) {
        if (addOutro) drawOutroFrame(OUTRO_MS);
        onProgress(99);
        setTimeout(() => {
          if (recorder.state !== 'inactive') recorder.stop();
        }, 120);
        return;
      }

      if (elapsed < mainMs) {
        drawVideoCover();
      } else if (addOutro) {
        drawOutroFrame(elapsed - mainMs);
      }

      onProgress(Math.min(98, Math.round((elapsed / totalMs) * 100)));
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
