<img src="assets/icon-128.png" width="64" height="64" alt="" align="right">

# Default Video Speed

A small Firefox add-on that starts every YouTube video at your chosen playback speed.

Works in Firefox for desktop and Firefox for Android, on `www.youtube.com` and `m.youtube.com`.

## Features

- Pick a default speed in the toolbar popup: 0.25×, 0.5×, 0.75×, Normal, 1.25×, 1.5×, 1.75× or 2× (the standard speeds offered by YouTube's player).
- Every new video starts at that speed. This includes autoplay of the next video and videos after an ad.
- If the player resets the speed right after a video starts, the add-on sets it back.
- If you change the speed manually while watching, the add-on leaves it alone for that video.
- A new choice in the popup applies right away, including to the video that is playing.
- Light and dark popup theme, following the system setting.

## Privacy

The add-on collects and sends no data. It stores only your chosen speed, locally in the browser (`storage.local`).

Permissions:

- `storage` – to remember the chosen speed
- access to `www.youtube.com` and `m.youtube.com` – to set the speed of the video player

YouTube Music and YouTube videos embedded on other websites are not affected.

## How it works

YouTube is a single-page app: the page does not reload between videos, the `<video>` element is reused, and the player resets the speed on its own. Instead of watching the page, the content script listens to media events of the video element itself (`loadedmetadata`, `loadeddata`, `playing`, `ratechange`) in the capture phase.

- Each new video source gets the chosen speed.
- For a short time after playback starts, any speed reset by the player is reverted.
- A speed change shortly after a click, tap or key press is treated as the user's choice and kept.
- When available, the speed is set through YouTube's own player API so the player's menu shows the correct value; otherwise the `<video>` element is set directly.

## Project structure

```
src/
  manifest.json      add-on manifest (Manifest V2)
  content.js         content script for YouTube
  popup/             toolbar popup (HTML, CSS, JS)
  icons/icon.svg     add-on icon
assets/
  icon-128.png       icon for the add-on listing
```

## Requirements

- Firefox 140 or later (desktop)
- Firefox for Android 142 or later

## Install for development

1. Open `about:debugging#/runtime/this-firefox` in Firefox.
2. Click **Load Temporary Add-on…** and select `src/manifest.json`.

The temporary add-on is removed when Firefox restarts.

## Build

Create the package from the contents of the `src` folder (the manifest must be at the root of the archive):

```sh
cd src
zip -r -X ../default-video-speed.zip .
```

Upload the archive to [addons.mozilla.org](https://addons.mozilla.org/developers/) for signing.

## License

This project is licensed under the [Mozilla Public License 2.0](https://www.mozilla.org/en-US/MPL/2.0/). See [LICENSE](LICENSE).

## Disclaimer

This add-on is not affiliated with, endorsed by or sponsored by YouTube or Google. YouTube is a trademark of Google LLC.
