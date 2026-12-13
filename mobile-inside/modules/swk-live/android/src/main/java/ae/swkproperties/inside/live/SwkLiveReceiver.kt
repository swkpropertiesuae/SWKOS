package ae.swkproperties.inside.live

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.RemoteInput
import org.json.JSONObject

/** Notification buttons that work without opening the app: Reply, Mark as read, Decline call, Hang up. */
class SwkLiveReceiver : BroadcastReceiver() {
  companion object {
    const val ACTION_REPLY = "ae.swkproperties.inside.live.REPLY"
    const val ACTION_READ = "ae.swkproperties.inside.live.READ"
    const val ACTION_DISMISSED = "ae.swkproperties.inside.live.DISMISSED"
    const val ACTION_DECLINE = "ae.swkproperties.inside.live.DECLINE"
    const val ACTION_END_CALL = "ae.swkproperties.inside.live.END_CALL"
    const val EXTRA_THREAD = "threadId"
    const val EXTRA_CALL = "callId"
  }

  override fun onReceive(context: Context, intent: Intent) {
    val ctx = context.applicationContext
    val tid = intent.getLongExtra(EXTRA_THREAD, 0L)
    val callId = intent.getStringExtra(EXTRA_CALL) ?: ""
    when (intent.action) {
      ACTION_DISMISSED -> if (tid > 0) SwkLiveNotifier.forgetThread(ctx, tid)
      ACTION_READ -> {
        if (tid <= 0) return
        SwkLiveNotifier.clearThread(ctx, tid)
        background { SwkLiveHttp.post(ctx, "/api/chat/threads/$tid/read", JSONObject()) }
      }
      ACTION_REPLY -> {
        val text = RemoteInput.getResultsFromIntent(intent)?.getCharSequence(SwkLiveNotifier.KEY_REPLY)?.toString()?.trim().orEmpty()
        if (tid <= 0 || text.isEmpty()) return
        // The reply is sent like any message; the chat's notification closes (WhatsApp does the same).
        SwkLiveNotifier.clearThread(ctx, tid)
        background {
          val code = SwkLiveHttp.post(ctx, "/api/chat/threads/$tid/messages", JSONObject().put("body", text.take(4000)))
          if (code !in 200..299) {
            SwkLiveNotifier.showAlert(ctx, -tid, "Reply not sent", "Open SWK Inside and try again: \"${text.take(80)}\"", "/chat?t=$tid", false)
          }
        }
      }
      ACTION_DECLINE -> {
        if (callId.isEmpty()) return
        SwkLiveNotifier.cancelCall(ctx, callId)
        SwkLiveService.forgetRinging(callId)
        background { SwkLiveHttp.post(ctx, "/api/v1/calls", JSONObject().put("action", "decline").put("callId", callId)) }
      }
      ACTION_END_CALL -> {
        if (callId.isEmpty()) return
        SwkLiveService.clearOngoing(ctx)
        background { SwkLiveHttp.post(ctx, "/api/v1/calls", JSONObject().put("action", "end").put("callId", callId)) }
      }
    }
  }

  private fun background(work: () -> Unit) {
    val pending = goAsync()
    Thread {
      try {
        work()
      } catch (_: Exception) {
        /* best effort */
      } finally {
        pending.finish()
      }
    }.start()
  }
}

/** Starts the connection again after the phone restarts or the app is updated, if someone is signed in. */
class SwkBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.action ?: return
    if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    if (SwkLiveStore.isEnabled(context)) SwkLiveService.start(context.applicationContext, refresh = false)
  }
}
