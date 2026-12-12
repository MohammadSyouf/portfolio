"""Cut the raw ResilientNav-SIM captures (tools/.cache/simshots/, see record_shot.ps1) into the
portfolio's feature video: public/video/sim-tour.mp4 (muted H.264, 1280x720, 30 fps) and a
poster image. Each segment is a trimmed piece of one raw shot with a caption; the ResilientNav logo intro opens
it and an end card closes it ("SDK and CFG coming soon").

  tools/.venv/Scripts/python -I tools/sim_video/make_video.py [--ffmpeg PATH]

Needs Pillow (in tools/.venv) and ffmpeg. Fonts: Georgia and Consolas from C:/Windows/Fonts.
"""
import argparse, subprocess, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "tools/.cache/simshots"
WORK = ROOT / "tools/.cache/video"
OUT = ROOT / "public/video"
FONTS = Path("C:/Windows/Fonts")
W, H = 1920, 1080

# (raw shot, start s, duration s, label, caption)
SEGMENTS = [
    ("b_thun", 4, 8, "01 · Aircraft and terrain",
     "Fixed-wing and multirotor flights over real swisstopo terrain, flown by an integrated open-source autopilot."),
    ("g_planner", 0, 7, "02 · Environments",
     "Generated cities with traffic and pedestrians, warehouses, offices and factories. GNSS degrades in the street canyons."),
    ("g_planner", 10, 7, "03 · Mission planner",
     "Plan the route, then add zones and events: GNSS loss, spoofing, a street canyon."),
    ("c_denied", 24, 8, "04 · GNSS fault scenarios",
     "Signal loss and spoofing flown on schedule. The plots compare the truth with the estimate."),
    ("d_night", 10, 8, "05 · Time and weather",
     "Night, fog and rain, with lit traffic. Visibility changes what the sensors see."),
    ("e_lidar", 8, 8, "06 · Sensor models",
     "A lidar drawn live as it scans. Cameras, IMU, magnetometer, barometer and laser altimeter are modelled too."),
    ("f_cams", 12, 8, "07 · Cameras",
     "Up to six cameras with configurable mounts, shown live beside the flight view."),
    ("h_setup", 6, 5, "08 · Mission setup",
     "Choose the aircraft, payload, environment and faults, then check the setup before flying."),
    ("i_lab", 3, 4, "09 · Sensor and calibration lab",
     "Set what each sensor measures and how it errs. The bench plots are the models' own output, not an illustration."),
    ("i_lab", 12, 5, "09 · Sensor and calibration lab",
     "GNSS: error scatter, availability and the effect of a denial window."),
    ("i_lab", 20, 5, "09 · Sensor and calibration lab",
     "Magnetometer: the field over a turn, raw and corrected."),
    ("i_lab", 30, 4, "09 · Sensor and calibration lab",
     "Error model: noise, bias instability, scale factor and timing, per sensor."),
]
FADE = 0.35


def font(name, size):
    return ImageFont.truetype(str(FONTS / name), size)


def wrap(draw, text, fnt, width):
    lines, cur = [], ""
    for word in text.split():
        t = (cur + " " + word).strip()
        if draw.textlength(t, font=fnt) <= width:
            cur = t
        else:
            lines.append(cur)
            cur = word
    lines.append(cur)
    return lines


def caption_png(path, label, text):
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f_label, f_text = font("consola.ttf", 26), font("georgia.ttf", 34)
    lines = wrap(d, text, f_text, 1250)
    box_w, box_h = 1330, 62 + 46 * len(lines) + 20
    x0, y1 = 56, 1000
    y0 = y1 - box_h
    d.rounded_rectangle((x0, y0, x0 + box_w, y1), 8, fill=(14, 22, 32, 222))
    d.rectangle((x0, y0, x0 + 6, y1), fill=(214, 64, 52, 255))   # the drone's red, as the single accent
    d.text((x0 + 30, y0 + 16), label.upper(), font=f_label, fill=(168, 182, 196, 255))
    for i, ln in enumerate(lines):
        d.text((x0 + 30, y0 + 58 + 46 * i), ln, font=f_text, fill=(240, 243, 246, 255))
    im.save(path)


