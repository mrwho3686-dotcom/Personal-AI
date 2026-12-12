package app.rei.personalai.maintenance;

import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Environment;
import android.os.StatFs;

import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;

/** Safe, read-only diagnostics and integrity helpers. No device identifiers are collected. */
public final class MaintenanceManager {
    private static final int MAX_BACKUP_BYTES = 5 * 1024 * 1024;

    private MaintenanceManager() { }

    public static JSONObject deviceReport(Context context) throws JSONException {
        JSONObject report = new JSONObject();
        ActivityManager activityManager = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
        ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
        if (activityManager != null) activityManager.getMemoryInfo(memory);

        StatFs storage = new StatFs(Environment.getDataDirectory().getAbsolutePath());
        Intent battery = context.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        int level = battery == null ? -1 : battery.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = battery == null ? -1 : battery.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
        int status = battery == null ? -1 : battery.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        int temperature = battery == null ? -1 : battery.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, -1);

        boolean connected = false;
        String transport = "unknown";
        ConnectivityManager connectivity = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (connectivity != null) {
            Network active = connectivity.getActiveNetwork();
            NetworkCapabilities capabilities = active == null ? null : connectivity.getNetworkCapabilities(active);
            if (capabilities != null) {
                connected = capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
                if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) transport = "wifi";
                else if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) transport = "cellular";
                else if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) transport = "ethernet";
                else if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_BLUETOOTH)) transport = "bluetooth";
            }
        }

        report.put("productName", "Luna Star");
        report.put("manufacturer", Build.MANUFACTURER);
        report.put("model", Build.MODEL);
        report.put("device", Build.DEVICE);
        report.put("androidRelease", Build.VERSION.RELEASE);
        report.put("androidSdk", Build.VERSION.SDK_INT);
        report.put("buildDisplay", Build.DISPLAY);
        report.put("totalRamBytes", memory.totalMem);
        report.put("availableRamBytes", memory.availMem);
        report.put("lowMemory", memory.lowMemory);
        report.put("totalStorageBytes", storage.getTotalBytes());
        report.put("availableStorageBytes", storage.getAvailableBytes());
        report.put("batteryPercent", scale > 0 && level >= 0 ? Math.round(level * 100f / scale) : -1);
        report.put("batteryCharging", status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL);
        report.put("batteryTemperatureC", temperature >= 0 ? temperature / 10.0 : -1);
        report.put("networkConnected", connected);
        report.put("networkTransport", transport);
        report.put("diagnosticScope", "Read-only Android public APIs. No IMEI, EID, messages, contacts, or private data.");
        return report;
    }

    public static String createBackupEnvelope(String payload) throws Exception {
        if (payload == null || payload.getBytes(StandardCharsets.UTF_8).length > MAX_BACKUP_BYTES) {
            throw new IllegalArgumentException("Backup is empty or exceeds the 5 MB limit.");
        }
        JSONObject envelope = new JSONObject();
        envelope.put("format", "luna-star-user-backup");
        envelope.put("formatVersion", 1);
        envelope.put("createdAt", System.currentTimeMillis());
        envelope.put("payload", payload);
        envelope.put("sha256", sha256(payload));
        return envelope.toString(2);
    }

    public static String verifyBackupEnvelope(String content) throws Exception {
        if (content == null || content.getBytes(StandardCharsets.UTF_8).length > MAX_BACKUP_BYTES + 4096) {
            throw new IllegalArgumentException("Backup file is empty or too large.");
        }
        JSONObject envelope = new JSONObject(content);
        if (!"luna-star-user-backup".equals(envelope.optString("format"))
                || envelope.optInt("formatVersion", -1) != 1) {
            throw new IllegalArgumentException("This is not a supported Luna Star backup.");
        }
        String payload = envelope.getString("payload");
        if (payload.getBytes(StandardCharsets.UTF_8).length > MAX_BACKUP_BYTES
                || !constantTimeEquals(sha256(payload), envelope.getString("sha256"))) {
            throw new SecurityException("Backup integrity check failed. Nothing was restored.");
        }
        new JSONObject(payload);
        return payload;
    }

    private static String sha256(String value) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        StringBuilder output = new StringBuilder(digest.length * 2);
        for (byte item : digest) output.append(String.format(Locale.US, "%02x", item & 0xff));
        return output.toString();
    }

    private static boolean constantTimeEquals(String left, String right) {
        if (left == null || right == null || left.length() != right.length()) return false;
        int result = 0;
        for (int i = 0; i < left.length(); i++) result |= left.charAt(i) ^ right.charAt(i);
        return result == 0;
    }
}
