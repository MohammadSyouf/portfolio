"""Cut the raw ResilientNav-SIM captures (tools/.cache/simshots/, see record_shot.ps1) into the
portfolio's feature video: public/video/sim-tour.mp4 (muted H.264, 1280x864, 30 fps) and a poster.

Layout: the footage (1280x720) sits on top, untouched, and a caption band in the site's own
language (paper grey, Newsreader and IBM Plex Mono, the red used once) sits under it, so nothing
covers the simulator's HUD. The band carries a trajectory line with one waypoint per chapter, the
current one in red, like the page's waypoint rail. The ResilientNav logo intro opens the video and
a "coming soon" card for the SDK and the configurator closes it. Shots dissolve into each other.

  tools/.venv/Scripts/python -I tools/sim_video/make_video.py [--ffmpeg PATH]

Needs Pillow (in tools/.venv) and ffmpeg. The fonts in tools/sim_video/fonts/ are the site's own
(Newsreader instanced at weight 420, IBM Plex Mono; both SIL OFL), converted from the web fonts.
"""
import argparse, json, subprocess, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RAW = ROOT / "tools/.cache/simshots"
WORK = ROOT / "tools/.cache/video"
OUT = ROOT / "public/video"
W, H, BAND = 1280, 864, 144           # frame; footage is W x (H - BAND)
FOOT_H = H - BAND
PAPER, INK, HEATHER, STORM = "#dfe1e6", "#23262e", "#484959", "#8d94a7"
SIGNAL = "#8f223a"                     # the site's red on light grounds
NAVY, TEAL, TAGLINE = "#0a1d32", "#2cd3bd", "#9db0c5"   # the logo intro's own navy, teal and tagline grey
DISSOLVE = 0.4

CHAPTERS = ["Aircraft and terrain", "Environments", "Mission planner", "GNSS faults", "Weather and light",
            "Sensor models", "Cameras", "Mission setup", "Sensor mounting", "Calibration lab"]

# (raw shot, start s, duration s, chapter number 1-10, caption)
SEGMENTS = [
    ("b_thun", 4, 8, 1,
     "Fixed-wing and multirotor aircraft fly over real swisstopo terrain, under an integrated open-source autopilot."),
    ("g_planner", 0, 7, 2,
     "Generated cities with traffic and pedestrians, plus warehouses, offices and factories. GNSS degrades between the buildings."),
    ("g_planner", 10, 7, 3,
     "Plan the route, then place zones and events: a GNSS outage, a spoofing window, a street canyon."),
    ("c_denied", 24, 8, 4,
     "Signal loss and spoofing run on a schedule. Live plots set the true position against the estimate."),
    ("d_night", 10, 8, 5,
     "Night, fog and rain, with lit traffic. Poor visibility changes what the sensors can see."),
    ("e_lidar", 8, 8, 6,
     "A lidar draws its returns as it scans. The IMU, magnetometer, barometer and laser altimeter are modelled as well."),
    ("f_cams", 12, 8, 7,
     "Up to six cameras with configurable mounts, shown beside the flight view while it runs."),
    ("h_setup", 6, 5, 8,
     "Choose the aircraft, payload, environment and faults, and check the setup before the flight."),
    ("j_payload", 1, 7, 9,
     "Place each sensor on the aircraft's 3D model: its position, its orientation and how it really sits against the mount."),
    ("j_payload", 9, 6, 9,
     "The mounts set the lever arms and axes the simulation measures with, so installation errors can be tested."),
    ("i_lab", 3, 4, 10,
     "Set what each sensor measures and how it errs. The bench plots are the models' own output, not an illustration."),
    ("i_lab", 12, 5, 10,
     "GNSS: the error scatter, availability, and the effect of a denial window."),
    ("i_lab", 20, 5, 10,
     "Magnetometer: the field over a turn, raw and corrected."),
    ("i_lab", 30, 4, 10,
     "Error model: noise, bias instability, scale factor and timing, set per sensor."),
]


def font(name, size):
    return ImageFont.truetype(str(HERE / "fonts" / name), size)


def tracked(d, xy, text, fnt, fill, tracking):
    x, y = xy
    for ch in text:
        d.text((x, y), ch, font=fnt, fill=fill)
        x += d.textlength(ch, font=fnt) + tracking
    return x


def wrap(d, text, fnt, width):
    lines, cur = [], ""
    for word in text.split():
        t = (cur + " " + word).strip()
        if d.textlength(t, font=fnt) <= width:
            cur = t
        else:
            lines.append(cur)
            cur = word
    lines.append(cur)
    return lines


