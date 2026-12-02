package com.timeandtimestudio.tmg;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public final class MimeTypes {
    private static final Map<String, String> MAP = new HashMap<>();

    static {
        MAP.put(".html", "text/html; charset=utf-8");
        MAP.put(".htm", "text/html; charset=utf-8");
        MAP.put(".css", "text/css; charset=utf-8");
        MAP.put(".js", "text/javascript; charset=utf-8");
        MAP.put(".mjs", "text/javascript; charset=utf-8");
        MAP.put(".cjs", "text/javascript; charset=utf-8");
        MAP.put(".json", "application/json; charset=utf-8");
        MAP.put(".png", "image/png");
        MAP.put(".jpg", "image/jpeg");
        MAP.put(".jpeg", "image/jpeg");
        MAP.put(".gif", "image/gif");
        MAP.put(".svg", "image/svg+xml");
        MAP.put(".ico", "image/x-icon");
        MAP.put(".webp", "image/webp");
        MAP.put(".bmp", "image/bmp");
        MAP.put(".avif", "image/avif");
        MAP.put(".woff", "font/woff");
        MAP.put(".woff2", "font/woff2");
        MAP.put(".ttf", "font/ttf");
        MAP.put(".otf", "font/otf");
        MAP.put(".mp3", "audio/mpeg");
        MAP.put(".wav", "audio/wav");
        MAP.put(".ogg", "audio/ogg");
        MAP.put(".mp4", "video/mp4");
        MAP.put(".webm", "video/webm");
        MAP.put(".txt", "text/plain; charset=utf-8");
        MAP.put(".tsl", "text/plain; charset=utf-8");
        MAP.put(".md", "text/markdown; charset=utf-8");
        MAP.put(".wasm", "application/wasm");
    }

    private MimeTypes() {}

    public static String forPath(String path) {
        if (path == null) return "application/octet-stream";
        int slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
        int dot = path.lastIndexOf('.');
        if (dot <= slash || dot < 0) return "application/octet-stream";
        String ext = path.substring(dot).toLowerCase(Locale.ROOT);
        String mime = MAP.get(ext);
        return mime != null ? mime : "application/octet-stream";
    }
}
