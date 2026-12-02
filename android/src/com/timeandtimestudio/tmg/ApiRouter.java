package com.timeandtimestudio.tmg;

import android.util.Base64;

import com.timeandtimestudio.tmg.LocalHttpServer.HttpRequest;
import com.timeandtimestudio.tmg.LocalHttpServer.HttpResponse;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

public final class ApiRouter {
    private static final class ProcessInfo {
        final String id;
        final String command;
        String status = "running";
        Integer exitCode = null;
        String stdout = "";
        String stderr = "";
        long startTime = System.currentTimeMillis();
        Long endTime = null;

        ProcessInfo(String id, String command) {
            this.id = id;
            this.command = command;
        }

        JSONObject toJson() throws JSONException {
            JSONObject obj = new JSONObject();
            obj.put("id", id);
            obj.put("pid", JSONObject.NULL);
            obj.put("command", command);
            obj.put("args", new JSONArray());
            obj.put("status", status);
            obj.put("exitCode", exitCode != null ? exitCode : JSONObject.NULL);
            obj.put("stdout", stdout);
            obj.put("stderr", stderr);
            obj.put("startTime", startTime);
            obj.put("endTime", endTime != null ? endTime : JSONObject.NULL);
            return obj;
        }
    }

    private final ProjectManager pm;
    private final JsEngineBridge jsBridge;
    private final Map<String, String> gamePreviewMap = new ConcurrentHashMap<>();
    private final Map<String, ProcessInfo> processes = new ConcurrentHashMap<>();
    private volatile String activeProjectPath = null;
    private volatile boolean projectClosed = false;

    public ApiRouter(ProjectManager pm, JsEngineBridge jsBridge) {
        this.pm = pm;
        this.jsBridge = jsBridge;
    }

    private String currentProjectPath() {
        return projectClosed ? null : activeProjectPath;
    }

    private String requireProject(String requested) {
        String current = currentProjectPath();
        if ((current == null || current.isEmpty()) && !projectClosed && requested != null && !requested.isEmpty()) {
            try {
                if (pm.loadProject(requested) != null) {
                    activeProjectPath = new File(requested).getCanonicalPath();
                    current = activeProjectPath;
                }
            } catch (Exception ignored) {}
        }
        if (current == null || current.isEmpty()) {
            throw new ProjectManager.HttpException(403, "Open a project before accessing files.");
        }
        try {
            String root = new File(current).getCanonicalPath();
            if (requested != null && !requested.isEmpty()) {
                String reqCanon = new File(requested).getCanonicalPath();
                if (!reqCanon.equals(root)) {
                    throw new ProjectManager.HttpException(403, "File access is limited to the open project.");
                }
            }
            return root;
        } catch (ProjectManager.HttpException e) {
            throw e;
        } catch (IOException e) {
            throw new ProjectManager.HttpException(403, "Invalid project path.");
        }
    }