def band_png(path, chapter, text):
    """The caption band: a hairline, the trajectory line with one waypoint per chapter, a mono
    label, and the caption in Newsreader."""
    S = 2                                           # draw at 2x, then reduce, for clean edges
    im = Image.new("RGB", (W * S, BAND * S), PAPER)
    d = ImageDraw.Draw(im)
    pad, n = 48, len(CHAPTERS)
    d.rectangle((0, 0, W * S, 1 * S), fill=STORM)
    x0, x1, y = pad * S, (W - pad) * S, 27 * S
    xs = [x0 + (x1 - x0) * i // (n - 1) for i in range(n)]
    d.line((x0, y, x1, y), fill=STORM, width=int(1.5 * S))
    d.line((x0, y, xs[chapter - 1], y), fill=HEATHER, width=int(2 * S))
    for i, x in enumerate(xs, 1):
        if i < chapter:
            r = 4 * S
            d.ellipse((x - r, y - r, x + r, y + r), fill=HEATHER)
        elif i == chapter:
            r = 8 * S
            d.ellipse((x - r, y - r, x + r, y + r), fill=PAPER, outline=SIGNAL, width=2 * S)
            r = 4 * S
            d.ellipse((x - r, y - r, x + r, y + r), fill=SIGNAL)
        else:
            r = 4 * S
            d.ellipse((x - r, y - r, x + r, y + r), fill=PAPER, outline=STORM, width=int(1.5 * S))
    label = f"SIM {chapter:02d}/{n} · {CHAPTERS[chapter - 1].upper()}"
    tracked(d, (pad * S, 46 * S), label, font("IBMPlexMono-400.ttf", 15 * S), HEATHER, 1.6 * S)
    f_text = font("Newsreader-Regular.ttf", 29 * S)
    for i, ln in enumerate(wrap(d, text, f_text, (W - 2 * pad) * S)):
        d.text((pad * S, (70 + 35 * i) * S), ln, font=f_text, fill=INK)
    im.resize((W, BAND), Image.LANCZOS).save(path)


def end_card_png(path):
    im = Image.new("RGB", (W, H), NAVY)
    d = ImageDraw.Draw(im)
    top = 250
    d.rectangle((120, top, 124, top + 360), fill=TEAL)
    tracked(d, (156, top), "COMING SOON", font("IBMPlexMono-500.ttf", 20), TEAL, 3)
    f_t = font("Newsreader-Regular.ttf", 76)
    d.text((156, top + 50), "ResilientNav-SDK", font=f_t, fill="#eef0f3")
    d.text((156, top + 140), "and ResilientNav-CFG", font=f_t, fill="#eef0f3")
    f_s = font("Newsreader-Italic.ttf", 32)
    d.text((156, top + 270), "The navigation SDK and the strategy configurator", font=f_s, fill=TAGLINE)
    d.text((156, top + 316), "are the next releases.", font=f_s, fill=TAGLINE)
    im.save(path)


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        sys.exit(r.stderr[-1800:])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ffmpeg", default="D:/ResilientNav-SDK/resilientnav_film/tools/ffmpeg-9.0.2-full_build/bin/ffmpeg.exe")
    a = ap.parse_args()
    ff = a.ffmpeg
    WORK.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    parts, durs = [], []

    def encode(inputs, filt, dur, name):
        p = WORK / f"{name}.mp4"
        run([ff, "-y", "-loglevel", "error", *inputs, "-filter_complex", filt, "-map", "[o]", "-t", str(dur),
             "-r", "30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-pix_fmt", "yuv420p", "-an", str(p)])
        parts.append(p)
        durs.append(dur)

    # Opening: the ResilientNav logo intro (resilientnav_film/scripts/render_logo_intro.py), on its own navy.
    encode(["-i", str(HERE / "logo_intro_dark_1080p.mp4")],
           f"[0:v]scale={W}:{FOOT_H}:flags=lanczos,pad={W}:{H}:0:{(H - FOOT_H) // 2}:color={NAVY}[o]", 4.5, "00_intro")

    for i, (raw, ss, dur, ch, text) in enumerate(SEGMENTS, 1):
        band = WORK / f"band{i:02d}.png"
        band_png(band, ch, text)
        filt = (f"[0:v]scale={W}:{FOOT_H}:flags=lanczos,pad={W}:{H}:0:0:color={PAPER}[a];"
                f"[a][1:v]overlay=0:{FOOT_H},format=yuv420p[o]")
        encode(["-ss", str(ss), "-t", str(dur), "-i", str(RAW / f"{raw}.mp4"),
                "-loop", "1", "-framerate", "30", "-t", str(dur), "-i", str(band)], filt, dur, f"{i:02d}_{raw}")

    end_card_png(WORK / "end.png")
    encode(["-loop", "1", "-framerate", "30", "-i", str(WORK / "end.png")], "[0:v]format=yuv420p[o]", 5, "99_end")

    # One pass: dissolve each part into the next, then the final encode.
    inputs, filt, prev, cum = [], [], "0:v", 0.0
    for p in parts:
        inputs += ["-i", str(p)]
    for k in range(1, len(parts)):
        cum += durs[k - 1]
        off = cum - DISSOLVE * k
        cur = f"x{k}"
        filt.append(f"[{prev}][{k}:v]xfade=transition=fade:duration={DISSOLVE}:offset={off:.3f}[{cur}]")
        prev = cur
    total = sum(durs) - DISSOLVE * (len(parts) - 1)
    # The captions as text, for narrow screens where the band under the footage is cropped away.
    cues, cum = [], 0.0
    for k, (raw, ss, dur, ch, text) in enumerate(SEGMENTS, 1):
        cum_k = sum(durs[:k]) - DISSOLVE * k
        cues.append({"start": round(cum_k + DISSOLVE / 2, 2), "chapter": ch, "of": len(CHAPTERS),
                     "label": CHAPTERS[ch - 1], "text": text})
    (OUT / "sim-tour-cues.json").write_text(json.dumps(cues, indent=1), encoding="utf-8")
    run([ff, "-y", "-loglevel", "error", *inputs, "-filter_complex", ";".join(filt), "-map", f"[{prev}]",
         "-c:v", "libx264", "-preset", "slow", "-crf", "27", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
         "-an", str(OUT / "sim-tour.mp4")])
    # Poster: a few seconds into the first chapter, caption in place.
    run([ff, "-y", "-loglevel", "error", "-ss", "7.2", "-i", str(OUT / "sim-tour.mp4"), "-frames:v", "1",
         "-q:v", "4", str(OUT / "sim-tour-poster.jpg")])
    mb = (OUT / "sim-tour.mp4").stat().st_size / 1e6
    print(f"sim-tour.mp4: {mb:.1f} MB, {total:.1f} s, {W}x{H}")


if __name__ == "__main__":
    main()
