# Scan to Stop

A wake-up web app: a loud alarm that only stops when you scan a specific barcode or QR code (your toothpaste, a code taped to the bathroom mirror, and so on). It's one `index.html`, hosted free on GitHub Pages, and works in iPhone Safari.

- **Alarm screen** (the default): a big red START button. Tap it and a harsh, looping alarm starts and the back camera opens.
- **Only the saved code stops it.** Scanning anything else shows "Wrong code" and the alarm keeps going.
- **Success**: the sound stops and you see "You're up." with the time.
- **Setup**: scan any barcode or QR code to save it, or generate a random QR code to print or save. "Test scan (silent)" checks a code without the alarm.
- The sound is a generated WAV played through an HTML `<audio>` element, so it plays even with the silent switch on. The app also asks to keep the screen awake while the alarm rings.
- Scanning uses [html5-qrcode](https://github.com/mebjas/html5-qrcode) (ZXing, not `BarcodeDetector`). It loads from jsDelivr, then unpkg, then the copy in `lib/` if both CDNs fail.

App URL: **https://noahemery.github.io/Wake-up-app/**

---

## 1. Put it on GitHub Pages (from Windows)

You need [Git for Windows](https://git-scm.com/download/win) and the [GitHub CLI](https://cli.github.com/) (`winget install --id GitHub.cli`). Open **PowerShell**:

```powershell
gh auth login          # choose GitHub.com > HTTPS > log in with a web browser
```

### A) The repo already exists (noahemery/Wake-up-app, code on branch `claude/kind-goodall-q2k1o8`)

```powershell
cd $HOME\Documents
gh repo clone noahemery/Wake-up-app
cd Wake-up-app
git fetch origin claude/kind-goodall-q2k1o8
git checkout -b main origin/claude/kind-goodall-q2k1o8
git push -u origin main

# Free GitHub Pages needs a public repo:
gh repo edit noahemery/Wake-up-app --visibility public --accept-visibility-change-consequences

# Turn on Pages, serving the root of main:
gh api -X POST repos/noahemery/Wake-up-app/pages -f "source[branch]=main" -f "source[path]=/"

# Check the status. Wait until "status" says "built" (usually 1-2 minutes):
gh api repos/noahemery/Wake-up-app/pages
```

### B) Starting from scratch with these files

```powershell
cd path\to\folder-with-index.html
git init -b main
git add .
git commit -m "Scan to stop alarm"
gh repo create Wake-up-app --public --source . --push
gh api -X POST repos/<your-username>/Wake-up-app/pages -f "source[branch]=main" -f "source[path]=/"
```

If the `gh api ... /pages` call fails, do it in the browser instead: repo → **Settings** → **Pages** → Source: *Deploy from a branch* → Branch: `main`, folder `/ (root)` → **Save**.

After you push a change, Pages updates within a minute or two.

---

## 2. One-time setup on the iPhone

1. Open **https://noahemery.github.io/Wake-up-app/** in **Safari**. Don't use a Private tab, because it won't keep your saved code.
2. **Let the site use the camera without asking every time:** tap **aA** in the address bar → **Website Settings** → **Camera** → **Allow**. This matters: otherwise you may get a permission prompt while the alarm is blaring.
3. On the Setup screen, either:
   - tap **Scan a barcode / QR to save** and point the camera at your toothpaste or other item, **or**
   - tap **Generate a QR code to print**, tap **Save as my code**, then print it (or long-press to save the image and print it later) and tape it up somewhere you have to walk to.
4. Tap **Test scan (silent)** and scan the item. You should see **✅ Match!**
5. Tap **Done**. You should now see the START screen.

---

## 3. iPhone trigger (Shortcuts personal automation)

This opens the app automatically when you stop your normal iPhone alarm.

1. Open the **Shortcuts** app → **Automation** tab (at the bottom).
2. Tap **+** (top right). On older iOS: **Create Personal Automation**.
3. Choose **Alarm**.
4. Pick **Is Stopped**. Under the alarm choice, select **your wake-up alarm** (not "Any Alarm" if you have others).
5. Choose **Run Immediately**, and turn **Notify When Run** off. On older iOS, tap Next and turn **Ask Before Running** off, then confirm **Don't Ask**.
6. Tap **New Blank Automation** (or **Add Action**) and add these actions in order:
   1. Search **Set Volume**, add it, and set it to **100%**.
   2. Search **Open URLs**, add it, and type **https://noahemery.github.io/Wake-up-app/** as the URL.
7. Tap **Done**.
8. **Repeat steps 2–7 but pick "Is Snoozed"** in step 4, so snoozing also opens the app. iOS lets you pick one alarm event per automation, so you need two.

In the morning: your alarm rings → you tap Stop (or Snooze) → unlock with Face ID if asked → Safari opens the app at full volume → tap **START** → the loud alarm plays until you scan your code.

> **Why do I still have to tap START?** iOS doesn't let a web page play sound until you tap it. That one tap is the only way around it.

---

## 4. 2-minute test checklist (do this tonight)

1. ☐ **Code saved:** open the app → Setup → **Test scan (silent)** → scan your item → you see **✅ Match!**
2. ☐ **Silent switch test:** flip the ring/silent switch to **silent** (or turn on a Focus/silent mode) → back on the alarm screen tap **START** → the alarm is **loud** and the camera opens.
3. ☐ **Wrong code:** scan some other barcode (any product) → "Wrong code" appears and the alarm **keeps ringing**.
4. ☐ **Right code:** scan your item → the sound stops → **"You're up."** with the time.
5. ☐ **No camera prompt:** if Safari asked for camera permission in step 2, set **aA → Website Settings → Camera → Allow** and repeat step 2.
6. ☐ **Trigger test:** in Clock, set an alarm 1 minute from now, using the same alarm your automation watches (or temporarily point the automation at it). When it rings, tap **Stop** → Safari should open the app with the volume at max. Tap START, scan, done.
7. ☐ Put the silent switch back however you like. Leave the phone **charging** overnight.

---

## Known limits (it's a web page, not a native app)

- **You can still escape** by closing the Safari tab or reloading the page. A web page can't prevent that. The app makes stopping the alarm by scanning the easy path, not the only one.
- **iOS can't set the volume from a web page.** The Shortcut's **Set Volume 100%** action does that. If the alarm seems quiet, check that the automation ran.
- **If the sound cuts out** (for example, a phone call interrupts it), tap anywhere on the red screen to restart it.
- If you switch away from Safari and come back, the camera restarts by itself. If it doesn't, tap **Retry camera**.
- **Scanning tips:** hold the code 15–25 cm (6–10 in) from the camera in decent light. For a 1D barcode, hold it horizontally so it fills most of the width.

## Files

- `index.html`: the whole app (inline CSS and JS)
- `lib/`: fallback copies of html5-qrcode 2.3.8 (Apache-2.0) and qrcode-generator 1.4.4 (MIT), used only if both CDNs fail
- `.nojekyll`: tells GitHub Pages to serve the files as they are
