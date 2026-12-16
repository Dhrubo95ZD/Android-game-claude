package com.saffronfrontier.game;

import android.app.Activity;
import android.os.Bundle;
import android.os.Build;
import android.util.AtomicFile;
import android.webkit.WebView;
import android.webkit.JavascriptInterface;
import java.security.SecureRandom;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.widget.Toast;
import android.graphics.Color;
import android.view.View;
import android.view.WindowInsets;
import java.net.URL;
import java.net.HttpURLConnection;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://saffron-online.local/";
    private static final String FEED = "https://github.com/Dhrubo95ZD/Android-game-claude/releases/download/online-live/";
    private static final int MAX_BUNDLE = 30 * 1024 * 1024;
    private static final String RPC = "https://uauudiuhhtpaliatvjtw.supabase.co/rest/v1/rpc/frontier_game";
    private static final String API_KEY = "sb_publishable_1rccDXhmSyAwOff0is63EQ_9pUQnF6l";
    private final ExecutorService requests = Executors.newSingleThreadExecutor();
    private String guestToken;
    private WebView web;
    private AtomicFile cached;
    private volatile boolean checking;
    private volatile boolean closed;
    private String currentDigest = "";

    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        cached = new AtomicFile(new File(getFilesDir(), "game-cache.html"));
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(248,243,227));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setBlockNetworkLoads(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        guestToken = getPreferences(MODE_PRIVATE).getString("guest_token", "");
        if (!guestToken.matches("[0-9a-f]{64}")) {
            byte[] identity = new byte[32];
            new SecureRandom().nextBytes(identity);
            StringBuilder hex = new StringBuilder();
            for(byte x:identity)hex.append(String.format(java.util.Locale.ROOT,"%02x",x&255));
            guestToken=hex.toString();
            getPreferences(MODE_PRIVATE).edit().putString("guest_token",guestToken).commit();
        }
        web.addJavascriptInterface(new FrontierBridge(), "NativeFrontier");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public boolean shouldOverrideUrlLoading(WebView v, String u) { return true; }
        });
        setContentView(web);
        if (Build.VERSION.SDK_INT >= 35) {
            web.setOnApplyWindowInsetsListener((view,insets) -> {
                android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(bars.left,bars.top,bars.right,bars.bottom);
                return insets;
            });
        }
        try {
            byte[] html;
            try (InputStream in = cached.openRead()) { html = readBounded(in, MAX_BUNDLE); }
            catch (IOException e) { try (InputStream in = getAssets().open("game.html")) { html=readBounded(in,MAX_BUNDLE); } }
            currentDigest=sha256(html);
            render(html);
        } catch(Exception e) {
            web.loadDataWithBaseURL(ORIGIN, "<h2>Game content unavailable</h2><p>Please reconnect and reopen the game.</p>", "text/html","UTF-8", ORIGIN);
        }
    }
    @Override protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        checkForUpdate();
    }
    @Override protected void onPause() {
        if (web != null) {
            web.onPause();
        }
        super.onPause();
    }
    @Override protected void onDestroy() {
        closed=true;
        requests.shutdownNow();
        if(web!=null)web.destroy();
        super.onDestroy();
    }
    public final class FrontierBridge {
        @JavascriptInterface public void rpc(String id,String action,String payload) {
            if(closed || id==null || !id.matches("[0-9]{1,12}") || action==null || !action.matches("[a-z_]{1,24}") || payload==null || payload.length()>8192)return;
            requests.execute(() -> {
                JSONObject response=new JSONObject();
                HttpURLConnection c=null;
                try {
                    JSONObject body=new JSONObject();
                    body.put("action",action);body.put("payload",new JSONObject(payload));body.put("device_token",guestToken);
                    c=(HttpURLConnection)new URL(RPC).openConnection();
                    c.setInstanceFollowRedirects(false);c.setConnectTimeout(9000);c.setReadTimeout(14000);
                    c.setRequestMethod("POST");c.setDoOutput(true);
                    c.setRequestProperty("apikey",API_KEY);c.setRequestProperty("Content-Type","application/json");
                    byte[] bytes=body.toString().getBytes(StandardCharsets.UTF_8);
                    c.setFixedLengthStreamingMode(bytes.length);
                    try(OutputStream out=c.getOutputStream()){out.write(bytes);}
                    int code=c.getResponseCode();
                    try(InputStream in=code>=200&&code<300?c.getInputStream():c.getErrorStream()) {
                        if(in==null)throw new IOException("Realm unavailable ("+code+")");
                        JSONObject result=new JSONObject(new String(readBounded(in,5*1024*1024),StandardCharsets.UTF_8));
                        if(code>=200&&code<300)response.put("data",result);
                        else response.put("error",result.optString("message","Realm request failed"));
                    }
                } catch(Exception e) {
                    try{response.put("error","Realm connection failed. Try again.");}catch(Exception ignored){}
                } finally {if(c!=null)c.disconnect();}
                String js="window.frontierResponse("+JSONObject.quote(id)+","+response.toString()+")";
                runOnUiThread(()->{if(!closed&&web!=null)web.evaluateJavascript(js,null);});
            });
        }
    }
    private void render(byte[] bytes) {
        web.loadDataWithBaseURL(ORIGIN,new String(bytes,StandardCharsets.UTF_8),"text/html","UTF-8",ORIGIN);
    }
    private void checkForUpdate() {
        if(checking || closed || web==null)return;
        checking=true;
        new Thread(() -> {
            try {
                JSONObject m=new JSONObject(new String(download(FEED+"manifest.json",64*1024),StandardCharsets.UTF_8));
                String sha=m.getString("sha256");
                String bundle=m.getString("bundle");
                if(m.getInt("schema")!=1 || !sha.matches("[0-9a-f]{64}") || !bundle.matches("game-[0-9a-f]{40}\\.html"))return;
                if(sha.equals(currentDigest))return;
                byte[] newHtml=download(FEED+bundle,MAX_BUNDLE);
                if(!sha256(newHtml).equals(sha))throw new IOException("Game content checksum mismatch");
                if(!new String(newHtml, StandardCharsets.UTF_8).contains("<title>Saffron Frontier"))throw new IOException("Unexpected game content");
                FileOutputStream out=null;
                try { out=cached.startWrite();out.write(newHtml);cached.finishWrite(out); }
                catch (IOException ex) { if(out!=null)cached.failWrite(out);throw ex; }
                currentDigest=sha;
                runOnUiThread(() -> {
                    if(closed || web==null)return;
                    // Do not reload mid-combat. The verified update is used on next cold launch.
                    Toast.makeText(this,"Game update ready automatically on next launch.",Toast.LENGTH_LONG).show();
                });
            } catch(Exception ignored) {
                // Network failures, interrupted downloads and mismatched hashes preserve cached game.
            } finally { checking=false; }
        },"saffron-content-update").start();
    }
    private static byte[] download(String address,int maximum) throws Exception {
        URL url=new URL(address);
        for(int count=0;count<6;count++){
            String host=url.getHost();
            if(!"https".equals(url.getProtocol()) || !(host.equals("github.com") || host.equals("release-assets.githubusercontent.com") || host.equals("objects.githubusercontent.com") || host.equals("github-releases.githubusercontent.com")))throw new IOException("Untrusted update origin");
            HttpURLConnection c=(HttpURLConnection)url.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(12000);c.setReadTimeout(18000);
            c.setRequestProperty("User-Agent","SaffronFrontierAndroid/1.0");
            c.setRequestProperty("Cache-Control","no-cache");
            try {
                int status=c.getResponseCode();
                if(status>=300&&status<400){
                    String location=c.getHeaderField("Location");
                    if(location==null)throw new IOException("Missing redirect");
                    url=new URL(url,location);
                    continue;
                }
                if(status!=200)throw new IOException("Update response "+status);
                if(c.getContentLength()>maximum)throw new IOException("Update too large");
                try(InputStream in=c.getInputStream()){return readBounded(in,maximum);}
            } finally {c.disconnect();}
        }
        throw new IOException("Too many redirects");
    }
    private static byte[] readBounded(InputStream in,int limit) throws IOException {
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] buffer=new byte[16384];int n;
        while((n=in.read(buffer))!=-1){if(out.size()+n>limit)throw new IOException("Content too large");out.write(buffer,0,n);}
        return out.toByteArray();
    }
    private static String sha256(byte[] bytes) throws Exception {
        byte[] hash=MessageDigest.getInstance("SHA-256").digest(bytes);
        StringBuilder b=new StringBuilder();
        for(byte x:hash)b.append(String.format(java.util.Locale.ROOT,"%02x",x&255));
        return b.toString();
    }
}
