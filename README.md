# dinding

dinding is an Android live wallpaper that animates a still picture by cycling its
palette. No pixel ever changes position; only the colours do, so one 640x480 image can
run falling water, snow and waves with no video, no frames and no decoder. GPL-3.0.

Nothing is built yet. The roadmap below is the plan, one line per item, each pointing at
its issue.

## What the app does

The wallpaper is one 8-bit image plus a palette of 256 colours. Each pixel in the image
is a number that points at a slot in the palette, not a colour. Rewriting a slot repaints
every pixel that points at it, all at once. Rotate a run of slots and the picture appears
to move: the water falls, the snow drifts, the waves come in.

The animation is data, not frames: a list of slot ranges and a rate for each. One image
and a short table, so there is nothing to decode and no per-frame budget to meet.

## How palette cycling works

Mark Ferrari's own comparison, from his Q&A with Joseph Huckaby, is a theatre marquee:
the bulbs never move, they only switch on and off in a sequence that looks like dashes of
light chasing each other. Point the same trick at palette slots and a still image
animates.

What makes it work is which pixels point into the cycling run, and how the colours inside
the run are ordered. Cycle the whole palette at once instead of a chosen run and the
picture collapses into a rainbow smear. That failure is why the technique is an art
rather than a filter.

## Where the technique comes from

Mark Ferrari painted the Living Worlds scenes for Seize the Day, an illustrated organiser
from the early 1990s, when animation had to cost almost nothing because the organiser
shipped on floppy disks. Joseph Huckaby later turned that art into the Canvas Cycle HTML5
demo, and Cycle8 is an MIT-licensed browser editor for building the same cycle data.

The research page, including a check of the numbers a YouTube short puts on screen against
the published scene files, is at
https://vanipy.com/kaji/mark-ferrari-color-cycling/.

## Status

The name was chosen by Irvan on 18 Dec 2026. Nothing built: no Android project, no APK, no
release.

## Roadmap

Nothing built yet. One line per item, each pointing at its issue.

- **Draw one indexed scene as a live wallpaper.** A WallpaperService that puts a single
  8-bit image on the home screen, static, before any animation exists. Tracked as issue [#1](https://github.com/irvan-putra/dinding/issues/1).
- **Cycle the palette so the scene moves.** Rotate the slot runs named in the scene data
  at their own rates, repainting only the pixels whose slot changed. Tracked as issue [#2](https://github.com/irvan-putra/dinding/issues/2).
- **Read a scene file: image, palette and cycle rows.** Load the shape Cycle8 and the
  Canvas Cycle demo already use, so a scene needs no converter. Tracked as issue [#3](https://github.com/irvan-putra/dinding/issues/3).
- **Ship one scene we are allowed to redistribute.** Ferrari's art is not ours to bundle,
  so the first scene is our own or freely licensed, with its source and licence recorded.
  Tracked as issue [#4](https://github.com/irvan-putra/dinding/issues/4).
- **Settings: scene, speed, and stop when not visible.** Choose the scene and the speed,
  and stop cycling when the wallpaper cannot be seen. Tracked as issue [#5](https://github.com/irvan-putra/dinding/issues/5).
- **First APK.** App ID com.vanipy.dinding, an icon, a signed APK on the releases page.
  Tracked as issue [#6](https://github.com/irvan-putra/dinding/issues/6).

## Licence

GPL-3.0, see `LICENSE`. Artwork keeps its own licence: any bundled scene records its
source and licence next to the file.

---

Built with AI assistance (Instinct and others). Not everything has been reviewed by Irvan.
