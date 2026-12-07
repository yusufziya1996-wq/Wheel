# Shake Wheel

Menu-bar Mac app. Drag any file or browser image, shake it, and a wheel of your folders pops up under the cursor. Drop on a folder to move (files) or save (browser images) it there.

## Get the .dmg (easiest: GitHub builds it for you)
1. Create a new GitHub repo and push this folder to it.
2. Go to the **Actions** tab, pick **Build macOS app**, click **Run workflow**.
3. When it finishes, download **Shake-Wheel-dmg** from the run's Artifacts.
   (Or push a tag like `v1.0.0` and the .dmg appears under **Releases**.)

## Or build on your Mac
    npm install
    npm start        # run it directly
    npm run dist     # makes dist/Shake Wheel-1.0.0-arm64.dmg (and x64)

## First launch
The app is not signed, so macOS blocks it the first time: right-click the app, choose **Open**, then **Open** again.
If macOS says it is damaged, run: `xattr -cr "/Applications/Shake Wheel.app"`

Then grant **System Settings > Privacy & Security > Accessibility** (and **Input Monitoring** if listed) to Shake Wheel, and quit and reopen the app. It needs these to see the mouse while you drag.

## Use
Menu bar icon: Settings… (add/remove folders, sensitivity, open at login) and Quit.