    public void handle(HttpRequest req, HttpResponse res) throws Exception {
        String p = req.path;
        String m = req.method;

        if ("/__engine_host.html".equals(p)) {
            serveRawAssetFile(new File(pm.getAssetsDir(), "engine-host.html"), res, "text/html; charset=utf-8");
            return;
        }
        if ("/android.css".equals(p)) {
            serveRawAssetFile(new File(pm.getAssetsDir(), "android.css"), res, "text/css; charset=utf-8");
            return;
        }
        if ("/android-update.js".equals(p)) {
            serveRawAssetFile(new File(pm.getAssetsDir(), "android-update.js"), res, "text/javascript; charset=utf-8");
            return;
        }
        if ("/android-ui.js".equals(p)) {
            serveRawAssetFile(new File(pm.getAssetsDir(), "android-ui.js"), res, "text/javascript; charset=utf-8");
            return;
        }
        if ("/android-tool.css".equals(p)) {
            serveRawAssetFile(new File(pm.getAssetsDir(), "android-tool.css"), res, "text/css; charset=utf-8");
            return;
        }
        if ("/android-tool.js".equals(p)) {
            serveRawAssetFile(new File(pm.getAssetsDir(), "android-tool.js"), res, "text/javascript; charset=utf-8");
            return;
        }
        if ("/api/app-update/check".equals(p) && "GET".equals(m)) {
            res.sendJson(200, checkGitHubReleaseUpdate());
            return;
        }
        if ("/api/health".equals(p)) {
            JSONObject obj = new JSONObject();
            obj.put("status", "ok");
            res.sendJson(200, obj);
            return;
        }
        if (p.startsWith("/game/")) {
            serveGamePreview(p, res);
            return;
        }
        if ("/tool".equals(p) || p.startsWith("/tool/")) {
            serveTool(p, res);
            return;
        }

        // State APIs
        if ("/api/state".equals(p) && "GET".equals(m)) {
            if (!allowStateRequest(req, res)) return;
            res.sendJson(200, pm.readState());
            return;
        }
        if ("/api/state".equals(p) && "POST".equals(m)) {
            if (!allowStateRequest(req, res)) return;
            JSONObject body = req.jsonBody();
            JSONObject changes = body.optJSONObject("changes");
            boolean onlyMissing = body.optBoolean("onlyMissing", false);
            res.sendJson(200, pm.updateState(changes, onlyMissing));
            return;
        }

        if ("/api/version".equals(p) && "GET".equals(m)) {
            JSONObject obj = new JSONObject();
            obj.put("version", pm.getAppVersion());
            res.sendJson(200, obj);
            return;
        }

        if ("/api/projects".equals(p) && "GET".equals(m)) {
            JSONObject obj = new JSONObject();
            obj.put("projects", pm.listProjects());
            res.sendJson(200, obj);
            return;
        }

        if ("/api/project/new".equals(p) && "POST".equals(m)) {
            if (!hasStoragePermission()) {
                res.sendError(403, "Storage permission is required to create or open projects. Please allow All Files Access in Settings.");
                return;
            }
            JSONObject body = req.jsonBody();
            String name = body.optString("name", "");
            String basePath = body.optString("path", "");
            if (name.isEmpty()) {
                res.sendError(400, "Project name is required");
                return;
            }
            File baseDir = basePath.isEmpty() ? pm.getProjectsDir() : new File(basePath);
            String fullPath = new File(baseDir, name).getAbsolutePath();
            pm.saveProject(fullPath);
            activeProjectPath = fullPath;
            projectClosed = false;
            JSONObject obj = new JSONObject();
            obj.put("name", name);
            obj.put("path", fullPath);
            obj.put("created", true);
            res.sendJson(200, obj);
            return;
        }

        if ("/api/project/create".equals(p) && "POST".equals(m)) {
            if (!hasStoragePermission()) {
                res.sendError(403, "Storage permission is required to create or open projects. Please allow All Files Access in Settings.");
                return;
            }
            JSONObject body = req.jsonBody();
            String name = body.optString("name", "").trim();
            String baseDir = body.optString("path", "").trim();
            if (name.isEmpty()) {
                res.sendError(400, "Name is required");
                return;
            }
            if (baseDir.isEmpty()) {
                baseDir = pm.getProjectsDir().getAbsolutePath();
            }
            res.startSse();
            try {
                JSONObject created = pm.createProject(name, baseDir, jsBridge, (message, type) -> {
                    try {
                        JSONObject ev = new JSONObject();
                        ev.put("message", message);
                        ev.put("type", type);
                        res.sendSseData(ev);
                    } catch (Exception ignored) {}
                });
                String createdPath = created.getString("path");
                pm.saveProject(createdPath);
                activeProjectPath = createdPath;
                projectClosed = false;
                JSONObject done = new JSONObject();
                done.put("type", "complete");
                done.put("project", created);
                res.sendSseData(done);
            } catch (Exception e) {
                JSONObject err = new JSONObject();
                err.put("type", "error");
                err.put("error", e.getMessage() != null ? e.getMessage() : "Project creation failed");
                res.sendSseData(err);
            }
            return;
        }

        if ("/api/project/open".equals(p) && "POST".equals(m)) {
            if (!hasStoragePermission()) {
                res.sendError(403, "Storage permission is required to create or open projects. Please allow All Files Access in Settings.");
                return;
            }
            JSONObject body = req.jsonBody();
            String projectPath = body.optString("path", "");
            if (projectPath.isEmpty()) {
                res.sendError(400, "Project path is required");
                return;
            }
            if (!new File(projectPath).exists()) {
                JSONObject err = new JSONObject();
                err.put("error", "Project not found: " + projectPath);
                res.sendJson(200, err);
                return;
            }
            JSONObject project = pm.loadProject(projectPath);
            if (project == null) {
                JSONObject err = new JSONObject();
                err.put("error", "Not a valid project (TME folder not found)");
                res.sendJson(200, err);
                return;
            }
            String canonPath = project.getString("path");
            pm.saveProject(canonPath);
            activeProjectPath = canonPath;
            projectClosed = false;
            project.put("opened", true);
            res.sendJson(200, project);
            return;
        }

        if ("/api/project/build-config".equals(p) && "GET".equals(m)) {
            String root = requireProject(req.queryParams.get("project"));
            JSONObject cfg = pm.readBuildConfig(root);
            cfg.put("project", root);
            res.sendJson(200, cfg);
            return;
        }

        if ("/api/project/build-config".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String root = requireProject(body.optString("project", ""));
            JSONArray exclude = body.optJSONArray("exclude");
            if (exclude == null) {
                res.sendError(400, "Excluded folders must be an array.");
                return;
            }
            JSONObject out = new JSONObject();
            out.put("config", pm.saveBuildConfig(root, exclude));
            res.sendJson(200, out);
            return;
        }

        if ("/api/project/current".equals(p) && "GET".equals(m)) {
            JSONObject obj = new JSONObject();
            String cur = currentProjectPath();
            obj.put("path", cur != null ? cur : JSONObject.NULL);
            res.sendJson(200, obj);
            return;
        }

        if ("/api/project/close".equals(p) && "POST".equals(m)) {
            activeProjectPath = null;
            projectClosed = true;
            JSONObject obj = new JSONObject();
            obj.put("closed", true);
            res.sendJson(200, obj);
            return;
        }

        if ("/api/project/export-zip".equals(p) && "GET".equals(m)) {
            String root = requireProject(req.queryParams.get("project"));
            File distDir = new File(new File(root), "dist");
            File[] distFiles = distDir.listFiles();
            if (!distDir.exists() || !distDir.isDirectory() || distFiles == null || distFiles.length == 0) {
                res.sendError(400, "No dist folder found. Please build the project first (Run > Build).");
                return;
            }
            byte[] zipBytes = zipProjectDir(distDir);
            res.sendBytes(200, "application/zip", zipBytes, "no-store");
            return;
        }

        if ("/api/path-exists".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            JSONArray paths = body.optJSONArray("paths");
            if (paths == null) {
                res.sendError(400, "paths must be an array");
                return;
            }
            JSONArray results = new JSONArray();
            for (int i = 0; i < paths.length(); i++) {
                String pathStr = paths.optString(i, "");
                File f = new File(pathStr);
                JSONObject item = new JSONObject();
                item.put("path", pathStr);
                item.put("exists", !pathStr.isEmpty() && f.exists() && f.isDirectory());
                results.put(item);
            }
            res.sendJson(200, results);
            return;
        }

        if ("/api/browse".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String browsePath = body.optString("path", "");
            res.sendJson(200, pm.browse(browsePath));
            return;
        }

        // Legacy file endpoints
        if ("/api/files".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String filename = body.optString("path", "");
            String root = requireProject(null);
            if (filename.isEmpty()) { res.sendError(400, "Path is required"); return; }
            String rel = pm.relativeToProject(root, filename);
            JSONArray entries = pm.listDirectory(root, rel, false);
            JSONArray items = new JSONArray();
            for (int i = 0; i < entries.length(); i++) {
                JSONObject e = entries.getJSONObject(i);
                JSONObject it = new JSONObject();
                it.put("name", e.getString("name"));
                it.put("type", "folder".equals(e.getString("type")) ? "directory" : "file");
                items.put(it);
            }
            JSONObject obj = new JSONObject();
            obj.put("path", pm.resolveSafe(root, rel).getAbsolutePath());
            obj.put("items", items);
            res.sendJson(200, obj);
            return;
        }

        if ("/api/file/read".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String filename = body.optString("path", "");
            String root = requireProject(null);
            if (filename.isEmpty()) { res.sendError(400, "Path is required"); return; }
            String content = pm.readFileText(root, pm.relativeToProject(root, filename));
            JSONObject obj = new JSONObject();
            obj.put("path", filename);
            obj.put("content", content);
            res.sendJson(200, obj);
            return;
        }

        if ("/api/file/save".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String filename = body.optString("path", "");
            if (filename.isEmpty() || !body.has("content")) { res.sendError(400, "Path and content are required"); return; }
            String root = requireProject(null);
            pm.writeFileText(root, pm.relativeToProject(root, filename), body.getString("content"));
            JSONObject obj = new JSONObject();
            obj.put("path", filename);
            obj.put("saved", true);
            res.sendJson(200, obj);
            return;
        }

        // Standard project file endpoints
        if ("/api/files/list".equals(p) && "GET".equals(m)) {
            String root = requireProject(req.queryParams.get("project"));
            String relPath = req.queryParams.get("path");
            boolean hidden = "1".equals(req.queryParams.get("hidden"));
            JSONObject obj = new JSONObject();
            obj.put("entries", pm.listDirectory(root, relPath != null ? relPath : "", hidden));
            res.sendJson(200, obj);
            return;
        }

        if ("/api/files/read".equals(p) && "GET".equals(m)) {
            String root = requireProject(req.queryParams.get("project"));
            String relPath = req.queryParams.get("path");
            if (relPath == null || relPath.isEmpty()) {
                res.sendError(400, "Project path and file path are required");
                return;
            }
            if (!pm.fileExistsInProject(root, relPath)) {
                JSONObject obj = new JSONObject();
                obj.put("content", JSONObject.NULL);
                res.sendJson(200, obj);
                return;
            }
            JSONObject obj = new JSONObject();
            obj.put("content", pm.readFileText(root, relPath));
            res.sendJson(200, obj);
            return;
        }

        if ("/api/files/raw".equals(p) && "GET".equals(m)) {
            String root = requireProject(req.queryParams.get("project"));
            String relPath = req.queryParams.get("path");
            if (relPath == null || relPath.isEmpty()) {
                res.sendError(400, "Project path and file path are required");
                return;
            }
            byte[] data = pm.readFileBytes(root, relPath);
            res.sendBytes(200, MimeTypes.forPath(relPath), data, "no-cache");
            return;
        }

        if ("/api/files/read".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String relPath = body.optString("path", "");
            if (relPath.isEmpty()) { res.sendError(400, "File path is required"); return; }
            String root = requireProject(body.optString("project", ""));
            JSONObject obj = new JSONObject();
            obj.put("content", pm.readFileText(root, relPath));
            res.sendJson(200, obj);
            return;
        }

        if ("/api/files/write".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String proj = body.optString("project", "");
            String relPath = body.optString("path", "");
            String root = requireProject(proj);
            if (proj.isEmpty() || relPath.isEmpty()) { res.sendError(400, "Project path and file path are required"); return; }
            pm.writeFileText(root, relPath, body.optString("content", ""));
            JSONObject obj = new JSONObject();
            obj.put("success", true);
            res.sendJson(200, obj);
            return;
        }

        if ("/api/files/create".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String proj = body.optString("project", "");
            String relPath = body.optString("path", "");
            String root = requireProject(proj);
            if (proj.isEmpty() || relPath.isEmpty()) { res.sendError(400, "Project path and file path are required"); return; }
            pm.createFile(root, relPath);
            JSONObject obj = new JSONObject();
            obj.put("success", true);
            res.sendJson(200, obj);
            return;
        }

        if ("/api/files/folder".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String proj = body.optString("project", "");
            String relPath = body.optString("path", "");
            String root = requireProject(proj);
            if (proj.isEmpty() || relPath.isEmpty()) { res.sendError(400, "Project path and folder path are required"); return; }
            pm.createFolder(root, relPath);
            JSONObject obj = new JSONObject();
            obj.put("success", true);
            res.sendJson(200, obj);
            return;
        }

        if ("/api/files/upload".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String proj = body.optString("project", "");
            String relPath = body.optString("path", "");
            String root = requireProject(proj);
            if (proj.isEmpty() || relPath.isEmpty() || !body.has("data")) {
                res.sendError(400, "Project, path, and data are required");
                return;
            }
            byte[] decoded = Base64.decode(body.getString("data"), Base64.DEFAULT);
            if (body.optBoolean("isBinary", false)) {
                pm.writeFileBytes(root, relPath, decoded);
            } else {
                pm.writeFileText(root, relPath, new String(decoded, StandardCharsets.UTF_8));
            }
            JSONObject obj = new JSONObject();
            obj.put("success", true);
            res.sendJson(200, obj);
            return;
        }

        if ("/api/files/rename".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String proj = body.optString("project", "");
            String oldPath = body.optString("path", "");
            String newName = body.optString("name", "");
            String root = requireProject(proj);
            if (proj.isEmpty() || oldPath.isEmpty() || newName.isEmpty()) {
                res.sendError(400, "Project path, old path, and new name are required");
                return;
            }
            pm.rename(root, oldPath, newName);
            JSONObject obj = new JSONObject();
            obj.put("success", true);
            res.sendJson(200, obj);
            return;
        }

        if ("/api/files/delete".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String proj = body.optString("project", "");
            String relPath = body.optString("path", "");
            String root = requireProject(proj);
            if (proj.isEmpty() || relPath.isEmpty()) {
                res.sendError(400, "Project path and file path are required");
                return;
            }
            pm.deleteItem(root, relPath);
            JSONObject obj = new JSONObject();
            obj.put("success", true);
            res.sendJson(200, obj);
            return;
        }

        // TSL compiler / symbols endpoints
        if ("/api/tsl/diagnose".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String project = body.optString("project", "");
            String source = body.optString("source", "");
            String filename = body.optString("filename", "source.tsl");
            if (project.isEmpty() || source.isEmpty()) {
                res.sendError(400, "Project and source are required");
                return;
            }
            JSONObject obj = new JSONObject();
            obj.put("diagnostics", jsBridge.getDiagnostics(project, source, filename));
            res.sendJson(200, obj);
            return;
        }

        if ("/api/tsl/symbols".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String project = body.optString("project", "");
            if (project.isEmpty()) {
                res.sendError(400, "Project path is required");
                return;
            }
            String source = body.optString("source", "");
            String filename = body.optString("filename", "source.tsl");
            res.sendJson(200, jsBridge.buildSymbols(project, source, filename));
            return;
        }

        if ("/api/tsl/check".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String project = body.optString("project", "");
            if (project.isEmpty() || !body.has("source")) {
                res.sendError(400, "Project and source are required");
                return;
            }
            String source = body.optString("source", "");
            String filename = body.optString("filename", "check.tsl");
            JSONObject obj = new JSONObject();
            try {
                obj.put("diagnostics", jsBridge.getDiagnostics(project, source, filename));
            } catch (Exception e) {
                JSONArray errArr = new JSONArray();
                JSONObject d = new JSONObject();
                d.put("type", "error");
                d.put("message", e.getMessage() != null ? e.getMessage() : "Error");
                d.put("line", 1);
                d.put("column", 0);
                errArr.put(d);
                obj.put("diagnostics", errArr);
            }
            res.sendJson(200, obj);
            return;
        }

        if ("/api/tsl/check-all".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String project = body.optString("project", "");
            if (project.isEmpty()) {
                res.sendError(400, "Project path is required");
                return;
            }
            JSONObject obj = new JSONObject();
            try {
                obj.put("diagnostics", jsBridge.checkAll(project));
            } catch (Exception e) {
                JSONArray errArr = new JSONArray();
                JSONObject d = new JSONObject();
                d.put("type", "error");
                d.put("message", e.getMessage() != null ? e.getMessage() : "Error");
                d.put("line", 1);
                d.put("column", 0);
                d.put("filename", "");
                errArr.put(d);
                obj.put("diagnostics", errArr);
            }
            res.sendJson(200, obj);
            return;
        }

        // TME / TSL API metadata
        if ("/api/tme-api/completion".equals(p) && "POST".equals(m)) {
            JSONObject obj = new JSONObject();
            obj.put("items", pm.getApiCompletionItems());
            res.sendJson(200, obj);
            return;
        }

        if ("/api/tme-api/signature".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String fn = body.optString("functionName", "");
            if (fn.isEmpty()) { res.sendError(400, "Function name is required"); return; }
            JSONObject sig = pm.getApiSignature(fn);
            if (sig == null) { res.sendError(404, "Function not found in API"); return; }
            res.sendJson(200, sig);
            return;
        }

        if ("/api/tme-api/hover".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String sym = body.optString("symbolName", "");
            if (sym.isEmpty()) { res.sendError(400, "Symbol name is required"); return; }
            JSONObject sig = pm.getApiSignature(sym);
            if (sig == null) { res.sendError(404, "Symbol not found in API"); return; }
            res.sendJson(200, sig);
            return;
        }

        if ("/api/tme-api/items".equals(p) && "GET".equals(m)) {
            JSONObject obj = new JSONObject();
            obj.put("items", pm.getTmeApiItems());
            res.sendJson(200, obj);
            return;
        }

        if ("/api/tsl-api/items".equals(p) && "GET".equals(m)) {
            JSONObject obj = new JSONObject();
            obj.put("items", pm.getTslApiItems());
            res.sendJson(200, obj);
            return;
        }

        // Build & Game Preview
        if ("/api/build".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String project = body.optString("project", "");
            if (project.isEmpty()) { res.sendError(400, "Project path is required"); return; }
            res.startSse();
            ProcessInfo proc = new ProcessInfo("build", "tme build");
            processes.put("build", proc);
            try {
                jsBridge.tmeBuild(project, (stream, text) -> {
                    if ("stdout".equals(stream)) proc.stdout += text;
                    else proc.stderr += text;
                    sendSseChunk(res, text, stream);
                });
                proc.status = "success";
                proc.exitCode = 0;
                proc.endTime = System.currentTimeMillis();
                sendSseChunk(res, "Build completed successfully", "info");
                JSONObject end = new JSONObject();
                end.put("success", true);
                sendSseChunk(res, end.toString(), "end");
            } catch (Exception e) {
                proc.status = "failed";
                proc.exitCode = 1;
                proc.endTime = System.currentTimeMillis();
                sendSseChunk(res, e.getMessage() != null ? e.getMessage() : "Build failed", "error");
                JSONObject end = new JSONObject();
                end.put("success", false);
                sendSseChunk(res, end.toString(), "end");
            }
            return;
        }

        if ("/api/game/start".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String project = body.optString("project", "");
            if (project.isEmpty()) { res.sendError(400, "Project path is required"); return; }
            res.startSse();
            ProcessInfo proc = new ProcessInfo("game", "tme build+serve");
            processes.put("game", proc);
            sendSseChunk(res, "Building project...", "info");
            try {
                jsBridge.tmeBuild(project, (stream, text) -> {
                    if ("stdout".equals(stream)) proc.stdout += text;
                    else proc.stderr += text;
                    sendSseChunk(res, text, stream);
                });
                String hash = getOrCreatePreviewHash(project);
                String previewUrl = "/game/" + hash + "/";
                proc.status = "success";
                proc.exitCode = 0;
                proc.endTime = System.currentTimeMillis();
                sendSseChunk(res, "Game served at " + previewUrl, "info");
                JSONObject end = new JSONObject();
                end.put("success", true);
                end.put("url", previewUrl);
                sendSseChunk(res, end.toString(), "end");
            } catch (Exception e) {
                proc.status = "failed";
                proc.exitCode = 1;
                proc.endTime = System.currentTimeMillis();
                sendSseChunk(res, e.getMessage() != null ? e.getMessage() : "Build failed", "error");
                JSONObject end = new JSONObject();
                end.put("success", false);
                sendSseChunk(res, end.toString(), "end");
            }
            return;
        }

        if ("/api/game/stop".equals(p) && "POST".equals(m)) {
            JSONObject body = req.jsonBody();
            String project = body.optString("project", "");
            if (project.isEmpty()) { res.sendError(400, "Project path is required"); return; }
            removePreviewsForProject(project);
            ProcessInfo proc = processes.get("game");
            if (proc != null && "running".equals(proc.status)) {
                proc.status = "cancelled";
                proc.endTime = System.currentTimeMillis();
            }
            JSONObject obj = new JSONObject();
            obj.put("success", true);
            obj.put("stopped", true);
            res.sendJson(200, obj);
            return;
        }

        if ("/api/game/status".equals(p) && "GET".equals(m)) {
            String project = req.queryParams.get("project");
            if (project == null || project.isEmpty()) { res.sendError(400, "Project path is required"); return; }
            JSONObject obj = new JSONObject();
            obj.put("status", gamePreviewMap.containsValue(project) ? "running" : "stopped");
            res.sendJson(200, obj);
            return;
        }

        if ("/api/assets".equals(p) && "GET".equals(m)) {
            String project = req.queryParams.get("project");
            String partial = req.queryParams.get("partial");
            if (project == null || project.isEmpty()) { res.sendError(400, "Project path is required"); return; }
            JSONObject obj = new JSONObject();
            obj.put("assets", pm.findAssets(project, partial));
            res.sendJson(200, obj);
            return;
        }

        // Update TME / TSL
        if ("/api/update/tme".equals(p) && "POST".equals(m)) {
            handleUpdate(req, res, "tme");
            return;
        }
        if ("/api/update/tsl".equals(p) && "POST".equals(m)) {
            handleUpdate(req, res, "tsl");
            return;
        }
        if ("/api/update/all".equals(p) && "POST".equals(m)) {
            handleUpdate(req, res, "all");
            return;
        }

        // Processes status
        if ("/api/processes".equals(p) && "GET".equals(m)) {
            JSONArray list = new JSONArray();
            for (ProcessInfo info : processes.values()) list.put(info.toJson());
            JSONObject obj = new JSONObject();
            obj.put("processes", list);
            res.sendJson(200, obj);
            return;
        }

        if (p.startsWith("/api/process/") && "GET".equals(m)) {
            String id = p.substring("/api/process/".length());
            ProcessInfo info = processes.get(id);
            if (info == null) { res.sendError(404, "Process not found"); return; }
            res.sendJson(200, info.toJson());
            return;
        }

        if (p.startsWith("/api/process/") && p.endsWith("/kill") && "POST".equals(m)) {
            String id = p.substring("/api/process/".length(), p.length() - "/kill".length());
            ProcessInfo info = processes.get(id);
            if (info == null) { res.sendError(400, "Process not found"); return; }
            info.status = "cancelled";
            info.endTime = System.currentTimeMillis();
            JSONObject obj = new JSONObject();
            obj.put("success", true);
            res.sendJson(200, obj);
            return;
        }

        // Diagnostics stub (legacy)
        if ("/api/diagnostics".equals(p) && "POST".equals(m)) {
            JSONObject obj = new JSONObject();
            obj.put("diagnostics", new JSONArray());
            res.sendJson(200, obj);
            return;
        }

        servePublic(p, res);
    }

