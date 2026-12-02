package com.timeandtimestudio.tmg;

import android.annotation.SuppressLint;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

public final class JsEngineBridge {
    public interface StreamListener {
        void onChunk(String stream, String text);
    }

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final CountDownLatch readyLatch = new CountDownLatch(1);
    private final Map<String, CompletableFuture<JSONObject>> pendingTasks = new ConcurrentHashMap<>();
    private final Map<String, StreamListener> taskListeners = new ConcurrentHashMap<>();
    private WebView engineWebView;

    @SuppressLint("SetJavaScriptEnabled")
    public void init(Context context, String hostUrl) {
        mainHandler.post(() -> {
            engineWebView = new WebView(context.getApplicationContext());
            WebSettings settings = engineWebView.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(false);
            engineWebView.setWebViewClient(new WebViewClient());
            engineWebView.addJavascriptInterface(new AndroidFsBridge(), "AndroidFsBridge");
            engineWebView.loadUrl(hostUrl);
        });
    }

    public void destroy() {
        mainHandler.post(() -> {
            if (engineWebView != null) {
                engineWebView.destroy();
                engineWebView = null;
            }
        });
    }

    public void tmeInit(String projectPath) throws Exception {
        JSONObject payload = new JSONObject();
        payload.put("projectPath", projectPath);
        runTask("tmeInit", payload, null, 30);
    }

    public void tmeBuild(String projectPath, StreamListener listener) throws Exception {
        JSONObject payload = new JSONObject();
        payload.put("projectPath", projectPath);
        runTask("tmeBuild", payload, listener, 90);
    }

    public JSONArray getDiagnostics(String projectPath, String source, String filename) throws Exception {
        JSONObject payload = new JSONObject();
        payload.put("projectPath", projectPath);
        payload.put("source", source);
        payload.put("filename", filename);
        JSONObject res = runTask("diagnose", payload, null, 20);
        return res.getJSONArray("diagnostics");
    }

    public JSONArray checkAll(String projectPath) throws Exception {
        JSONObject payload = new JSONObject();
        payload.put("projectPath", projectPath);
        JSONObject res = runTask("checkAll", payload, null, 45);
        return res.getJSONArray("diagnostics");
    }

    public JSONObject buildSymbols(String projectPath, String source, String filename) throws Exception {
        JSONObject payload = new JSONObject();
        payload.put("projectPath", projectPath);
        payload.put("source", source);
        payload.put("filename", filename);
        return runTask("symbols", payload, null, 20);
    }

    private JSONObject runTask(String action, JSONObject payload, StreamListener listener, long timeoutSec) throws Exception {
        if (!readyLatch.await(15, TimeUnit.SECONDS)) {
            throw new IllegalStateException("JS engine did not initialize in time.");
        }
        String taskId = UUID.randomUUID().toString();
        CompletableFuture<JSONObject> future = new CompletableFuture<>();
        pendingTasks.put(taskId, future);
        if (listener != null) {
            taskListeners.put(taskId, listener);
        }

        String jsCall = "window.__tmgRunTask("
                + JSONObject.quote(taskId) + ", "
                + JSONObject.quote(action) + ", "
                + payload.toString() + ");";

        mainHandler.post(() -> {
            if (engineWebView == null) {
                future.completeExceptionally(new IllegalStateException("Engine WebView destroyed"));
            } else {
                engineWebView.evaluateJavascript(jsCall, null);
            }
        });

        try {
            JSONObject wrapper = future.get(timeoutSec, TimeUnit.SECONDS);
            if (!wrapper.optBoolean("ok", false)) {
                throw new RuntimeException(wrapper.optString("error", "JS engine task failed"));
            }
            return wrapper.getJSONObject("result");
        } finally {
            pendingTasks.remove(taskId);
            taskListeners.remove(taskId);
        }
    }

    public final class AndroidFsBridge {
        @JavascriptInterface
        public void onEngineReady() {
            readyLatch.countDown();
        }

        @JavascriptInterface
        public void log(String taskId, String stream, String text) {
            if (taskId == null) return;
            StreamListener listener = taskListeners.get(taskId);
            if (listener != null) {
                listener.onChunk(stream, text);
            }
        }

        @JavascriptInterface
        public void resolveTask(String taskId, String jsonResult) {
            CompletableFuture<JSONObject> future = pendingTasks.get(taskId);
            if (future != null) {
                try {
                    future.complete(new JSONObject(jsonResult));
                } catch (Exception e) {
                    future.completeExceptionally(e);
                }
            }
        }

