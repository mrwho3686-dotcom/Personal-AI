package app.rei.personalai;

import android.Manifest;\nimport android.app.ActivityManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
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
import java.util.ArrayList;
import java.util.Locale;

public class MainActivity extends android.app.Activity {
    private WebView webView;
    private PermissionRequest pendingAudioRequest;
    private WebViewAssetLoader assetLoader;
    private SpeechRecognizer speechRecognizer;
    private TextToSpeech textToSpeech;
    private boolean ttsReady = false;
    private String pendingNativeSpeechLanguage = "en-US";

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        setContentView(webView);
        textToSpeech = new TextToSpeech(this, status -> {
            ttsReady = status == TextToSpeech.SUCCESS;
            if (ttsReady) {
                textToSpeech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String utteranceId) { }
                    @Override public void onDone(String utteranceId) { dispatchSpeechCallback("onREISpeechFinished", ""); }
                    @Override public void onError(String utteranceId) { dispatchSpeechCallback("onREISpeechFinished", ""); }
                });
            }
        });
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
        if (requestCode == 4102) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) startNativeSpeechRecognition(pendingNativeSpeechLanguage);
            else dispatchSpeechCallback("onREISpeechError", "Microphone permission was denied.");
        }
    }

    @Override public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack(); else super.onBackPressed();
    }

    private void dispatchSpeechCallback(String callback, String value) {
        if (webView == null) return;
        String argument = JSONObject.quote(value == null ? "" : value);
        webView.post(() -> webView.evaluateJavascript("window." + callback + " && window." + callback + "(" + argument + ")", null));
    }

    private void dispatchLocalAiCallback(String callback, String value) {
        if (webView == null) return;
        String argument = JSONObject.quote(value == null ? "" : value);
        webView.post(() -> webView.evaluateJavascript("window." + callback + " && window." + callback + "(" + argument + ")", null));
    }

    private void dispatchModelProgress(int percent) {
        if (webView == null) return;
        webView.post(() -> webView.evaluateJavascript("window.onREIModelDownloadProgress && window.onREIModelDownloadProgress(" + percent + ")", null));
    }

    private void startNativeSpeechRecognition(String language) {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            dispatchSpeechCallback("onREISpeechError", "Android speech recognition is not available on this device.");
            return;
        }
        if (speechRecognizer == null) speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
        speechRecognizer.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle params) { }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float rmsdB) { }
            @Override public void onBufferReceived(byte[] buffer) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onError(int error) { dispatchSpeechCallback("onREISpeechError", "Speech recognition stopped or failed (code " + error + ")."); }
            @Override public void onResults(Bundle results) {
                ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                dispatchSpeechCallback("onREISpeechResult", matches == null || matches.isEmpty() ? "" : matches.get(0));
            }
            @Override public void onPartialResults(Bundle partialResults) { }
            @Override public void onEvent(int eventType, Bundle params) { }
        });
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language == null ? "en-US" : language);
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        speechRecognizer.startListening(intent);
    }

    @Override protected void onDestroy() {
        if (speechRecognizer != null) { speechRecognizer.destroy(); speechRecognizer = null; }
        if (textToSpeech != null) { textToSpeech.stop(); textToSpeech.shutdown(); textToSpeech = null; }
        super.onDestroy();
    }

    public final class ReiBridge {
        @JavascriptInterface public String getLocalDateTime() {
            return ZonedDateTime.now().format(DateTimeFormatter.ISO_OFFSET_DATE_TIME);
        }
        @JavascriptInterface public String getDeviceSummary() {
            return "Android " + android.os.Build.VERSION.RELEASE + " (" + android.os.Build.MODEL + ")";
        }
        @JavascriptInterface public String getApiBaseUrl() { return BuildConfig.API_BASE_URL; }
        @JavascriptInterface public boolean isLocalModelInstalled() {
            return LocalModelManager.isInstalled(MainActivity.this);
        }
        @JavascriptInterface public long getDeviceRamMb() {
            ActivityManager manager = (ActivityManager) getSystemService(ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo info = new ActivityManager.MemoryInfo();
            manager.getMemoryInfo(info);
            return info.totalMem / (1024L * 1024L);
        }
        @JavascriptInterface public boolean downloadLocalModel() {
            return LocalModelManager.startDownload(MainActivity.this, new LocalModelManager.Callback() {
                @Override public void onProgress(int percent) { dispatchModelProgress(percent); }
                @Override public void onComplete(boolean success, String message) {
                    dispatchLocalAiCallback("onREIModelDownloadComplete", (success ? "OK:" : "ERROR:") + message);
                }
            });
        }
        @JavascriptInterface public void cancelLocalModelDownload() {
            LocalModelManager.cancelDownload();
        }
        @JavascriptInterface public boolean generateLocalResponse(String conversationId, String historyJson, String message, String personality, String memory) {
            if (!LocalModelManager.isInstalled(MainActivity.this)) {
                dispatchLocalAiCallback("onREILocalAIError", "Download the offline AI model in Control center before chatting without an API.");
                return false;
            }
            if (message == null || message.trim().isEmpty() || message.length() > 10000) {
                dispatchLocalAiCallback("onREILocalAIError", "The message is empty or too long.");
                return false;
            }
            LocalAiEngine.send(
                MainActivity.this,
                LocalModelManager.getModelFile(MainActivity.this).getAbsolutePath(),
                conversationId == null ? "default" : conversationId,
                historyJson == null ? "[]" : historyJson,
                message,
                personality == null ? "" : personality,
                memory == null ? "" : memory,
                (success, value) -> dispatchLocalAiCallback(success ? "onREILocalAIResult" : "onREILocalAIError", value)
            );
            return true;
        }
        @JavascriptInterface public boolean startSpeechRecognition(String language) {
            pendingNativeSpeechLanguage = language == null ? "en-US" : language;
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 4102));
            } else runOnUiThread(() -> startNativeSpeechRecognition(pendingNativeSpeechLanguage));
            return true;
        }
        @JavascriptInterface public void stopSpeechRecognition() {
            runOnUiThread(() -> { if (speechRecognizer != null) speechRecognizer.stopListening(); });
        }
        @JavascriptInterface public void speakText(String text, String language, float rate, float pitch) {
            runOnUiThread(() -> {
                if (!ttsReady || textToSpeech == null || text == null) {
                    dispatchSpeechCallback("onREISpeechFinished", "");
                    return;
                }
                textToSpeech.setLanguage(Locale.forLanguageTag(language == null ? "en-US" : language));
                textToSpeech.setSpeechRate(Math.max(0.5f, Math.min(2.0f, rate)));
                textToSpeech.setPitch(Math.max(0.5f, Math.min(2.0f, pitch)));
                textToSpeech.speak(text, TextToSpeech.QUEUE_FLUSH, null, "rei-" + System.currentTimeMillis());
            });
        }
        @JavascriptInterface public void stopSpeaking() {
            runOnUiThread(() -> { if (textToSpeech != null) textToSpeech.stop(); dispatchSpeechCallback("onREISpeechFinished", ""); });
        }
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
