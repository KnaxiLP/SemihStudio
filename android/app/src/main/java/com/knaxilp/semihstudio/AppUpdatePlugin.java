package com.knaxilp.semihstudio;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Updates direkt in der App: neue APK von GitHub laden und den Android-Installationsdialog öffnen.
 *
 * Sicherheit:
 * - nur Downloads aus den Releases von KnaxiLP/SemihStudio
 * - SHA-256-Prüfsumme aus der GitHub-API wird geprüft
 * - nur dieselbe App (Paketname), nur neuere Version, nur derselbe Signaturschlüssel
 * - Android selbst installiert ein Update ohnehin nur, wenn die Signatur passt
 */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    private static final String ALLOWED_URL_PREFIX = "https://github.com/KnaxiLP/SemihStudio/releases/download/";
    private static final String APK_MIME = "application/vnd.android.package-archive";

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private File updateDir() {
        File dir = new File(getContext().getCacheDir(), "updates");
        if (!dir.isDirectory()) dir.mkdirs();
        return dir;
    }

    /** APK herunterladen und prüfen. Liefert { path } zurück, meldet Fortschritt über das Ereignis "progress". */
    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url", "");
        String fileName = call.getString("fileName", "");
        String sha256 = call.getString("sha256", "");

        if (!url.startsWith(ALLOWED_URL_PREFIX) || !fileName.matches("SemihStudio-[0-9]+\\.[0-9]+\\.[0-9]+\\.apk")) {
            call.reject("Ungültige Update-Adresse.", "BAD_URL");
            return;
        }

        executor.execute(() -> {
            File dir = updateDir();
            // Alte Downloads entfernen (auch die APK des gerade installierten Updates)
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) f.delete();

            File part = new File(dir, fileName + ".part");
            File apk = new File(dir, fileName);
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(url).openConnection();
                conn.setConnectTimeout(20000);
                conn.setReadTimeout(30000);
                conn.setInstanceFollowRedirects(true); // GitHub leitet auf seinen Download-Server weiter
                int status = conn.getResponseCode();
                if (status != HttpURLConnection.HTTP_OK) throw new IOException("Server antwortet mit " + status);

                long total = conn.getContentLengthLong();
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(part)) {
                    byte[] buffer = new byte[64 * 1024];
                    long done = 0;
                    int lastPercent = -1;
                    int n;
                    while ((n = in.read(buffer)) != -1) {
                        out.write(buffer, 0, n);
                        digest.update(buffer, 0, n);
                        done += n;
                        if (total > 0) {
                            int percent = (int) (done * 100 / total);
                            if (percent != lastPercent) {
                                lastPercent = percent;
                                JSObject event = new JSObject();
                                event.put("percent", percent);
                                notifyListeners("progress", event);
                            }
                        }
                    }
                }

                if (!sha256.isEmpty() && !toHex(digest.digest()).equalsIgnoreCase(sha256)) {
                    throw new SecurityException("Die Prüfsumme des Updates stimmt nicht.");
                }
                if (!part.renameTo(apk)) throw new IOException("Update konnte nicht gespeichert werden.");
                checkApk(apk);

                JSObject result = new JSObject();
                result.put("path", apk.getAbsolutePath());
                call.resolve(result);
            } catch (SecurityException e) {
                part.delete();
                apk.delete();
                call.reject(e.getMessage(), "INVALID");
            } catch (Exception e) {
                part.delete();
                apk.delete();
                call.reject("Download fehlgeschlagen: " + e.getMessage(), "DOWNLOAD");
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    /** Android-Installationsdialog für eine heruntergeladene APK öffnen. */
    @PluginMethod
    public void install(PluginCall call) {
        File apk = new File(call.getString("path", ""));
        try {
            boolean insideUpdateDir = apk.getCanonicalFile().getParentFile().equals(updateDir().getCanonicalFile());
            if (!insideUpdateDir || !apk.isFile()) {
                call.reject("Das Update ist nicht mehr vorhanden.", "NO_FILE");
                return;
            }
        } catch (IOException e) {
            call.reject("Das Update ist nicht mehr vorhanden.", "NO_FILE");
            return;
        }

        // Einmalig nötig: "Unbekannte Apps installieren" für SemihStudio erlauben
        if (!getContext().getPackageManager().canRequestPackageInstalls()) {
            call.reject("SemihStudio darf noch keine Updates installieren.", "NEEDS_PERMISSION");
            return;
        }

        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, APK_MIME);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getActivity().startActivity(intent);
        call.resolve();
    }

    /** Einstellungsseite öffnen, auf der man SemihStudio das Installieren von Updates erlaubt. */
    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        Intent intent = new Intent(
            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
            Uri.parse("package:" + getContext().getPackageName())
        );
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getActivity().startActivity(intent);
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
    }

    // ------------------------------------------------------------------ Hilfen

    /** Nur dieselbe App, nur eine neuere Version, nur derselbe Signaturschlüssel. */
    @SuppressWarnings("deprecation")
    private void checkApk(File apk) throws Exception {
        PackageManager pm = getContext().getPackageManager();
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? PackageManager.GET_SIGNING_CERTIFICATES : 0;
        PackageInfo update = pm.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
        PackageInfo installed = pm.getPackageInfo(getContext().getPackageName(), flags);

        if (update == null || !getContext().getPackageName().equals(update.packageName)) {
            throw new SecurityException("Die heruntergeladene Datei ist kein SemihStudio-Update.");
        }
        if (PackageInfoCompat.getLongVersionCode(update) <= PackageInfoCompat.getLongVersionCode(installed)) {
            throw new SecurityException("Diese Version ist schon installiert.");
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && update.signingInfo != null && installed.signingInfo != null) {
            Signature[] a = update.signingInfo.getApkContentsSigners();
            Signature[] b = installed.signingInfo.getApkContentsSigners();
            if (a != null && b != null && !Arrays.equals(a, b)) {
                throw new SecurityException("Das Update ist nicht mit dem SemihStudio-Schlüssel signiert.");
            }
        }
    }

    private static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) sb.append(String.format("%02x", b));
        return sb.toString();
    }
}
