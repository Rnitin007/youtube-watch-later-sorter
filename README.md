# YouTube Watch Later Sorter

<img src="extension/icon128.png" width="96" alt="">

**[Download the extension](https://github.com/Rnitin007/youtube-watch-later-sorter/releases/latest/download/youtube-watch-later-sorter.zip)** (free, for Chrome on a computer)

A small Chrome extension that sorts your YouTube Watch Later videos into playlists such as Music, Cooking & Food, or Fitness & Grooming.

- **Nothing to set up:** no AI, no API key and no extra account.
- **Runs on your computer:** the sorting happens inside your browser.
- **Clears what you've watched:** it can also remove videos you have watched 90% or more.
- **You stay in control:** nothing changes until you have checked the list, and you can undo it.
- **Free and tiny:** well under 1 MB.

You need a computer with Google Chrome (version 111 or newer) and to be signed in to YouTube. It doesn't work on phones.

## Five steps

### 1. Download and unzip

1. [**Download the ZIP**](https://github.com/Rnitin007/youtube-watch-later-sorter/releases/latest/download/youtube-watch-later-sorter.zip). It goes to your Downloads folder.
2. Move it to **Documents**, or anywhere you won't delete it by accident.
3. Right-click it and choose **Extract All**, then **Extract**. On a Mac, double-click it.

You now have a folder called `youtube-watch-later-sorter`. Chrome runs the extension from this folder, so don't delete or move it later.

### 2. Add it to Chrome

1. Type `chrome://extensions` in Chrome's address bar and press Enter.
2. Turn on **Developer mode** at the top right.
3. Click **Load unpacked** at the top left.
4. Choose the `youtube-watch-later-sorter` folder you just unzipped.

"Watch Later Sorter" now appears in your list of extensions. You only do steps 1 and 2 once.

**Tip:** click the puzzle-piece icon at the top right of Chrome, then the pin next to Watch Later Sorter. Its red icon stays in view, and clicking it opens a short guide with a button to Watch Later.

### 3. Open Watch Later

Click the red icon and then **Open Watch Later**, or go to [youtube.com/playlist?list=WL](https://www.youtube.com/playlist?list=WL). If it was already open, refresh the page. The sorter box appears at the bottom right. Click its name to shrink it out of the way.

### 4. Sort and check

Want to clear out videos you've already seen? Tick **Also remove videos I've watched 90% or more** first.

Click **Sort my videos**. The coloured bar shows how your videos split up, with one colour for each playlist. Open each group below it to check its videos, starting at the top. To change one, pick another playlist, **Leave in Watch Later** or **Remove from Watch Later**.

### 5. Move

Click **Try 5 first**, then look at your playlists. If you're happy, click the **Move** button to do the rest. Changed your mind? Click **Undo last run**.

Keep the tab open and in front until it finishes. It takes about 6 seconds per video, so 100 videos take around 10 minutes. It goes slowly on purpose, so YouTube doesn't block it.

## Good to know

- **How good is the sorting?** It looks for keywords in the title, tags and description. In a test on 292 videos it hadn't seen before, it chose the right playlist for about 9 in 10. That's why you check the list first.
- **Languages:** it works best when the title or tags contain English words. Other videos often land in Misc.
- **Your existing playlists** are used when the name matches, and you can pick any of them yourself. New playlists are private.
- **Is it safe?** When a video is being moved, it leaves Watch Later only after the sorter has seen it in its new playlist. Click **Stop** at any time, and click **Sort my videos** later to continue.
- **Undo** puts the videos from your last run back in Watch Later and takes them out of the playlists it added them to. Click it again to undo the run before that, up to 20 runs. The order in Watch Later may change, and new playlists stay, even if they're empty. Clearing your browser data also clears the undo history.
- **Watched videos:** the percentage comes from YouTube, so it only works if your YouTube watch history is on.
- **No files:** it doesn't save anything to your computer's folders.
- **Deleted and private videos** stay in Watch Later.

## If something goes wrong

| Problem | What to do |
|---|---|
| The box doesn't appear | Refresh the Watch Later page. Check the extension is switched on in `chrome://extensions`. |
| "Manifest file is missing" | You chose the wrong folder. Pick the unzipped folder that has `manifest.json` directly inside it. |
| "Sign in to YouTube, then refresh this page" | Do that, then click **Sort my videos** again. |
| It stops with "3 errors in a row" | YouTube is probably limiting you. Wait an hour, then sort again. |
| It keeps failing | YouTube may have changed its website, and the extension needs an update. |

To update it, download the ZIP again, replace the old folder with the new one, and click the reload arrow in `chrome://extensions`.

To remove it, open `chrome://extensions` and click **Remove**. Your playlists stay as they are.

## Please note

This is not made by or connected to YouTube or Google. YouTube has no official way for apps to manage Watch Later, so the extension uses the same requests the YouTube website makes. YouTube's terms may not allow automated tools, so use it at your own risk.

See [PRIVACY.md](PRIVACY.md) for what happens to your data. Free to use and change under the [MIT license](LICENSE).

## For developers

- `extension/categories.js` holds the playlists and their keywords. Edit it to change how videos are sorted.
- `extension/core.js` reads playlists and moves videos safely. `extension/panel.js` and `extension/panel.css` are the box on the page. `extension/popup.html` is the guide behind the toolbar icon.
- Run the tests with `node --test`. There is nothing to install.
