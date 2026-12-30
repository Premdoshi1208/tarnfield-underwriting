"""Speaks the narration with Chatterbox TTS (voice cloning from Prem's Voice Memo) or Kokoro.

    python narrate.py <clips.json> <output folder> <models folder>

clips.json is a list of {"id", "text", "voice", "speed"}. Every clip becomes one
WAV file named after a fingerprint of its content, so only changed lines are
spoken again. The durations are written to durations.json.
"""
import hashlib
import json
import os
import re
import sys
import time

import numpy as np
import soundfile

SILENCE = 0.006  # below this level a sample counts as silence
PADDING_S = 0.04
PAUSE_S = 0.15


def trimmed(samples, rate):
    loud = np.flatnonzero(np.abs(samples) > SILENCE)
    if loud.size == 0:
        return samples
    padding = int(PADDING_S * rate)
    return samples[max(0, loud[0] - padding) : min(len(samples), loud[-1] + padding)]


def load_chatterbox(models_dir):
    import mlx.core as mx
    from mlx_audio.tts.utils import load_model

    mx.set_cache_limit(400 * 1024 * 1024)
    model = load_model('mlx-community/chatterbox-fp16')
    ref_path = os.path.join(models_dir, 'prem_ref.wav')
    ref_wav, sr = soundfile.read(ref_path, dtype='float32')
    conds = model.prepare_conditionals(mx.array(ref_wav), sr, exaggeration=0.35)
    return mx, model, conds


def synthesize_chatterbox(mx, model, conds, text):
    rate = model.sample_rate
    pause = np.zeros(int(PAUSE_S * rate), dtype=np.float32)
    sentences = [s.strip() for s in re.split(r'(?<=[.!?])\s+', text.strip()) if s.strip()]
    parts = []
    for idx, sentence in enumerate(sentences):
        mx.random.seed(42 + idx)
        max_tokens = max(140, min(450, int(len(sentence) * 3.2)))
        res = list(
            model.generate(
                sentence,
                conds=conds,
                exaggeration=0.35,
                cfg_weight=0.5,
                temperature=0.72,
                repetition_penalty=1.2,
                max_new_tokens=max_tokens,
                verbose=False,
            )
        )[0]
        seg = np.asarray(res.audio, dtype=np.float32).reshape(-1)
        seg = trimmed(seg, rate)
        if seg.size > 0:
            peak = float(np.max(np.abs(seg)))
            if peak > 0.01:
                seg = seg * (0.88 / peak)
            parts.append(seg)
            parts.append(pause)
    mx.clear_cache()
    samples = np.concatenate(parts[:-1]) if parts else pause
    return samples, rate


def main(clips_path, output, models):
    with open(clips_path) as file:
        clips = json.load(file)
    os.makedirs(output, exist_ok=True)
    chatterbox_state = None
    kokoro_model = None
    durations = {}
    for index, clip in enumerate(clips, 1):
        voice = clip.get('voice', 'chatterbox')
        spoken = f'{clip["text"]}|{voice}|prem_ref_v1'
        path = os.path.join(output, hashlib.sha256(spoken.encode()).hexdigest()[:16] + '.wav')
        if not os.path.exists(path):
            t0 = time.time()
            if voice == 'chatterbox':
                if chatterbox_state is None:
                    chatterbox_state = load_chatterbox(models)
                mx, model, conds = chatterbox_state
                samples, rate = synthesize_chatterbox(mx, model, conds, clip['text'])
            else:
                from kokoro_onnx import Kokoro

                kokoro_model = kokoro_model or Kokoro(
                    os.path.join(models, 'kokoro-v1.0.onnx'),
                    os.path.join(models, 'voices-v1.0.bin'),
                )
                language = 'en-gb' if voice.startswith('b') else 'en-us'
                samples, rate = kokoro_model.create(clip['text'], voice=voice, speed=clip['speed'], lang=language)
                samples = trimmed(samples, rate)
            soundfile.write(path, samples, rate, subtype='PCM_16')
            elapsed = round(time.time() - t0, 1)
            dur = round(len(samples) / rate, 2)
            print(f'[{index}/{len(clips)}] {clip["id"]}: {dur}s audio in {elapsed}s', flush=True)
        info = soundfile.info(path)
        durations[clip['id']] = {'file': path, 'seconds': round(info.frames / info.samplerate, 3)}
    with open(clips_path.replace('.json', '.durations.json'), 'w') as file:
        json.dump(durations, file, indent=1)


if __name__ == '__main__':
    main(*sys.argv[1:4])
