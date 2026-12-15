# Ligera Synergy Signage
An original Vercel application for Ligera Synergy. An administrator uploads public media, sequences playlists, pairs browser screens and publishes London-time daily schedules. The browser player polls for changes every 30 seconds and reports contact at most once per four minutes. Screens become offline after six minutes without contact. Playback requires a network connection to fetch signed media. MP4/WebM playback uses the shorter of the configured duration and the video length. Display playback is muted for kiosk autoplay.

## Visual setup guide

**Signing in?** Use the six digits from your authenticator app. **Connecting a TV?** Use the eight characters on the TV. All codes and QR images below are examples. Use the ones shown on your own devices.

### Set up administrator sign-in

Open [Administrator sign in](https://ligera-synergy-signage.vercel.app/admin) on a private browser. Business owners and team members use [Studio sign-in](https://ligera-synergy-signage.vercel.app/) instead.

| 1. Trust this browser | 2. Link your authenticator | 3. Sign in next time |
| --- | --- | --- |
| ![Password form with the 30-day trust option checked](docs/images/trust.png) | ![Example QR setup with the six-digit verification field](docs/images/enrol.png) | ![Trusted browser showing only the six-digit code field](docs/images/code.png) |
| Enter your password. Tick **Use a code next time on this browser** and choose **Set up authenticator**. | Scan the QR on your own page with your authenticator app. Within five minutes, enter the new code and select **Verify and sign in**. | In the same browser profile, enter a fresh code and select **Sign in as administrator**. |

If your administrator already requires a code, enter it with your password during setup. You can use the existing authenticator entry without scanning a new QR.

Trust lasts up to **30 days**, including after sign-out. Select **Forget this browser** on the sign-in page to remove trust. Clearing site cookies or changing the administrator password also ends trust. Keep your password available for new devices.

### Connect a display

1. In the business workspace, open **Screens**. Choose **Add screen** if your display is missing. Choose **Assign playlist** beside its name and save a playlist containing media.

   ![Screens list showing Add screen, Pair this screen and Assign playlist for the Front counter display](docs/images/screens.png)

2. Open [the TV player](https://ligera-synergy-signage.vercel.app/tv) on the display. Leave it open while you pair. The code refreshes every ten minutes.

   ![TV pairing page with an example QR and the sample code DEMO-1234](docs/images/tv.png)

3. On your phone, scan the TV’s QR with the camera, or choose **Pair display** in Studio and type the TV code. Match the selected screen and the code before choosing **Connect display**. Check that the assigned playlist starts on the TV.

   <img src="docs/images/approve.png" width="460" alt="Pair a display dialog with Front counter selected, a sample TV pairing code and the Connect display button">

## Operator workflow
1. Open /admin for platform administrator sign-in. Business owners and team members sign in at / with their account username and password.
2. In Media, upload JPEG, PNG, WebP, MP4 or WebM (250 MB per file). Uploads go directly to the public media store. Anyone with a media URL can read that file.
3. In Playlists, add items in order and set each duration in seconds. Use the up arrow or remove button to adjust the sequence. Editing an assigned playlist updates its screens on the next poll.
4. In Screens, register the device and choose Assign playlist. Add an optional daily override using Europe/London time. Overnight schedules are supported.
5. Use Player link to pair the device. Open the URL in Chromium on a Raspberry Pi, desktop or compatible signage browser. Use Full screen or launch Chromium in kiosk mode. Revoking the link disconnects previous copies on the next successful poll.
6. Open /docs.html to experiment with the REST API. POST /api/session returns a four-hour token for the x-access-token header. Device credentials have a separate read-only scope. The app uses its own API and browser player.

## Build and operate
Use Node 22.12+ or 24. Run npm ci, npm test and npm run build. Deploy the source root to Vercel with the Vite framework; /api contains the Node functions and dist is the static output. For local integration run vercel dev with a separately connected private Blob store. Never use the production store for test fixtures. Connect the private workspace store with BLOB_READ_WRITE_TOKEN and the public media store with SIGNAGE_MEDIA_READ_WRITE_TOKEN. Configure SIGNAGE_ADMIN_HASH as a secret containing hex salt (16 random bytes), a colon, and hex scrypt output (32 bytes; N=32768, r=8, p=3; use the hex salt string as the scrypt salt). SIGNAGE_PASSWORD remains available for legacy installations. Set SIGNAGE_SECRET for an independent signing key if desired. Changing the signing key invalidates current sessions and device links. Known store keys are studio/workspace.json, status/<screen-id>.json and media/<uuid>.<extension>. Writes require the current workspace ETag for optimistic concurrency.

## Studio 2 display and scheduling
In Playlists, open Display settings to select a full-screen, split or three-zone composition. The side and banner zones each show one asset; videos in those zones loop independently. Rotate the layout for a portrait-mounted panel, add a logo, a London clock or a scrolling message. A separate playlist can supply advert inserts after blocks of main items. The final, shorter block also ends with an insert. Existing playlists start full-screen. Media supports GIF, AVIF, plain-text notices and sandboxed HTTPS pages in addition to the original upload types. Embedded providers must permit framing.

Register screens, create a group and publish the same default and up to 20 ordered time windows to its current members in one save. Membership changes do not reprogram a screen until the next publish. Select weekdays and optional inclusive calendar dates. Equal start and end times cover the full day. Midnight windows use the starting day's weekday/date in Europe/London.

Reports show up to 500 recent main-zone events per screen with CSV export. An event measures a notice displayed, image loaded or video started. It does not measure viewing time. Embedded pages, offline periods, secondary zones and unsent batches are excluded. Playback credentials and stored workspaces from the preceding version remain compatible.

## Reference coverage
The Setup tab covers browser pairing and links to vendor hardware downloads. The piSignage data sheet, user guide, layout guide, downloads catalog and GitHub player setup informed this independent implementation. Native image provisioning, USB/offline delivery, hardware power and GPIO, remote OS management, transcoding, licensed services, single sign-on and third-party account integrations require additional integration work. The browser player does not implement the vendor management protocol.

For intermittent connections, open the paired browser player online, reload once, then choose Save offline loop. Keep the browser's site storage enabled. The player caches the current image/video/notice loop on that device and resumes online scheduling when contact returns. Save again after changing the loop. Offline content persists locally until cleared or replaced. A disconnected device receives revocation when it reconnects. Web pages require connectivity and are excluded from offline packages. Local browser quota and media CORS permissions apply.

## Pair from a TV code or a phone
Set the kiosk start address to the studio’s /tv page. On a new browser the player displays an eight-character code and a QR code. Scan it with a phone, sign into Studio, select the intended screen, and approve. Alternatively use Screens → Pair this screen on a laptop. Register a screen in Studio first if needed. Codes refresh after ten minutes. Approval requires an administrator session and redemption requires a separate secret held by that kiosk. The browser saves its device pairing across restarts in the same browser profile. The original private player link remains available in Screens.

### RSA-2048 credential signing

Set the server-only production environment variable `SIGNAGE_RSA_PRIVATE_KEY`
to a PEM-encoded 2048-bit RSA private key. Generate it with
`openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048` and store the
output in the hosting environment's secret manager. Keep it out of source,
archives and client-side environment variables.

With the key configured, newly issued studio sessions and display pairing
credentials use RSA-PSS with SHA-256. Keep the existing signing secret during
migration so valid legacy sessions and paired displays continue working.
Replacing the RSA key requires RSA sessions to sign in again and RSA-paired
displays to pair again. Continue using HTTPS and password hashing.

### Browser sessions and administrator MFA

Browser sign-in uses a Secure, HttpOnly, SameSite cookie. REST clients continue
to receive a bearer token. The explicit logout endpoint revokes the active
credential using private Blob storage. Session checks and public request
limits depend on private Blob availability.

Administrator MFA is enabled by setting `SIGNAGE_ADMIN_TOTP_KEY` to a
random 20-byte seed encoded as 40 hexadecimal characters in the production
secret manager. Enroll the same seed in the administrator's authenticator
(Base32 encoding, six digits, SHA-1, 30-second period) before enabling it.
Pass its current code as `code` to the administrator session endpoint.
Keep a protected copy of the seed for recovery. On `/admin`, the code field appears automatically when administrator MFA is configured. The optional browser setup described above is separate from enforcing MFA for all administrator password logins.

The enforced Content Security Policy restricts scripts, workers, embedding,
form destinations and base URLs. The broader media and network policy remains
in report-only mode. Keep the existing signing secrets when upgrading.
Sessions issued before this release expire normally. New sessions have
individual random identifiers, so signing out affects only that login.

## Release checks

Run `npm ci` followed by `npm run check` on Node 22.12+ or 24. This runs
the regression suite, builds all five entry points and checks the generated
offline player manifest. Before promoting a deployment, use a test business
to verify uploads, pairing, offline playback, revocation and administrator
business creation against the configured private and public stores.

## Source snapshot

This export uses the 6 December 2026 sidebar update, which includes the security hardening changes. It includes the compiled Android launcher in `public/Signage.apk`. The Android launcher source and build instructions are in `signage-android/`.

The historical Vercel team usage figures are omitted. The hosting screen shows an empty state until a deployment supplies a snapshot in `lib/hosting-usage.json`. Store production secrets in the deployment environment. Keep existing signing keys when migrating an installation.

## Android offline playback and Wi-Fi transfer

Deploy the API and web player together. Open the updated player once online on
each paired Android display. The existing launcher loads the web player. It needs
a current WebView with service workers, Cache Storage, WebRTC and streaming
responses. On Android, each changed loop saves automatically. Open the player
controls to check the save status before disconnecting. Images, videos and
notices are saved in the app's WebView storage. Embedded web pages need internet.
During an outage the saved loop repeats, without fetching later schedule changes.
Clearing app data or device storage pressure can remove the copy.

### Send a replacement loop

1. Put both devices on a network that allows direct connections. Use devices
   already synced to the same business. Tap the display or use the remote to
   show controls. Choose **Wi-Fi transfer** on the receiving player.
2. Choose **Receive with code** for a ten-minute code when the studio is
   reachable. When already offline, choose **Receive offline**. Copy the entire
   offer to the sender using a trusted local text transfer method.
3. On a phone or laptop, use **Screens → Wi-Fi transfer** with screen and media
   permissions. Keep the signed-in dashboard open before losing internet.
   Choose supported images and videos and set seconds per clip. On another
   display choose **Wi-Fi transfer → Send saved loop**. This sends the main
   sequence including saved notices and timings, without side panels or tickers.
4. Enter the code or paste the offline offer and choose **Send loop**. For
   offline setup, copy the reply back to the receiving display and select
   **Connect**. Offline setup requires a way to paste text on both devices.
5. Check the item count, first title and size on the receiving device.
   Choose **Accept and play** and keep both windows open until the save finishes.
   The local loop persists across restarts. Choose **Resume studio** when online
   to download and restore the assigned playlist. No cloud playlist is edited.

Transfers use a direct WebRTC data channel without a relay. The code service
exchanges connection details only. Manual setup authenticates those details
with a business-specific key cached at the last sync. Treat paired devices
and connection texts as private. Offline devices cannot learn about account
changes or revocation until they reconnect. Guest Wi-Fi isolation, firewall
rules or unsupported WebViews can prevent a direct connection.

A transfer accepts up to 200 items, 250 MiB per file, 1 GiB overall and 60 KB
of metadata. Keep space for both the old and new loops until the save finishes.

## Android 1.3

The signed Android player includes a bundled offline shell. See
[Android operation and testing](signage-android/README.md) for upgrading,
switching studios, direct Wi-Fi import on a trusted LAN and returning to cloud
playback. The native import is an optional local override. For business-bound
transfers use the WebRTC controls described above.

## Changing the Ligera Synergy platform password

Sign in at /admin and select Change password in Platform overview or the sidebar.
Enter your current password, a different password of 15–256 characters, its
confirmation and an authenticator code if enabled. The next sign-in requires the
new password. A change invalidates every existing admin session on this release,
including API sessions. Team accounts and player keys are unaffected.

The initial verifier comes from SIGNAGE_ADMIN_HASH or the legacy SIGNAGE_PASSWORD.
After the first change, the private Blob record at
`security/ligera-synergy-signage/platform-admin.json` takes precedence. Preserve
this record during migrations. Deleting it or reverting to a release without
this feature could reinstate the original credential. The separate café site
does not use this record.
