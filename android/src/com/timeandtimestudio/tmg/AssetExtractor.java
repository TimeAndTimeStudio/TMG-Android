package com.timeandtimestudio.tmg;

import android.content.Context;
import android.content.res.AssetManager;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

public final class AssetExtractor {
    private static final String ASSET_ROOT = "tmg";
    private static final String STAMP_FILE = "android_build_id.txt";

    private final File assetsDir;
    private final File dataDir;
    private final File projectsDir;

    public AssetExtractor(Context context) {
        File filesDir = context.getFilesDir();
        this.assetsDir = new File(filesDir, "tmg-assets");
        this.dataDir = new File(filesDir, "tmg-home");
        File extFiles = context.getExternalFilesDir(null);
        this.projectsDir = new File(extFiles != null ? extFiles : filesDir, "projects");
    }

    public void prepare(Context context) throws IOException {
        if (!dataDir.exists() && !dataDir.mkdirs()) {
            throw new IOException("Failed to create data directory: " + dataDir);
        }
        if (!projectsDir.exists() && !projectsDir.mkdirs()) {
            throw new IOException("Failed to create projects directory: " + projectsDir);
        }

        AssetManager am = context.getAssets();
        String expectedStamp = readAssetString(am, ASSET_ROOT + "/" + STAMP_FILE);
        String installedStamp = readFileString(new File(assetsDir, STAMP_FILE));

        if (!assetsDir.exists() || expectedStamp == null || !expectedStamp.equals(installedStamp)) {
            deleteRecursive(assetsDir);
            if (!assetsDir.mkdirs()) {
                throw new IOException("Failed to create assets directory: " + assetsDir);
            }
            copyAssetDir(am, ASSET_ROOT, assetsDir);
        }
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

    private static void copyAssetDir(AssetManager am, String assetPath, File destDir) throws IOException {
        String[] children = am.list(assetPath);
        if (children == null || children.length == 0) {
            try (InputStream in = am.open(assetPath)) {
                File parent = destDir.getParentFile();
                if (parent != null && !parent.exists() && !parent.mkdirs()) {
                    throw new IOException("Failed to mkdir parent: " + parent);
                }
                try (FileOutputStream out = new FileOutputStream(destDir)) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        out.write(buf, 0, n);
                    }
                }
            } catch (IOException ignored) {
                // Empty asset directory: ensure directory exists.
                destDir.mkdirs();
            }
            return;
        }
        if (!destDir.exists() && !destDir.mkdirs()) {
            throw new IOException("Failed to mkdir: " + destDir);
        }
        for (String child : children) {
            String targetName = child.startsWith("DOT_") ? "." + child.substring(4) : child;
            copyAssetDir(am, assetPath + "/" + child, new File(destDir, targetName));
        }
    }

    private static String readAssetString(AssetManager am, String assetPath) {
        try (InputStream in = am.open(assetPath)) {
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            byte[] buf = new byte[1024];
            int n;
            while ((n = in.read(buf)) != -1) {
                baos.write(buf, 0, n);
            }
            return baos.toString(StandardCharsets.UTF_8.name()).trim();
        } catch (IOException e) {
            return null;
        }
    }

    private static String readFileString(File file) {
        if (!file.isFile()) return null;
        try (FileInputStream in = new FileInputStream(file)) {
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            byte[] buf = new byte[1024];
            int n;
            while ((n = in.read(buf)) != -1) {
                baos.write(buf, 0, n);
            }
            return baos.toString(StandardCharsets.UTF_8.name()).trim();
        } catch (IOException e) {
            return null;
        }
    }

    public static void deleteRecursive(File target) {
        if (target == null || !target.exists()) return;
        File[] children = target.listFiles();
        if (children != null) {
            for (File c : children) {
                deleteRecursive(c);
            }
        }
        target.delete();
    }
}
