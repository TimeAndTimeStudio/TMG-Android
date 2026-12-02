package com.timeandtimestudio.tmg;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

public final class ProjectManager {
    public static final class HttpException extends RuntimeException {
        public final int statusCode;

        public HttpException(int statusCode, String message) {
            super(message);
            this.statusCode = statusCode;
        }
    }

    private static final Set<String> ASSET_EXTENSIONS = new HashSet<>(Arrays.asList(
            ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp", ".ico",
            ".mp3", ".wav", ".ogg", ".mp4", ".webm", ".json", ".txt", ".ttf", ".otf", ".woff", ".woff2"
    ));

    private final File assetsDir;
    private final File dataDir;
    private final File projectsDir;
    private final Object stateLock = new Object();

    public ProjectManager(File assetsDir, File dataDir, File projectsDir) {
        this.assetsDir = assetsDir;
        this.dataDir = dataDir;
        this.projectsDir = projectsDir;
    }

    public File getAssetsDir() {
        return assetsDir;
    }

    public File getDataDir() {
        return dataDir;
    }

    public File getProjectsDir() {
        return projectsDir;
    }

    public String getAppVersion() {
        File versionFile = new File(assetsDir, "APP_VERSION");
        if (!versionFile.isFile()) return "1.0.0";
        try {
            String v = readUtf8(versionFile).trim();
            return v.isEmpty() ? "1.0.0" : v;
        } catch (IOException e) {
            return "1.0.0";
        }
    }

    // ---- Path Sandboxing ----

    public File resolveSafe(String projectPath, String relativePath) {
        if (projectPath == null || projectPath.isEmpty()) {
            throw new HttpException(403, "An open project is required.");
        }
        if (relativePath == null) {
            throw new HttpException(403, "Invalid project-relative path.");
        }
        try {
            File root = new File(projectPath).getCanonicalFile();
            if (!root.isDirectory()) {
                throw new HttpException(403, "Open project folder does not exist.");
            }
            String rel = relativePath.replace('\\', '/');
            while (rel.startsWith("/")) {
                rel = rel.substring(1);
            }
            File candidate = rel.isEmpty() ? root : new File(root, rel);
            File canonical = candidate.getCanonicalFile();
            if (!isInside(root, canonical)) {
                throw new HttpException(403, "Files must stay inside the project folder.");
            }
            if (Files.isSymbolicLink(canonical.toPath())) {
                File realTarget = canonical.toPath().toRealPath().toFile();
                if (!isInside(root, realTarget)) {
                    throw new HttpException(403, "Symbolic links cannot leave the project folder.");
                }
            }
            return canonical;
        } catch (HttpException e) {
            throw e;
        } catch (IOException e) {
            throw new HttpException(403, "Invalid path: " + e.getMessage());
        }
    }

    public static boolean isInside(File root, File candidate) {
        String rootPath = root.getPath();
        String candPath = candidate.getPath();
        if (candPath.equals(rootPath)) return true;
        String prefix = rootPath.endsWith(File.separator) ? rootPath : rootPath + File.separator;
        return candPath.startsWith(prefix);
    }

    public String relativeToProject(String projectPath, String maybeAbsoluteOrRelative) {
        if (maybeAbsoluteOrRelative == null) return "";
        File root = new File(projectPath);
        File target = new File(maybeAbsoluteOrRelative);
        if (!target.isAbsolute()) {
            return maybeAbsoluteOrRelative;
        }
        try {
            String rootPath = root.getCanonicalPath();
            String targetPath = target.getCanonicalPath();
            if (targetPath.equals(rootPath)) return "";
            String prefix = rootPath.endsWith(File.separator) ? rootPath : rootPath + File.separator;
            if (targetPath.startsWith(prefix)) {
                return targetPath.substring(prefix.length()).replace('\\', '/');
            }
            throw new HttpException(403, "Files must stay inside the project folder.");
        } catch (IOException e) {
            throw new HttpException(403, "Invalid path: " + e.getMessage());
        }
    }

