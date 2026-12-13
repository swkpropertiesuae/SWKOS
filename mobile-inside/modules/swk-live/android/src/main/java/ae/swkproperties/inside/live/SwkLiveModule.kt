package ae.swkproperties.inside.live

import android.annotation.SuppressLint
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class StartOptions : Record {
  @Field val baseUrls: List<String> = emptyList()
  @Field val token: String = ""
  @Field val userId: Double = 0.0
  @Field val headers: Map<String, String> = emptyMap()
  @Field val pushToken: String? = null
}

/** JS side of the always-on connection: start/stop it, tell it what the app shows, open the right phone settings. */
class SwkLiveModule : Module() {
  private var ringtone: android.media.Ringtone? = null

  private val ctx: Context
    get() = appContext.reactContext?.applicationContext ?: throw IllegalStateException("No Android context")

  override fun definition() = ModuleDefinition {
    Name("SwkLive")

    OnActivityEntersForeground { SwkLiveService.appVisible = true }
    OnActivityEntersBackground { SwkLiveService.appVisible = false }

    Function("start") { opts: StartOptions ->
      if (opts.token.isBlank() || opts.baseUrls.isEmpty()) return@Function false
      SwkLiveStore.save(ctx, LiveConfig(opts.baseUrls, opts.token, opts.userId.toLong(), opts.headers, opts.pushToken))
      SwkLiveService.appVisible = true
      SwkLiveService.start(ctx, refresh = true)
      true
    }

    Function("stop") {
      SwkLiveStore.clear(ctx)
      SwkLiveService.stop(ctx)
      SwkLiveNotifier.clearAll(ctx)
    }

    Function("isRunning") { SwkLiveService.instance != null }
    Function("isConnected") { SwkLiveService.connected }

    Function("ensureChannels") { SwkLiveNotifier.ensureChannels(ctx) }

    Function("setActiveThread") { threadId: Double ->
      val tid = threadId.toLong()
      SwkLiveService.activeThreadId = tid
      if (tid > 0) SwkLiveNotifier.clearThread(ctx, tid)
    }

    Function("clearThread") { threadId: Double -> SwkLiveNotifier.clearThread(ctx, threadId.toLong()) }

    Function("setOngoingCall") { callId: String, title: String, video: Boolean ->
      if (callId.isBlank()) SwkLiveService.clearOngoing(ctx)
      else SwkLiveService.setOngoing(ctx, OngoingCall(callId, title.ifBlank { "SWK call" }, video, System.currentTimeMillis()))
    }

    Function("cancelCallAlert") { callId: String ->
      SwkLiveNotifier.cancelCall(ctx, callId)
      SwkLiveService.forgetRinging(callId)
    }

    Function("batteryUnrestricted") {
      val pm = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
      pm.isIgnoringBatteryOptimizations(ctx.packageName)
    }

    Function("openBatterySettings") {
      // The one-tap "Allow" dialog needs REQUEST_IGNORE_BATTERY_OPTIMIZATIONS in the manifest. If a store build drops it,
      // open the battery list instead, where the person picks SWK Inside → Unrestricted.
      val declared = ctx.checkSelfPermission(android.Manifest.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS) == android.content.pm.PackageManager.PERMISSION_GRANTED
      @SuppressLint("BatteryLife")
      val ask = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${ctx.packageName}"))
      if (!declared || !launch(ask)) launch(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
    }

    Function("canUseFullScreen") {
      if (Build.VERSION.SDK_INT >= 34) {
        ctx.getSystemService(NotificationManager::class.java)?.canUseFullScreenIntent() ?: false
      } else {
        true
      }
    }

    Function("openFullScreenSettings") {
      if (Build.VERSION.SDK_INT >= 34) {
        if (!launch(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${ctx.packageName}")))) openAppNotificationSettings()
      } else {
        openAppNotificationSettings()
      }
    }

    Function("openNotificationSettings") { openAppNotificationSettings() }

    // In-app ringing while SWK Inside is open: the phone's own ringtone at ring volume (silent mode stays silent).
    Function("startRingtone") {
      if (ringtone?.isPlaying == true) return@Function null
      val uri = android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_RINGTONE) ?: return@Function null
      ringtone = android.media.RingtoneManager.getRingtone(ctx, uri)?.apply {
        audioAttributes = android.media.AudioAttributes.Builder()
          .setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
          .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
        if (Build.VERSION.SDK_INT >= 28) isLooping = true
        play()
      }
    }

    Function("stopRingtone") {
      ringtone?.stop()
      ringtone = null
    }

    OnDestroy {
      ringtone?.stop()
      ringtone = null
    }
  }

  private fun openAppNotificationSettings() {
    val i = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
    if (!launch(i)) launch(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}")))
  }

  private fun launch(i: Intent): Boolean = try {
    val activity = appContext.currentActivity
    if (activity != null) activity.startActivity(i) else ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    true
  } catch (_: Exception) {
    false
  }
}
