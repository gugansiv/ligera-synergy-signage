# Ligera Synergy development snapshot

This branch starts from cf473a1, which includes the Android 1.3 release, offline player, local Wi-Fi import, separate administrator sign-in page, password changes and 30-day browser trust. The snapshot adds a browser test and the earlier authentication prototypes. It preserves the production application files exactly as they were at that commit.

## Check the current application

Run npm ci followed by npm run check from the repository root with Node 22.12+ or 24. For the mobile layout smoke test, install Python 3.9+ with Playwright and Chromium in a test environment, then run the following after the build.

    python -m playwright install chromium
    python test/browser/admin-device.py

The browser test intercepts requests locally. It checks enrollment, layout and the trusted code-only form. It does not connect to the production store or test a physical authenticator. Set CHROMIUM_PATH to use an installed Chromium executable.

## Archived authentication experiments

The files in auth-prototypes contain two alternative versions of the same experiment. Each includes WebAuthn, RSA-4096 signing, an 80-byte authenticator secret, local key generation and tests. The later version uses six digits. Neither patch is part of the live application.

Both patches were checked against a967ea70a2c8ecaace3d1bfad03715d1075420ef. They predate the dashboard password store and browser trust. Do not combine them, apply them to main, or deploy them over the current login. To inspect the six-digit version locally, run these commands from this branch in a clean checkout.

    git worktree add --detach ../ligera-auth-lab a967ea70a2c8ecaace3d1bfad03715d1075420ef
    git -C ../ligera-auth-lab apply --check "$PWD/development/auth-prototypes/six-digit.patch"
    git -C ../ligera-auth-lab apply "$PWD/development/auth-prototypes/six-digit.patch"

Use disposable credentials and isolated storage. The setup documents are historical. No administrator passwords, QR images or generated keys are included.
