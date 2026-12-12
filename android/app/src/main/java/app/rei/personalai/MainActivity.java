package app.rei.personalai;

import android.Manifest;
import android.app.ActivityManager;
import android.app.KeyguardManager;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;
import android.speech.tts.UtteranceProgressListener;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.JsResult;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebSettings;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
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
    private volatile String pendingBackupPayload;
    private static final int REQUEST_CREATE_BACKUP = 4103;
    private static final int REQUEST_RESTORE_BACKUP = 4104;
    private static final int REQUEST_MAINTENANCE_AUTH = 4105;
    private static final int MAINTENANCE_ACTION_BACKUP = 1;
    private static final int MAINTENANCE_ACTION_RESTORE = 2;
    private int pendingMaintenanceAction = 0;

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
            @Override public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                    .setMessage(message)
                    .setPositiveButton(android.R.string.ok, (dialog, which) -> result.confirm())
                    .setNegativeButton(android.R.string.cancel, (dialog, which) -> result.cancel())
                    .setOnCancelListener(dialog -> result.cancel())
                    .show();
                return true;
            }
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

    private void authenticateMaintenance(int action) {
        KeyguardManager keyguard = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
        if (keyguard == null || !keyguard.isDeviceSecure()) {
            dispatchMaintenanceCallback("onREIMaintenanceBackupComplete", "Set a PIN, pattern or password in Android screen-lock settings before using protected backup and restore.");
            pendingBackupPayload = null;
            return;
        }
        Intent credentialPrompt = keyguard.createConfirmDeviceCredentialIntent(
            "Luna Star maintenance", "Confirm your phone screen lock to continue.");
        if (credentialPrompt == null) {
            dispatchMaintenanceCallback("onREIMaintenanceBackupComplete", "Android could not open the device-credential prompt.");
            pendingBackupPayload = null;
            return;
        }
        pendingMaintenanceAction = action;
        startActivityForResult(credentialPrompt, REQUEST_MAINTENANCE_AUTH);
    }

    private void launchBackupPicker() {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, "Luna-Star-Backup.json");
        try { startActivityForResult(intent, REQUEST_CREATE_BACKUP); }
        catch (ActivityNotFoundException error) {
            pendingBackupPayload = null;
            dispatchMaintenanceCallback("onREIMaintenanceBackupComplete", "Android document picker is unavailable.");
        }
    }

    private void launchRestorePicker() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try { startActivityForResult(intent, REQUEST_RESTORE_BACKUP); }
        catch (ActivityNotFoundException error) {
            dispatchMaintenanceCallback("onREIMaintenanceBackupComplete", "Android document picker is unavailable.");
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_MAINTENANCE_AUTH) {
            int action = pendingMaintenanceAction;
            pendingMaintenanceAction = 0;
            if (resultCode != RESULT_OK) {
                pendingBackupPayload = null;
                dispatchMaintenanceCallback("onREIMaintenanceBackupComplete", "Device authentication was cancelled. No backup action was performed.");
                return;
            }
            if (action == MAINTENANCE_ACTION_BACKUP) launchBackupPicker();
            else if (action == MAINTENANCE_ACTION_RESTORE) launchRestorePicker();
            return;
        }
        if (requestCode == REQUEST_CREATE_BACKUP) {
            String payload = pendingBackupPayload;
            pendingBackupPayload = null;
            if (resultCode != RESULT_OK || data == null || data.getData() == null || payload == null) {
                dispatchMaintenanceCallback("onREIMaintenanceBackupComplete", "Backup cancelled.");
                return;
            }
            try {
                String envelope = app.rei.personalai.maintenance.MaintenanceManager.createBackupEnvelope(payload);
                try (OutputStream output = getContentResolver().openOutputStream(data.getData(), "w")) {
                    if (output == null) throw new IllegalStateException("Android could not open the selected backup destination.");
                    output.write(envelope.getBytes(StandardCharsets.UTF_8));
                    output.flush();
                }
                dispatchMaintenanceCallback("onREIMaintenanceBackupComplete", "Backup saved. Its SHA-256 integrity value is embedded in the file.");
            } catch (Exception error) {
                dispatchMaintenanceCallback("onREIMaintenanceBackupComplete", "Backup failed: " + (error.getMessage() == null ? "write error" : error.getMessage()));
            }
            return;
        }
        if (requestCode == REQUEST_RESTORE_BACKUP) {
            if (resultCode != RESULT_OK || data == null || data.getData() == null) {
                dispatchMaintenanceCallback("onREIMaintenanceRestore", "");
                return;
            }
            try (InputStream input = getContentResolver().openInputStream(data.getData());
                 ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                if (input == null) throw new IllegalStateException("Android could not read the selected backup.");
                byte[] buffer = new byte[8192];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    if (output.size() + count > 5 * 1024 * 1024 + 4096) throw new IllegalArgumentException("Backup exceeds the 5 MB limit.");
                    output.write(buffer, 0, count);
                }
                String payload = app.rei.personalai.maintenance.MaintenanceManager.verifyBackupEnvelope(
                    output.toString(StandardCharsets.UTF_8.name()));
                dispatchMaintenanceCallback("onREIMaintenanceRestore", payload);
            } catch (Exception error) {
                dispatchMaintenanceCallback("onREIMaintenanceBackupComplete", "Restore rejected: " + (error.getMessage() == null ? "invalid backup" : error.getMessage()));
            }
        }
    }

    private void dispatchMaintenanceCallback(String callback, String value) {
        if (webView == null) return;
        String argument = JSONObject.quote(value == null ? "" : value);
        webView.post(() -> webView.evaluateJavascript("window." + callback + " && window." + callback + "(" + argument + ")", null));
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
        @JavascriptInterface public String getMaintenanceReport() {
            try {
                return app.rei.personalai.maintenance.MaintenanceManager.deviceReport(MainActivity.this).toString();
            } catch (Exception error) {
                JSONObject failure = new JSONObject();
                try { failure.put("error", error.getMessage() == null ? "Diagnostics unavailable." : error.getMessage()); }
                catch (Exception ignored) { }
                return failure.toString();
            }
        }
        @JavascriptInterface public boolean createUserBackup(String payload) {
            if (payload == null || payload.isEmpty() || payload.length() > 5 * 1024 * 1024) return false;
            pendingBackupPayload = payload;
            runOnUiThread(() -> authenticateMaintenance(MAINTENANCE_ACTION_BACKUP));
            return true;
        }
        @JavascriptInterface public boolean restoreUserBackup() {
            runOnUiThread(() -> authenticateMaintenance(MAINTENANCE_ACTION_RESTORE));
            return true;
        }
        @JavascriptInterface public void openSystemUpdateSettings() {
            runOnUiThread(() -> {
                Intent updateIntent = new Intent("android.settings.SYSTEM_UPDATE_SETTINGS");
                ArrayList<ResolveInfo> systemHandlers = new ArrayList<>(
                    getPackageManager().queryIntentActivities(updateIntent, PackageManager.MATCH_SYSTEM_ONLY));
                if (systemHandlers.isEmpty()) {
                    startActivity(new Intent(Settings.ACTION_SETTINGS));
                    return;
                }
                ResolveInfo handler = systemHandlers.get(0);
                updateIntent.setClassName(handler.activityInfo.packageName, handler.activityInfo.name);
                try { startActivity(updateIntent); }
                catch (ActivityNotFoundException error) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
            });
        }
        @JavascriptInterface public void openAppDetailsSettings() {
            runOnUiThread(() -> startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + getPackageName()))));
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
        @JavascriptInterface public String getAvailableTtsVoices() {
            JSONArray voices = new JSONArray();
            if (!ttsReady || textToSpeech == null || textToSpeech.getVoices() == null) return voices.toString();
            for (Voice voice : textToSpeech.getVoices()) {
                try {
                    JSONObject item = new JSONObject();
                    item.put("name", voice.getName());
                    item.put("lang", voice.getLocale().toLanguageTag());
                    item.put("networkRequired", voice.isNetworkConnectionRequired());
                    item.put("quality", voice.getQuality());
                    voices.put(item);
                } catch (Exception ignored) { }
            }
            return voices.toString();
        }
        @JavascriptInterface public void openTtsVoiceSettings() {
            runOnUiThread(() -> {
                Intent install = new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA);
                try { startActivity(install); }
                catch (ActivityNotFoundException error) {
                    try { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
                    catch (Exception ignored) { Toast.makeText(MainActivity.this, "Open Android Settings to manage text-to-speech voices.", Toast.LENGTH_LONG).show(); }
                }
            });
        }
        @JavascriptInterface public void speakText(String text, String language, float rate, float pitch, String voiceName) {
            runOnUiThread(() -> {
                if (!ttsReady || textToSpeech == null || text == null) {
                    dispatchSpeechCallback("onREISpeechFinished", "");
                    return;
                }
                if (voiceName != null && !voiceName.isBlank() && textToSpeech.getVoices() != null) {
                    for (Voice voice : textToSpeech.getVoices()) {
                        if (voiceName.equals(voice.getName())) { textToSpeech.setVoice(voice); break; }
                    }
                } else {
                    textToSpeech.setLanguage(Locale.forLanguageTag(language == null ? "en-US" : language));
                }
                textToSpeech.setSpeechRate(Math.max(0.5f, Math.min(2.0f, rate)));
                textToSpeech.setPitch(Math.max(0.5f, Math.min(2.0f, pitch)));
                textToSpeech.speak(text, TextToSpeech.QUEUE_FLUSH, null, "luna-" + System.currentTimeMillis());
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
