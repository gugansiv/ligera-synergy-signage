package uk.co.bonappetitcafe.signage;

import android.app.*;
import android.app.admin.DevicePolicyManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import android.widget.*;

public final class Player extends Activity {
    private static final String HOST = "signage.bonappetitcafe.co.uk";
    private static final String URL = "https://" + HOST + "/player.html";
    private WebView web;
    private FrameLayout root;
    private LinearLayout error;
    private boolean loaded;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        immerse();
        root = new FrameLayout(this);
        web = new WebView(this);
        root.addView(web);
        setContentView(root);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest r) {
                return r.isForMainFrame() && !allowed(r.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !allowed(Uri.parse(url));
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) showError();
            }
            @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) {
                if (r.isForMainFrame() && e.getStatusCode() >= 400) showError();
            }
        });
        if (managed() || getPreferences(0).getBoolean("started", false)) openPlayer();
        else new AlertDialog.Builder(this).setTitle("Welcome to Signage")
            .setMessage("Pin this display to keep the player on screen. Android will show how to unpin it. You can also open the player first and press Back for options.")
            .setPositiveButton("Pin display", (d,w) -> { openPlayer(); pin(); })
            .setNegativeButton("Open player", (d,w) -> openPlayer())
            .setOnCancelListener(d -> openPlayer()).show();
    }

    private boolean allowed(Uri u) {
        return "https".equalsIgnoreCase(u.getScheme()) && HOST.equalsIgnoreCase(u.getHost())
            && (u.getPort() == -1 || u.getPort() == 443) && u.getUserInfo() == null
            && ("/player.html".equals(u.getPath()) || "/tv".equals(u.getPath()));
    }
    private void openPlayer() {
        getPreferences(0).edit().putBoolean("started", true).apply();
        if (!loaded) { loaded = true; web.loadUrl(URL); }
    }
    private boolean managed() {
        return getSystemService(DevicePolicyManager.class).isLockTaskPermitted(getPackageName());
    }
    private int lockState() {
        return getSystemService(ActivityManager.class).getLockTaskModeState();
    }
    private void pin() {
        if (lockState() == ActivityManager.LOCK_TASK_MODE_NONE) {
            try { startLockTask(); }
            catch (SecurityException e) { Toast.makeText(this, "Android could not lock this display. Check the device kiosk settings.", Toast.LENGTH_LONG).show(); }
        }
    }
    @Override protected void onResume() {
        super.onResume();
        if (managed()) pin();
    }
    @Override public void onBackPressed() {
        if (lockState() != ActivityManager.LOCK_TASK_MODE_NONE) return;
        new AlertDialog.Builder(this).setTitle("Display options")
            .setPositiveButton("Keep playing", null).setNeutralButton("Pin display", (d,w) -> pin())
            .setNegativeButton("Exit player", (d,w) -> finish()).show();
    }
    private void immerse() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }
    @Override public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) immerse();
    }
    private void showError() {
        if (error != null) return;
        error = new LinearLayout(this);
        error.setOrientation(LinearLayout.VERTICAL);
        error.setGravity(Gravity.CENTER);
        error.setBackgroundColor(0xff173b37);
        TextView title = new TextView(this);
        title.setText("Signage couldn’t load the player");
        title.setTextSize(22);
        error.addView(title);
        Button retry = new Button(this);
        retry.setText("Retry connection");
        retry.setOnClickListener(v -> { root.removeView(error); error = null; web.loadUrl(URL); });
        error.addView(retry);
        root.addView(error);
        retry.requestFocus();
    }
}
