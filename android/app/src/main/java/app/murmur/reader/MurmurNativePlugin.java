package app.murmur.reader;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

import java.io.File;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/** Native helpers: keep-alive foreground service for overnight conversion, and a device-wide book scanner. */
@CapacitorPlugin(name = "MurmurNative", permissions = {
    @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
})
public class MurmurNativePlugin extends Plugin {
    private static final Set<String> EXT = new HashSet<>(Arrays.asList("epub", "pdf", "docx", "fb2", "txt", "md", "html", "htm"));
    private static final Set<String> UNREADABLE = new HashSet<>(Arrays.asList("mobi", "azw", "azw3", "kfx", "djvu", "cbz", "cbr"));
    private static final long MIN_BYTES = 2000;

    @PluginMethod public void startKeepAlive(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != com.getcapacitor.PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "afterNotificationPermission");
            return;
        }
        launch(call);
    }
    @com.getcapacitor.annotation.PermissionCallback private void afterNotificationPermission(PluginCall call) { launch(call); } // runs even if denied (the service still keeps the process alive)

    private void launch(PluginCall call) {
        Intent i = new Intent(getContext(), KeepAliveService.class);
        i.putExtra("title", call.getString("title", "Murmur"));
        i.putExtra("text", call.getString("text", "Converting books"));
        i.putExtra("progress", call.getInt("progress", -1));
        try {
            if (Build.VERSION.SDK_INT >= 26) getContext().startForegroundService(i); else getContext().startService(i);
            call.resolve();
        } catch (Exception e) { call.reject(e.getMessage()); }
    }
    @PluginMethod public void updateKeepAlive(PluginCall call) { if (KeepAliveService.running) launch(call); else call.resolve(); }
    @PluginMethod public void stopKeepAlive(PluginCall call) {
        getContext().stopService(new Intent(getContext(), KeepAliveService.class));
        call.resolve();
    }

    @PluginMethod public void setBrightness(PluginCall call) {
        final float v = call.getFloat("value", -1f);
        getActivity().runOnUiThread(() -> {
            android.view.WindowManager.LayoutParams lp = getActivity().getWindow().getAttributes();
            lp.screenBrightness = v < 0 ? android.view.WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE : Math.max(0.01f, Math.min(1f, v));
            getActivity().getWindow().setAttributes(lp);
        });
        call.resolve();
    }

    @PluginMethod public void batteryStatus(PluginCall call) {
        PowerManager pm = (PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
        JSObject r = new JSObject();
        r.put("unrestricted", Build.VERSION.SDK_INT < 23 || pm.isIgnoringBatteryOptimizations(getContext().getPackageName()));
        call.resolve(r);
    }
    @PluginMethod public void requestBatteryExemption(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod public void hasAllFilesAccess(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", Build.VERSION.SDK_INT < 30 ? getContext().checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) == android.content.pm.PackageManager.PERMISSION_GRANTED : Environment.isExternalStorageManager());
        call.resolve(r);
    }
    @PluginMethod public void requestAllFilesAccess(PluginCall call) {
        try {
            Intent i;
            if (Build.VERSION.SDK_INT >= 30) i = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
            else i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    /** Walks shared storage (not other apps' private folders) and returns every readable book file. Runs off the UI thread. */
    @PluginMethod public void scanBooks(PluginCall call) {
        new Thread(() -> {
            JSArray books = new JSArray();
            int[] skipped = { 0 };
            File root = Environment.getExternalStorageDirectory();
            walk(root, 0, books, skipped);
            JSObject r = new JSObject();
            r.put("books", books);
            r.put("skipped", skipped[0]);
            call.resolve(r);
        }).start();
    }

    private void walk(File dir, int depth, JSArray out, int[] skipped) {
        if (depth > 12) return;
        File[] list = dir.listFiles();
        if (list == null) return;
        for (File f : list) {
            String name = f.getName();
            if (f.isDirectory()) {
                if (name.startsWith(".") || name.equals("Android") || name.equalsIgnoreCase("cache") || name.equalsIgnoreCase("thumbnails")) continue;
                walk(f, depth + 1, out, skipped);
            } else {
                int dot = name.lastIndexOf('.');
                if (dot < 0) continue;
                String ext = name.substring(dot + 1).toLowerCase(Locale.ROOT);
                if (UNREADABLE.contains(ext)) { skipped[0]++; continue; }
                if (!EXT.contains(ext)) continue;
                long len = f.length();
                boolean texty = ext.equals("txt") || ext.equals("md") || ext.equals("html") || ext.equals("htm");
                if (len < (texty ? 40000 : MIN_BYTES)) continue;
                JSObject o = new JSObject();
                o.put("path", f.getAbsolutePath());
                o.put("name", name);
                o.put("size", len);
                out.put(o);
            }
        }
    }
}
