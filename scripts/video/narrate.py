"""Speaks the narration with Kokoro, an open speech model that runs locally.

    python narrate.py <clips.json> <output folder> <folder with kokoro-v1.0.onnx and voices-v1.0.bin>

clips.json is a list of {"id", "text", "voice", "speed"}. Every clip becomes one
WAV file named after a fingerprint of its content, so only changed lines are
spoken again. The durations are written to durations.json.
"""
import hashlib
import json
import os
import sys

import numpy as np
import soundfile
from kokoro_onnx import Kokoro

SILENCE = 0.004  # below this level a sample counts as silence
PADDING_S = 0.06


def trimmed(samples, rate):
    loud = np.flatnonzero(np.abs(samples) > SILENCE)
    if loud.size == 0:
        return samples
    padding = int(PADDING_S * rate)
    return samples[max(0, loud[0] - padding) : loud[-1] + padding]


def main(clips_path, output, models):
    with open(clips_path) as file:
        clips = json.load(file)
    os.makedirs(output, exist_ok=True)
    voice_model = None
    durations = {}
    for clip in clips:
        spoken = f'{clip["text"]}|{clip["voice"]}|{clip["speed"]}'
        path = os.path.join(output, hashlib.sha256(spoken.encode()).hexdigest()[:16] + '.wav')
        if not os.path.exists(path):
            voice_model = voice_model or Kokoro(os.path.join(models, 'kokoro-v1.0.onnx'), os.path.join(models, 'voices-v1.0.bin'))
            language = 'en-gb' if clip['voice'].startswith('b') else 'en-us'
            samples, rate = voice_model.create(clip['text'], voice=clip['voice'], speed=clip['speed'], lang=language)
            soundfile.write(path, trimmed(samples, rate), rate, subtype='PCM_16')
        info = soundfile.info(path)
        durations[clip['id']] = {'file': path, 'seconds': round(info.frames / info.samplerate, 3)}
    with open(clips_path.replace('.json', '.durations.json'), 'w') as file:
        json.dump(durations, file, indent=1)


if __name__ == '__main__':
    main(*sys.argv[1:4])
