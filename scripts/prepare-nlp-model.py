"""Package Korean vocabulary and quantized rows from a pinned Model2Vec model."""

import argparse
import hashlib
import json
import mmap
import re
import string
import struct
from pathlib import Path


REVISION = "73908c3438cf03b6a01bcb9611d62b23d0726f08"
SHA256 = {
    "tokenizer.json": "19f1909063da3cfe3bd83a782381f040dccea475f4816de11116444a73e1b6a1",
    "model.safetensors": "14b5eb39cb4ce5666da8ad1f3dc6be4346e9b2d601c073302fa0a31bf7943397",
}
OUTPUT = Path(__file__).resolve().parent.parent / "web/assets/nlp/potion-ko-i8-73908c3.bin"
HANGUL = re.compile(r"▁?[\u1100-\u11ff\u3130-\u318f\ua960-\ua97f\uac00-\ud7a3\ud7b0-\ud7ff]+")
DIGITS = re.compile(r"▁?[0-9]{1,4}")
LATIN = re.compile(r"▁?[a-zA-Z]{1,18}")
PUNCTUATION = set(string.punctuation + "。、·…“”‘’「」")
FLOAT_ROW = struct.Struct("<256f")
INT_ROW = struct.Struct("<256b")


def verified_source(directory, name):
    path = directory / name
    with path.open("rb") as source:
        digest = hashlib.file_digest(source, "sha256").hexdigest()
    if digest != SHA256[name]:
        raise ValueError(f"Unexpected SHA-256 for {name} at revision {REVISION}")
    return path


def select_vocabulary(vocabulary):
    kept_latin = 0
    for index, (piece, score) in enumerate(vocabulary):
        is_essential = (
            piece == "▁"
            or HANGUL.fullmatch(piece)
            or DIGITS.fullmatch(piece)
            or piece.removeprefix("▁") in PUNCTUATION
        )
        if is_essential:
            yield index, piece, score
        elif kept_latin < 1024 and LATIN.fullmatch(piece):
            yield index, piece, score
            kept_latin += 1


def package(source_directory, output_path):
    tokenizer_path = verified_source(source_directory, "tokenizer.json")
    model_path = verified_source(source_directory, "model.safetensors")
    tokenizer = json.loads(tokenizer_path.read_text(encoding="utf-8"))["model"]
    if tokenizer["type"] != "Unigram":
        raise ValueError("Expected the source model's Unigram tokenizer")

    rows = list(select_vocabulary(tokenizer["vocab"]))
    header = json.dumps(
        {
            "revision": REVISION,
            "dimensions": 256,
            "tokens": [[piece, round(score, 6)] for _, piece, score in rows],
        },
        ensure_ascii=False,
        separators=(",", ":"),
    ).encode("utf-8")
    scales = bytearray()
    embeddings = bytearray()
    with model_path.open("rb") as source, mmap.mmap(source.fileno(), 0, access=mmap.ACCESS_READ) as model:
        (header_size,) = struct.unpack_from("<Q", model)
        matrix_start = 8 + header_size
        tensor = json.loads(model[8:matrix_start])["embeddings"]
        byte_length = len(tokenizer["vocab"]) * FLOAT_ROW.size
        if tensor != {
            "dtype": "F32",
            "shape": [len(tokenizer["vocab"]), 256],
            "data_offsets": [0, byte_length],
        } or matrix_start + byte_length != len(model):
            raise ValueError("Unexpected source embedding matrix")

        for index, _, _ in rows:
            row = FLOAT_ROW.unpack_from(model, matrix_start + index * FLOAT_ROW.size)
            scale = max(map(abs, row)) / 127 or 1
            scales.extend(struct.pack("<f", scale))
            embeddings.extend(INT_ROW.pack(*(round(value / scale) for value in row)))

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("wb") as output:
        output.write(b"BAMTNLP7")
        output.write(struct.pack("<I", len(header)))
        output.write(header)
        output.write(scales)
        output.write(embeddings)
    print(f"{len(rows):,} tokens, {output_path.stat().st_size:,} bytes, {output_path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Directory with the two unchanged upstream files")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    package(args.source, args.output)
