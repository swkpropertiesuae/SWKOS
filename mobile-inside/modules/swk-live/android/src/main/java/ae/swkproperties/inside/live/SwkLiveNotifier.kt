package ae.swkproperties.inside.live

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person
import androidx.core.app.RemoteInput
import java.util.concurrent.ConcurrentHashMap

/**
 * Every notification SWK Inside shows by itself: chat messages (WhatsApp-style, with Reply and Mark as read),
 * full-screen incoming calls, missed calls, alerts, and the quiet "connected" notice of the background connection.
 * Tags match the ones the SWK OS server uses for pushes, so a push and a live alert for the same thing replace each
 * other instead of showing twice.
 */
object SwkLiveNotifier {
  const val CH_STATUS = "swk_live_status"
  const val CH_MESSAGES = "swk_messages"
  const val CH_CALLS = "swk_calls_sos"
  const val CH_ALERTS = "swk_ops_alerts"
  const val CH_MISSED = "swk_missed_calls"
  const val CH_ONGOING = "swk_ongoing_call"

  const val STATUS_ID = 4101
  const val KEY_REPLY = "swk_reply_text"
  private const val GROUP_CHAT = "ae.swkproperties.inside.CHAT"
  private const val BRAND = 0xFF144272.toInt()

  private data class Line(val sender: String, val text: String, val time: Long)
  private val threads = ConcurrentHashMap<Long, MutableList<Line>>()
  private val threadTitles = ConcurrentHashMap<Long, Pair<String, Boolean>>()

  fun chatTag(threadId: Long) = "swk-chat-$threadId"
  fun callTag(callId: String) = "swk-call-$callId"

  fun smallIcon(ctx: Context): Int {
    val id = ctx.resources.getIdentifier("notification_icon", "drawable", ctx.packageName)
    return if (id != 0) id else android.R.drawable.stat_notify_chat
  }

