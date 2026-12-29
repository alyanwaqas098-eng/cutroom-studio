<p align="center">
  <img src="web/mark.svg" width="76" height="76" alt="Cutroom Studio logo">
</p>

<h1 align="center">Cutroom Studio</h1>

<p align="center">
  Turn long recordings into short videos. Find the story, try a style, and fine-tune every cut.
</p>

<p align="center">
  <strong>Windows · Source beta</strong> &nbsp; · &nbsp;
  <a href="#get-started">Get started</a> &nbsp; · &nbsp;
  <a href="#roadmap">Roadmap</a> &nbsp; · &nbsp;
  <a href="LICENSE">MIT license</a>
</p>

![Cutroom Studio Home with Choose video, Clip Finder and Style Lab](docs/home.png)

## What you can do

- **Find clips in a long video.** Search the transcript in Clip Finder, jump to the original footage and save promising moments.
- **Build a story.** Arrange the hook, context and payoff. Watch the sequence before adding captions or effects.
- **Learn a style from references.** Add up to five videos to Style Lab. Preview the look on your footage, adjust it and save it for future projects.
- **Edit by hand or with AI.** Ask the optional Director for a draft or a change to a selected section. Preview the result and lock the parts you want to keep.
- **Finish the cut.** Adjust captions, camera movement and transitions. Add your own images and sounds, then export on your PC.

## Get started

Cutroom currently runs from source. You can edit and export locally without an AI subscription.

**Windows prerequisites**

- Python 3.12 (64-bit) with the `py` launcher, Git, and Edge or Chrome
- FFmpeg with H.264 and AAC support, with `ffmpeg` and `ffprobe` on PATH

Open PowerShell in a writable folder and run

```powershell
git clone https://github.com/alyanwaqas098-eng/cutroom-studio.git
Set-Location cutroom-studio
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -B launch.pyw
```

**First edit**

1. On Home, click **Choose video** and select a short MP4.
2. Under **After opening**, choose **Start with the original** and click **Create project**.
3. Adjust the framing, preview the cut and export. To return to a saved draft, go to **Projects → Resume**.

<details>
<summary><strong>Set up Clip Finder and local transcription</strong></summary>

Install the additional packages in the same environment. The last command downloads the speech model once from Hugging Face. Review the model terms and disk requirements before downloading.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-speech.txt
.\.venv\Scripts\python.exe -c "from huggingface_hub import snapshot_download; snapshot_download('Systran/faster-whisper-small', local_dir='model')"
```

Restart Studio and open **Clip Finder**. To force CPU transcription, set `CUTROOM_DEVICE` to `cpu`. Use `CUTROOM_SPEECH_PYTHON` for a separate speech interpreter.

</details>

<details>
<summary><strong>Using AI and keeping your footage private</strong></summary>

The optional Director can send sampled frames, transcript text and editing instructions to your chosen provider. Review each task before sending it. AI and audio generation may use paid credits.

Keep the local server private. Never share `.session`, provider keys, logs or personal project folders. Back up your work before updating.

</details>

## Roadmap

Coming in future versions, with no release dates set yet.

| Planned update | What it will let you do |
| --- | --- |
| **YouTube Shorts Scout** | Search by channel, topic or link and shortlist videos to study for your next Short. |
| **Deeper style analysis** | Compare references for recurring patterns in cut timing, camera moves, transitions, caption emphasis and sound cues. |
| **Smarter story suggestions** | Compare possible hooks and endings, find useful flashbacks and flag missing context. |
| **Scout for more platforms** | Explore Twitch, Instagram and TikTok separately. |
| **Windows installer** | Get started without setting up Python by hand. |

Have a feature request or found a bug? [Open an issue](https://github.com/alyanwaqas098-eng/cutroom-studio/issues). Please leave out private footage and account details.

<details>
<summary><strong>Developer guide and smoke tests</strong></summary>

```powershell
.\.venv\Scripts\python.exe -B tests\clean_start.py
.\.venv\Scripts\python.exe -B tests\clean_start.py --ui
```

These tests use synthetic footage and temporary folders. No AI account is required. If Home doesn't open, run `.\.venv\Scripts\python.exe -B studio.py` to see errors.

- `studio.py` serves the local app and handles timeline operations.
- `core.py`, `engine.py` and `playback.py` handle media, rendering and preview.
- `style_lab.py`, `brain.py` and [the editing guides](brain/) define style measurements and direction.
- `narrative.py` and `story_review.py` handle story planning.
- [web/](web/) contains the interface.

</details>

## License and media

Cutroom's code uses the [MIT License](LICENSE). The 27 bundled fonts keep their [individual licenses](assets/fonts/). Dependencies and speech models have their own terms. Bring your own footage, sounds and visual assets. Some audio presets need matching local files.
