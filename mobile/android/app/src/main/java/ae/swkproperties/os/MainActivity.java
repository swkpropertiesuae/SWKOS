package ae.swkproperties.os;

import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginHandle;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.regex.Pattern;

/**
 * Hardened Capacitor 8 BridgeActivity:
 * - FLAG_SECURE blocks screenshots, screen recording and Android Recents previews.
 * - Creates notification channels (swk_messages, swk_ops_alerts, swk_calls_sos, swk_field_duty, swk_call_audio).
 * - Verifies a per-boot in-process nonce before honoring lock-screen wake or internal launch routes.
 */
public class MainActivity extends BridgeActivity {
    public static final String EXTRA_LAUNCH_ROUTE = "swk_route";
    public static final String EXTRA_INCOMING_CALL = "swk_incoming_call";
    public static final String EXTRA_CALL_ID = "swk_call_id";
    public static final String EXTRA_INTERNAL_NONCE = "swk_internal_nonce";

    private static final Pattern SAFE_ROUTE_PATTERN = Pattern.compile("^/[A-Za-z0-9/_?&=%.-]{0,200}$");
    private static final String PROCESS_NONCE = generateProcessNonce();

    private static String generateProcessNonce() {
        byte[] b = new byte[24];
        new SecureRandom().nextBytes(b);
        return Base64.encodeToString(b, Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
    }

    static String internalNonce() {
        return PROCESS_NONCE;
    }

    private static boolean hasValidInternalNonce(Intent intent) {
        if (intent == null) return false;
        String supplied = intent.getStringExtra(EXTRA_INTERNAL_NONCE);
        if (supplied == null || supplied.isEmpty()) return false;
        return MessageDigest.isEqual(
            supplied.getBytes(StandardCharsets.UTF_8),
            PROCESS_NONCE.getBytes(StandardCharsets.UTF_8)
        );
    }

    static void clearLockScreenFlags(Activity activity) {
        if (activity == null || activity.isFinishing()) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            activity.runOnUiThread(() -> {
                try {
                    activity.setShowWhenLocked(false);
                    activity.setTurnScreenOn(false);
                } catch (Throwable ignored) {
                }
            });
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SwkSecurePlugin.class);
        super.onCreate(savedInstanceState);
        // Prevent screenshots, screen capture & OS Recents thumbnail leaks of CRM/PII data.
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        // Hardware-accelerate Chromium WebView compositing & disable local file/content URI access.
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                WebView webView = getBridge().getWebView();
                webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
                webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
                WebSettings ws = webView.getSettings();
                ws.setCacheMode(WebSettings.LOAD_DEFAULT);
                ws.setDomStorageEnabled(true);
                ws.setAllowFileAccess(false);
                ws.setAllowContentAccess(false);
                ws.setMediaPlaybackRequiresUserGesture(false);
            }
        } catch (Throwable ignored) {
        }
        try {
            ensureAllNotificationChannels(this);
        } catch (Throwable ignored) {
        }
        try {
            handleLaunchIntent(getIntent(), false);
        } catch (Throwable ignored) {
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleLaunchIntent(intent, true);
    }

    private static boolean isSafeInternalRoute(String route) {
        if (route == null) return false;
        String clean = route.trim();
        if (!SAFE_ROUTE_PATTERN.matcher(clean).matches()) return false;
        if (clean.startsWith("//") || clean.contains("..") || clean.contains("\\")) return false;
        String lower = clean.toLowerCase(java.util.Locale.ROOT);
        if (lower.startsWith("/api/") || lower.equals("/api")) return false;
        return true;
    }

    private void handleLaunchIntent(Intent intent, boolean notifyActivePlugin) {
        if (intent == null) return;
        boolean trustedInternal = hasValidInternalNonce(intent);
        boolean isIncomingCall = trustedInternal && intent.getBooleanExtra(EXTRA_INCOMING_CALL, false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(isIncomingCall);
            setTurnScreenOn(isIncomingCall);
        }
        if (!trustedInternal) {
            return;
        }

        String route = intent.getStringExtra(EXTRA_LAUNCH_ROUTE);
        if (isSafeInternalRoute(route)) {
            String clean = route.trim();
            SwkSecurePlugin.setPendingLaunchRoute(clean);
            if (notifyActivePlugin && getBridge() != null) {
                PluginHandle handle = getBridge().getPlugin("SwkSecure");
                Plugin instance = handle != null ? handle.getInstance() : null;
                if (instance instanceof SwkSecurePlugin) {
                    JSObject payload = new JSObject();
                    payload.put("route", clean);
                    ((SwkSecurePlugin) instance).emitBridgeEvent(
                        isIncomingCall ? "swkIncomingCall" : "swkNavigate",
                        payload
                    );
                }
            }
        }
    }

    static void ensureAllNotificationChannels(android.content.Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;

        try {
            SwkFieldLocationService.ensureChannel(context);
        } catch (Throwable ignored) {
        }
        try {
            SwkCallForegroundService.ensureChannel(context);
        } catch (Throwable ignored) {
        }
        try {
            SwkIncomingCallService.ensureChannel(context);
        } catch (Throwable ignored) {
        }

        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return;

        try {
            NotificationChannel messages = new NotificationChannel(
                "swk_messages",
                context.getString(R.string.messages_channel_name),
                NotificationManager.IMPORTANCE_HIGH
            );
            messages.setDescription(context.getString(R.string.messages_channel_description));
            messages.enableVibration(true);
            nm.createNotificationChannel(messages);

            NotificationChannel ops = new NotificationChannel(
                "swk_ops_alerts",
                context.getString(R.string.ops_channel_name),
                NotificationManager.IMPORTANCE_DEFAULT
            );
            ops.setDescription(context.getString(R.string.ops_channel_description));
            nm.createNotificationChannel(ops);
        } catch (Throwable ignored) {
        }
    }
}
