"""Offline MLX inference for reference-based speech. One local model per process."""
import base64
import json
import math
import re
import sys
import wave
from pathlib import Path

replies = sys.stdout
sys.stdout = sys.stderr

import mlx.core as mx
import numpy as np
from mlx_audio.tts.utils import load_model
from scipy.signal import resample_poly


def reference(path, rate):
    # Studio references are local PCM files. Convert before inference to avoid
    # rebuilding a large MLX resampling kernel for every sentence.
    with wave.open(path, "rb") as wav:
        if wav.getsampwidth() != 2:
            raise ValueError("Expected 16-bit PCM reference")
        sr = wav.getframerate()
        data = wav.readframes(min(wav.getnframes(), sr * 15))
        samples = np.frombuffer(data, dtype="<i2").astype(np.float32)
        samples = samples.reshape(-1, wav.getnchannels()).mean(axis=1) / 32768
    if sr != rate:
        g = math.gcd(sr, rate)
        samples = resample_poly(samples, rate // g, sr // g)
    return mx.array(samples)


def split_script(text):
    # VoxCPM2 has no internal sentence splitter. Bound the length of each call
    # even when the external API submits a long paragraph without punctuation.
    while len(text) > 100:
        cuts = list(re.finditer(r"[。！？.!?，,、\s]", text[:100]))
        at = cuts[-1].end() if cuts and cuts[-1].end() >= 35 else 100
        yield text[:at]
        text = text[at:].lstrip()
    if text:
        yield text


def generate(request):
    text = request["text"]
    path = request.get("ref", {}).get("wav")
    if engine == "moss":
        codes = model.encode_reference_audio(
            reference(path, model.sample_rate), sample_rate=model.sample_rate,
            source=str(model_dir / "audio_tokenizer")
        )
        mx.eval(codes)
        mx.random.seed(request["seed"])
        yield from model.generate(text=text, prompt_audio_codes=codes)
    elif engine == "voxcpm2":
        ref = reference(path, model.sample_rate) if path else None
        for chunk in split_script(text):
            yield from model.generate(
                text=chunk, ref_audio=ref, instruct=request.get("instruct") or request.get("design"),
                inference_timesteps=10, max_tokens=max(125, len(chunk) * 8),
            )
    else:
        raise ValueError("Unknown model")


def speak(request):
    parts = []
    for result in generate(request):
        samples = np.asarray(result.audio).squeeze()
        if samples.ndim == 2 and samples.shape[-1] == 2:
            samples = samples.mean(axis=1)
        if samples.ndim != 1 or not samples.size or not np.isfinite(samples).all():
            raise ValueError("Invalid audio")
        parts.append((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
    return base64.b64encode(b"".join(parts)).decode("ascii")


for line in sys.stdin:
    request = {}
    try:
        request = json.loads(line)
        if request["op"] == "load":
            engine = request["engine"]
            model_dir = Path(request["model"])
            model = load_model(str(model_dir))
            result = {}
        elif request["op"] == "speak":
            result = {"pcm16": speak(request), "sampleRate": model.sample_rate}
        else:
            raise ValueError("Unknown request")
        response = {"ok": True, **result}
    except Exception as error:
        response = {"ok": False, "error": f"{type(error).__name__}: {error}"}
    replies.write(json.dumps({"id": request.get("id"), **response}) + "\n")
    replies.flush()