  fun ensureChannels(ctx: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
    val status = NotificationChannel(CH_STATUS, "Background connection", NotificationManager.IMPORTANCE_MIN).apply {
      description = "Shows that SWK Inside is connected, so messages and calls arrive instantly."
      setShowBadge(false)
    }
    val messages = NotificationChannel(CH_MESSAGES, "Messages", NotificationManager.IMPORTANCE_HIGH).apply {
      description = "New team chat messages."
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 180, 120, 180)
      enableLights(true)
      lightColor = 0xFF2C74B3.toInt()
    }
    val ring = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
    val calls = NotificationChannel(CH_CALLS, "Incoming calls", NotificationManager.IMPORTANCE_HIGH).apply {
      description = "Rings for incoming SWK calls, full screen when the phone is locked."
      setSound(
        ring,
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build(),
      )
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 900, 700, 900, 700, 900)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      setBypassDnd(false)
    }
    val alerts = NotificationChannel(CH_ALERTS, "Leads & alerts", NotificationManager.IMPORTANCE_HIGH).apply {
      description = "New leads, follow-ups and other SWK OS alerts."
    }
    val missed = NotificationChannel(CH_MISSED, "Missed calls", NotificationManager.IMPORTANCE_DEFAULT).apply {
      description = "Calls you did not answer."
    }
    val ongoing = NotificationChannel(CH_ONGOING, "Ongoing calls", NotificationManager.IMPORTANCE_LOW).apply {
      description = "Shows the call you are on, so you can return to it or hang up."
      setShowBadge(false)
    }
    nm.createNotificationChannels(listOf(status, messages, calls, alerts, missed, ongoing))
    // Older SWK Inside builds created this channel; the server never sends to it.
    nm.deleteNotificationChannel("swk_calls")
  }

  // ------------------------------------------------------------------ intents

  private fun flags(mutable: Boolean = false): Int =
    PendingIntent.FLAG_UPDATE_CURRENT or
      if (mutable && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE
      else if (mutable) 0
      else PendingIntent.FLAG_IMMUTABLE

  /** Opens the app on a screen (`swkinside://chat/12`, `swkinside://lead/4`, ...). */
  fun openIntent(ctx: Context, uri: String, requestCode: Int): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uri)).apply {
      setPackage(ctx.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    return PendingIntent.getActivity(ctx, requestCode, intent, flags())
  }

  private fun broadcast(ctx: Context, action: String, requestCode: Int, mutable: Boolean = false, extras: Intent.() -> Unit): PendingIntent {
    val intent = Intent(ctx, SwkLiveReceiver::class.java).setAction(action).apply(extras)
    return PendingIntent.getBroadcast(ctx, requestCode, intent, flags(mutable))
  }

  private fun canPost(ctx: Context) = NotificationManagerCompat.from(ctx).areNotificationsEnabled()

  @Suppress("MissingPermission")
  private fun post(ctx: Context, tag: String, n: Notification) {
    if (!canPost(ctx)) return
    try {
      NotificationManagerCompat.from(ctx).notify(tag, 0, n)
    } catch (_: SecurityException) {
      /* notifications not allowed */
    }
  }

  fun cancel(ctx: Context, tag: String) {
    NotificationManagerCompat.from(ctx).cancel(tag, 0)
  }

  // ------------------------------------------------------------------ chat

  fun showMessage(ctx: Context, threadId: Long, threadTitle: String, isGroup: Boolean, sender: String, text: String, time: Long) {
    val lines = threads.getOrPut(threadId) { mutableListOf() }
    synchronized(lines) {
      lines.add(Line(sender, text, time))
      while (lines.size > 8) lines.removeAt(0)
    }
    threadTitles[threadId] = threadTitle to isGroup
    postThread(ctx, threadId, alert = true)
    postSummary(ctx)
  }

  private fun postThread(ctx: Context, threadId: Long, alert: Boolean) {
    val lines = threads[threadId] ?: return
    val (title, isGroup) = threadTitles[threadId] ?: ("SWK Inside" to false)
    val me = Person.Builder().setName("You").setKey("me").build()
    val style = NotificationCompat.MessagingStyle(me)
      .setConversationTitle(if (isGroup) title else null)
      .setGroupConversation(isGroup)
    val snapshot = synchronized(lines) { lines.toList() }
    for (l in snapshot) {
      val person = Person.Builder().setName(l.sender).setKey(l.sender).build()
      style.addMessage(NotificationCompat.MessagingStyle.Message(l.text, l.time, person))
    }
    val req = (threadId % 1_000_000).toInt()
    val reply = RemoteInput.Builder(KEY_REPLY).setLabel("Reply").build()
    val replyAction = NotificationCompat.Action.Builder(
      android.R.drawable.ic_menu_send,
      "Reply",
      broadcast(ctx, SwkLiveReceiver.ACTION_REPLY, 100_000 + req, mutable = true) { putExtra(SwkLiveReceiver.EXTRA_THREAD, threadId) },
    )
      .addRemoteInput(reply)
      .setAllowGeneratedReplies(true)
      .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
      .setShowsUserInterface(false)
      .build()
    val readAction = NotificationCompat.Action.Builder(
      android.R.drawable.ic_menu_view,
      "Mark as read",
      broadcast(ctx, SwkLiveReceiver.ACTION_READ, 200_000 + req) { putExtra(SwkLiveReceiver.EXTRA_THREAD, threadId) },
    )
      .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_MARK_AS_READ)
      .setShowsUserInterface(false)
      .build()
    val n = NotificationCompat.Builder(ctx, CH_MESSAGES)
      .setSmallIcon(smallIcon(ctx))
      .setColor(BRAND)
      .setStyle(style)
      .setContentTitle(title)
      .setContentText(snapshot.lastOrNull()?.text ?: "")
      .setCategory(NotificationCompat.CATEGORY_MESSAGE)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setNumber(snapshot.size)
      .setAutoCancel(true)
      .setOnlyAlertOnce(!alert)
      .setGroup(GROUP_CHAT)
      .setWhen(snapshot.lastOrNull()?.time ?: System.currentTimeMillis())
      .setShowWhen(true)
      .setContentIntent(openIntent(ctx, "swkinside://chat/$threadId", 300_000 + req))
      .setDeleteIntent(broadcast(ctx, SwkLiveReceiver.ACTION_DISMISSED, 400_000 + req) { putExtra(SwkLiveReceiver.EXTRA_THREAD, threadId) })
      .addAction(replyAction)
      .addAction(readAction)
      .build()
    post(ctx, chatTag(threadId), n)
  }

  private fun postSummary(ctx: Context) {
    val open = threads.filterValues { synchronized(it) { it.isNotEmpty() } }
    if (open.size < 2) {
      cancel(ctx, "swk-chat-summary")
      return
    }
    val total = open.values.sumOf { synchronized(it) { it.size } }
    val inbox = NotificationCompat.InboxStyle()
    for ((tid, lines) in open) {
      val title = threadTitles[tid]?.first ?: "Chat"
      val last = synchronized(lines) { lines.lastOrNull() } ?: continue
      inbox.addLine("$title: ${last.text}")
    }
    inbox.setSummaryText("$total new messages")
    val n = NotificationCompat.Builder(ctx, CH_MESSAGES)
      .setSmallIcon(smallIcon(ctx))
      .setColor(BRAND)
      .setContentTitle("SWK Inside")
      .setContentText("$total new messages in ${open.size} chats")
      .setStyle(inbox)
      .setGroup(GROUP_CHAT)
      .setGroupSummary(true)
      .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
      .setAutoCancel(true)
      .setContentIntent(openIntent(ctx, "swkinside://", 1))
      .build()
    post(ctx, "swk-chat-summary", n)
  }

  /** The chat was opened, read or answered: its notification goes away. */
  fun clearThread(ctx: Context, threadId: Long) {
    threads.remove(threadId)
    threadTitles.remove(threadId)
    cancel(ctx, chatTag(threadId))
    postSummary(ctx)
  }

  /** The person swiped the notification away: start a fresh conversation history next time. */
  fun forgetThread(ctx: Context, threadId: Long) {
    threads.remove(threadId)
    threadTitles.remove(threadId)
    postSummary(ctx)
  }

  fun clearAll(ctx: Context) {
    threads.clear()
    threadTitles.clear()
    NotificationManagerCompat.from(ctx).cancelAll()
  }

  // ------------------------------------------------------------------ calls

  fun showIncomingCall(ctx: Context, callId: String, callerName: String, video: Boolean, group: Boolean) {
    val req = callId.hashCode() and 0x0fffffff
    val caller = Person.Builder().setName(callerName).setImportant(true).build()
    val fullScreen = PendingIntent.getActivity(ctx, 500_000 + (req % 100_000), IncomingCallActivity.intent(ctx, callId, callerName, video, group, null), flags())
    val answer = PendingIntent.getActivity(
      ctx,
      600_000 + (req % 100_000),
      IncomingCallActivity.intent(ctx, callId, callerName, video, group, IncomingCallActivity.ACTION_ANSWER),
      flags(),
    )
    val decline = broadcast(ctx, SwkLiveReceiver.ACTION_DECLINE, 700_000 + (req % 100_000)) { putExtra(SwkLiveReceiver.EXTRA_CALL, callId) }
    val kind = "${if (group) "Group " else ""}${if (video) "video" else "voice"} call"
    val n = NotificationCompat.Builder(ctx, CH_CALLS)
      .setSmallIcon(smallIcon(ctx))
      .setColor(BRAND)
      .setContentTitle(callerName)
      .setContentText("Incoming $kind · SWK Inside")
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setTimeoutAfter(60_000)
      .setFullScreenIntent(fullScreen, true)
      .setContentIntent(fullScreen)
      .setStyle(NotificationCompat.CallStyle.forIncomingCall(caller, decline, answer).setIsVideo(video))
      .build()
    n.flags = n.flags or Notification.FLAG_INSISTENT // keep ringing until answered, declined or over
    post(ctx, callTag(callId), n)
  }

  fun cancelCall(ctx: Context, callId: String) {
    cancel(ctx, callTag(callId))
    IncomingCallActivity.dismissIfShowing(callId)
  }

  fun showMissedCall(ctx: Context, callId: String, callerName: String, video: Boolean) {
    val n = NotificationCompat.Builder(ctx, CH_MISSED)
      .setSmallIcon(smallIcon(ctx))
      .setColor(BRAND)
      .setContentTitle("Missed ${if (video) "video" else "voice"} call")
      .setContentText(callerName)
      .setCategory(NotificationCompat.CATEGORY_MISSED_CALL)
      .setAutoCancel(true)
      .setContentIntent(openIntent(ctx, "swkinside://calls", 800_000 + ((callId.hashCode() and 0x0fffffff) % 100_000)))
      .build()
    post(ctx, "swk-missed-$callId", n)
  }

  // ------------------------------------------------------------------ alerts

  fun showAlert(ctx: Context, id: Long, title: String, body: String, link: String, urgent: Boolean) {
    val target = when {
      Regex("[?&]t=(\\d+)").find(link) != null -> "swkinside://chat/${Regex("[?&]t=(\\d+)").find(link)!!.groupValues[1]}"
      link.contains("vault") || link.contains("/inside") || link.contains("lead") -> "swkinside://leads"
      link.contains("sales-desk") -> "swkinside://desk"
      else -> "swkinside://"
    }
    val n = NotificationCompat.Builder(ctx, if (urgent) CH_CALLS else CH_ALERTS)
      .setSmallIcon(smallIcon(ctx))
      .setColor(BRAND)
      .setContentTitle(title.ifBlank { "SWK Inside" })
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setAutoCancel(true)
      .setContentIntent(openIntent(ctx, target, 900_000 + (id % 90_000).toInt()))
      .build()
    post(ctx, "swk-ops-$id", n)
  }

  // ------------------------------------------------------------------ the service's own notice

  fun statusNotification(ctx: Context, connected: Boolean, ongoing: OngoingCall?): Notification {
    if (ongoing != null) {
      val who = Person.Builder().setName(ongoing.title).setImportant(true).build()
      val hangUp = broadcast(ctx, SwkLiveReceiver.ACTION_END_CALL, 4102) { putExtra(SwkLiveReceiver.EXTRA_CALL, ongoing.callId) }
      return NotificationCompat.Builder(ctx, CH_ONGOING)
        .setSmallIcon(smallIcon(ctx))
        .setColor(BRAND)
        .setContentTitle(ongoing.title)
        .setContentText("Ongoing ${if (ongoing.video) "video" else "voice"} call · Tap to return")
        .setCategory(NotificationCompat.CATEGORY_CALL)
        .setOngoing(true)
        .setUsesChronometer(true)
        .setWhen(ongoing.startedAt)
        .setOnlyAlertOnce(true)
        .setContentIntent(openIntent(ctx, "swkinside://call/${ongoing.callId}", 4103))
        .setStyle(NotificationCompat.CallStyle.forOngoingCall(who, hangUp).setIsVideo(ongoing.video))
        .build()
    }
    return NotificationCompat.Builder(ctx, CH_STATUS)
      .setSmallIcon(smallIcon(ctx))
      .setColor(BRAND)
      .setContentTitle(if (connected) "SWK Inside is connected" else "SWK Inside is reconnecting…")
      .setContentText(if (connected) "Messages and calls arrive instantly." else "Messages will arrive as soon as the internet is back.")
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_MIN)
      .setOngoing(true)
      .setShowWhen(false)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_DEFERRED)
      .setContentIntent(openIntent(ctx, "swkinside://", 4104))
      .build()
  }
}

data class OngoingCall(val callId: String, val title: String, val video: Boolean, val startedAt: Long)