    private void handleUpdate(HttpRequest req, HttpResponse res, String target) throws Exception {
        JSONObject body = req.jsonBody();
        String project = body.optString("project", "");
        if (project.isEmpty()) { res.sendError(400, "Project path is required"); return; }
        res.startSse();
        ProcessInfo proc = new ProcessInfo("update", "copy bundled " + target);
        processes.put("update", proc);
        try {
            if ("tme".equals(target) || "all".equals(target)) {
                pm.updateEngine(project, "tme", (s, t) -> sendSseChunk(res, ("all".equals(target) ? "[TME] " : "") + t, s));
            }
            if ("tsl".equals(target) || "all".equals(target)) {
                pm.updateEngine(project, "tsl", (s, t) -> sendSseChunk(res, ("all".equals(target) ? "[TSL] " : "") + t, s));
            }
            proc.status = "success";
            proc.exitCode = 0;
            proc.endTime = System.currentTimeMillis();
            sendSseChunk(res, "Update complete", "info");
            JSONObject end = new JSONObject();
            end.put("success", true);
            sendSseChunk(res, end.toString(), "end");
        } catch (Exception e) {
            proc.status = "failed";
            proc.exitCode = 1;
            proc.endTime = System.currentTimeMillis();
            sendSseChunk(res, e.getMessage() != null ? e.getMessage() : "Update failed", "error");
            JSONObject end = new JSONObject();
            end.put("success", false);
            sendSseChunk(res, end.toString(), "end");
        }
    }

