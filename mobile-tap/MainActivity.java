package it.tapandplay.app;

import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;

public final class MainActivity extends BridgeActivity {
    @CapacitorPlugin(name = "TapNavigation")
    public static final class Navigation extends Plugin {
        @Override public Boolean shouldOverrideLoad(Uri uri) {
            String scheme = uri.getScheme();
            if (uri.getUserInfo() != null || scheme == null) return true;
            if ("https".equals(scheme)) {
                if ("__TAP_HOST__".equalsIgnoreCase(uri.getHost()) &&
                    (uri.getPort() == -1 || uri.getPort() == 443)) return false;
                // Capacitor demanda al sistema i collegamenti esterni.
                return null;
            }
            if ("http".equals(scheme) || "tel".equals(scheme) ||
                "mailto".equals(scheme) || "geo".equals(scheme)) return null;
            return true;
        }
    }

    @Override public void onCreate(Bundle state) {
        registerPlugin(Navigation.class);
        super.onCreate(state);
        if (bridge == null) return;
        WebView web = bridge.getWebView();
        web.getSettings().setAllowFileAccess(false);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                web.evaluateJavascript(
                    "(()=>{const d=document.querySelector('dialog[open]');if(!d)return false;" +
                    "if(d.dispatchEvent(new Event('cancel',{cancelable:true}))&&d.open)d.close();" +
                    "return true})()", result -> {
                        if ("true".equals(result) || isFinishing() || isDestroyed()) return;
                        if (web.canGoBack() && !bridge.getErrorUrl().equals(web.getUrl())) web.goBack();
                        else moveTaskToBack(true);
                    });
            }
        });
    }
}
