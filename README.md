# Big Picture File Browser

A full-screen file manager for **SteamOS, Windows, and Linux x64**. Browse folders, preview files, and unpack archives with a controller from Gaming Mode.

**SteamOS testing has been limited to Steam Deck.** Other SteamOS handhelds and PCs are unverified. The screenshot below shows the Windows build at handheld resolution using sample files.

![Home screen showing the controller hints, Places sidebar, and selected Downloads folder](docs/browser.png)

## What you can do

- Copy, move, rename, select multiple files, copy a path, make shortcuts, and move files to the OS trash.
- Search subfolders, pin locations, and browse drives your OS has already mounted.
- View images, text, and PDFs. Play supported audio and video. Browse and extract archives.
- Increase text size to 115% or 132%, enable high contrast, and enter text with the Steam keyboard or the built-in keyboard.

## Getting started

[Controller guide and SteamOS setup](START%20HERE.txt) · [Report a problem](https://github.com/cupcakedreamer/Big-Picture-File-Browser/issues)

**Portable downloads · v0.1.0**

- [SteamOS / Linux x64 (.tar.gz)](https://github.com/cupcakedreamer/Big-Picture-File-Browser/releases/download/v0.1.0/BigPictureFiles-Deck.tar.gz)
- [Windows x64 (.zip)](https://github.com/cupcakedreamer/Big-Picture-File-Browser/releases/download/v0.1.0/BigPictureFiles-Windows-x64.zip)
- [Release notes and checksums](https://github.com/cupcakedreamer/Big-Picture-File-Browser/releases/tag/v0.1.0) · [Steam artwork](steam-artwork)

Extract the complete archive. No build tools are needed. GitHub’s Code → Download ZIP contains source files only.

### SteamOS and Linux x64

Extract the built **BigPictureFiles-Deck.tar.gz** on a Linux filesystem. Keep the folder together. Add **Big Picture File Browser** to Steam as a non-Steam game, leave forced Proton compatibility off, and select the Gamepad template. You can then launch it from Gaming Mode.

### Windows x64

Run **Big Picture File Browser.exe** from the complete portable Windows folder. The Windows build is unsigned. Use a controller or the arrow keys, Enter, Backspace, Escape, Space for selection, F2 for actions, F5 to refresh, and F11 for full screen.

## Build from source

Use Node.js 22.13 or newer with npm. From the repository root run

~~~sh
npm ci
npm ci --prefix app --omit=optional --ignore-scripts
npx --no-install install-electron
npm test
npm start
~~~

On a graphical desktop, run `npm run smoke` for an isolated simulated-controller test. Optional build/test.wav and build/test.webm fixtures enable media tests.

To create both portable builds, use Windows x64 with Python 3.10 or newer and run `npm run package`. Packaging checks the Linux Electron runtime against its release checksum. Start with an empty release directory to avoid including stale files.

- Windows folder — release/Windows
- SteamOS and Linux x64 archive — release/BigPictureFiles-Deck.tar.gz

## Limits and privacy

The browser uses your OS permissions and requires no online account. Settings, pinned paths, and recent locations are local to the device. Avoid sharing screenshots or reports that contain personal paths or passwords. Test transfers with spare files first. Trash, external apps, and media codecs depend on the host OS.

### Files and folders

Search scans names in up to 3,000 folders or about 2,000 matches, skipping unreadable folders and directory symlinks. Hidden files means dot-prefixed names. Multi-item operations are sequential and can partially complete. Across drives, move copies then asks the OS to trash the source. Folder transfer skips special files by stopping with an error. Avoid modifying a source or destination during transfer.

### Archives and previews

Press Y on an archive and choose Extract into new folder, or open it and press Y. Extraction creates a sibling folder using the archive stem and appends (1), (2), etc. for collisions. ZIP, RAR, 7z, TAR, gzip, bzip2, XZ, .Z and related archives use the bundled streamarchive reader. Extraction accepts up to 50,000 entries and 8 GiB uncompressed, without symlinks.

Encrypted ZIP, RAR and 7z files prompt for a password. LT toggles Save Password?
Saving requires OS secure storage. Settings can forget all archive passwords.
Encrypted RAR and 7z have a 256 MiB input and expanded size limit. Links are unsupported.

Previews are read-only. PDFs have a 100 MiB cap. Office documents need a compatible external application.

## Credits

[Lucide icons](app/lucide-license.txt) · [Space Grotesk](app/font-license.txt). Dependencies retain their own licenses. This independent project is not affiliated with Valve.
