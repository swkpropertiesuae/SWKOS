package ae.swkproperties.inside.live

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject
import java.lang.ref.WeakReference

/**
 * The full-screen ringing screen shown over the lock screen when a call comes in and SWK Inside is closed.
 * Answer unlocks (if needed) and opens the call in the app; Decline tells the server and closes.
 * Built in code, light SWK design, and it fits any screen size.
 */
class IncomingCallActivity : Activity() {
  companion object {
    const val ACTION_ANSWER = "ae.swkproperties.inside.live.ANSWER"
    private const val EXTRA_CALL = "callId"
    private const val EXTRA_NAME = "name"
    private const val EXTRA_VIDEO = "video"
    private const val EXTRA_GROUP = "group"
    private var current: WeakReference<IncomingCallActivity>? = null

    fun intent(ctx: Context, callId: String, name: String, video: Boolean, group: Boolean, action: String?): Intent =
      Intent(ctx, IncomingCallActivity::class.java).apply {
        this.action = action ?: "ae.swkproperties.inside.live.SHOW_$callId"
        putExtra(EXTRA_CALL, callId)
        putExtra(EXTRA_NAME, name)
        putExtra(EXTRA_VIDEO, video)
        putExtra(EXTRA_GROUP, group)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)
      }

    /** The call was answered elsewhere, declined or is over: close the ringing screen if it is open. */
    fun dismissIfShowing(callId: String) {
      val a = current?.get() ?: return
      if (a.callId == callId) a.runOnUiThread { a.finish() }
    }
  }

  private var callId = ""

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    showOverLockScreen()
    handle(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    handle(intent)
  }

  override fun onDestroy() {
    if (current?.get() === this) current = null
    super.onDestroy()
  }

  private fun handle(i: Intent) {
    callId = i.getStringExtra(EXTRA_CALL) ?: ""
    if (callId.isEmpty()) return finish()
    current = WeakReference(this)
    val name = i.getStringExtra(EXTRA_NAME) ?: "SWK team"
    val video = i.getBooleanExtra(EXTRA_VIDEO, false)
    val group = i.getBooleanExtra(EXTRA_GROUP, false)
    if (i.action == ACTION_ANSWER) return answer()
    setContentView(buildUi(name, video, group))
  }

  @Suppress("DEPRECATION")
  private fun showOverLockScreen() {
    if (Build.VERSION.SDK_INT >= 27) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
    }
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    window.statusBarColor = Color.parseColor("#F3F6FA")
    window.navigationBarColor = Color.parseColor("#F3F6FA")
    if (Build.VERSION.SDK_INT >= 26) {
      window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
    }
  }

  private fun answer() {
    val id = callId
    SwkLiveNotifier.cancelCall(applicationContext, id)
    SwkLiveService.forgetRinging(id)
    val open = Intent(Intent.ACTION_VIEW, Uri.parse("swkinside://call/$id?answer=1")).apply {
      setPackage(packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    val km = getSystemService(KeyguardManager::class.java)
    if (km != null && km.isKeyguardLocked) {
      km.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
        override fun onDismissSucceeded() {
          startActivity(open)
          finish()
        }

        override fun onDismissCancelled() {
          // Still locked: stay on this screen so the person can try again.
        }
      })
    } else {
      startActivity(open)
      finish()
    }
  }

  private fun decline() {
    val id = callId
    val ctx = applicationContext
    SwkLiveNotifier.cancelCall(ctx, id)
    SwkLiveService.forgetRinging(id)
    Thread { SwkLiveHttp.post(ctx, "/api/v1/calls", JSONObject().put("action", "decline").put("callId", id)) }.start()
    finish()
  }

  // ------------------------------------------------------------------ UI

  private fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

  private fun initials(name: String): String =
    name.split(" ").filter { it.isNotBlank() }.take(2).joinToString("") { it.first().uppercase() }.ifEmpty { "S" }

  private fun buildUi(name: String, video: Boolean, group: Boolean): View {
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setBackgroundColor(Color.parseColor("#F3F6FA"))
      gravity = Gravity.CENTER_HORIZONTAL
      setPadding(dp(24), dp(48), dp(24), dp(40))
    }
    val top = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
    }
    top.addView(TextView(this).apply {
      text = "SWK Inside"
      setTextColor(Color.parseColor("#4D6280"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
      gravity = Gravity.CENTER
    })
    val avatar = TextView(this).apply {
      text = initials(name)
      setTextColor(Color.parseColor("#144272"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 38f)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.parseColor("#E3EDF8"))
      }
    }
    top.addView(avatar, LinearLayout.LayoutParams(dp(120), dp(120)).apply { topMargin = dp(36) })
    top.addView(TextView(this).apply {
      text = name
      setTextColor(Color.parseColor("#0A192F"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 28f)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      maxLines = 2
    }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(20) })
    top.addView(TextView(this).apply {
      text = "Incoming ${if (group) "group " else ""}${if (video) "video" else "voice"} call"
      setTextColor(Color.parseColor("#4D6280"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
      gravity = Gravity.CENTER
    }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(8) })
    root.addView(top, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))

    val row = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
    }
    row.addView(roundButton("Decline", "#D92D3A", "✕") { decline() }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
    row.addView(roundButton(if (video) "Answer video" else "Answer", "#0F9D6B", "✆") { answer() }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
    root.addView(row, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
    return root
  }

  private fun roundButton(label: String, color: String, glyph: String, onClick: () -> Unit): View {
    val col = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
    }
    val circle = FrameLayout(this).apply {
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.parseColor(color))
      }
      isClickable = true
      isFocusable = true
      contentDescription = label
      setOnClickListener { onClick() }
    }
    circle.addView(TextView(this).apply {
      text = glyph
      setTextColor(Color.WHITE)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 30f)
      gravity = Gravity.CENTER
    }, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
    col.addView(circle, LinearLayout.LayoutParams(dp(76), dp(76)))
    col.addView(TextView(this).apply {
      text = label
      setTextColor(Color.parseColor("#0A192F"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
      gravity = Gravity.CENTER
    }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(10) })
    return col
  }
}