    // ---- File Operations ----

    public JSONArray listDirectory(String projectPath, String relativePath, boolean includeHidden) throws JSONException {
        File dir = resolveSafe(projectPath, relativePath != null ? relativePath : "");
        if (!dir.isDirectory()) {
            throw new HttpException(400, "Directory not found.");
        }
        File[] items = dir.listFiles();
        JSONArray entries = new JSONArray();
        if (items == null) return entries;
        Arrays.sort(items, Comparator.comparing(File::getName));
        String relPrefix = (relativePath == null || relativePath.isEmpty()) ? "" : relativePath.replace('\\', '/');
        if (relPrefix.endsWith("/")) relPrefix = relPrefix.substring(0, relPrefix.length() - 1);

        for (File item : items) {
            String name = item.getName();
            if (!includeHidden && name.startsWith(".")) continue;
            String itemPath = relPrefix.isEmpty() ? name : relPrefix + "/" + name;
            try {
                File safe = resolveSafe(projectPath, itemPath);
                JSONObject obj = new JSONObject();
                obj.put("type", safe.isDirectory() ? "folder" : "file");
                obj.put("name", name);
                obj.put("path", itemPath);
                obj.put("size", safe.isDirectory() ? JSONObject.NULL : safe.length());
                entries.put(obj);
            } catch (HttpException ignored) {
                // Skip inaccessible/escaped symlinks
            }
        }
        return entries;
    }

    public String readFileText(String projectPath, String relativePath) throws IOException {
        File f = resolveSafe(projectPath, relativePath);
        if (!f.exists()) {
            throw new HttpException(404, "ENOENT: no such file: " + relativePath);
        }
        return readUtf8(f);
    }

    public boolean fileExistsInProject(String projectPath, String relativePath) {
        File f = resolveSafe(projectPath, relativePath);
        return f.exists();
    }

    public byte[] readFileBytes(String projectPath, String relativePath) throws IOException {
        File f = resolveSafe(projectPath, relativePath);
        if (!f.isFile()) {
            throw new HttpException(404, "File not found: " + relativePath);
        }
        return readBytes(f);
    }

    public void writeFileText(String projectPath, String relativePath, String content) throws IOException {
        File f = resolveSafe(projectPath, relativePath);
        File parent = f.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();
        writeUtf8(f, content);
    }

    public void writeFileBytes(String projectPath, String relativePath, byte[] data) throws IOException {
        File f = resolveSafe(projectPath, relativePath);
        File parent = f.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();
        try (FileOutputStream out = new FileOutputStream(f)) {
            out.write(data);
        }
    }

    public void createFile(String projectPath, String relativePath) throws IOException {
        File f = resolveSafe(projectPath, relativePath);
        File parent = f.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();
        writeUtf8(f, "");
    }

    public void createFolder(String projectPath, String relativePath) {
        File f = resolveSafe(projectPath, relativePath);
        if (!f.exists() && !f.mkdirs()) {
            throw new HttpException(500, "Failed to create folder: " + relativePath);
        }
    }

    public void rename(String projectPath, String oldRelativePath, String newName) {
        File oldFile = resolveSafe(projectPath, oldRelativePath);
        if (newName == null || newName.isEmpty() || newName.equals(".") || newName.equals("..")
                || newName.contains("/") || newName.contains("\\")) {
            throw new HttpException(403, "Use a file or folder name without path separators.");
        }
        File parentRel = new File(oldRelativePath).getParentFile();
        String newRel = (parentRel == null) ? newName : (parentRel.getPath().replace('\\', '/') + "/" + newName);
        File newFile = resolveSafe(projectPath, newRel);
        if (!oldFile.renameTo(newFile)) {
            throw new HttpException(400, "Failed to rename item.");
        }
    }

