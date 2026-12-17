# Saffron Frontier Online
Original mobile-first AFK RPG with three permanent classes and a bright isometric anime environment. Modestly dressed male characters, concealed faces, physical combat, no music or magic.

## Preview
The Android app uses an isolated WebView, bundled sprites, native HTTPS RPC bridge, and device-local guest credential. Opening/resuming checks the online-live release; verified game-content updates apply on next cold launch. Native changes require a new APK. This is a debug-signed preview, not a production signing setup; guest credentials are lost if app data is cleared or the app is uninstalled.

## Backend
The dedicated Supabase database is in London. Apply backend/schema.sql for a fresh database. The server manages elapsed hunt rewards up to 24 hours, class choice, loot, equipment, salvage, enhancement, talents, zone access, private dungeon progress and player presence. Nearby players use real presence and the shared world boss has server-side HP. Normal hunt mobs and personal dungeon combat are visual simulations of server-calculated progression, not a shared authoritative multiplayer arena. Affixes, training, matching sets and unique traits affect server hunt efficiency and loot chance; individual combat damage effects are approximated in the elapsed-time simulation. Guest accounts can later be linked to Google via the nullable auth_user field; no Google OAuth configured yet.

## Build
Run node --check web/game.js and python3 scripts/bundle.py. Android build requires JDK 17, Gradle 8.10.2, Android SDK 35. GitHub Actions builds the debug APK, checks its signing and publishes game bundles. 


## V3 — Camp and combat update
Practical field belts and utility pouches replace jewelry slots. Legacy items convert on their owner's next RPC, preserving item IDs, rarity, rolls, enhancements and locks; collisions preserve the displaced item in the bag. The camp offers repeatable hunt contracts and slot-targeted smithing with guaranteed rarity. The renderer uses armed character sheets, six-frame enemy locomotion, class-specific physical impact effects, interpolated peer movement, cached background/labels and capped device-pixel rendering. Mobile bottom navigation reserves 48 CSS pixels for Android system controls. Frame rate and safe-area behavior still require testing on real devices.

## V4 — Living Frontier
Eight ordinary drop rarity tiers: Common 45%, Uncommon 30%, Rare 17%, Epic 6%, Legendary 1.7%, Unique 0.28%, Masterwork 0.019%, Anomaly 0.001%. Existing rarity indexes remain unchanged. New weapon and armor families, boss-exclusive names, Masterwork visual variants, regional backgrounds and six animated enemy categories. No magic, music, amulets or charms.

Six clearly labeled AI companions with stable identities, rule-based contextual replies, individual progression counters, roaming animations and persistent parties of up to three. Party membership provides a server-calculated hunt efficiency modifier. Guilds are shared server-side: create/join/leave, player roster and rank, live-polled chat, contribution, guild captain and reward claim, and recruitment of up to three simulated AI guild companions. This is not a general-purpose language model or a fully authoritative shared combat instance; AI combat and ordinary mobs are visual simulations and server rewards are calculated from elapsed hunt time. Physical device performance remains unverified.
