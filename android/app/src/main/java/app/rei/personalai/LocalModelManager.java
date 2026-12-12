package app.rei.personalai;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.StatFs;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

public final class LocalModelManager {
    public static final String MODEL_NAME = "Qwen3-0.6B.litertlm";
    public static final long EXPECTED_BYTES = 613722264L;
    public static final String SHA256 = "c5f39b4191926786c3e6668b62af4d6eb15248dfc7a5348252a9b406f33f2108";
    private static final String MODEL_URL = "https://huggingface.co/litert-community/Qwen3-0.6B/resolve/e6687177e00897731e7716267eebd4eba0dde7c2/Qwen3-0.6B.litertlm";
    private static final long STORAGE_RESERVE_BYTES = 200L * 1024L * 1024L;
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();
    private static final AtomicBoolean CANCELLED = new AtomicBoolean(false);
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    public interface Callback {
        void onProgress(int percent);
        void onComplete(boolean success, String message);
    }

    private LocalModelManager() { }

    public static File getModelFile(Context context) {
        File directory = new File(context.getFilesDir(), "models");
        return new File(directory, MODEL_NAME);
    }

    public static boolean isInstalled(Context context) {
        File model = getModelFile(context);
        return model.isFile() && model.length() == EXPECTED_BYTES;
    }

    public static boolean startDownload(Context context, Callback callback) {
        if (isInstalled(context)) {
            callback.onComplete(true, "The offline model is already installed.");
            return false;
        }
        if (CANCELLED.getAndSet(false)) {
            // Clear a previous cancellation before starting a new download.
        }
        EXECUTOR.execute(() -> download(context.getApplicationContext(), callback));
        return true;
    }

    public static void cancelDownload() {
        CANCELLED.set(true);
    }

    public static boolean deleteModel(Context context) {
        File model = getModelFile(context);
        File partial = new File(model.getParentFile(), MODEL_NAME + ".part");
        boolean removed = !model.exists() || model.delete();
        boolean partialRemoved = !partial.exists() || partial.delete();
        return removed && partialRemoved;
    }

    private static void download(Context context, Callback callback) {
        HttpURLConnection connection = null;
        File model = getModelFile(context);
        File directory = model.getParentFile();
        File partial = new File(directory, MODEL_NAME + ".part");
        try {
            if (!directory.exists() && !directory.mkdirs()) {
                throw new IllegalStateException("Could not create the private model directory.");
            }
            StatFs storage = new StatFs(context.getFilesDir().getAbsolutePath());
            if (storage.getAvailableBytes() < EXPECTED_BYTES + STORAGE_RESERVE_BYTES) {
                throw new IllegalStateException("Not enough free storage. REI needs at least 815 MB free for this model download.");
            }

            CANCELLED.set(false);
            connection = (HttpURLConnection) new URL(MODEL_URL).openConnection();
            connection.setInstanceFollowRedirects(true);
            connection.setConnectTimeout(20000);
            connection.setReadTimeout(60000);
            connection.setRequestProperty("User-Agent", "REI-Android/0.1");
            connection.connect();
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) {
                throw new IllegalStateException("Model download failed with HTTP " + status + ".");
            }

            long contentLength = connection.getContentLengthLong();
            if (contentLength > 0 && contentLength != EXPECTED_BYTES) {
                throw new IllegalStateException("The model server returned an unexpected file size. Download stopped for safety.");
            }

            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            long total = 0;
            int lastProgress = -1;
            byte[] buffer = new byte[128 * 1024];
            try (InputStream input = connection.getInputStream();
                 FileOutputStream output = new FileOutputStream(partial, false)) {
                int count;
                while ((count = input.read(buffer)) != -1) {
                    if (CANCELLED.get()) throw new InterruptedException("Download cancelled.");
                    output.write(buffer, 0, count);
                    digest.update(buffer, 0, count);
                    total += count;
                    int progress = (int) Math.min(99, (total * 100L) / EXPECTED_BYTES);
                    if (progress != lastProgress) {
                        lastProgress = progress;
                        final int value = progress;
                        MAIN.post(() -> callback.onProgress(value));
                    }
                }
                output.getFD().sync();
            }

            if (total != EXPECTED_BYTES) {
                throw new IllegalStateException("The downloaded model is incomplete (" + total + " bytes). Please retry.");
            }
            String actualHash = toHex(digest.digest());
            if (!SHA256.equals(actualHash)) {
                throw new SecurityException("Model checksum verification failed. The downloaded file was rejected.");
            }
            if (model.exists() && !model.delete()) {
                throw new IllegalStateException("Could not replace the previous model file.");
            }
            if (!partial.renameTo(model)) {
                throw new IllegalStateException("Could not finalize the verified model file.");
            }
            MAIN.post(() -> {
                callback.onProgress(100);
                callback.onComplete(true, "Offline model downloaded and checksum verified.");
            });
        } catch (InterruptedException cancelled) {
            partial.delete();
            MAIN.post(() -> callback.onComplete(false, "Model download cancelled."));
        } catch (Exception error) {
            partial.delete();
            String message = error.getMessage() == null ? "The model could not be downloaded." : error.getMessage();
            MAIN.post(() -> callback.onComplete(false, message));
        } finally {
            if (connection != null) connection.disconnect();
            CANCELLED.set(false);
        }
    }

    private static String toHex(byte[] bytes) {
        StringBuilder result = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) result.append(String.format(Locale.US, "%02x", value & 0xff));
        return result.toString();
    }
}
