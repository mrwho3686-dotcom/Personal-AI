package app.rei.personalai;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebSettings;
import android.webkit.WebViewClient;
import android.widget.Toast;
import android.content.pm.ResolveInfo;
import org.json.JSONArray;
import org.json.JSONObject;

import androidx.webkit.WebViewAssetLoader;

import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;

public class MainActivity extends android.app.Activity {
    private WebView webView;
    private PermissionRequest pendingAudioRequest;
    private WebViewAssetLoader assetLoader;

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        setContentView(webView);
        assetLoader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
            .build();

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        webView.addJavascriptInterface(new ReiBridge(), "REIAndroid");
        webView.setWebViewClient(new WebViewClient() {
            @Override public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getHost())) return false;
                if ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme())) {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    return true;
                }
                return true;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    boolean asksAudio = false;
                    for (String resource : request.getResources()) if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) asksAudio = true;
                    if (asksAudio && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                    } else if (asksAudio) {
                        pendingAudioRequest = request;
                        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 4101);
                    } else request.deny();
                });
            }
        });
        webView.loadUrl("https://appassets.androidplatform.net/assets/public/index.html");
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == 4101 && pendingAudioRequest != null) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED)
                pendingAudioRequest.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else pendingAudioRequest.deny();
            pendingAudioRequest = null;
        }
    }

    @Override public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack(); else super.onBackPressed();
    }

    public final class ReiBridge {
        @JavascriptInterface public String getLocalDateTime() {
            return ZonedDateTime.now().format(DateTimeFormatter.ISO_OFFSET_DATE_TIME);
        }
        @JavascriptInterface public String getDeviceSummary() {
            return "Android " + android.os.Build.VERSION.RELEASE + " (" + android.os.Build.MODEL + ")";
        }
        @JavascriptInterface public String getApiBaseUrl() { return BuildConfig.API_BASE_URL; }
        @JavascriptInterface public String listInstalledApps() {
            JSONArray apps = new JSONArray();
            Intent launcher = new Intent(Intent.ACTION_MAIN, null);
            launcher.addCategory(Intent.CATEGORY_LAUNCHER);
            for (ResolveInfo info : getPackageManager().queryIntentActivities(launcher, 0)) {
                try {
                    JSONObject app = new JSONObject();
                    app.put("packageName", info.activityInfo.packageName);
                    app.put("label", info.loadLabel(getPackageManager()).toString());
                    apps.put(app);
                } catch (Exception ignored) { }
            }
            return apps.toString();
        }
        @JavascriptInterface public boolean openInstalledApp(String packageName) {
            if (packageName == null || packageName.length() > 255 || !packageName.matches("[A-Za-z0-9_.]+")) return false;
            Intent launch = getPackageManager().getLaunchIntentForPackage(packageName);
            if (launch == null) return false;
            try { runOnUiThread(() -> startActivity(launch)); return true; }
            catch (Exception ignored) { return false; }
        }
        @JavascriptInterface public boolean isAccessibilityEnabled() { return ReiAccessibilityService.isConnected(); }
        @JavascriptInterface public String readVisibleScreenText() { return ReiAccessibilityService.readVisibleText(); }
        @JavascriptInterface public boolean clickVisibleText(String text) { return ReiAccessibilityService.clickVisibleText(text); }
        @JavascriptInterface public boolean goBackInOtherApp() { return ReiAccessibilityService.performBack(); }
        @JavascriptInterface public void openAccessibilitySettings() {
            runOnUiThread(() -> startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)));
        }
        @JavascriptInterface public void openUrl(String url) {
            try {
                Uri uri = Uri.parse(url);
                if (("https".equals(uri.getScheme()) || "http".equals(uri.getScheme())) && uri.getHost() != null)
                    runOnUiThread(() -> startActivity(new Intent(Intent.ACTION_VIEW, uri)));
            } catch (Exception ignored) { }
        }
        @JavascriptInterface public void showMessage(String message) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, message, Toast.LENGTH_SHORT).show());
        }
    }
}