    private static void sendSseChunk(HttpResponse res, String data, String type) {
        try {
            JSONObject ev = new JSONObject();
            ev.put("type", type);
            ev.put("data", data);
            res.sendSseData(ev);
        } catch (Exception ignored) {}
    }

    private static boolean allowStateRequest(HttpRequest req, HttpResponse res) throws IOException {
        if (!"127.0.0.1".equals(req.remoteAddress) && !"::1".equals(req.remoteAddress)) {
            res.sendError(403, "App state is available only to the local app.");
            return false;
        }
        String host = req.headers.get("host");
        if (host != null && !host.startsWith("127.0.0.1") && !host.startsWith("localhost")) {
            res.sendError(403, "App state is available only to the local app.");
            return false;
        }
        if ("cross-site".equals(req.headers.get("sec-fetch-site"))) {
            res.sendError(403, "App state is available only to the local app.");
            return false;
        }
        return true;
    }

    private String getOrCreatePreviewHash(String projectPath) {
        for (Map.Entry<String, String> e : gamePreviewMap.entrySet()) {
            if (projectPath.equals(e.getValue())) return e.getKey();
        }
        String hash;
        try {
            MessageDigest md = MessageDigest.getInstance("MD5");
            byte[] digest = md.digest((projectPath + System.currentTimeMillis()).getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder();
            for (int i = 0; i < 4; i++) {
                hex.append(String.format("%02x", digest[i] & 0xff));
            }
            hash = hex.toString();
        } catch (Exception e) {
            hash = Long.toHexString(System.currentTimeMillis());
        }
        gamePreviewMap.put(hash, projectPath);
        return hash;
    }

    private void removePreviewsForProject(String projectPath) {
        Iterator<Map.Entry<String, String>> it = gamePreviewMap.entrySet().iterator();
        while (it.hasNext()) {
            if (projectPath.equals(it.next().getValue())) it.remove();
        }
    }

    private void serveGamePreview(String pathname, HttpResponse res) throws IOException {
        String rest = pathname.substring("/game/".length());
        int slash = rest.indexOf('/');
        String hash = slash >= 0 ? rest.substring(0, slash) : rest;
        String subPath = (slash >= 0 && rest.length() > slash + 1) ? rest.substring(slash + 1) : "index.html";
        if (hash.isEmpty()) { res.sendText(404, "Not Found"); return; }
        String projectPath = gamePreviewMap.get(hash);
        if (projectPath == null) { res.sendText(404, "Game preview not found"); return; }
        File buildOutput = pm.findBuildOutput(projectPath);
        if (buildOutput == null) { res.sendText(404, "No build output. Build the project first."); return; }
        serveSandboxedFile(buildOutput.getParentFile(), subPath, res, false);
    }

    private void serveTool(String pathname, HttpResponse res) throws IOException {
        File toolDir = new File(pm.getAssetsDir(), "tool");
        String rel = pathname.replaceFirst("^/tool/?", "");
        if (rel.isEmpty() || rel.endsWith("/")) rel += "index.html";
        serveSandboxedFile(toolDir, rel, res, false, rel.endsWith("index.html"));
    }

    private void servePublic(String pathname, HttpResponse res) throws IOException {
        File publicDir = new File(pm.getAssetsDir(), "public");
        String rel = pathname.startsWith("/") ? pathname.substring(1) : pathname;
        if (rel.isEmpty()) rel = "index.html";
        serveSandboxedFile(publicDir, rel, res, "index.html".equals(rel), false);
    }

    private void serveSandboxedFile(File rootDir, String rel, HttpResponse res, boolean injectAndroidCss) throws IOException {
        serveSandboxedFile(rootDir, rel, res, injectAndroidCss, false);
    }

    private void serveSandboxedFile(File rootDir, String rel, HttpResponse res, boolean injectAndroidCss, boolean injectToolCss) throws IOException {
        File root = rootDir.getCanonicalFile();
        File target = new File(root, rel).getCanonicalFile();
        if (!ProjectManager.isInside(root, target)) {
            res.sendText(403, "Forbidden");
            return;
        }
        if (target.isDirectory()) {
            target = new File(target, "index.html").getCanonicalFile();
            if (!ProjectManager.isInside(root, target)) {
                res.sendText(403, "Forbidden");
                return;
            }
        }
        if (!target.isFile()) {
            res.sendText(404, "Not Found");
            return;
        }
        byte[] data = ProjectManager.readBytes(target);
        if (injectAndroidCss) {
            String html = new String(data, StandardCharsets.UTF_8);
            html = html.replace(
                    "content=\"width=device-width, initial-scale=1.0\"",
                    "content=\"width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover\""
            );
            html = html.replace(
                    "<link rel=\"stylesheet\" href=\"project-settings.css\">",
                    "<link rel=\"stylesheet\" href=\"project-settings.css\">\n  <link rel=\"stylesheet\" href=\"android.css\">"
            );
            html = html.replace(
                    "</body>",
                    "  <script src=\"android-ui.js\"></script>\n  <script src=\"android-update.js\"></script>\n</body>"
            );
            data = html.getBytes(StandardCharsets.UTF_8);
        } else if (injectToolCss) {
            String html = new String(data, StandardCharsets.UTF_8);
            html = html.replace(
                    "</head>",
                    "  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover\">\n  <style>html,body{background:#1e1e1e !important;}</style>\n  <link rel=\"stylesheet\" href=\"/android-tool.css\">\n  <script src=\"/android-tool.js\" defer></script>\n</head>"
            );
            data = html.getBytes(StandardCharsets.UTF_8);
        }
        res.sendBytes(200, MimeTypes.forPath(target.getName()), data, "no-cache");
    }

    private static boolean hasStoragePermission() {
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
            return android.os.Environment.isExternalStorageManager();
        }
        return true;
    }

