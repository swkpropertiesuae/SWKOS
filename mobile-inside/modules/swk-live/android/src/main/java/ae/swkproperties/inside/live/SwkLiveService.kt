package ae.swkproperties.inside.live

import android.Manifest
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.IBinder
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.util.Collections
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.Executors

/**
 * SWK Inside's always-on connection, like WhatsApp's: one live stream to SWK OS (`/api/inside/stream`) kept open by
 * a foreground service, so chat messages, incoming calls and alerts reach the phone in a second even when the app is
 * closed, without depending on Firebase. It reconnects by itself when the network changes, after a reboot and after
 * an app update. During a call it also keeps the microphone running while the app is in the background.
 */
class SwkLiveService : Service() {
  companion object {
    private const val ACTION_START = "ae.swkproperties.inside.live.START"
    private const val ACTION_REFRESH = "ae.swkproperties.inside.live.REFRESH"
    private const val ACTION_STOP = "ae.swkproperties.inside.live.STOP"
    private const val ACTION_UPDATE = "ae.swkproperties.inside.live.UPDATE"

    @Volatile var instance: SwkLiveService? = null
    @Volatile var appVisible = false
    @Volatile var activeThreadId = 0L
    @Volatile var connected = false
    @Volatile private var ongoing: OngoingCall? = null
    private val ringing: MutableSet<String> = Collections.synchronizedSet(mutableSetOf())

    fun start(ctx: Context, refresh: Boolean) {
      val intent = Intent(ctx, SwkLiveService::class.java).setAction(if (refresh) ACTION_REFRESH else ACTION_START)
      try {
        ContextCompat.startForegroundService(ctx, intent)
      } catch (_: Exception) {
        /* not allowed right now (e.g. started from the background on Android 12+); the app retries when opened */
      }
    }

    fun stop(ctx: Context) {
      ongoing = null
      ringing.clear()
      try {
        ctx.startService(Intent(ctx, SwkLiveService::class.java).setAction(ACTION_STOP))
      } catch (_: Exception) {
        ctx.stopService(Intent(ctx, SwkLiveService::class.java))
      }
    }

    fun setOngoing(ctx: Context, call: OngoingCall?) {
      ongoing = call
      if (call != null) {
        ringing.remove(call.callId)
        SwkLiveNotifier.cancelCall(ctx, call.callId)
      }
      if (instance != null || call != null) {
        try {
          ContextCompat.startForegroundService(ctx, Intent(ctx, SwkLiveService::class.java).setAction(ACTION_UPDATE))
        } catch (_: Exception) {
          /* ignore */
        }
      }
    }

    fun clearOngoing(ctx: Context) = setOngoing(ctx, null)

    fun forgetRinging(callId: String) {
      ringing.remove(callId)
    }
  }

