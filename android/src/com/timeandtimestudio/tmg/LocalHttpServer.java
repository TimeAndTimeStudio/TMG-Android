package com.timeandtimestudio.tmg;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class LocalHttpServer {
    public static final class HttpRequest {
        public final String method;
        public final String rawTarget;
        public final String path;
        public final String queryString;
        public final Map<String, String> queryParams;
        public final Map<String, String> headers;
        public final byte[] body;
        public final String remoteAddress;

        HttpRequest(String method, String rawTarget, String path, String queryString,
                    Map<String, String> queryParams, Map<String, String> headers,
                    byte[] body, String remoteAddress) {
            this.method = method;
            this.rawTarget = rawTarget;
            this.path = path;
            this.queryString = queryString;
            this.queryParams = queryParams;
            this.headers = headers;
            this.body = body;
            this.remoteAddress = remoteAddress;
        }

        public JSONObject jsonBody() {
            if (body == null || body.length == 0) return new JSONObject();
            String text = new String(body, StandardCharsets.UTF_8).trim();
            if (text.isEmpty()) return new JSONObject();
            try {
                return new JSONObject(text);
            } catch (JSONException e) {
                throw new ProjectManager.HttpException(400, "Invalid JSON body: " + e.getMessage());
            }
        }
    }

    public static final class HttpResponse {
        private final OutputStream out;
        private boolean headersSent = false;

        HttpResponse(OutputStream out) {
            this.out = out;
        }

        public synchronized void sendBytes(int status, String contentType, byte[] data, String cacheControl) throws IOException {
            if (headersSent) return;
            headersSent = true;
            StringBuilder sb = new StringBuilder();
            sb.append("HTTP/1.1 ").append(status).append(' ').append(reasonPhrase(status)).append("\r\n");
            sb.append("Content-Type: ").append(contentType).append("\r\n");
            sb.append("Content-Length: ").append(data.length).append("\r\n");
            if (cacheControl != null) {
                sb.append("Cache-Control: ").append(cacheControl).append("\r\n");
            }
            sb.append("Connection: close\r\n\r\n");
            out.write(sb.toString().getBytes(StandardCharsets.US_ASCII));
            if (data.length > 0) {
                out.write(data);
            }
            out.flush();
        }

        public void sendText(int status, String text) throws IOException {
            sendBytes(status, "text/plain; charset=utf-8", text.getBytes(StandardCharsets.UTF_8), "no-cache");
        }

        public void sendJson(int status, Object json) throws IOException {
            byte[] data = json.toString().getBytes(StandardCharsets.UTF_8);
            sendBytes(status, "application/json; charset=utf-8", data, "no-store");
        }

        public void sendError(int status, String message) throws IOException {
            String quoted = JSONObject.quote(message != null ? message : "Error");
            byte[] data = ("{\"error\":" + quoted + "}").getBytes(StandardCharsets.UTF_8);
            sendBytes(status, "application/json; charset=utf-8", data, "no-store");
        }

        public synchronized void startSse() throws IOException {
            if (headersSent) return;
            headersSent = true;
            String headers = "HTTP/1.1 200 OK\r\n"
                    + "Content-Type: text/event-stream; charset=utf-8\r\n"
                    + "Cache-Control: no-cache\r\n"
                    + "Connection: close\r\n\r\n";
            out.write(headers.getBytes(StandardCharsets.US_ASCII));
            out.flush();
        }

        public synchronized void sendSseData(JSONObject payload) throws IOException {
            if (!headersSent) startSse();
            byte[] chunk = ("data: " + payload.toString() + "\n\n").getBytes(StandardCharsets.UTF_8);
            out.write(chunk);
            out.flush();
        }
    }

    private final ApiRouter router;
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private volatile boolean running = false;
    private ServerSocket serverSocket;
    private int port;

    public LocalHttpServer(ApiRouter router) {
        this.router = router;
    }

    public int start(int startPort, int scanLimit) throws IOException {
        InetAddress loopback = InetAddress.getByName("127.0.0.1");
        IOException lastError = null;
        for (int i = 0; i < scanLimit; i++) {
            int candidate = startPort + i;
            try {
                serverSocket = new ServerSocket(candidate, 256, loopback);
                port = candidate;
                running = true;
                Thread acceptThread = new Thread(this::acceptLoop, "tmg-http-accept");
                acceptThread.setDaemon(true);
                acceptThread.start();
                return port;
            } catch (IOException e) {
                lastError = e;
            }
        }
        throw lastError != null ? lastError : new IOException("No free port available");
    }

    public int getPort() {
        return port;
    }

    public void stop() {
        running = false;
        if (serverSocket != null) {
            try { serverSocket.close(); } catch (IOException ignored) {}
        }
        executor.shutdownNow();
    }

    private void acceptLoop() {
        while (running) {
            try {
                Socket client = serverSocket.accept();
                executor.execute(() -> handleClient(client));
            } catch (IOException e) {
                if (running) {
                    // Continue accepting unless stopped
                }
            }
        }
    }

    private void handleClient(Socket socket) {
        try (Socket s = socket) {
            s.setSoTimeout(120_000);
            BufferedInputStream in = new BufferedInputStream(s.getInputStream());
            OutputStream out = s.getOutputStream();
            HttpResponse res = new HttpResponse(out);

            HttpRequest req = readRequest(in, s.getInetAddress().getHostAddress());
            if (req == null) return;

            try {
                router.handle(req, res);
            } catch (ProjectManager.HttpException e) {
                res.sendError(e.statusCode, e.getMessage());
            } catch (Exception e) {
                res.sendError(500, e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName());
            }
        } catch (IOException ignored) {
            // Client disconnected
        }
    }

    private static HttpRequest readRequest(InputStream in, String remoteAddress) throws IOException {
        String requestLine = readLine(in);
        if (requestLine == null || requestLine.isEmpty()) return null;

        String[] parts = requestLine.split(" ");
        if (parts.length < 2) return null;
        String method = parts[0].toUpperCase(Locale.ROOT);
        String rawTarget = parts[1];

        Map<String, String> headers = new HashMap<>();
        String line;
        while ((line = readLine(in)) != null && !line.isEmpty()) {
            int colon = line.indexOf(':');
            if (colon > 0) {
                String k = line.substring(0, colon).trim().toLowerCase(Locale.ROOT);
                String v = line.substring(colon + 1).trim();
                headers.put(k, v);
            }
        }

        int contentLength = 0;
        String clHeader = headers.get("content-length");
        if (clHeader != null) {
            try {
                contentLength = Math.max(0, Integer.parseInt(clHeader));
            } catch (NumberFormatException ignored) {}
        }

        byte[] body = new byte[contentLength];
        int offset = 0;
        while (offset < contentLength) {
            int n = in.read(body, offset, contentLength - offset);
            if (n < 0) break;
            offset += n;
        }
        if (offset < contentLength) {
            byte[] trimmed = new byte[offset];
            System.arraycopy(body, 0, trimmed, 0, offset);
            body = trimmed;
        }

        int qIdx = rawTarget.indexOf('?');
        String rawPath = qIdx >= 0 ? rawTarget.substring(0, qIdx) : rawTarget;
        String queryString = qIdx >= 0 ? rawTarget.substring(qIdx + 1) : "";
        String decodedPath = URLDecoder.decode(rawPath, StandardCharsets.UTF_8.name());
        Map<String, String> queryParams = parseQuery(queryString);

        return new HttpRequest(method, rawTarget, decodedPath, queryString, queryParams, headers, body, remoteAddress);
    }

    private static Map<String, String> parseQuery(String qs) {
        Map<String, String> map = new HashMap<>();
        if (qs == null || qs.isEmpty()) return map;
        for (String pair : qs.split("&")) {
            if (pair.isEmpty()) continue;
            int eq = pair.indexOf('=');
            try {
                String k = URLDecoder.decode(eq >= 0 ? pair.substring(0, eq) : pair, StandardCharsets.UTF_8.name());
                String v = eq >= 0 ? URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8.name()) : "";
                map.put(k, v);
            } catch (Exception ignored) {}
        }
        return map;
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        int b;
        while ((b = in.read()) != -1) {
            if (b == '\n') break;
            if (b != '\r') buf.write(b);
        }
        if (b == -1 && buf.size() == 0) return null;
        return buf.toString(StandardCharsets.US_ASCII.name());
    }

    private static String reasonPhrase(int code) {
        switch (code) {
            case 200: return "OK";
            case 400: return "Bad Request";
            case 403: return "Forbidden";
            case 404: return "Not Found";
            case 500: return "Internal Server Error";
            default: return "OK";
        }
    }
}