    private JSONObject checkGitHubReleaseUpdate() throws JSONException {
        String current = pm.getAppVersion();
        JSONObject out = new JSONObject();
        out.put("currentVersion", current);
        out.put("updateAvailable", false);
        HttpURLConnection conn = null;
        try {
            URL url = new URL("https://api.github.com/repos/TimeAndTimeStudio/TMG-Android/releases/latest");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setRequestProperty("Accept", "application/vnd.github+json");
            conn.setRequestProperty("User-Agent", "TMG-Android/" + current);
            int code = conn.getResponseCode();
            if (code != 200) {
                out.put("error", "GitHub API returned HTTP " + code);
                return out;
            }
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            try (InputStream in = conn.getInputStream()) {
                byte[] buf = new byte[4096];
                int n;
                while ((n = in.read(buf)) != -1) baos.write(buf, 0, n);
            }
            JSONObject rel = new JSONObject(baos.toString(StandardCharsets.UTF_8.name()));
            String tag = rel.optString("tag_name", "").trim();
            String latest = tag.startsWith("v") || tag.startsWith("V") ? tag.substring(1) : tag;
            String htmlUrl = rel.optString("html_url", "");
            String notes = rel.optString("body", "");
            String downloadUrl = htmlUrl;
            JSONArray assets = rel.optJSONArray("assets");
            if (assets != null) {
                for (int i = 0; i < assets.length(); i++) {
                    JSONObject a = assets.optJSONObject(i);
                    if (a != null && a.optString("name", "").endsWith(".apk")) {
                        downloadUrl = a.optString("browser_download_url", htmlUrl);
                        break;
                    }
                }
            }
            out.put("latestVersion", latest);
            out.put("releaseUrl", htmlUrl);
            out.put("downloadUrl", downloadUrl);
            out.put("releaseNotes", notes);
            out.put("updateAvailable", !latest.isEmpty() && compareSemver(latest, current) > 0);
        } catch (Exception e) {
            out.put("error", e.getMessage() != null ? e.getMessage() : "Update check failed");
        } finally {
            if (conn != null) conn.disconnect();
        }
        return out;
    }

