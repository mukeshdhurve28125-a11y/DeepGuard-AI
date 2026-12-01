
from pathlib import Path
from PIL import Image, ImageDraw

SOURCE = Path("training/model_output/error_analysis_full")
OUTPUT = SOURCE / "contact_sheets"

OUTPUT.mkdir(parents=True, exist_ok=True)

for folder in sorted(SOURCE.glob("video_*")):

    if not folder.is_dir():
        continue

    files = sorted(folder.glob("frame_*.jpg"))

    if not files:
        continue

    thumb_w = 320
    thumb_h = 220
    columns = 5
    rows = 2
    gap = 12
    title_h = 35

    sheet = Image.new(
        "RGB",
        (
            columns * thumb_w + (columns + 1) * gap,
            rows * (thumb_h + title_h) + (rows + 1) * gap
        ),
        "white"
    )

    draw = ImageDraw.Draw(sheet)

    for i, file in enumerate(files[:10]):

        image = Image.open(file).convert("RGB")
        image.thumbnail((thumb_w, thumb_h))

        col = i % columns
        row = i // columns

        x = gap + col * (thumb_w + gap)
        y = gap + row * (thumb_h + title_h + gap)

        draw.text(
            (x, y),
            f"Frame {i + 1}",
            fill="black"
        )

        sheet.paste(image, (x, y + title_h))

    output_file = OUTPUT / f"{folder.name}.jpg"
    sheet.save(output_file, quality=95)

    print("Created:", output_file)

print("\n===== CONTACT SHEETS COMPLETE =====")
print("Output:", OUTPUT.resolve())
