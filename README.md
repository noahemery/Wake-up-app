# Scan to Stop

An alarm that only stops when you get out of bed, do your push-ups, and scan something from the kitchen. It's a web page with no build step, no account, and no server.

![Four phone screens: a night sky with the sun as the START button, a push-up counter, the camera looking for peanut butter from the kitchen, and a bright "You're up." screen.](docs/screens.png)

## How It Works

1. Your normal iPhone alarm rings. When you stop it, a Shortcuts automation turns the volume up and opens the app.
2. Tap **START**. The night sky turns to morning and the alarm gets loud.
3. **Do your push-ups.** Lean the phone about 4 feet away, side-on. The front camera counts them.
4. **Fetch something.** The app picks an item from your list, like the olive oil, and only that barcode works.
5. The alarm stops after the last step.

You choose the steps, how many push-ups, and how many items. Everything is saved only in your browser. Camera pictures are read on the phone and never sent anywhere.

## Why It's Built This Way

- **The sound is made in code.** The page generates a harsh WAV and plays it through an `<audio>` element, because that plays even when the iPhone's silent switch is on.
- **Push-ups are counted from your elbow.** [MediaPipe](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker) finds your joints. A push-up counts when your elbow bends and straightens while your body is level and your hands are below your shoulders, so bending your arms standing up doesn't work.
- **There's a backup.** In a dark room, or if the camera is blocked, put the phone on the floor and touch it with your nose on each push-up.
- **The item is picked after you tap START.** You can't leave it by the bed the night before. If it's run out, you can swap it once.
- **You still tap START.** iOS doesn't let a page make sound until you tap it, so that one tap can't be removed.
- **The camera code is in the repo.** The scanner ([html5-qrcode](https://github.com/mebjas/html5-qrcode)) and MediaPipe load from `lib/`, so a page that can use your camera runs no code from another server.
- **It recovers.** If a call or app switch stops the sound or camera, the page restarts them when it can, or on your next tap. If the page reloads, your progress is kept for an hour.
- **It works offline.** After the first visit, a saved copy opens even with no connection. Push-ups add about 16 MB.

## How Well It Counts

I ran the counter on recorded clips before using it:

- A side-on clip labeled 12 push-ups counted 12. One labeled 11 counted 9.
- A clip with a toe tap after each push-up, labeled 14, counted 19, because reaching back bends the arm too.
- 20 clips of jumping jacks and lunges counted 0.
- Clips filmed from the front often missed push-ups, which is why the app asks for a side view.

## Try It on a Computer

Browsers only allow the camera on `https` or `localhost`, so serve the folder instead of opening the file:

```bash
git clone https://github.com/noahemery/Wake-up-app.git
cd Wake-up-app
python -m http.server 8000
```

Open http://localhost:8000. Run the counter's tests with `npm test` (Node 20 or newer, nothing to install).

When you change the app, also change `APP` at the top of `sw.js`. Phones keep the old version until you do.

## Set It Up on an iPhone

Host it first: in a fork, open **Settings > Pages**, pick **Deploy from a branch**, then your main branch and `/ (root)`. Your app will be at `https://<your-username>.github.io/Wake-up-app/`.

**The app**

1. Open that address in Safari, not in a Private tab, because Private tabs forget your code.
2. Allow the camera for good: **aA** in the address bar > **Website Settings** > **Camera** > **Allow**.
3. In Setup, scan at least 3 things you have to walk to. For something with no barcode, make a QR label and tape it on.
4. Tap **Practice (silent)** and go through the whole thing once.

**The automation**

1. In **Shortcuts > Automation**, tap **+** and choose **Alarm**, then **Is Stopped**, and pick your wake-up alarm.
2. Choose **Run Immediately**.
3. Add **Set Volume** at 100%, then **Open URLs** with your app's address.
4. Do it again with **Is Snoozed**, so snoozing opens the app too.

Before you rely on it, set an alarm for one minute from now with the silent switch on, and go through the whole thing once.

## Limits

- You can still escape by closing the tab. A web page can't prevent that.
- A web page can't set the iPhone's volume, so the automation does it.
- A Home Screen icon keeps its own list, separate from Safari. Do your setup in the one your alarm opens.
- Touching the screen with your hand also counts as a nose touch.

## License

[MIT](LICENSE). The files in `lib/` keep their own licenses: html5-qrcode 2.3.8 and MediaPipe Tasks Vision 0.10.21 (Apache-2.0), qrcode-generator 1.4.4 (MIT), and the Nunito font (OFL).
