package uk.co.bonappetitcafe.signage;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.*;

// A single foreground session. Only accept a fixed, bounded binary format.
final class LocalTransfer implements Closeable {
    static final long MB = 1024L * 1024;
    private final ServerSocket listener;
    private volatile Socket client;
    private volatile boolean closed;
    final String address, code;
    private final File directory;
    private final String page;

    LocalTransfer(InetAddress bind, File directory, String page) throws IOException {
        this.directory = directory;
        this.page = page;
        code = String.format(Locale.US, "%08d", new SecureRandom().nextInt(100000000));
        listener = new ServerSocket(0, 2, bind);
        address = bind.getHostAddress() + ":" + listener.getLocalPort();
    }
    public void close() {
        closed = true;
        try { listener.close(); } catch (IOException ignored) {}
        try { Socket s = client; if (s != null) s.close(); } catch (IOException ignored) {}
    }
    private static String line(InputStream in) throws IOException {
        StringBuilder b = new StringBuilder();
        while (b.length() < 2048) {
            int c = in.read();
            if (c == -1) throw new EOFException();
            if (c == 13 && in.read() == 10) return b.toString();
            if (c < 32 || c > 126) throw new IOException("Invalid header");
            b.append((char)c);
        }
        throw new IOException("Long header");
    }
    private static void reply(Socket s, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        OutputStream out = s.getOutputStream();
        out.write(("HTTP/1.1 " + status + " Response\r\nConnection: close\r\nCache-Control: no-store\r\n" +
            "X-Frame-Options: DENY\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'\r\n" +
            "Content-Type: text/html; charset=UTF-8\r\nContent-Length: " + bytes.length + "\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        out.write(bytes);
        out.flush();
    }
    String receive() throws IOException {
        for (int attempt = 0; attempt < 24 && !closed; attempt++) {
            try (Socket s = listener.accept()) {
                client = s;
                if (closed) break;
                s.setSoTimeout(10000);
                try {
                    DataInputStream in = new DataInputStream(new BufferedInputStream(s.getInputStream()));
                    String method = line(in);
                    Map<String,String> headers = new HashMap<>();
                    while (true) {
                        String h = line(in);
                        if (h.isEmpty()) break;
                        int i = h.indexOf(':');
                        if (i < 1 || headers.size() >= 40 ||
                            headers.put(h.substring(0,i).toLowerCase(Locale.US), h.substring(i+1).trim()) != null)
                            throw new IOException("Invalid headers");
                    }
                    if (!address.equals(headers.get("host")) || headers.containsKey("transfer-encoding")) {
                        reply(s,400,"Invalid request"); continue;
                    }
                    if ("GET / HTTP/1.1".equals(method)) { reply(s,200,page); continue; }
                    if (!"POST /send HTTP/1.1".equals(method) ||
                        !("http://" + address).equals(headers.get("origin")) ||
                        !code.equals(headers.get("x-display-code"))) {
                        reply(s,403,"Check the code on the screen."); continue;
                    }
                    long length = Long.parseLong(headers.get("content-length"));
                    if (length < 6 || length > 512*MB || directory.getUsableSpace() < length + 64*MB) {
                        reply(s,413,"Check file sizes and free space."); continue;
                    }
                    unpack(in, length, directory);
                    try { reply(s,200,"Received. Confirm playback on the display."); } catch (IOException ignored) {}
                    return s.getInetAddress().getHostAddress();
                } catch (IOException | NumberFormatException e) {
                    try { reply(s,400,"Transfer interrupted or unsupported file. Try again."); } catch (IOException ignored) {}
                    if (directory.list() == null || directory.list().length != 0) throw new IOException("Incomplete upload");
                }
            }
        }
        throw new IOException("Session ended");
    }
    static void unpack(DataInputStream in, long remaining, File dir) throws IOException {
        int count = in.readUnsignedByte();
        remaining--;
        if (count < 1 || count > 30) throw new IOException("File count");
        byte[] buf = new byte[65536];
        for (int i=0; i<count; i++) {
            int length = in.readInt();
            remaining -= 4;
            if (length < 12 || length > 250*MB || length > remaining) throw new IOException("File size");
            remaining -= length;
            in.readFully(buf,0,12);
            String head = new String(buf,0,12,StandardCharsets.ISO_8859_1);
            String ext;
            if (head.startsWith("\377\330\377")) ext = ".jpg";
            else if (head.startsWith("\211PNG\r\n\032\n")) ext = ".png";
            else if (head.startsWith("RIFF") && head.endsWith("WEBP")) ext = ".webp";
            else if (head.startsWith("ftyp",4)) ext = ".mp4";
            else if (head.startsWith("\032E\337\243")) ext = ".webm";
            else throw new IOException("Unsupported file");
            try (FileOutputStream out = new FileOutputStream(new File(dir, String.format(Locale.US,"%02d",i)+ext))) {
                out.write(buf,0,12);
                for (int left = length-12; left>0;) {
                    int n = Math.min(left,buf.length);
                    in.readFully(buf,0,n);
                    out.write(buf,0,n);
                    left -= n;
                }
                out.getFD().sync();
            }
        }
        if (remaining != 0) throw new IOException("Unexpected bytes");
    }
}
