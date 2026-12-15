# Ligera Synergy Signage

Publish a menu, promotion or announcement to one screen or a group of displays. Schedule changes in London time, check which playlist is due to play and see when each screen last connected.

[Open Studio](https://ligera-synergy-signage.vercel.app/) · [Administrator sign-in](https://ligera-synergy-signage.vercel.app/admin) · [TV player](https://ligera-synergy-signage.vercel.app/tv) · [API reference](https://ligera-synergy-signage.vercel.app/docs.html)

![Orchard Coffee demo studio with three screens online across two locations, six media assets and four playlists](docs/images/overview.png)

## Visual setup guide

[Upload media](#upload-media) · [Build a playlist](#build-a-playlist) · [Connect a display](#connect-a-display) · [Schedule playback](#schedule-playback) · [Check the result](#check-the-result) · [Admin access](#set-up-administrator-sign-in) · [Troubleshooting](#troubleshooting)

Start in [Studio](https://ligera-synergy-signage.vercel.app/) with your business account. If you're a platform administrator, open the business you want to manage first. The example below uses a fictional café called **Orchard Coffee**. Follow along with your own media and use only the codes shown on your devices.

### Upload media

Open **Media → Upload media**, choose a file and select **Upload**. Wait for the file to appear in the library, then use **Preview** to check it. Repeat for the second image.

<img src="docs/images/upload.png" width="460" alt="Upload media dialog showing Breakfast board.png selected and the Upload button">

The file picker shows whether the upload is public or private. Anyone with a public media URL can open it. The limit is 250 MB per file. Supported images include JPEG, PNG, WebP, GIF and AVIF. For video, use MP4 or WebM.

### Build a playlist

1. Open **Playlists → Create playlist** and name it **Breakfast menu**.
2. Choose **Breakfast board.png**, select **Add to sequence** and set the duration to **12** seconds.
3. Add **Coffee offer.png** for **8** seconds. Use the up arrow to move an item earlier or × to remove it.
4. Select **Save playlist**. These two images now make a 20-second loop.

<img src="docs/images/sequence.png" width="460" alt="Breakfast menu playlist with two images set to 12 and 8 seconds, followed by Save playlist">

For the optional breakfast schedule below, create a second playlist called **All day menu** with the content you want to show outside breakfast hours.

### Connect a display

**Register the screen.** Open **Screens → Add screen**. Give it a recognisable name and location, such as **Front counter** and **Main shop**. Leave the TV pairing code blank to pair later, then choose **Register screen**. Skip registration if the screen already exists.

<img src="docs/images/register.png" width="440" alt="Register a screen form with the Front counter name, Main shop location and an optional pairing code">

**Assign content.** Choose **Assign playlist** beside the screen, select a default playlist and click **Publish schedule**. For a single loop, use **Breakfast menu** without a time window.

![Front counter in the Screens list with Pair this screen and Assign playlist controls](docs/images/screens.png)

**On the TV**, open [the TV player](https://ligera-synergy-signage.vercel.app/tv) and leave it open. A new player shows a QR code and an eight-character pairing code that refreshes every ten minutes.

![TV pairing screen showing two ways to connect and the fictional DEMO-1234 pairing code](docs/images/tv.png)

**On your phone or laptop**, scan the TV’s QR code with your camera or choose **Pair display** in Studio and enter the TV code. Confirm that the screen name and code match the intended TV, then choose **Connect display**. Check the TV for playback and select **Full screen**.

<img src="docs/images/approve.png" width="440" alt="Pair a display dialog with Front counter selected and the Connect display button">

### Schedule playback

To show breakfast only on weekday mornings, open **Screens → Assign playlist** for **Front counter**.

1. Set **Default playlist** to **All day menu**.
2. Choose **Add time window** and select **Breakfast menu**.
3. Set **Start** to **08:00** and **End** to **11:00**. Tick Monday through Friday. Leave the date fields empty for a repeating weekly schedule.
4. Select **Publish schedule**. If windows overlap, the first matching one wins. Use **Move earlier** to change priority.

<details>
<summary>View the full weekday schedule form</summary>

<img src="docs/images/schedule.png" width="440" alt="Schedule form showing the all-day default, breakfast from 08:00 to 11:00, weekdays selected and Publish schedule">

</details>

### Check the result

Open **Campaign planner**, choose a preview time and find **Front counter**. The planner shows the expected playlist. Check the time zone beside the preview field, as schedules use London time.

![Campaign planner preview at 09:00 London time showing Breakfast menu on Front counter](docs/images/planner.png)

| Preview in London time | Expected playlist |
| --- | --- |
| Tuesday at 08:00 | Breakfast menu |
| Tuesday at 11:00 | All day menu |
| Saturday at 09:00 | All day menu |

For actual playback, check the physical display and open **Reports → Load report**. Reports record playback events such as image loads and video starts. They cannot tell you how long someone watched.

### Set up administrator sign-in

Use the [administrator page](https://ligera-synergy-signage.vercel.app/admin) on a device you control. The **six-digit authenticator code** is for your account. The **eight-character TV code** pairs a display.

<details>
<summary>1. Trust a private browser for up to 30 days</summary>

Enter your password, tick **Use a code next time on this browser** and choose **Set up authenticator**. If the site already requires an authenticator code, enter it with your password and use the existing authenticator entry.

<img src="docs/images/trust.png" width="370" alt="Administrator sign-in with the 30-day trust option checked">

</details>

<details>
<summary>2. Link your authenticator if a new QR appears</summary>

Scan the QR on your own administrator page with your authenticator app. Within five minutes, enter the new six-digit code and choose **Verify and sign in**. Keep the QR private.

<img src="docs/images/enrol.png" width="370" alt="Example only of the QR setup and six-digit verification form">

</details>

<details>
<summary>3. Use a fresh code on your next visit</summary>

Return in the same browser profile. Enter the current code and choose **Sign in as administrator**. Choose **Use password** to return to the password form.

<img src="docs/images/code.png" width="370" alt="Trusted browser sign-in showing the six-digit code field and password fallback">

</details>

Signing out leaves browser trust active. Select **Forget this browser** to remove it. Clearing site cookies or [changing the administrator password](#changing-the-ligera-synergy-platform-password) also ends trust.

### Troubleshooting

| What you see | What to check |
| --- | --- |
| No upload or pairing controls | Open the intended business. Ask its owner to check your media or screen permissions. |
| Awaiting player | Open `/tv` on the display and approve the current code for that screen. |
| TV code expired | Use the newest code shown on the TV. Keep the player open until approval completes. |
| The wrong playlist plays | Check the default, time zone, weekdays and rule order in Campaign planner. A window crossing midnight uses its starting day. |
| The screen shows Offline | Check power and network access. Studio marks a screen offline after six minutes without contact. A saved loop may still be playing. |
| An admin code fails | Select the entry for this browser and wait for a fresh code. If browser trust expired, choose **Use password** and set up trust again. |

[Android and offline playback](#android-offline-playback-and-wi-fi-transfer) · [Installation](#build-and-operate) · [Release checks](#release-checks) · [Back to top](#ligera-synergy-signage)

## Operator workflow

Once a playlist is assigned, saving edits updates its online displays on their next poll, normally within 30 seconds. Video playback is muted and ends at the configured duration or the end of the file, whichever comes first.

For a kiosk that needs a direct link, open **Screens → Player link**. Keep that URL private. Revoking it disconnects previous copies on their next successful poll.

For integrations, open [the API reference](https://ligera-synergy-signage.vercel.app/docs.html). A successful `POST /api/session` returns a four-hour token for the `x-access-token` header. Device credentials have a separate read-only scope.

## Build and operate
Use Node 22.12+ or 24. Run npm ci, npm test and npm run build. Deploy the source root to Vercel with the Vite framework; /api contains the Node functions and dist is the static output. For local integration run vercel dev with a separately connected private Blob store. Never use the production store for test fixtures. Connect the private workspace store with BLOB_READ_WRITE_TOKEN and the public media store with SIGNAGE_MEDIA_READ_WRITE_TOKEN. Configure SIGNAGE_ADMIN_HASH as a secret containing hex salt (16 random bytes), a colon, and hex scrypt output (32 bytes; N=32768, r=8, p=3; use the hex salt string as the scrypt salt). SIGNAGE_PASSWORD remains available for legacy installations. Set SIGNAGE_SECRET for an independent signing key if desired. Changing the signing key invalidates current sessions and device links. Known store keys are studio/workspace.json, status/<screen-id>.json and media/<uuid>.<extension>. Writes require the current workspace ETag for optimistic concurrency.

## Studio 2 display and scheduling
In Playlists, open Display settings to select a full-screen, split or three-zone composition. The side and banner zones each show one asset; videos in those zones loop independently. Rotate the layout for a portrait-mounted panel, add a logo, a London clock or a scrolling message. A separate playlist can supply advert inserts after blocks of main items. The final, shorter block also ends with an insert. Existing playlists start full-screen. Media supports GIF, AVIF, plain-text notices and sandboxed HTTPS pages in addition to the original upload types. Embedded providers must permit framing.

Register screens, create a group and publish the same default and up to 20 ordered time windows to its current members in one save. Membership changes do not reprogram a screen until the next publish. Select weekdays and optional inclusive calendar dates. Equal start and end times cover the full day. Midnight windows use the starting day's weekday/date in Europe/London.

Reports show up to 500 recent main-zone events per screen with CSV export. An event measures a notice displayed, image loaded or video started. It does not measure viewing time. Embedded pages, offline periods, secondary zones and unsent batches are excluded. Playback credentials and stored workspaces from the preceding version remain compatible.

## Reference coverage
The Setup tab covers browser pairing and links to vendor hardware downloads. The piSignage data sheet, user guide, layout guide, downloads catalog and GitHub player setup informed this independent implementation. Native image provisioning, USB/offline delivery, hardware power and GPIO, remote OS management, transcoding, licensed services, single sign-on and third-party account integrations require additional integration work. The browser player does not implement the vendor management protocol.

For intermittent connections, open the paired browser player online, reload once, then choose **Save for offline use**. Keep the browser's site storage enabled. The player caches the current image/video/notice loop on that device and resumes online scheduling when contact returns. Save again after changing the loop. Offline content persists locally until cleared or replaced. A disconnected device receives revocation when it reconnects. Web pages require connectivity and are excluded from offline packages. Local browser quota and media CORS permissions apply.

## Pair from a TV code or a phone
Set the kiosk start address to the studio’s /tv page. On a new browser the player displays an eight-character code and a QR code. Scan it with a phone, sign into Studio, select the intended screen, and approve. Alternatively use Screens → Pair this screen on a laptop. Register a screen in Studio first if needed. Codes refresh after ten minutes. Approval requires screen management access and redemption requires a separate secret held by that kiosk. The browser saves its device pairing across restarts in the same browser profile. The original private player link remains available in Screens.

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

The [Android launcher](public/Signage.apk) is included in the repository. See the [Android source and build instructions](signage-android/README.md) for installation and upgrades.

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

## Customer accounts and screen approvals

Customers can use **My profile → Change password** in a signed-in browser. Changing a password ends other sessions. Changing the username still requires the current password.

The first screen is free. Each additional screen costs £2 per month. Requests appear on the platform dashboard and in Support. Send the payment link from the screen ticket. After checking the payment, open **Screens → Review request** and confirm payment to approve that screen or issue a single-use key. Unused keys expire in seven days. Billing and renewal checks are manual.

## Browser regression checks

After `npm run check`, run these from the repository root in a Python virtual environment. The tests use mock API responses and local build files. Set `CHROMIUM_PATH` to use an installed Chromium executable instead of downloading one.

```sh
python -m pip install playwright
python -m playwright install chromium
python test/browser/admin-device.py
python test/browser/studio-flows.py
```

The checks cover mobile administrator sign-in, desktop and mobile customer password changes, screen requests, payment links, key issuance and schedule conflicts. They do not submit real payments or change live accounts.
