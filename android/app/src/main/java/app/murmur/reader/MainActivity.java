package app.murmur.reader;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MurmurNativePlugin.class);
        super.onCreate(savedInstanceState);
        keepRendererImportant();
    }

    /** Ask Android to keep the page's renderer process at full priority even when the screen is off or another app is in front. */
    private void keepRendererImportant() {
        try {
            if (getBridge() != null && getBridge().getWebView() != null && android.os.Build.VERSION.SDK_INT >= 26)
                getBridge().getWebView().setRendererPriorityPolicy(android.webkit.WebView.RENDERER_PRIORITY_IMPORTANT, false);
        } catch (Throwable ignored) { }
    }

    /** While a conversion is running, do not let Android freeze the page's timers when the screen turns off. */
    @Override public void onPause() {
        super.onPause();
        keepRendererImportant();
        if (KeepAliveService.running && getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().onResume();
            getBridge().getWebView().resumeTimers();
        }
    }
}