  @Volatile private var running = false
  @Volatile private var conn: HttpURLConnection? = null
  @Volatile private var attempt = 0
  private var worker: Thread? = null
  private val sleeper = Object()
  private var netCallback: ConnectivityManager.NetworkCallback? = null
  private val ackQueue = ConcurrentLinkedQueue<String>()
  private val ackSender = Executors.newSingleThreadExecutor { r -> Thread(r, "swk-live-ack").apply { isDaemon = true } }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    instance = this
    SwkLiveNotifier.ensureChannels(this)
    registerNetworkWatch()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // startForegroundService() requires startForeground() promptly, even when we are about to stop.
    goForeground()
    when (intent?.action) {
      ACTION_STOP -> {
        shutdown()
        return START_NOT_STICKY
      }
      ACTION_REFRESH -> reconnectNow()
    }
    if (SwkLiveStore.load(this) == null) {
      shutdown()
      return START_NOT_STICKY
    }
    ensureWorker()
    return START_STICKY
  }

  override fun onDestroy() {
    running = false
    connected = false
    instance = null
    try {
      conn?.disconnect()
    } catch (_: Exception) {
      /* ignore */
    }
    unregisterNetworkWatch()
    synchronized(sleeper) { sleeper.notifyAll() }
    ackSender.shutdown()
    super.onDestroy()
  }

  private fun shutdown() {
    running = false
    connected = false
    try {
      conn?.disconnect()
    } catch (_: Exception) {
      /* ignore */
    }
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  private fun goForeground() {
    val call = ongoing
    val n = SwkLiveNotifier.statusNotification(this, connected, call)
    val micGranted = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
    val withMic = call != null && micGranted
    try {
      when {
        Build.VERSION.SDK_INT >= 34 -> {
          var type = ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
          if (withMic) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
          startForeground(SwkLiveNotifier.STATUS_ID, n, type)
        }
        Build.VERSION.SDK_INT >= 30 && withMic ->
          startForeground(SwkLiveNotifier.STATUS_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        else -> startForeground(SwkLiveNotifier.STATUS_ID, n)
      }
    } catch (_: Exception) {
      // The microphone type is refused when the app is not in front: keep the connection without it.
      try {
        if (Build.VERSION.SDK_INT >= 34) startForeground(SwkLiveNotifier.STATUS_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        else startForeground(SwkLiveNotifier.STATUS_ID, n)
      } catch (_: Exception) {
        /* ignore */
      }
    }
  }

  private fun refreshStatus() {
    val nm = getSystemService(NotificationManager::class.java) ?: return
    try {
      nm.notify(SwkLiveNotifier.STATUS_ID, SwkLiveNotifier.statusNotification(this, connected, ongoing))
    } catch (_: SecurityException) {
      /* notifications off */
    }
  }

  private fun setConnected(v: Boolean) {
    if (connected == v) return
    connected = v
    if (ongoing == null) refreshStatus()
  }

  // ------------------------------------------------------------------ network

  private fun registerNetworkWatch() {
    val cm = getSystemService(ConnectivityManager::class.java) ?: return
    val cb = object : ConnectivityManager.NetworkCallback() {
      override fun onAvailable(network: Network) = reconnectNow()
      override fun onLost(network: Network) {
        try {
          conn?.disconnect()
        } catch (_: Exception) {
          /* ignore */
        }
      }
    }
    try {
      cm.registerDefaultNetworkCallback(cb)
      netCallback = cb
    } catch (_: Exception) {
      /* ignore */
    }
  }

  private fun unregisterNetworkWatch() {
    val cm = getSystemService(ConnectivityManager::class.java) ?: return
    netCallback?.let {
      try {
        cm.unregisterNetworkCallback(it)
      } catch (_: Exception) {
        /* ignore */
      }
    }
    netCallback = null
  }

  /** Drops the current stream (if any) and connects again at once. */
  private fun reconnectNow() {
    attempt = 0
    try {
      conn?.disconnect()
    } catch (_: Exception) {
      /* ignore */
    }
    synchronized(sleeper) { sleeper.notifyAll() }
  }

  // ------------------------------------------------------------------ the live stream

  private fun ensureWorker() {
    if (running && worker?.isAlive == true) return
    running = true
    worker = Thread({ loop() }, "swk-live").apply {
      isDaemon = true
      start()
    }
  }

  private fun loop() {
    while (running) {
      val cfg = SwkLiveStore.load(this)
      if (cfg == null) {
        running = false
        android.os.Handler(mainLooper).post { shutdown() }
        return
      }
      when (readStream(cfg)) {
        Outcome.SIGNED_OUT -> {
          // The session ended (signed out elsewhere, password changed, device removed): stop quietly.
          SwkLiveStore.clear(this)
          running = false
          android.os.Handler(mainLooper).post { shutdown() }
          return
        }
        Outcome.BUSY -> attempt = maxOf(attempt, 4)
        Outcome.DROPPED -> Unit
      }
      setConnected(false)
      if (!running) return
      val delay = minOf(60_000L, 2_000L shl minOf(attempt, 5))
      attempt += 1
      synchronized(sleeper) {
        try {
          sleeper.wait(delay)
        } catch (_: InterruptedException) {
          /* wake up */
        }
      }
    }
  }

  private enum class Outcome { DROPPED, SIGNED_OUT, BUSY }

  private fun readStream(cfg: LiveConfig): Outcome {
    for (base in cfg.baseUrls) {
      if (!running) return Outcome.DROPPED
      var c: HttpURLConnection? = null
      try {
        c = (URL(base.trimEnd('/') + "/api/inside/stream").openConnection() as HttpURLConnection).apply {
          connectTimeout = 15_000
          readTimeout = 70_000 // the server pings every 20 s; silence this long means the line is dead
          setRequestProperty("Accept", "text/event-stream")
          setRequestProperty("Cache-Control", "no-cache")
          setRequestProperty("X-SWK-Live-Service", "1")
          cfg.pushToken?.let { setRequestProperty("X-SWK-Live-Push-Token", it) }
        }
        SwkLiveHttp.applyHeaders(c, cfg)
        conn = c
        val code = c.responseCode
        if (code == 401) return Outcome.SIGNED_OUT
        if (code == 429) return Outcome.BUSY
        if (code != 200) continue
        BufferedReader(InputStreamReader(c.inputStream, Charsets.UTF_8)).use { reader ->
          var event = "message"
          val data = StringBuilder()
          while (running) {
            val line = reader.readLine() ?: break
            when {
              line.isEmpty() -> {
                if (data.isNotEmpty()) dispatch(cfg, event, data.toString())
                event = "message"
                data.setLength(0)
              }
              line.startsWith(":") -> Unit
              line.startsWith("event:") -> event = line.substring(6).trim()
              line.startsWith("data:") -> {
                if (data.isNotEmpty()) data.append('\n')
                data.append(line.substring(5).trimStart())
              }
            }
          }
        }
        return Outcome.DROPPED
      } catch (_: Exception) {
        /* try the next address, then back off */
      } finally {
        try {
          c?.disconnect()
        } catch (_: Exception) {
          /* ignore */
        }
        if (conn === c) conn = null
      }
    }
    return Outcome.DROPPED
  }

  private fun dispatch(cfg: LiveConfig, event: String, raw: String) {
    try {
      when (event) {
        "ready" -> {
          attempt = 0
          setConnected(true)
        }
        "chat" -> onChat(cfg, JSONObject(raw))
        "notify" -> onNotify(cfg, JSONObject(raw))
      }
    } catch (_: Exception) {
      /* one bad event must never stop the stream */
    }
  }

  /**
   * Tells SWK OS this phone has handled a live event, so it does not also send the same alert by push. Without this
   * confirmation the server pushes anyway a few seconds later, so a stalled connection never loses an alert.
   */
  private fun ack(cfg: LiveConfig, key: String) {
    val token = cfg.pushToken ?: return
    ackQueue.add(key)
    try {
      ackSender.execute {
        val keys = mutableListOf<String>()
        while (keys.size < 50) keys.add(ackQueue.poll() ?: break)
        if (keys.isEmpty()) return@execute
        val body = JSONObject().put("token", token).put("keys", org.json.JSONArray(keys))
        SwkLiveHttp.post(this, "/api/inside/live-ack", body)
      }
    } catch (_: Exception) {
      /* shutting down */
    }
  }

  private fun onChat(cfg: LiveConfig, e: JSONObject) {
    when (e.optString("type")) {
      "message" -> {
        val tid = e.optLong("thread_id")
        val msg = e.optJSONObject("message") ?: return
        if (tid <= 0) return
        val mid = msg.optLong("id")
        if (mid > 0) ack(cfg, "chat:$mid")
        if (msg.optLong("user_id") == cfg.userId) {
          // I wrote in this chat from another device: I have seen it.
          SwkLiveNotifier.clearThread(this, tid)
          return
        }
        if (e.optBoolean("muted")) return
        if (appVisible && activeThreadId == tid) return
        val kind = msg.optString("kind")
        if (kind == "system" || kind == "deleted") return
        val sender = msg.optString("name").ifBlank { "SWK team" }
        val group = e.optBoolean("group")
        val title = e.optString("thread_title").ifBlank { if (group) "Group" else sender }
        val time = parseTime(msg.optString("created_at"))
        SwkLiveNotifier.showMessage(this, tid, title, group, sender, previewOf(msg), time)
      }
      "call" -> onCall(cfg, e.optJSONObject("call") ?: return)
    }
  }

  private fun previewOf(msg: JSONObject): String {
    val body = msg.optString("body").trim()
    val file = msg.optJSONObject("file")
    val mime = file?.optString("mime").orEmpty()
    val kind = msg.optString("kind")
    return when {
      kind == "voice" || mime.startsWith("audio/") -> "🎤 Voice message"
      kind == "location" -> "📍 Location"
      mime.startsWith("image/") -> if (body.isNotEmpty()) "📷 $body" else "📷 Photo"
      mime.startsWith("video/") -> if (body.isNotEmpty()) "🎥 $body" else "🎥 Video"
      file != null -> "📎 ${file.optString("name").ifBlank { "File" }}"
      body.startsWith("__SWK_V1__:") -> "New message"
      body.isNotEmpty() -> body.take(500)
      else -> "New message"
    }
  }

  private fun onCall(cfg: LiveConfig, call: JSONObject) {
    val me = cfg.userId.toString()
    val id = call.optString("id")
    if (id.isEmpty()) return
    val status = call.optString("status")
    val terminal = status != "ringing" && status != "accepted"
    val isCaller = call.optString("callerId") == me
    val group = call.optJSONObject("group")
    val video = call.optBoolean("video")
    val ringsForMe = !terminal && !isCaller && if (group == null) {
      status == "ringing" && call.optString("calleeId") == me
    } else {
      val joined = group.optJSONArray("joined")
      val declined = group.optJSONArray("declined")
      val invitees = group.optJSONArray("invitees")
      fun has(arr: org.json.JSONArray?, pick: (Int) -> String) = arr != null && (0 until arr.length()).any { pick(it) == me }
      !has(joined) { joined!!.optString(it) } && !has(declined) { declined!!.optString(it) } &&
        has(invitees) { invitees!!.optJSONObject(it)?.optString("id") ?: "" }
    }
    val name = if (group != null) group.optString("title").ifBlank { "Group call" } else call.optString("callerName").ifBlank { "SWK team" }
    if (ringsForMe) {
      ack(cfg, "call:$id")
      if (ongoing?.callId == id) return
      if (ringing.add(id) && !appVisible) SwkLiveNotifier.showIncomingCall(this, id, name, video, group != null)
      return
    }
    if (ringing.remove(id)) {
      SwkLiveNotifier.cancelCall(this, id)
      val answeredByMe = group?.optJSONArray("joined")?.let { arr -> (0 until arr.length()).any { arr.optString(it) == me } } ?: (status == "accepted" || call.has("answeredAt"))
      if ((status == "missed" || status == "cancelled") && !answeredByMe) SwkLiveNotifier.showMissedCall(this, id, name, video)
    }
    if (terminal && ongoing?.callId == id) clearOngoing(this)
  }

  private fun onNotify(cfg: LiveConfig, n: JSONObject) {
    val id = n.optLong("id")
    if (id <= 0) return
    ack(cfg, "ops:$id")
    val title = n.optString("title")
    val body = n.optString("body")
    val kind = n.optString("kind")
    SwkLiveNotifier.showAlert(this, id, title, body, n.optString("link"), urgent = kind == "sos" || kind == "call")
  }

  private fun parseTime(iso: String): Long = try {
    Instant.parse(iso).toEpochMilli()
  } catch (_: Exception) {
    System.currentTimeMillis()
  }
}
