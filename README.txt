trueHapticX SOUNDBOARD  -  quick guide
=====================================
PUT IT ONLINE (Cloudflare, what you used before)
  cd ~/masha3/masha-soundboard
  npx wrangler deploy
  -> goes live at  https://mashakb.karanjbhatia.workers.dev   (the name is set in wrangler.jsonc)
  (or Vercel:  npx vercel --prod)      then press Ctrl+Shift+R on the live page.

YOUR MASHA GIFS  ->  put them in gifs/
  * Simplest: name them 1.gif, 2.gif ... (up to 20). Any other names: run  python3 tools/build_gifs.py  (needs: pip install pillow)
  * That same command also builds gifs/combined.gif (all GIFs tiled into one) used by the background copies.
  * A key's GIF shows ONLY while that key is held and restarts every press. The top bar says how many GIFs were found,
    or tells you none were found in /gifs/.  Deploy again after adding / changing GIFs, then Ctrl+Shift+R.
  * Background copies / their opacity / positions:  CONFIG.gifs.bg  at the top of app.js.

MORE INSTRUMENT SOUNDS
  Drop .wav files into instruments/sounds/ named  family_anything.wav , then run
        python3 tools/build_instruments.py
  and deploy again.

FOR VISITORS: HOW TO GET IT
  Everyone:   just open the website. Nothing to install. Type, or tap the keys.
  Linux:      MAKE IT PERMANENT NOW -> LINUX tab -> download -> bash ~/Downloads/truehapticx-install.sh
  Windows:    install Python from python.org (tick "Add python.exe to PATH"), MAKE IT PERMANENT NOW -> WINDOWS tab -> download ->
              PowerShell:  powershell -ExecutionPolicy Bypass -File $HOME\Downloads\truehapticx-install.ps1
  Mac:        MAKE IT PERMANENT NOW -> MAC tab -> download -> Terminal:  bash ~/Downloads/truehapticx-install-mac.sh
              then allow Python/Terminal in System Settings > Privacy & Security > Input Monitoring.
  Phone:      iPhone: Safari > Share > Add to Home Screen.  Android: Chrome > menu > Add to Home screen.
              (Phones cannot hear keys outside the app, so there is no background helper on phones.)
  Turn it off any time: the red STOP IT NOW button on the website.


FIREFOX EXTENSION (Add-ons developer upload)
  1. Put your GIFs in gifs/ (any names).
  2. Run:  python3 tools/make_firefox_extension.py     ->  masha-soundboard-firefox.zip (manifest at the zip root)
  3. Test:  Firefox -> about:debugging#/runtime/this-firefox -> Load Temporary Add-on -> pick the zip (or its manifest.json)
  4. Upload: https://addons.mozilla.org/developers/ -> Submit a New Add-on -> "On this site" (listed) or "On your own" (self-distributed) -> upload the zip.
  The toolbar button opens the soundboard in a tab, fully offline. Extension id: truehapticx-masha@karanjbhatia.workers.dev
  Needs Firefox 140+ (declares "no data collected"). The MAKE IT PERMANENT installers still download the helper from the website,
  so keep https://mashakb.karanjbhatia.workers.dev deployed.
