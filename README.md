<p align="center">
  <img src="docs/images/mabel_ascii.webp" width="640" alt="Mabel drawing a video wallpaper as glowing ASCII characters">
</p>

<p align="center">
  <b>Mabel Ain't Boring Everyday Look</b>: animated video wallpapers for GNOME Shell
</p>

# Mabel

Mabel plays a video in a loop as your desktop background. The video is decoded in a separate process, it pauses whenever you cannot see it!

Mabel can also redraw any video live with an **effect**: ASCII art in glowing text characters, pixel art, letter rain, oil
painting and more (see [Effects](#effects))

## Features

- **Effects**: ten styles (ASCII, pixel art, halftone, CRT monitor, letter rain, LED panel, oil painting, pencil sketch,
  poster and glitch) and four background adjustments (blur, dim, accent color and vignette) that stack on top. They
  run entirely on the GPU, and the still wallpaper gets the same look (details [below](#effects))
- Any video GStreamer can play (mp4, webm, H.264, H.265, VP9…) loops as your background, with hardware decoding
  (VA-API) when available
- Four fit modes: fill (crop), fit (black bars), stretch and original size
- Multiple monitors: every monitor plays the video, and any monitor other than the primary can show its own file or
  no video (the choice follows the physical monitor). Sound comes from the primary monitor
- Automatic pause when:
  - windows cover the screen (maximized by default, or choose never, fullscreen only or whenever a window has focus)
  - the overview is open (or keep the video live in the overview, with GNOME's rounded corners or square ones)
  - running on battery (always, or below a chosen battery level)
  - the power profile is Power Saver
  - the screen is locked or blank. Unlocking picks up where the video left off
- Optionally restarts the video from the beginning after a long pause
- Optional sound, off by default, with fades. It mutes itself while another app plays audio and goes silent again
  after login or unlock (unless you choose otherwise)
- A top-bar button to pause/resume, restart the video, set the volume (a slider with a mute toggle and a typed value)
  and open the preferences
- A still frame from the middle of the video becomes your GNOME wallpaper, and your own wallpaper comes back when you
  turn Mabel off
- If the video process crashes, Mabel restarts it. If it keeps crashing, Mabel gives up and leaves the still wallpaper

## Effects

Pick a **style** in the **Video** page of the preferences and the video is redrawn with it, live, in every fit mode and
on every monitor. One style runs at a time:

| Style | What it looks like | What you can adjust |
|---|---|---|
| ASCII | Glowing text characters in real font letters (Go Mono), picked by brightness and tinted with the video's colors | Character size, glow, faint characters in dark areas |
| Pixel art | Big square pixels with a retro palette | Pixel size, palette (PICO-8, Game Boy, the video's colors), dithering |
| Halftone | Printed dots, like a comic or a newspaper | Ink (black and white, CMYK), dot size |
| CRT monitor | An old tube screen | Curvature, scanlines |
| Letter rain | Falling letters that follow the picture | Speed, color, letter size |
| LED panel | A wall of round LEDs | LED size |
| Oil painting | Brush strokes | Brush size |
| Pencil sketch | Pencil lines and hatching on paper | Hatching, light or dark paper |
| Poster | Flat bands of light | Number of bands, outlines |
| Glitch / VHS | Torn, shifting lines, like a worn tape | How often it tears, intensity |

**Background adjustments** stack on top of any style, or on the plain video: **blur**, **dim** (darken and remove
color), **accent color** (tints the video with the accent color of your desktop or one you pick) and **vignette**.

Things to know:

- Everything changes while the video plays. The still frame that becomes your GNOME wallpaper gets the same look, a
  few seconds after your last change
- Sizes are in screen pixels, so they look the same whatever the video resolution
- Effects cost more than the plain video, mostly GPU work. The preferences say "Uses more GPU" on the heaviest ones
- They turn off the *Save CPU* option (graphics offload) while any of them is on, because they need the frames in GPU
  memory rather than handed straight to the screen
- They need no extra package (the OpenGL elements come with GStreamer's base plugins). If a style cannot start
  anyway, for example because OpenGL is unavailable, Mabel plays the plain video and the preferences say so

## Requirements

- GNOME Shell **51**, on **Wayland**
- The GTK 4 GStreamer sink. On Fedora:

  ```sh
  sudo dnf install gstreamer1-plugin-gtk4
  ```

  Without it Mabel cannot play video: it leaves your wallpaper untouched and says so in its preferences
- Recommended: VA-API hardware decoding for your video's codec. Without it the video is decoded by the CPU, which
  costs much more; the preferences show a warning when that happens

## Installation

Mabel is not on extensions.gnome.org yet. Install it from a release:

1. Download `mabel@pedroborraz.github.io.shell-extension.zip` from the
   [latest release](https://github.com/pedroborraz/mabel/releases/latest)
2. Install it:

   ```sh
   gnome-extensions install --force mabel@pedroborraz.github.io.shell-extension.zip
   ```

3. Log out and log back in (on Wayland, GNOME Shell only loads new extensions at login)
4. Enable it, then pick a video in its preferences:

   ```sh
   gnome-extensions enable mabel@pedroborraz.github.io
   gnome-extensions prefs mabel@pedroborraz.github.io
   ```

### Development builds

Every push to `main` builds a zip with the version `1.0 dev <commit>`. To try the latest changes before a release,
download it from
[nightly.link](https://nightly.link/pedroborraz/mabel/workflows/ci/main/extension-zip.zip) (no GitHub login needed).
The download is a zip that contains the extension zip, so unzip it once and install the inner file as above. These
builds are unstable, so use a release unless you want to test new changes.

To build from source, see [CONTRIBUTING.md](CONTRIBUTING.md)

## Usage

The preferences have three pages: **Video** (file, fit mode, effects, sound, top-bar button), **Pausing** (pause rules) and
**About** (language, version and status). The top-bar button gives quick access to pause, restart and volume

## Languages

Mabel follows the system language and falls back to English; the **About** page lets you pick another language just
for Mabel. Available today: English and Brazilian Portuguese. Translations are welcome: see
[Translating](CONTRIBUTING.md#translating).

## Known limitations

- Effects use more GPU than the plain video
- No X11 support
- Only GNOME Shell 51 is supported

## Privacy

Mabel sends nothing over the network. Besides your video file, it only reads the battery and power profile
(UPower) and whether another app is playing audio (MPRIS), all locally over D-Bus. The extension and its renderer
talk over a private, same-user connection, never the session bus

## How Mabel was built

Mabel started as a study of how to drive an AI coding agent (Claude Code) through a real project, from design to
tests and review, as groundwork for a training course. The story is told, in Portuguese, in
[docs/sobre-o-projeto.md](docs/sobre-o-projeto.md). Technical documentation:
[docs/architecture.md](docs/architecture.md) and [docs/pitfalls.md](docs/pitfalls.md)

## Credits

Mabel was inspired by [Hanabi](https://github.com/jeffshee/gnome-ext-hanabi), which gave me the original idea
and the starting point for its architecture

## License

[GPL-2.0-or-later](LICENSE)
