# Scan to Stop

An alarm that only stops when you get out of bed and scan a barcode or QR code you picked, like the toothpaste in your bathroom. It's one web page with no build step, no account, and no server.

![Three phone screens: a large red START button, the ringing screen with the camera open and a "Wrong code" message, and a green "You're up." screen showing 6:30 AM.](docs/screens.png)

## How It Works

1. Your normal iPhone alarm rings. When you stop it, a Shortcuts automation turns the volume up and opens the app.
2. Tap **START**. The alarm gets loud and the back camera opens.
3. Scan your code to stop it. Any other code shows "Wrong code" and the alarm keeps going.

The code you pick is saved only in your browser. Camera frames are read on the phone and never sent anywhere.

## Why It's Built This Way

- **The sound is made in code.** The page generates a harsh WAV and plays it through an `<audio>` element, because that plays even when the iPhone's silent switch is on.
- **You still tap START.** iOS doesn't let a page make sound until you tap it, so that one tap can't be removed.
- **The scanner is in the repo.** [html5-qrcode](https://github.com/mebjas/html5-qrcode) loads from `lib/`, so a page that can use your camera runs no code from another server.
- **It recovers.** If a call or app switch stops the sound or camera, the page restarts them when it can, or on your next tap.

## Try It on a Computer

Browsers only allow the camera on `https` or `localhost`, so serve the folder instead of opening the file:

```bash
git clone https://github.com/noahemery/Wake-up-app.git
cd Wake-up-app
python -m http.server 8000
```

Open http://localhost:8000.

## Set It Up on an iPhone

Host it first: in a fork, open **Settings > Pages**, pick **Deploy from a branch**, then your main branch and `/ (root)`. Your app will be at `https://<your-username>.github.io/Wake-up-app/`.

**The app**

1. Open that address in Safari, not in a Private tab, because Private tabs forget your code.
2. Allow the camera for good: **aA** in the address bar > **Website Settings** > **Camera** > **Allow**.
3. In Setup, scan something you have to walk to, or generate a QR code to print and tape up.
4. Tap **Test scan (silent)** and check that it says "Match!"

**The automation**

1. In **Shortcuts > Automation**, tap **+** and choose **Alarm**, then **Is Stopped**, and pick your wake-up alarm.
2. Choose **Run Immediately**.
3. Add **Set Volume** at 100%, then **Open URLs** with your app's address.
4. Do it again with **Is Snoozed**, so snoozing opens the app too.

Before you rely on it, set an alarm for one minute from now with the silent switch on, and go through the whole thing once.

## Limits

- You can still escape by closing the tab. A web page can't prevent that.
- A web page can't set the iPhone's volume, so the automation does it.
- It needs a connection to open the page.

## License

[MIT](LICENSE). The scanner and QR generator in `lib/` keep their own licenses: html5-qrcode 2.3.8 (Apache-2.0) and qrcode-generator 1.4.4 (MIT).
