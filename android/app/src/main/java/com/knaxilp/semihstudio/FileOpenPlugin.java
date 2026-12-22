package com.knaxilp.semihstudio;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;

/**
 * Öffnet bzw. teilt eine Datei aus der App mit einer anderen App (z. B. PDF-Anzeige, Galerie, WhatsApp).
 *
 * Die App schickt den Inhalt (Base64), Name und Typ. Die Datei wird kurz im Cache der App abgelegt und über
 * den FileProvider (siehe AndroidManifest.xml, res/xml/file_paths.xml) nur lesend freigegeben.
 */
@CapacitorPlugin(name = "FileOpen")
public class FileOpenPlugin extends Plugin {

    @PluginMethod
    public void open(PluginCall call) {
        String data = call.getString("data");
        if (data == null) {
            call.reject("Keine Daten");
            return;
        }
        String mime = call.getString("mime", "application/octet-stream");
        boolean share = "share".equals(call.getString("action", "view"));

        try {
            File dir = new File(getContext().getCacheDir(), "geteilt");
            // Nur die zuletzt geöffnete Datei aufheben
            File[] old = dir.listFiles();
            if (old != null) {
                for (File f : old) f.delete();
            }
            if (!dir.exists() && !dir.mkdirs()) {
                call.reject("Zwischenspeicher nicht verfügbar");
                return;
            }

            File file = new File(dir, safeName(call.getString("name", "datei")));
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(Base64.decode(data, Base64.DEFAULT));
            }

            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent intent;
            if (share) {
                intent = new Intent(Intent.ACTION_SEND);
                intent.setType(mime);
                intent.putExtra(Intent.EXTRA_STREAM, uri);
            } else {
                intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(uri, mime);
            }
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(intent, share ? "Teilen" : "Öffnen mit"));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("Keine App gefunden, die diese Datei öffnen kann");
        } catch (Exception e) {
            call.reject("Datei konnte nicht geöffnet werden", e);
        }
    }

    /** Dateiname ohne Pfad- und Sonderzeichen (höchstens 100 Zeichen). */
    private static String safeName(String name) {
        String safe = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        if (safe.isEmpty() || safe.startsWith(".")) safe = "datei" + safe;
        if (safe.length() > 100) safe = safe.substring(safe.length() - 100);
        return safe;
    }
}