    public void deleteItem(String projectPath, String relativePath) {
        File f = resolveSafe(projectPath, relativePath);
        if (!f.exists()) {
            throw new HttpException(400, "Item not found.");
        }
        AssetExtractor.deleteRecursive(f);
    }

    // ---- JSON App State (app-state.json & spotify-state.json) ----

    private static boolean isPrivateStateKey(String key) {
        return key.startsWith("tmg-spotify-") || key.equals("_spharmony_device_id");
    }

    private static boolean isValidStateKey(String key) {
        return key != null && key.length() <= 4096 && !key.contains("\0")
                && (key.startsWith("tmg-") || key.startsWith("tilemap_") || key.equals("_spharmony_device_id"));
    }

    private JSONObject loadStateFile(String name) throws IOException, JSONException {
        File f = new File(dataDir, name);
        if (!f.exists()) {
            JSONObject empty = new JSONObject();
            empty.put("version", 1);
            empty.put("revision", 0);
            empty.put("values", new JSONObject());
            return empty;
        }
        if (Files.isSymbolicLink(f.toPath())) {
            throw new IOException("State files cannot be symbolic links.");
        }
        try {
            JSONObject data = new JSONObject(readUtf8(f));
            if (data.optInt("version", -1) != 1 || !data.has("values") || !(data.get("values") instanceof JSONObject)) {
                throw new IOException("Invalid state format.");
            }
            return data;
        } catch (JSONException e) {
            throw new IOException("Could not read " + name + ": " + e.getMessage());
        }
    }

    private void saveStateFile(String name, JSONObject data) throws IOException, JSONException {
        File target = new File(dataDir, name);
        File tmp = new File(dataDir, name + "." + System.nanoTime() + ".tmp");
        try {
            writeUtf8(tmp, data.toString(2) + "\n");
            if (target.exists() && Files.isSymbolicLink(target.toPath())) {
                throw new IOException("State files cannot be symbolic links.");
            }
            if (!tmp.renameTo(target)) {
                writeUtf8(target, data.toString(2) + "\n");
            }
        } finally {
            tmp.delete();
        }
    }

    private static JSONObject formatStateResult(JSONObject app, JSONObject spotify) throws JSONException {
        JSONObject values = new JSONObject();
        copyJsonKeys(app.getJSONObject("values"), values);
        copyJsonKeys(spotify.getJSONObject("values"), values);
        JSONObject rev = new JSONObject();
        rev.put("app", app.optInt("revision", 0));
        rev.put("spotify", spotify.optInt("revision", 0));
        JSONObject res = new JSONObject();
        res.put("values", values);
        res.put("revision", rev);
        return res;
    }

    private static void copyJsonKeys(JSONObject src, JSONObject dst) throws JSONException {
        Iterator<String> it = src.keys();
        while (it.hasNext()) {
            String k = it.next();
            dst.put(k, src.get(k));
        }
    }

    public JSONObject readState() throws IOException, JSONException {
        synchronized (stateLock) {
            return formatStateResult(loadStateFile("app-state.json"), loadStateFile("spotify-state.json"));
        }
    }

