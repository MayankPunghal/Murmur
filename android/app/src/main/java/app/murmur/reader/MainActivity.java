package app.murmur.reader;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MurmurNativePlugin.class);
        super.onCreate(savedInstanceState);
    }

    /** While a conversion is running, do not let Android freeze the page's timers when the screen turns off. */
    @Override public void onPause() {
        super.onPause();
        if (KeepAliveService.running && getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().onResume();
            getBridge().getWebView().resumeTimers();
        }
    }
}
