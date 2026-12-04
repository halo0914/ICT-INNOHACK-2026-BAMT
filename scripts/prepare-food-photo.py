"""Crop a licensed source and encode a local WebP derivative for the food library."""

import argparse
from pathlib import Path

from PIL import Image, ImageEnhance, ImageOps


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--size", nargs=2, type=int, required=True, metavar=("WIDTH", "HEIGHT"))
    parser.add_argument("--center", nargs=2, type=float, default=(0.5, 0.5), metavar=("X", "Y"))
    parser.add_argument("--box", nargs=4, type=float, metavar=("LEFT", "TOP", "RIGHT", "BOTTOM"))
    parser.add_argument("--matte", help="Optional neutral frame color when cropping would clip the food")
    parser.add_argument("--saturation", type=float, default=1)
    parser.add_argument("--brightness", type=float, default=1)
    parser.add_argument("--quality", type=int, default=83)
    args = parser.parse_args()

    with Image.open(args.source) as source:
        image = ImageOps.exif_transpose(source).convert("RGB")
        if args.box:
            left, top, right, bottom = args.box
            image = image.crop((round(left * image.width), round(top * image.height),
                                round(right * image.width), round(bottom * image.height)))
        if args.matte:
            image = ImageOps.pad(image, args.size, method=Image.Resampling.LANCZOS, color=args.matte)
        else:
            image = ImageOps.fit(image, args.size, method=Image.Resampling.LANCZOS, centering=args.center)
        image = ImageEnhance.Color(image).enhance(args.saturation)
        image = ImageEnhance.Brightness(image).enhance(args.brightness)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        image.save(args.output, "WEBP", quality=args.quality, method=6)


if __name__ == "__main__":
    main()
