# Saffron Frontier

Original mobile-first anime AFK RPG. Warrior, Assassin and Deadeye, physical combat, stylized concealed male characters, no music or magic. This is a local offline RPG prototype; multiplayer services are not yet implemented.

## Android preview

GitHub Actions builds the first installable APK and publishes it under Releases → Saffron Frontier Android preview. Download Saffron-Frontier.apk. Android may ask you to allow installation from the browser or file manager.

The APK includes the entire current game, works offline, and checks the public live release for newer content whenever the app resumes. Verified game content is cached in the app's private files and takes effect on the next full app launch, without reinstalling the APK. It uses the same WebView origin so local progress is retained. A failed update preserves the previous version. Native/Android wrapper changes need a new APK signed with the same production key; this debug preview is not suitable for a permanent native upgrade chain.

## Local browser

Open web/index.html in a browser (or serve the web folder). The files work without a backend.

## Build

With Android SDK 35, Java 17 and Gradle 8.10.2, run:
```sh
python3 scripts/bundle.py
gradle -p android :app:assembleDebug
```

Commit updates to web/, android/, scripts/ or the Android workflow on main. The workflow checks JavaScript syntax, bundles the complete game, verifies APK signing, and publishes content atomically by uploading the versioned game bundle before the new checksum manifest.

For production native releases establish a private signing key with secure backups and use the signingConfigs.release environment variables in android/app/build.gradle. Never commit keystore files or signing credentials.