        @JavascriptInterface
        public boolean existsSync(String path) {
            return new File(path).exists();
        }

        @JavascriptInterface
        public boolean isDirectory(String path) {
            return new File(path).isDirectory();
        }

        @JavascriptInterface
        public boolean isFile(String path) {
            return new File(path).isFile();
        }

        @JavascriptInterface
        public boolean isSymlink(String path) {
            try {
                return Files.isSymbolicLink(new File(path).toPath());
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public long fileSize(String path) {
            return new File(path).length();
        }

        private String okJson() {
            return "{\"ok\":true}";
        }

        private String errJson(String code, String message) {
            try {
                JSONObject res = new JSONObject();
                res.put("ok", false);
                if (code != null) res.put("code", code);
                res.put("error", message != null ? message : "Error");
                return res.toString();
            } catch (JSONException ignored) {
                return "{\"ok\":false,\"error\":\"Error\"}";
            }
        }

        @JavascriptInterface
        public String realpathSync(String path) {
            try {
                File f = new File(path);
                if (!f.exists()) {
                    return errJson("ENOENT", "ENOENT: " + path);
                }
                JSONObject res = new JSONObject();
                res.put("ok", true);
                res.put("path", f.getCanonicalPath());
                return res.toString();
            } catch (Exception e) {
                return errJson(null, e.getMessage());
            }
        }

        @JavascriptInterface
        public String readdirSync(String path) {
            try {
                File dir = new File(path);
                File[] list = dir.listFiles();
                if (list == null) {
                    return errJson("ENOENT", "Cannot read directory: " + path);
                }
                JSONArray arr = new JSONArray();
                for (File f : list) {
                    JSONObject item = new JSONObject();
                    item.put("name", f.getName());
                    item.put("isDirectory", f.isDirectory());
                    item.put("isFile", f.isFile());
                    item.put("isSymbolicLink", Files.isSymbolicLink(f.toPath()));
                    arr.put(item);
                }
                JSONObject res = new JSONObject();
                res.put("ok", true);
                res.put("entries", arr);
                return res.toString();
            } catch (Exception e) {
                return errJson(null, e.getMessage());
            }
        }

        @JavascriptInterface
        public String readFileUtf8(String path) {
            try {
                File f = new File(path);
                if (!f.isFile()) {
                    return errJson("ENOENT", "ENOENT: " + path);
                }
                JSONObject res = new JSONObject();
                res.put("ok", true);
                res.put("data", ProjectManager.readUtf8(f));
                return res.toString();
            } catch (Exception e) {
                return errJson(null, e.getMessage());
            }
        }

        @JavascriptInterface
        public String writeFileUtf8(String path, String content) {
            try {
                File f = new File(path);
                File parent = f.getParentFile();
                if (parent != null && !parent.exists()) parent.mkdirs();
                ProjectManager.writeUtf8(f, content);
                return okJson();
            } catch (Exception e) {
                return errJson(null, e.getMessage());
            }
        }

        @JavascriptInterface
        public String mkdirSync(String path, boolean recursive) {
            try {
                File f = new File(path);
                if (!f.exists()) {
                    boolean created = recursive ? f.mkdirs() : f.mkdir();
                    if (!created && !f.exists()) {
                        return errJson(null, "Failed to create directory: " + path);
                    }
                }
                return okJson();
            } catch (Exception e) {
                return errJson(null, e.getMessage());
            }
        }

        @JavascriptInterface
        public String rmSync(String path, boolean recursive, boolean force) {
            try {
                File f = new File(path);
                if (!f.exists()) {
                    return force ? okJson() : errJson("ENOENT", "ENOENT: " + path);
                }
                if (recursive) {
                    AssetExtractor.deleteRecursive(f);
                } else {
                    f.delete();
                }
                return okJson();
            } catch (Exception e) {
                return errJson(null, e.getMessage());
            }
        }

        @JavascriptInterface
        public String copyFileSync(String src, String dst) {
            try {
                File dstFile = new File(dst);
                File parent = dstFile.getParentFile();
                if (parent != null && !parent.exists()) parent.mkdirs();
                try (FileInputStream in = new FileInputStream(new File(src));
                     FileOutputStream out = new FileOutputStream(dstFile)) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        out.write(buf, 0, n);
                    }
                }
                return okJson();
            } catch (IOException e) {
                return errJson(null, e.getMessage());
            }
        }
    }
}
