"""
SKM POS — 1-Click Khmer Speaker Box Audio Pack Generator (29 MP3 files)
Uses Microsoft Edge Neural Khmer Voice (km-KH-SreymomNeural — Female, clear like ABA Speaker Box).
Run via RUN_MAKE_KHMER_AUDIO.bat or: python generate_khmer_voice_pack.py
Output folder: ./audio/km/*.mp3 (Upload this folder to GitHub Pages root!)
"""
import asyncio
import os
import edge_tts

VOICE = "km-KH-SreymomNeural"  # Change to "km-KH-PisethNeural" for Male voice
RATE = "+6%"                   # Slightly brisk, clear bank speaker pace
OUT_DIR = os.path.join("audio", "km")

CLIPS = {
    "received": "បានទទួលប្រាក់ចំនួន",
    "dollar": "ដុល្លារ",
    "cent": "សេន",
    "riel": "រៀល",
    "thankyou": "សូមអរគុណ",
    "0": "សូន្យ",
    "1": "មួយ",
    "2": "ពីរ",
    "3": "បី",
    "4": "បួន",
    "5": "ប្រាំ",
    "6": "ប្រាំមួយ",
    "7": "ប្រាំពីរ",
    "8": "ប្រាំបី",
    "9": "ប្រាំបួន",
    "10": "ដប់",
    "20": "ម្ភៃ",
    "30": "សាមសិប",
    "40": "សែសិប",
    "50": "ហាសិប",
    "60": "ហុកសិប",
    "70": "ចិតសិប",
    "80": "ប៉ែតសិប",
    "90": "កៅសិប",
    "100": "រយ",
    "1000": "ពាន់",
    "10000": "ម៉ឺន",
    "100000": "សែន",
    "1000000": "លាន",
}

async def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    print(f"Generating {len(CLIPS)} Khmer voice clips into ./{OUT_DIR}/ using {VOICE}...")
    for key, text in CLIPS.items():
        out_path = os.path.join(OUT_DIR, f"{key}.mp3")
        comm = edge_tts.Communicate(text, VOICE, rate=RATE)
        await comm.save(out_path)
        print(f"  [OK] {out_path} -> {text}")
    print("\nDone! Upload the 'audio' folder to your GitHub Pages root folder.")

if __name__ == "__main__":
    asyncio.run(main())
