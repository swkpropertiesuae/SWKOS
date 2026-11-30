package ae.swkproperties.os;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.Person;
import androidx.core.content.ContextCompat;

/**
 * Play-compliant Incoming SIP Call heads-up notification helper.
 * Delivers high-priority CallStyle incoming call alerts directly to /phone?incoming=1
 * without requiring restricted USE_FULL_SCREEN_INTENT or exported Telecom ConnectionService permissions.
 */
public final class SwkIncomingCallService {
    public static final String CHANNEL_ID = "swk_calls_sos";
    public static final int INCOMING_NOTIFICATION_ID = 4403;

    private SwkIncomingCallService() {}

    public static void ensureChannel(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return;
        try {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                context.getString(R.string.call_channel_name),
                NotificationManager.IMPORTANCE_HIGH
            );
            ch.setDescription(context.getString(R.string.call_channel_description));
            ch.enableVibration(true);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
            android.net.Uri ringtone = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            if (ringtone != null) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
                ch.setSound(ringtone, attrs);
            }
            nm.createNotificationChannel(ch);
        } catch (Throwable ignored) {
        }
    }

    public static void showIncomingCallWake(
        Context context,
        String callId,
        String callerName,
        String extensionNo,
        boolean isMaskedVault
    ) {
        ensureChannel(context);
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return;

        String safeCaller = isMaskedVault
            ? "SWK Vault Client (Masked)"
            : (callerName != null && !callerName.trim().isEmpty() ? callerName.trim() : "SWK SIP Call");
        String subtitle = extensionNo != null && !extensionNo.trim().isEmpty()
            ? "Incoming SWK SIP Call · Ext " + extensionNo.trim()
            : "Incoming SWK SIP Call";

        Intent openCallIntent = new Intent(context, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra(MainActivity.EXTRA_INTERNAL_NONCE, MainActivity.internalNonce())
            .putExtra(MainActivity.EXTRA_INCOMING_CALL, true)
            .putExtra(MainActivity.EXTRA_CALL_ID, callId == null ? "" : callId)
            .putExtra(MainActivity.EXTRA_LAUNCH_ROUTE, "/phone?incoming=1");

        PendingIntent openCallPi = PendingIntent.getActivity(
            context,
            4403,
            openCallIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent declineIntent = new Intent(context, SwkCallActionReceiver.class)
            .setAction(SwkCallActionReceiver.ACTION_DECLINE_INCOMING_CALL)
            .putExtra(SwkCallActionReceiver.EXTRA_CALL_ID, callId == null ? "" : callId);
        PendingIntent declinePi = PendingIntent.getBroadcast(
            context,
            4404,
            declineIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification publicLockScreenVersion = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_swk)
            .setColor(ContextCompat.getColor(context, R.color.swk_brass))
            .setContentTitle("SWK Incoming Call")
            .setContentText("Unlock device to view caller details")
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build();

        Person callerPerson = new Person.Builder().setName(safeCaller).setImportant(true).build();
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_swk)
            .setColor(ContextCompat.getColor(context, R.color.swk_brass))
            .setContentTitle(safeCaller)
            .setContentText(subtitle)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publicLockScreenVersion)
            .setOngoing(true)
            .setAutoCancel(true)
            .setContentIntent(openCallPi)
            .setStyle(NotificationCompat.CallStyle.forIncomingCall(callerPerson, declinePi, openCallPi));

        nm.notify(INCOMING_NOTIFICATION_ID, builder.build());
    }

    public static void dismissIncomingCallWake(Context context) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm != null) {
            nm.cancel(INCOMING_NOTIFICATION_ID);
        }
    }
}
