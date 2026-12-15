> Historical prototype only. Use an isolated checkout of a967ea7 and test credentials. Do not follow the production rollout steps in this archived document.

# Ligera Synergy administrator security patch

Apply to a clean private signage checkout matching the GitHub main files used for this patch. From the checkout, use Node 22 or newer and run the following with the extracted patch path.

    git apply --check /path/to/eight-digit.patch
    git apply /path/to/eight-digit.patch
    npm ci
    npm run check

Use an isolated HTTPS staging domain and separate private Blob store first. Do not give previews production credentials. No live configuration or keys are included.

## Set up and test

1. Keep an independent hosting administrator recovery route. Back up existing secrets in a password manager. Run node scripts/provision-admin.mjs on a trusted machine. The new private home folder contains sensitive data. Never upload the folder or share its QR image.
2. For RSA rotation, export the OLD public key with openssl pkey -in old-private.pem -pubout and set SIGNAGE_PREVIOUS_RSA_PUBLIC_KEY to that PEM before changing SIGNAGE_RSA_PRIVATE_KEY to the new private.pem contents. Use multiline PEM values. Old RSA sessions require sign-in again. Verify existing displays and new pairings. Remove the previous public key when old pairings are replaced. Legacy HMAC pairings remain supported.
3. Scan enroll.png with an authenticator supporting SHA-512, 8 digits, 30 seconds and an 80-byte secret. Set SIGNAGE_ADMIN_TOTP_KEY to the contents of totp.txt. Verify two successive codes on staging. If incompatible, retain the existing 40-hex-character SHA-1 setting and six digits. Never truncate a key. Protect or securely remove setup files after backup.
4. Set SIGNAGE_PASSKEY_ORIGIN to the exact canonical HTTPS origin without a trailing slash. Set SIGNAGE_PASSKEY_ENROLL to 1 only for supervised first enrollment. Redeploy. Open /admin, enter the password and current code and approve the passkey. Immediately remove SIGNAGE_PASSKEY_ENROLL and redeploy. The server requires password and passkey, plus TOTP whenever configured. The administrator REST password flow is blocked. Business accounts are unchanged.
5. Test logout, sign-in, cancellation and revocation on the intended iPhone or Mac. Use a fresh code after cancellation. Verify simultaneous attempts cannot consume the same challenge or code against actual private Blob storage. Challenges expire after two minutes. Repeat setup with separate secrets on production only after staging passes.

## Recovery and scope

One administrator credential per origin is supported. Prefer a backed-up passkey. For a lost credential, restrict access to the site, verify ownership independently, rotate compromised secrets and archive the matching private admin-security/<SHA256 of origin>/credential.json outside the store. Wait until pending challenges expire. Repeat supervised enrollment, close enrollment and retest before reopening. Existing sessions may remain valid for up to four hours. Removing SIGNAGE_PASSKEY_ORIGIN disables the passkey requirement, so protect deployment settings.

Tests use simulated storage and a software authenticator. Physical device and hosted Blob concurrency tests remain outstanding. The local Chromium virtual authenticator crashed during registration. A longer TOTP seed does not increase the number of possible eight-digit codes.
