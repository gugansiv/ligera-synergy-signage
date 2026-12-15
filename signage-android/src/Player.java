package uk.co.bonappetitcafe.signage;

import android.app.*;
import android.app.admin.DevicePolicyManager;
import android.net.Uri;
import android.net.*;
import java.io.*;
import java.net.*;
import java.util.*;
import android.graphics.*;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import android.widget.*;

public final class Player extends Activity {
    private static final String ORIGINAL = "signage.bonappetitcafe.co.uk";
    private static final String LIGERA = "ligera-synergy-signage.vercel.app";
    private String host, playerUrl;
    private WebView web;
    private FrameLayout root;
    private LinearLayout error;
    private boolean loaded;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        host = getPreferences(0).getBoolean("ligera",false) ? LIGERA : ORIGINAL;
        playerUrl = "https://" + host + "/android-player.html";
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
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                boolean html = url.equals(playerUrl);
                if (!html && !url.equals("https://" + host + "/android-player.js")) return null;
                try {
                    Map<String,String> headers = new HashMap<>();
                    headers.put("Content-Security-Policy","base-uri 'none'; object-src 'none'; frame-ancestors 'none'; script-src 'self'");
                    headers.put("Cache-Control","no-store");
                    headers.put("Referrer-Policy","no-referrer");
                    return new WebResourceResponse(html ? "text/html" : "application/javascript","UTF-8",
                        200,"OK",headers,getAssets().open(html ? "android-player.html" : "android-player.js"));
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain","UTF-8",null);
                }
            }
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
        recoverLocal();
        if (managed() || getPreferences(0).getBoolean("started", false)) openPlayer();
        else new AlertDialog.Builder(this).setTitle("Welcome to Ligera Synergy Signage")
            .setMessage("Pin this display to keep the player on screen. Android will show how to unpin it. You can also open the player first and press Back for options.")
            .setPositiveButton("Pin display", (d,w) -> { openPlayer(); pin(); })
            .setNegativeButton("Open player", (d,w) -> openPlayer())
            .setOnCancelListener(d -> openPlayer()).show();
    }

    private boolean allowed(Uri u) {
        return "https".equalsIgnoreCase(u.getScheme()) && host.equalsIgnoreCase(u.getHost())
            && (u.getPort() == -1 || u.getPort() == 443) && u.getUserInfo() == null
            && ("/android-player.html".equals(u.getPath()) || "/player.html".equals(u.getPath()) || "/tv".equals(u.getPath()));
    }
    private void openPlayer() {
        getPreferences(0).edit().putBoolean("started", true).apply();
        if (!loaded) { loaded = true; if (local == null) web.loadUrl(playerUrl); }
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
        if (error != null || local != null) return;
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
        retry.setOnClickListener(v -> { root.removeView(error); error = null; web.loadUrl(playerUrl); });
        error.addView(retry);
        root.addView(error);
        retry.requestFocus();
    }
    private final android.os.Handler ui = new android.os.Handler(android.os.Looper.getMainLooper());
    private int session, playId;
    private LocalTransfer transfer;
    private AlertDialog transferDialog;
    private View local;
    private File[] loop;
    private int cursor;
    private File folder(String name) { return new File(getFilesDir(), name); }
    private void discard(File dir) {
        File[] files = dir.listFiles();
        if (files != null) for (File f : files) f.delete();
        dir.delete();
    }
    private void recoverLocal() {
        File active = folder("playlist"), old = folder("previous");
        if (!active.exists()) old.renameTo(active);
        if (active.exists()) discard(old);
        File[] dirs = getFilesDir().listFiles(f -> f.getName().startsWith("incoming-"));
        if (dirs != null) for (File f : dirs) discard(f);
        if (getPreferences(0).getBoolean("local",false)) startLocal();
    }
    private void stopLocal() {
        playId++;
        if (local instanceof VideoView) ((VideoView)local).stopPlayback();
        if (local != null) root.removeView(local);
        local = null;
    }
    private void cloud() {
        stopLocal();
        getPreferences(0).edit().putBoolean("local",false).apply();
        web.setVisibility(View.VISIBLE);
        web.onResume();
        if (error != null) { root.removeView(error); error = null; }
        web.loadUrl(playerUrl);
    }
    private void startLocal() {
        loop = folder("playlist").listFiles();
        if (loop == null || loop.length == 0) { toast("No local playlist saved."); return; }
        Arrays.sort(loop);
        cursor = 0;
        getPreferences(0).edit().putBoolean("local",true).apply();
        if (error != null) { root.removeView(error); error = null; }
        web.onPause();
        web.setVisibility(View.GONE);
        nextLocal();
    }
    private void nextLocal() {
        stopLocal();
        int id = playId;
        File f = loop[cursor++ % loop.length];
        Runnable next = () -> { if (id == playId) nextLocal(); };
        if (f.getName().endsWith(".mp4") || f.getName().endsWith(".webm")) {
            VideoView video = new VideoView(this);
            local = video;
            root.addView(video,new FrameLayout.LayoutParams(-1,-1,Gravity.CENTER));
            video.setOnPreparedListener(mp -> { mp.setVolume(0,0); video.start(); });
            video.setOnCompletionListener(mp -> next.run());
            video.setOnErrorListener((mp,a,b) -> { ui.postDelayed(next,1500); return true; });
            video.setVideoPath(f.getAbsolutePath());
            ui.postDelayed(() -> { if (id == playId && !video.isPlaying()) next.run(); },20000);
        } else {
            ImageView image = new ImageView(this);
            image.setScaleType(ImageView.ScaleType.FIT_CENTER);
            local = image;
            root.addView(image);
            new Thread(() -> {
                BitmapFactory.Options opts = new BitmapFactory.Options();
                opts.inJustDecodeBounds = true;
                BitmapFactory.decodeFile(f.getPath(),opts);
                opts.inJustDecodeBounds = false;
                opts.inSampleSize = 1;
                while (opts.outWidth/opts.inSampleSize > 4096 || opts.outHeight/opts.inSampleSize > 4096)
                    opts.inSampleSize *= 2;
                Bitmap bitmap = BitmapFactory.decodeFile(f.getPath(),opts);
                ui.post(() -> {
                    if (id != playId) return;
                    image.setImageBitmap(bitmap);
                    ui.postDelayed(next,bitmap == null ? 1500 : 10000);
                });
            }).start();
        }
    }
    private void toast(String msg) { Toast.makeText(this,msg,Toast.LENGTH_LONG).show(); }
    @Override public void onBackPressed() {
        if (lockState() != ActivityManager.LOCK_TASK_MODE_NONE) return;
        new AlertDialog.Builder(this).setTitle("Display options")
            .setItems(new String[]{"Receive over Wi-Fi","Play local playlist","Return to studio","Pin display","Exit player","Switch studio"},
                (d,i) -> {
                    if (i==0) receive();
                    if (i==1) startLocal();
                    if (i==2) cloud();
                    if (i==3) pin();
                    if (i==4) finish();
                    if (i==5) new AlertDialog.Builder(this).setTitle("Switch studio?")
                        .setMessage("Connect to " + (host.equals(LIGERA) ? ORIGINAL : LIGERA) +
                            " instead of " + host + "? Each studio has a separate pairing.")
                        .setNegativeButton("Cancel",null)
                        .setPositiveButton("Switch",(a,b) -> {
                            getPreferences(0).edit().putBoolean("ligera",!host.equals(LIGERA)).putBoolean("local",false).apply();
                            recreate();
                        }).show();
                }).show();
    }
    private InetAddress localAddress() throws IOException {
        ConnectivityManager cm = getSystemService(ConnectivityManager.class);
        for (Network n : cm.getAllNetworks()) {
            NetworkCapabilities caps = cm.getNetworkCapabilities(n);
            LinkProperties props = cm.getLinkProperties(n);
            if (caps == null || props == null || !caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                || caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) continue;
            for (LinkAddress a : props.getLinkAddresses())
                if (a.getAddress() instanceof Inet4Address && a.getAddress().isSiteLocalAddress()) return a.getAddress();
        }
        throw new IOException("Connect to a private Wi-Fi network first.");
    }
    private void cancelTransfer() {
        session++;
        if (transfer != null) transfer.close();
        transfer = null;
        if (transferDialog != null) transferDialog.dismiss();
        transferDialog = null;
    }
    private void receive() {
        cancelTransfer();
        int id = session;
        File dir = folder("incoming-" + UUID.randomUUID());
        if (!dir.mkdir()) { toast("Storage unavailable."); return; }
        transferDialog = new AlertDialog.Builder(this).setTitle("Receive over Wi-Fi")
            .setMessage("Starting…").setNegativeButton("Cancel",(d,i) -> cancelTransfer())
            .setOnCancelListener(d -> cancelTransfer()).show();
        ui.postDelayed(() -> { if (id==session) { cancelTransfer(); toast("Transfer expired."); } },300000);
        new Thread(() -> {
            try (Scanner scanner = new Scanner(getAssets().open("send.html"),"UTF-8").useDelimiter("\\A");
                 LocalTransfer receiver = new LocalTransfer(localAddress(),dir,scanner.next())) {
                ui.post(() -> {
                    if (id!=session) { receiver.close(); return; }
                    transfer = receiver;
                    transferDialog.setMessage("On the same trusted Wi-Fi, open\nhttp://" + receiver.address +
                        "\n\nDisplay code  " + receiver.code + "\n\nExpires in 5 minutes. Uploads are unencrypted.");
                });
                String peer = receiver.receive();
                validate(dir);
                ui.post(() -> {
                    if (id!=session) { discard(dir); return; }
                    cancelTransfer();
                    transferDialog = new AlertDialog.Builder(this).setTitle("Play these files?")
                        .setMessage(dir.list().length + " files from " + peer + ". Replace the local playlist on this display?")
                        .setNegativeButton("Discard",(d,i) -> discard(dir))
                        .setOnDismissListener(d -> discard(dir))
                        .setPositiveButton("Replace and play",(d,i) -> {
                            File active=folder("playlist"), old=folder("previous");
                            discard(old);
                            if (active.exists() && !active.renameTo(old)) { toast("Cannot replace playlist."); return; }
                            if (!dir.renameTo(active)) { old.renameTo(active); toast("Storage unavailable."); return; }
                            startLocal();
                            discard(old);
                        }).show();
                });
            } catch (Exception e) {
                discard(dir);
                ui.post(() -> { if (id==session) { cancelTransfer(); toast("Check private Wi-Fi, media format and free space. Previous playlist kept."); } });
            }
        }).start();
    }
    private void validate(File dir) throws IOException {
        for (File f : dir.listFiles()) {
            if (f.getName().endsWith(".mp4") || f.getName().endsWith(".webm")) {
                android.media.MediaMetadataRetriever r = new android.media.MediaMetadataRetriever();
                try {
                    r.setDataSource(f.getPath());
                    if (!"yes".equals(r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_HAS_VIDEO)))
                        throw new IOException("Invalid video");
                } finally { r.release(); }
            } else {
                BitmapFactory.Options o = new BitmapFactory.Options();
                o.inJustDecodeBounds = true;
                BitmapFactory.decodeFile(f.getPath(),o);
                if (o.outWidth<=0 || o.outHeight<=0 || o.outWidth>16384 || o.outHeight>16384)
                    throw new IOException("Invalid image");
            }
        }
    }
    @Override protected void onStop() {
        cancelTransfer();
        super.onStop();
    }
    @Override protected void onDestroy() {
        cancelTransfer();
        stopLocal();
        ui.removeCallbacksAndMessages(null);
        web.destroy();
        super.onDestroy();
    }
}
