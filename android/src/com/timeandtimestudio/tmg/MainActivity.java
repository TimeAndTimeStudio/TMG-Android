package com.timeandtimestudio.tmg;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private static final int EXPORT_ZIP_REQUEST = 1002;
    private static final int STORAGE_PERM_REQUEST = 1003;

    private final ExecutorService bootExecutor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private WebView mainWebView;
    private static volatile MainActivity instance;

    /** Forward a console message from the preview WebView to the IDE Console tab. */
    static void pushConsole(String level, String message) {
        final MainActivity a = instance;
        if (a == null || message == null) return;
        final String js = "window.addConsoleLine&&window.addConsoleLine("
                + org.json.JSONObject.quote(level) + ",["
                + org.json.JSONObject.quote(message) + "]);";
        a.mainHandler.post(() -> {
            if (a.mainWebView != null) a.mainWebView.evaluateJavascript(js, null);
        });
    }
    private LocalHttpServer httpServer;
    private JsEngineBridge jsBridge;
    private ValueCallback<Uri[]> filePathCallback;
    private String pendingExportUrl;
    private String pendingExportName;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        instance = this;

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#252526"));

        mainWebView = new WebView(this);
        mainWebView.setBackgroundColor(Color.parseColor("#1E1E1E"));
        WebSettings settings = mainWebView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);

        mainWebView.addJavascriptInterface(new AndroidHost(), "AndroidHost");

        mainWebView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost();
                if ("127.0.0.1".equals(host) || "localhost".equals(host)) {
                    return false;
                }
                if (request.isForMainFrame()) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {}
                    return true;
                }
                return false;
            }
        });

        mainWebView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });

        root.addView(mainWebView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            int topInset = 0;
            boolean isPortrait = getResources().getConfiguration().orientation == Configuration.ORIENTATION_PORTRAIT;
            if (isPortrait && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                android.view.DisplayCutout cutout = insets.getDisplayCutout();
                if (cutout != null) {
                    topInset = cutout.getSafeInsetTop();
                }
            }
            v.setPadding(0, topInset, 0, 0);
            return insets;
        });
        setContentView(root);
        enableEdgeToEdgeFullscreen();
        requestStorageAccessIfNeeded();

        bootExecutor.execute(this::startLocalEnvironment);
    }

    private void requestStorageAccessIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            if (!Environment.isExternalStorageManager()) {
                try {
                    Intent intent = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION);
                    intent.setData(Uri.parse("package:" + getPackageName()));
                    startActivity(intent);
                } catch (Exception e) {
                    try {
                        startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
                    } catch (Exception ignored) {}
                }
            }
        } else {
            if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{
                        Manifest.permission.READ_EXTERNAL_STORAGE,
                        Manifest.permission.WRITE_EXTERNAL_STORAGE
                }, STORAGE_PERM_REQUEST);
            }
        }
    }

    @SuppressWarnings("deprecation")
    private void enableEdgeToEdgeFullscreen() {
        Window window = getWindow();
        if (window == null) return;

        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);

        WindowManager.LayoutParams lp = window.getAttributes();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        window.setAttributes(lp);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false);
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            View decor = window.getDecorView();
            decor.setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            );
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enableEdgeToEdgeFullscreen();
        }
    }

    private void startLocalEnvironment() {
        try {
            AssetExtractor extractor = new AssetExtractor(this);
            extractor.prepare(this);

            ProjectManager pm = new ProjectManager(
                    extractor.getAssetsDir(),
                    extractor.getDataDir(),
                    extractor.getProjectsDir()
            );
            jsBridge = new JsEngineBridge();
            ApiRouter router = new ApiRouter(pm, jsBridge);
            httpServer = new LocalHttpServer(router);
            int port = httpServer.start(8652, 20);

            String engineUrl = "http://127.0.0.1:" + port + "/__engine_host.html";
            String appUrl = "http://localhost:" + port + "/";
            jsBridge.init(this, engineUrl);

            mainHandler.post(() -> {
                if (mainWebView != null) {
                    mainWebView.loadUrl(appUrl);
                }
            });
        } catch (Exception e) {
            mainHandler.post(() -> Toast.makeText(
                    MainActivity.this,
                    "Failed to start TMG: " + e.getMessage(),
                    Toast.LENGTH_LONG
            ).show());
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (filePathCallback != null) {
                Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
            return;
        }
        if (requestCode == EXPORT_ZIP_REQUEST) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null && pendingExportUrl != null) {
                Uri targetUri = data.getData();
                String exportUrl = pendingExportUrl;
                String exportName = pendingExportName != null ? pendingExportName : "project.zip";
                bootExecutor.execute(() -> {
                    try {
                        HttpURLConnection conn = (HttpURLConnection) new URL(exportUrl).openConnection();
                        conn.setConnectTimeout(10000);
                        conn.setReadTimeout(60000);
                        if (conn.getResponseCode() != 200) {
                            throw new RuntimeException("HTTP " + conn.getResponseCode());
                        }
                        try (InputStream in = conn.getInputStream();
                             OutputStream out = getContentResolver().openOutputStream(targetUri)) {
                            if (out == null) throw new RuntimeException("Cannot open output file");
                            byte[] buf = new byte[16384];
                            int n;
                            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
                        }
                        mainHandler.post(() -> Toast.makeText(MainActivity.this, "Exported " + exportName, Toast.LENGTH_SHORT).show());
                    } catch (Exception e) {
                        mainHandler.post(() -> Toast.makeText(MainActivity.this, "Export failed: " + e.getMessage(), Toast.LENGTH_LONG).show());
                    }
                });
            }
            pendingExportUrl = null;
            pendingExportName = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (mainWebView != null && mainWebView.canGoBack()) {
            mainWebView.goBack();
            return;
        }
        super.onBackPressed();
    }

    public final class AndroidHost {
        @JavascriptInterface
        public boolean isLandscape() {
            return getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        }

        @JavascriptInterface
        public void toggleOrientation() {
            mainHandler.post(() -> {
                if (isLandscape()) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                } else {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                }
            });
        }

        @JavascriptInterface
        public void setKeyboardVisible(boolean show) {
            mainHandler.post(() -> {
                if (mainWebView == null) return;
                InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
                if (imm == null) return;
                if (show) {
                    mainWebView.requestFocus();
                    imm.showSoftInput(mainWebView, InputMethodManager.SHOW_IMPLICIT);
                } else {
                    imm.hideSoftInputFromWindow(mainWebView.getWindowToken(), 0);
                }
            });
        }

        @JavascriptInterface
        public void openExternalBrowser(String url) {
            if (url == null || url.isEmpty()) return;
            mainHandler.post(() -> {
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void openPreviewTab(String url) {
            if (url == null || url.isEmpty()) return;
            mainHandler.post(() -> {
                try {
                    Intent intent = new Intent(MainActivity.this, PreviewActivity.class);
                    intent.setData(Uri.parse(url));
                    intent.putExtra("preview_url", url);
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void exportProjectZip(String url, String filename) {
            if (url == null || url.isEmpty()) return;
            mainHandler.post(() -> {
                pendingExportUrl = url;
                pendingExportName = (filename != null && !filename.isEmpty()) ? filename : "project.zip";
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("application/zip");
                intent.putExtra(Intent.EXTRA_TITLE, pendingExportName);
                try {
                    startActivityForResult(intent, EXPORT_ZIP_REQUEST);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Cannot open file saver: " + e.getMessage(), Toast.LENGTH_LONG).show();
                }
            });
        }

        @JavascriptInterface
        public boolean hasStoragePermission() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                return Environment.isExternalStorageManager();
            }
            return checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
        }

        @JavascriptInterface
        public void openStoragePermissionSettings() {
            mainHandler.post(() -> requestStorageAccessIfNeeded());
        }

        @JavascriptInterface
        public void restartApp() {
            mainHandler.post(() -> {
                Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
                if (launch != null) {
                    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                    startActivity(launch);
                }
                finish();
                Runtime.getRuntime().exit(0);
            });
        }

        @JavascriptInterface
        public boolean canInstallPackages() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                return getPackageManager().canRequestPackageInstalls();
            }
            return true;
        }

        @JavascriptInterface
        public void downloadAndInstallApk(String apkUrl) {
            if (apkUrl == null || apkUrl.isEmpty()) return;
            mainHandler.post(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
                    Toast.makeText(MainActivity.this, "Please allow Install Unknown Apps for TMG", Toast.LENGTH_LONG).show();
                    try {
                        Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                        permIntent.setData(Uri.parse("package:" + getPackageName()));
                        startActivity(permIntent);
                    } catch (Exception ignored) {}
                    return;
                }
                Toast.makeText(MainActivity.this, "Downloading update...", Toast.LENGTH_SHORT).show();
                bootExecutor.execute(() -> {
                    android.content.pm.PackageInstaller.Session session = null;
                    try {
                        String currentUrl = apkUrl;
                        HttpURLConnection conn = null;
                        for (int hops = 0; hops < 6; hops++) {
                            conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                            conn.setInstanceFollowRedirects(false);
                            conn.setConnectTimeout(15000);
                            conn.setReadTimeout(60000);
                            conn.setRequestProperty("User-Agent", "TMG-Android");
                            int code = conn.getResponseCode();
                            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                                String loc = conn.getHeaderField("Location");
                                conn.disconnect();
                                if (loc == null || loc.isEmpty()) break;
                                currentUrl = new URL(new URL(currentUrl), loc).toString();
                            } else {
                                break;
                            }
                        }
                        if (conn == null || conn.getResponseCode() < 200 || conn.getResponseCode() >= 300) {
                            throw new Exception("HTTP " + (conn != null ? conn.getResponseCode() : -1));
                        }
                        android.content.pm.PackageInstaller installer = getPackageManager().getPackageInstaller();
                        android.content.pm.PackageInstaller.SessionParams params =
                                new android.content.pm.PackageInstaller.SessionParams(
                                        android.content.pm.PackageInstaller.SessionParams.MODE_FULL_INSTALL
                                );
                        int sessionId = installer.createSession(params);
                        session = installer.openSession(sessionId);
                        try (InputStream in = conn.getInputStream();
                             OutputStream out = session.openWrite("tmg-update.apk", 0, -1)) {
                            byte[] buf = new byte[16384];
                            int n;
                            while ((n = in.read(buf)) != -1) {
                                out.write(buf, 0, n);
                            }
                            session.fsync(out);
                        }
                        conn.disconnect();

                        Intent installIntent = new Intent(MainActivity.this, MainActivity.class);
                        installIntent.setAction("com.timeandtimestudio.tmg.INSTALL_COMPLETE");
                        int flags = android.app.PendingIntent.FLAG_UPDATE_CURRENT;
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                            flags |= android.app.PendingIntent.FLAG_MUTABLE;
                        }
                        android.app.PendingIntent pi = android.app.PendingIntent.getActivity(
                                MainActivity.this, sessionId, installIntent, flags
                        );
                        session.commit(pi.getIntentSender());
                        session.close();
                        session = null;
                    } catch (Exception e) {
                        if (session != null) {
                            try { session.abandon(); } catch (Exception ignored) {}
                        }
                        mainHandler.post(() -> Toast.makeText(
                                MainActivity.this,
                                "Update failed: " + e.getMessage(),
                                Toast.LENGTH_LONG
                        ).show());
                    }
                });
            });
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleInstallIntent(intent);
    }

    @SuppressWarnings("deprecation")
    private void handleInstallIntent(Intent intent) {
        if (intent == null || !"com.timeandtimestudio.tmg.INSTALL_COMPLETE".equals(intent.getAction())) return;
        int status = intent.getIntExtra(android.content.pm.PackageInstaller.EXTRA_STATUS, -999);
        if (status == android.content.pm.PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirmIntent = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirmIntent != null) {
                startActivity(confirmIntent);
            }
        } else if (status == android.content.pm.PackageInstaller.STATUS_SUCCESS) {
            Toast.makeText(this, "Update installed!", Toast.LENGTH_SHORT).show();
        } else if (status != -999) {
            String msg = intent.getStringExtra(android.content.pm.PackageInstaller.EXTRA_STATUS_MESSAGE);
            Toast.makeText(this, "Install failed: " + (msg != null ? msg : status), Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onDestroy() {
        if (instance == this) instance = null;
        if (httpServer != null) {
            httpServer.stop();
            httpServer = null;
        }
        if (jsBridge != null) {
            jsBridge.destroy();
            jsBridge = null;
        }
        if (mainWebView != null) {
            mainWebView.destroy();
            mainWebView = null;
        }
        bootExecutor.shutdownNow();
        super.onDestroy();
    }
}
