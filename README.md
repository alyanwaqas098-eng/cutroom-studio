# Cutroom Studio

**A local-first Windows video editor for turning long recordings into short, story-driven cuts.** Find the setup and the payoff, try a style on your own footage, then refine individual moments on an editable timeline.

![Cutroom Studio home screen with Clip Finder and Style Lab](docs/home.png)

**Source beta** · Windows · Python · FFmpeg · [MIT code license](LICENSE)

## Try a first edit

1. Choose **Home → Choose video**, select a short H.264 MP4 and start with the original footage. Review it in the timeline, set your framing and export a test cut.
2. Open **Style Lab** to measure one to five references. Adjust the caption layout, motion and accents, then render a five-second sample on your footage. Lock a version once it looks right. Existing projects keep their previous version.
3. For a longer recording, use **Clip Finder** with the optional local speech tools. Review the transcript in context, mark story beats and preview the sequence before building a cut.
4. Use **Projects → Resume** to revisit a proposal or supply requested files. You can attach your own images, overlays and sound effects. Protect finished ranges with locks.

Cutroom estimates timing and visual patterns. Check the original video before approving a story, caption or sound cue. The editor uses a 3:4 composition canvas with additional export formats. The live monitor approximates the final render. **Scout is coming soon.** This beta works with local footage.

## Run from source

Use a writable folder on Windows. Install 64-bit Python 3.12 with the Windows Python launcher, Git, and an FFmpeg build with H.264 and AAC support. Make sure `ffmpeg` and `ffprobe` are on PATH. Use Edge or Chrome for the app window.

Run in PowerShell:

```powershell
git clone https://github.com/alyanwaqas098-eng/cutroom-studio.git
Set-Location cutroom-studio
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -B launch.pyw
```

The app starts a local server and opens Home. If the window doesn't appear, run `.\.venv\Scripts\python.exe -B studio.py` in a terminal to see errors. For CPU export, no NVIDIA hardware is required.

### Optional local speech and scene analysis

Install the additional packages in the same environment. The last command downloads the speech model once from Hugging Face. Review the model terms and disk requirements before downloading.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-speech.txt
.\.venv\Scripts\python.exe -c "from huggingface_hub import snapshot_download; snapshot_download('Systran/faster-whisper-small', local_dir='model')"
```

Restart Studio after installation. The scanner uses a cached faster-whisper-small snapshot or the local `model` directory. Set `CUTROOM_DEVICE` to `cpu` to force CPU transcription. Set `CUTROOM_SPEECH_PYTHON` to an interpreter path if the speech environment is separate.

### AI and privacy

Basic timeline editing and rendering run locally. Optional Director features require a configured provider and may use your provider allowance. Review the task before sending sampled frames, transcript text or editing instructions. External audio generation is optional. Check provider costs before starting.

Keep the server on loopback. Never share `.session`, private project folders, account data, logs or provider keys. Back up your working directory and source media before updating. When sharing a bug report, use a synthetic example and remove personal details.

### Development

```powershell
.\.venv\Scripts\python.exe -B tests\clean_start.py
.\.venv\Scripts\python.exe -B tests\clean_start.py --ui
```

The smoke test creates a temporary empty installation, imports synthetic footage and verifies a captioned render with an audio stream. The UI test also opens temporary browser profiles. No AI account is required.

- `studio.py` serves the local app and handles timeline operations.
- `core.py`, `engine.py` and `playback.py` handle media, rendering and preview.
- `style_lab.py`, `brain.py` and [the editing guides](brain/) define style measurements and direction.
- `narrative.py` and `story_review.py` handle story planning.
- [web/](web/) contains the interface.

## License and media

The original Cutroom code is available under the [MIT License](LICENSE). Each of the 27 bundled fonts retains its [own license notice](assets/fonts/). FFmpeg, Python dependencies and optional speech models are separate projects with their own terms. This repository excludes personal footage, projects, sound packs, music and imported visual effects. Use media you have permission to use. Some audio presets require matching local assets.