    private static int compareSemver(String a, String b) {
        String[] pa = a.split("[^0-9]+");
        String[] pb = b.split("[^0-9]+");
        int len = Math.max(pa.length, pb.length);
        for (int i = 0; i < len; i++) {
            int va = (i < pa.length && !pa[i].isEmpty()) ? Integer.parseInt(pa[i]) : 0;
            int vb = (i < pb.length && !pb[i].isEmpty()) ? Integer.parseInt(pb[i]) : 0;
            if (va != vb) return Integer.compare(va, vb);
        }
        return 0;
    }

    private static byte[] zipProjectDir(File projectDir) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        try (ZipOutputStream zos = new ZipOutputStream(baos)) {
            addDirToZip(projectDir, projectDir, zos);
        }
        return baos.toByteArray();
    }

    private static void addDirToZip(File root, File dir, ZipOutputStream zos) throws IOException {
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File f : files) {
            String name = f.getName();
            if (".git".equals(name) || "node_modules".equals(name)) continue;
            String rel = root.toPath().relativize(f.toPath()).toString().replace('\\', '/');
            if (f.isDirectory()) {
                addDirToZip(root, f, zos);
            } else if (f.isFile()) {
                zos.putNextEntry(new ZipEntry(rel));
                zos.write(ProjectManager.readBytes(f));
                zos.closeEntry();
            }
        }
    }

    private void serveRawAssetFile(File f, HttpResponse res, String mime) throws IOException {
        if (!f.isFile()) {
            res.sendText(404, "Not Found");
            return;
        }
        res.sendBytes(200, mime, ProjectManager.readBytes(f), "no-cache");
    }
}