    public JSONObject updateState(JSONObject changes, boolean onlyMissing) throws IOException, JSONException {
        if (changes == null) {
            throw new HttpException(400, "Invalid JSON state update.");
        }
        synchronized (stateLock) {
            Iterator<String> it = changes.keys();
            while (it.hasNext()) {
                String k = it.next();
                Object v = changes.get(k);
                if (!isValidStateKey(k) || (v != JSONObject.NULL && !(v instanceof String))) {
                    throw new HttpException(400, "Invalid JSON state key or value.");
                }
            }

            JSONObject app = loadStateFile("app-state.json");
            JSONObject spotify = loadStateFile("spotify-state.json");
            boolean appChanged = false;
            boolean spotifyChanged = false;

            Iterator<String> keys = changes.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                Object v = changes.get(k);
                boolean isPriv = isPrivateStateKey(k);
                JSONObject target = isPriv ? spotify : app;
                JSONObject vals = target.getJSONObject("values");
                if (onlyMissing && vals.has(k)) continue;
                Object cur = vals.has(k) ? vals.get(k) : null;
                if (cur != null && cur.equals(v)) continue;
                vals.put(k, v);
                if (isPriv) spotifyChanged = true;
                else appChanged = true;
            }

            if (appChanged) {
                app.put("revision", app.optInt("revision", 0) + 1);
                saveStateFile("app-state.json", app);
            }
            if (spotifyChanged) {
                spotify.put("revision", spotify.optInt("revision", 0) + 1);
                saveStateFile("spotify-state.json", spotify);
            }
            return formatStateResult(app, spotify);
        }
    }

    // ---- Projects List / Open / Create / Browse ----

    private File getProjectsStateFile() {
        return new File(dataDir, "projects.json");
    }

    public JSONArray listProjects() {
        File f = getProjectsStateFile();
        if (!f.isFile()) return new JSONArray();
        try {
            JSONObject obj = new JSONObject(readUtf8(f));
            return obj.optJSONArray("projects") != null ? obj.getJSONArray("projects") : new JSONArray();
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public void saveProject(String projectPath) {
        synchronized (stateLock) {
            try {
                JSONArray projects = listProjects();
                File f = new File(projectPath);
                String normalized;
                try {
                    normalized = f.getCanonicalPath();
                } catch (IOException e) {
                    normalized = f.getAbsolutePath();
                }
                String name = new File(normalized).getName();
                JSONArray updated = new JSONArray();
                JSONObject entry = new JSONObject();
                entry.put("name", name);
                entry.put("path", normalized);
                entry.put("openedAt", System.currentTimeMillis());

                boolean replaced = false;
                for (int i = 0; i < projects.length(); i++) {
                    JSONObject p = projects.optJSONObject(i);
                    if (p == null) continue;
                    if (normalized.equals(p.optString("path"))) {
                        if (!replaced) {
                            updated.put(entry);
                            replaced = true;
                        }
                    } else {
                        updated.put(p);
                    }
                }
                if (!replaced) updated.put(entry);

                JSONObject wrapper = new JSONObject();
                wrapper.put("projects", updated);
                writeUtf8(getProjectsStateFile(), wrapper.toString(2));
            } catch (Exception ignored) {}
        }
    }

    public JSONObject browse(String browsePath) throws JSONException {
        File target = (browsePath == null || browsePath.trim().isEmpty())
                ? projectsDir
                : new File(browsePath);
        try {
            target = target.getCanonicalFile();
        } catch (IOException e) {
            throw new HttpException(400, "Invalid path");
        }
        if (!target.exists()) {
            throw new HttpException(404, "Path not found");
        }
        if (!target.isDirectory()) {
            throw new HttpException(400, "Not a directory");
        }

        File[] items = target.listFiles();
        List<File> dirs = new ArrayList<>();
        if (items != null) {
            for (File item : items) {
                if (!item.getName().startsWith(".") && item.isDirectory()) {
                    dirs.add(item);
                }
            }
        }
        dirs.sort((a, b) -> a.getName().compareToIgnoreCase(b.getName()));

        JSONArray folders = new JSONArray();
        for (File d : dirs) {
            JSONObject o = new JSONObject();
            o.put("name", d.getName());
            o.put("path", d.getPath());
            folders.put(o);
        }

        String parent = target.getParent();
        JSONObject result = new JSONObject();
        result.put("path", target.getPath());
        result.put("parent", (parent != null && !parent.equals(target.getPath())) ? parent : JSONObject.NULL);
        result.put("folders", folders);
        return result;
    }

    public JSONObject loadProject(String projectPath) throws JSONException {
        File root;
        try {
            root = new File(projectPath).getCanonicalFile();
        } catch (IOException e) {
            return null;
        }
        File tmeDir = new File(root, "TME");
        if (!tmeDir.isDirectory()) return null;
        File[] tmeEntries = tmeDir.listFiles();
        boolean valid = false;
        if (tmeEntries != null) {
            for (File e : tmeEntries) {
                if ("tme".equals(e.getName()) || "TSL".equals(e.getName())) {
                    valid = true;
                    break;
                }
            }
        }
        if (!valid) return null;

        JSONArray structure = new JSONArray();
        File[] items = root.listFiles();
        if (items != null) {
            Arrays.sort(items, Comparator.comparing(File::getName));
            for (File item : items) {
                if (item.getName().startsWith(".")) continue;
                JSONObject obj = new JSONObject();
                obj.put("type", item.isDirectory() ? "folder" : "file");
                obj.put("name", item.getName());
                obj.put("path", item.getName());
                obj.put("fullPath", item.getPath());
                if (item.isDirectory()) {
                    obj.put("children", new JSONArray());
                }
                structure.put(obj);
            }
        }

        JSONObject result = new JSONObject();
        result.put("name", root.getName());
        result.put("path", root.getPath());
        result.put("structure", structure);
        return result;
    }

    public interface ProgressListener {
        void onProgress(String message, String type);
    }

    public JSONObject createProject(String name, String baseDir, JsEngineBridge jsBridge, ProgressListener listener) throws Exception {
        String effectiveBase = (baseDir == null || baseDir.trim().isEmpty()) ? projectsDir.getAbsolutePath() : baseDir.trim();
        File projectDir = new File(effectiveBase, name);
        if (projectDir.exists()) {
            listener.onProgress("Project directory already exists", "step-fail");
            throw new IOException("Project directory already exists: " + projectDir.getAbsolutePath());
        }

        boolean createdDir = false;
        try {
            if (!projectDir.mkdirs()) {
                throw new IOException("Could not create directory: " + projectDir.getAbsolutePath());
            }
            createdDir = true;
            listener.onProgress("Creating project directory", "step");

            File tmeTemplate = new File(assetsDir, "TME");
            File tslTemplate = new File(assetsDir, "TSL");
            if (!new File(tmeTemplate, "tme/src/build/init.js").isFile()
                    || !new File(tslTemplate, "src/cli.js").isFile()) {
                throw new IOException("Bundled TME or TSL files are missing from the TMG installation");
            }

            File tmeTarget = new File(projectDir, "TME");
            File tslTarget = new File(projectDir, "TSL");

            listener.onProgress("Copying bundled TME...", "info");
            copyEngineTree(tmeTemplate, tmeTarget);
            listener.onProgress("Copying bundled TME", "step");

            listener.onProgress("Copying bundled TSL...", "info");
            AssetExtractor.deleteRecursive(tslTarget);
            copyEngineTree(tslTemplate, tslTarget);
            listener.onProgress("Copying bundled TSL", "step");

            listener.onProgress("Initializing TME project...", "info");
            jsBridge.tmeInit(projectDir.getCanonicalPath());
            listener.onProgress("Initializing TME project", "step");
            listener.onProgress("Project ready.", "info");
            listener.onProgress("Project ready", "step-success");

            JSONObject result = new JSONObject();
            result.put("name", name);
            result.put("path", projectDir.getCanonicalPath());
            result.put("tmePath", tmeTarget.getCanonicalPath());
            return result;
        } catch (Exception e) {
            if (createdDir) {
                AssetExtractor.deleteRecursive(projectDir);
            }
            listener.onProgress("Project creation failed", "step-fail");
            throw e;
        }
    }

    public void updateEngine(String projectPath, String engine, JsEngineBridge.StreamListener out) throws Exception {
        File projectRoot = new File(projectPath).getCanonicalFile();
        File targetRoot = new File(projectRoot, "TME");
        if (!targetRoot.isDirectory()) {
            throw new IOException("Project TME folder not found: " + targetRoot);
        }
        String folder = "tme".equals(engine) ? "TME" : "TSL";
        File templateRoot = new File(assetsDir, folder);
        File targetPath = new File(projectRoot, folder);
        if (!templateRoot.isDirectory()) {
            throw new IOException("Bundled " + folder + " files are missing: " + templateRoot);
        }
        out.onChunk("stdout", "Copying bundled " + folder + " files into " + folder + "\n");
        copyEngineTree(templateRoot, targetPath);
        cleanLegacyFiles(projectRoot);
        out.onChunk("stdout", folder + " copy complete\n");
    }

    private static void cleanLegacyFiles(File projectRoot) {
        File tmePath = new File(projectRoot, "TME");
        AssetExtractor.deleteRecursive(new File(tmePath, ".git"));
        AssetExtractor.deleteRecursive(new File(tmePath, "website"));
        AssetExtractor.deleteRecursive(new File(tmePath, "TSL"));
        AssetExtractor.deleteRecursive(new File(projectRoot, "TSL/.git"));
        AssetExtractor.deleteRecursive(new File(projectRoot, "TSL/website"));
    }

    private static void copyEngineTree(File src, File dst) throws IOException {
        if (src.isDirectory()) {
            String name = src.getName();
            if (".git".equals(name) || "website".equals(name) || "node_modules".equals(name)) return;
            if (!dst.exists() && !dst.mkdirs()) {
                throw new IOException("Failed to create directory: " + dst);
            }
            File[] children = src.listFiles();
            if (children != null) {
                for (File child : children) {
                    copyEngineTree(child, new File(dst, child.getName()));
                }
            }
        } else if (src.isFile()) {
            File parent = dst.getParentFile();
            if (parent != null && !parent.exists()) parent.mkdirs();
            try (FileInputStream in = new FileInputStream(src);
                 FileOutputStream out = new FileOutputStream(dst)) {
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                }
            }
        }
    }

    // ---- Build Config (.tmeconfig) ----

    public JSONObject readBuildConfig(String projectPath) throws JSONException {
        File filename = resolveSafe(projectPath, ".tmeconfig");
        JSONObject result = new JSONObject();
        if (!filename.exists()) {
            JSONObject cfg = new JSONObject();
            cfg.put("exclude", new JSONArray());
            result.put("config", cfg);
            result.put("warning", "");
            return result;
        }
        try {
            JSONObject raw = new JSONObject(readUtf8(filename));
            result.put("config", validateBuildConfig(raw));
            result.put("warning", "");
            return result;
        } catch (Exception e) {
            JSONObject cfg = new JSONObject();
            cfg.put("exclude", new JSONArray());
            result.put("config", cfg);
            result.put("warning", "The existing .tmeconfig is invalid. Saving replaces it with the paths below. " + e.getMessage());
            return result;
        }
    }

    public JSONObject saveBuildConfig(String projectPath, JSONArray exclude) throws IOException, JSONException {
        JSONObject previous = readBuildConfig(projectPath).getJSONObject("config");
        previous.put("exclude", exclude);
        JSONObject validated = validateBuildConfig(previous);
        writeFileText(projectPath, ".tmeconfig", validated.toString(2) + "\n");
        return validated;
    }

    private static JSONObject validateBuildConfig(JSONObject data) throws JSONException {
        if (data == null) throw new HttpException(400, ".tmeconfig must be a JSON object.");
        JSONArray rawExclude = data.optJSONArray("exclude");
        if (data.has("exclude") && rawExclude == null) {
            throw new HttpException(400, ".tmeconfig must contain an object with an \"exclude\" array.");
        }
        Set<String> dedup = new LinkedHashSet<>();
        if (rawExclude != null) {
            for (int i = 0; i < rawExclude.length(); i++) {
                Object val = rawExclude.get(i);
                if (!(val instanceof String)) {
                    throw new HttpException(400, ".tmeconfig: every excluded path must be a string.");
                }
                String normalized = ((String) val).trim().replace('\\', '/').replaceAll("/+$", "");
                if (normalized.isEmpty() || normalized.startsWith("/")
                        || normalized.matches("^[a-zA-Z]:.*")
                        || Arrays.asList(normalized.split("/")).contains("..")
                        || normalized.matches(".*[*?\\[\\]].*")) {
                    throw new HttpException(400, ".tmeconfig: use project-relative file or folder paths without wildcards or \"..\": " + val);
                }
                while (normalized.startsWith("./")) normalized = normalized.substring(2);
                if (".".equals(normalized) || normalized.isEmpty()) {
                    throw new HttpException(400, ".tmeconfig cannot exclude the entire project.");
                }
                dedup.add(normalized);
            }
        }
        JSONObject out = new JSONObject(data.toString());
        out.put("exclude", new JSONArray(dedup));
        return out;
    }

    // ---- Assets ----

    public JSONArray findAssets(String projectPath, String partial) throws JSONException {
        List<JSONObject> all = new ArrayList<>();
        File root = new File(projectPath);
        scanAssets(root, root, all);
        if (partial == null || partial.isEmpty()) {
            int limit = Math.min(50, all.size());
            return new JSONArray(all.subList(0, limit));
        }
        String needle = partial.toLowerCase(Locale.ROOT);
        JSONArray matches = new JSONArray();
        for (JSONObject a : all) {
            if (a.getString("name").toLowerCase(Locale.ROOT).contains(needle)
                    || a.getString("path").toLowerCase(Locale.ROOT).contains(needle)) {
                matches.put(a);
                if (matches.length() >= 20) break;
            }
        }
        return matches;
    }

    private static void scanAssets(File root, File dir, List<JSONObject> out) throws JSONException {
        File[] entries = dir.listFiles();
        if (entries == null) return;
        for (File entry : entries) {
            String name = entry.getName();
            if (entry.isDirectory()) {
                if (!name.startsWith(".") && !"node_modules".equals(name) && !"TME".equals(name)) {
                    scanAssets(root, entry, out);
                }
            } else if (entry.isFile()) {
                int dot = name.lastIndexOf('.');
                if (dot < 0) continue;
                String ext = name.substring(dot).toLowerCase(Locale.ROOT);
                if (ASSET_EXTENSIONS.contains(ext)) {
                    String rel = root.toPath().relativize(entry.toPath()).toString().replace('\\', '/');
                    JSONObject item = new JSONObject();
                    item.put("name", name);
                    item.put("path", rel);
                    item.put("ext", ext);
                    item.put("size", entry.length());
                    out.add(item);
                }
            }
        }
    }

    // ---- TME / TSL API Docs & Completion ----

    private JSONObject loadApiJson(String filename) {
        File f = new File(assetsDir, filename);
        if (!f.isFile()) return null;
        try {
            return new JSONObject(readUtf8(f));
        } catch (Exception e) {
            return null;
        }
    }

    private JSONArray mergeApiItems() throws JSONException {
        JSONArray items = new JSONArray();
        JSONObject tme = loadApiJson("api.json");
        JSONObject tsl = loadApiJson("tsl-api.json");
        if (tme != null && tme.optJSONArray("items") != null) {
            JSONArray a = tme.getJSONArray("items");
            for (int i = 0; i < a.length(); i++) items.put(a.get(i));
        }
        if (tsl != null && tsl.optJSONArray("items") != null) {
            JSONArray a = tsl.getJSONArray("items");
            for (int i = 0; i < a.length(); i++) items.put(a.get(i));
        }
        return items;
    }

    private static String englishText(Object value, String fallback) {
        if (value instanceof String) return (String) value;
        if (value instanceof JSONObject) return ((JSONObject) value).optString("en", fallback);
        return fallback;
    }

    public JSONArray getApiCompletionItems() throws JSONException {
        JSONArray merged = mergeApiItems();
        JSONArray out = new JSONArray();
        for (int i = 0; i < merged.length(); i++) {
            JSONObject item = merged.optJSONObject(i);
            if (item == null) continue;
            JSONArray params = item.optJSONArray("parameters");
            boolean hasParams = params != null && params.length() > 0;
            String kind = hasParams ? "function" : "property";
            JSONObject base = new JSONObject();
            base.put("label", item.optString("name", ""));
            base.put("kind", kind);
            base.put("detail", kind);
            base.put("signature", item.optString("signature", ""));
            base.put("description", englishText(item.opt("description"), ""));
            base.put("returnDesc", englishText(item.opt("returnDesc"), "No return value"));
            if (hasParams) {
                JSONArray mappedParams = new JSONArray();
                for (int j = 0; j < params.length(); j++) {
                    JSONObject p = params.getJSONObject(j);
                    JSONObject mp = new JSONObject();
                    mp.put("name", p.optString("name", ""));
                    mp.put("type", p.optString("type", ""));
                    mp.put("required", p.optBoolean("required", false));
                    mp.put("description", englishText(p.opt("description"), ""));
                    mappedParams.put(mp);
                }
                base.put("parameters", mappedParams);
            }
            out.put(base);
        }
        return out;
    }

    public JSONObject getApiSignature(String functionName) throws JSONException {
        JSONArray merged = mergeApiItems();
        for (int i = 0; i < merged.length(); i++) {
            JSONObject item = merged.optJSONObject(i);
            if (item == null) continue;
            if (functionName.equals(item.optString("name"))) {
                JSONObject res = new JSONObject();
                res.put("name", item.optString("name"));
                res.put("signature", item.optString("signature", ""));
                res.put("description", englishText(item.opt("description"), ""));
                JSONArray params = item.optJSONArray("parameters");
                JSONArray mappedParams = new JSONArray();
                if (params != null) {
                    for (int j = 0; j < params.length(); j++) {
                        JSONObject p = params.getJSONObject(j);
                        JSONObject mp = new JSONObject();
                        mp.put("name", p.optString("name", ""));
                        mp.put("type", p.optString("type", ""));
                        mp.put("required", p.optBoolean("required", false));
                        mp.put("description", englishText(p.opt("description"), ""));
                        mappedParams.put(mp);
                    }
                }
                res.put("parameters", mappedParams);
                return res;
            }
        }
        return null;
    }

    public JSONArray getTmeApiItems() throws JSONException {
        JSONObject obj = loadApiJson("api.json");
        return (obj != null && obj.optJSONArray("items") != null) ? obj.getJSONArray("items") : new JSONArray();
    }

    public JSONArray getTslApiItems() throws JSONException {
        JSONObject obj = loadApiJson("tsl-api.json");
        return (obj != null && obj.optJSONArray("items") != null) ? obj.getJSONArray("items") : new JSONArray();
    }

    // ---- Build Output ----

    public File findBuildOutput(String projectPath) {
        String[] candidates = {"build/index.html", "dist/index.html", "out/index.html"};
        for (String rel : candidates) {
            File f = new File(projectPath, rel);
            if (f.isFile()) return f;
        }
        return null;
    }

    // ---- IO Helpers ----

    public static String readUtf8(File f) throws IOException {
        return new String(readBytes(f), StandardCharsets.UTF_8);
    }

    public static byte[] readBytes(File f) throws IOException {
        try (FileInputStream in = new FileInputStream(f);
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) != -1) {
                baos.write(buf, 0, n);
            }
            return baos.toByteArray();
        }
    }

    public static void writeUtf8(File f, String content) throws IOException {
        try (FileOutputStream out = new FileOutputStream(f)) {
            out.write(content.getBytes(StandardCharsets.UTF_8));
        }
    }
}
