# x68k-mp3 (unofficial)

**A song that you can play, in both senses. `deeper.mp3` plays in a music player, and it is a web page, too: change the end of its name to `.html`, open it in a browser, and the X68000 that performs the song appears, with its game.** ([日本語](README.ja.md))

![deeper.mp3 is renamed to deeper.html. The computer that performs the song appears, and the game starts](images/demo.gif)

You can try it on [the page](https://harukaappscreate.github.io/x68k-mp3/) without renaming anything.

> An **unofficial hobby project** by one person. It is not connected with, endorsed or sponsored by Sharp. X68000 is a product name of Sharp. No warranty.
> There is **no ROM and no system software of Sharp** in it.

- File: [deeper.mp3](deeper.mp3), 3,923,239 bytes, SHA-256 `c43066ea03bf1c11f1b63c73eec2a8c6f35c6eed037a07a972bb15d1cac67e7b`
- Song: "DEEPER （奥へ、もっと奥へ）" by haruka_apps, 3 minutes 13 seconds. It is the sound of the game DEEPER from its title through the whole demonstration, until the title comes back. The voice is in it: 「奥へ、もっと奥へ」 (Deeper, still deeper) at 0:02 and 「脱出してください！」 (Please get out!) at 2:12, made by the FM sound chip alone

## How to listen, and how to play

**Listen:** open `deeper.mp3` in a music player.

**Play:**

1. Save [deeper.mp3](deeper.mp3) from this repository or from the page, and do not edit or convert it.
2. Change `.mp3` to `.html` at the end of its name. On Windows, turn on file name extensions in the Explorer first.
3. Open it in a browser. The jacket appears, without sound. Click it: the X68000 performs the song from the beginning. Press Z, and you play yourself.

| Key | What it does |
|---|---|
| Z or Space | start, button A |
| Cursor keys | move |
| X | button B |

A gamepad and buttons on the screen work, too. When you do nothing, it performs the same sound as the MP3, to the end.

## Should you open such a file?

It is right to be careful. A music player only plays the song. But a file with the name `.html` is a program: **do not do this with a song from somebody you do not know.** What is in this one can be looked at without running it:

```
python3 tools/extract_disk.py deeper.mp3
```

It takes the disk of the X68000 out of the song and compares it with the public one. The page makes no connections, and it gives the browser a rule that refuses them.

An app that edits the title, or a service that converts the song, will probably lose what is inside. Give it to others as a file.

## How it works

An MP3 may begin with a tag for the title, the artist and the jacket. Such a tag may also have a private frame, for data that only one program knows. Here it is the first frame, and a web page is in it: 815 KB with an emulator of the X68000 in WebAssembly, a small start program, a font, the disk with the game, and the state of the machine just before the title.

- A browser that gets the file as `.html` begins to read at the first byte. The 32 bytes before the page become a few letters that the page hides. There must be no `<` among them, see [CHECKED.md](CHECKED.md).
- The page ends with the beginning of a comment, `<!--`. So the jacket and the whole song are a comment for the browser. `tools/make_mp3.py` makes sure that `-->` and `--!>` are not in there. Otherwise it encodes the song with other settings.
- The song was not recorded from a loudspeaker and nothing was added to it. The emulator ran for 11,609 frames of 1/60 second, and what it calculated was made three times louder and encoded with 128 kbit/s. The page makes it three times louder, too. So before the encoding, all 9,287,200 samples are the same as those that the page plays.

## What it cannot do

- Music players that cannot read a tag of 827 KB may refuse the file, or show no title. Which ones were tried is in [CHECKED.md](CHECKED.md)
- The emulator is made for this game. It is not one for X68000 software in general

## Making it again

It needs the disk of [pyxel-x68k](https://github.com/harukaappscreate/pyxel-x68k) (`src/`), Rust, Node.js, Python 3 and ffmpeg.

```
cargo build -p x68k-wasm --profile wasm --target wasm32-unknown-unknown   # out/x68k_wasm.wasm is there already
node tools/capture_track.mjs out/x68k_wasm.wasm <pyxel-x68k>/src out       # the song, the state, the jacket
python3 tools/make_mp3.py --src <pyxel-x68k>/src                           # deeper.mp3 and deeper.html
node tools/verify_embedded.mjs deeper.mp3 && python3 tools/test_mp3.py deeper.mp3
```

[CHECKED.md](CHECKED.md) says what was checked, and what was not. It was not compared with a real X68000.

## How AI was used

haruka_apps asked an AI (Claude) for ideas, chose this one, decided what it should be, and decides about publishing. AIs wrote the tools and the page and did the measuring: one made the first version, and Claude checked it, corrected mistakes, and wrote the tool that takes the disk out and the page of the project. The game, its music and the emulator are from earlier works of haruka_apps, made with the help of AI, too, and the voice comes from a voice made with AI: [THIRD_PARTY.md](THIRD_PARTY.md).

## Earlier work of this kind

Files that are two things at once have a long history: [PoC||GTFO](https://github.com/angea/pocorgtfo) 0x09 is a PDF to read and also a sound file (article by Philippe Teuwen). SPC files hold the state of the sound chip of the Super Nintendo, so the song is performed again each time. [Dope OS](https://os.allar.lol/) by ProgrammingAllar is a PNG that starts Linux and Doom when it is renamed to `.html`. No code was taken from them. [THIRD_PARTY.md](THIRD_PARTY.md) names more.

[x68k-png](https://github.com/harukaappscreate/x68k-png) and [dos-png](https://github.com/harukaappscreate/dos-png) by the same author do this with pictures.

## License

What was written for this project, the song too, is under the [MIT license](LICENSE). The font is in the public domain. [THIRD_PARTY.md](THIRD_PARTY.md) names what comes from others.