def card_png(path, kicker, title, sub):
    """A full-frame card. title and sub are lists of lines."""
    im = Image.new("RGB", (W, H), (20, 27, 36))
    d = ImageDraw.Draw(im)
    f_k, f_t, f_s = font("consola.ttf", 30), font("georgia.ttf", 104), font("georgia.ttf", 44)
    top = 330
    sub_y = top + 50 + 122 * len(title) + 20
    d.rectangle((160, top, 168, sub_y + 62 * len(sub)), fill=(214, 64, 52))
    d.text((200, top), kicker.upper(), font=f_k, fill=(168, 182, 196))
    for i, ln in enumerate(title):
        d.text((200, top + 50 + 122 * i), ln, font=f_t, fill=(240, 243, 246))
    for i, ln in enumerate(sub):
        d.text((200, sub_y + 62 * i), ln, font=f_s, fill=(196, 206, 216))
    im.save(path)


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        sys.exit(r.stderr[-1500:])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ffmpeg", default="D:/ResilientNav-SDK/resilientnav_film/tools/ffmpeg-9.0.2-full_build/bin/ffmpeg.exe")
    a = ap.parse_args()
    WORK.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    parts = []

    def encode(inputs, filt, dur, name):
        p = WORK / f"{name}.mp4"
        run([a.ffmpeg, "-y", "-loglevel", "error", *inputs, "-filter_complex", filt, "-map", "[o]", "-t", str(dur),
             "-r", "30", "-c:v", "libx264", "-preset", "slow", "-crf", "25", "-pix_fmt", "yuv420p", "-an", str(p)])
        parts.append(p)

    # Opening: the ResilientNav logo intro (resilientnav_film/scripts/render_logo_intro.py, 4.5 s, 24 fps).
    encode(["-i", str(Path(__file__).with_name("logo_intro_dark_1080p.mp4"))],
           f"[0:v]scale=1280:720,fade=t=out:st=4.1:d=0.4[o]", 4.5, "00_intro")

    for i, (raw, ss, dur, label, text) in enumerate(SEGMENTS, 1):
        cap = WORK / f"cap{i:02d}.png"
        caption_png(cap, label, text)
        filt = (f"[0:v]scale=1280:720,fade=t=in:d={FADE},fade=t=out:st={dur - FADE}:d={FADE}[v];"
                f"[1:v]scale=1280:720,format=rgba,fade=t=in:st=0.5:d=0.4:alpha=1,"
                f"fade=t=out:st={dur - 0.8}:d=0.4:alpha=1[c];[v][c]overlay=format=auto,format=yuv420p[o]")
        encode(["-ss", str(ss), "-t", str(dur), "-i", str(RAW / f"{raw}.mp4"), "-loop", "1", "-i", str(cap)],
               filt, dur, f"{i:02d}_{raw}")

    # End card
    card_png(WORK / "end.png", "Coming soon", ["ResilientNav-SDK", "and ResilientNav-CFG"],
             ["The navigation SDK and the strategy configurator", "are the next releases."])
    encode(["-loop", "1", "-i", str(WORK / "end.png")],
           "[0:v]scale=1280:720,fade=t=in:d=0.6,fade=t=out:st=4.4:d=0.6[o]", 5, "99_end")

    lst = WORK / "list.txt"
    lst.write_text("".join(f"file '{p.as_posix()}'\n" for p in parts))
    run([a.ffmpeg, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy",
         "-movflags", "+faststart", str(OUT / "sim-tour.mp4")])
    # Poster: the lab's IMU view is the most distinctive frame; the first segment is the fallback.
    run([a.ffmpeg, "-y", "-loglevel", "error", "-ss", "5", "-i", str(RAW / "g_planner.mp4"), "-frames:v", "1",
         "-vf", "scale=1280:720", "-q:v", "4", str(OUT / "sim-tour-poster.jpg")])
    mb = (OUT / "sim-tour.mp4").stat().st_size / 1e6
    print(f"sim-tour.mp4: {mb:.1f} MB")


if __name__ == "__main__":
    main()
