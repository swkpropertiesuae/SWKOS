package ae.swkproperties.inside.live

import android.content.Context
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Small JSON requests the notifications make on their own (reply, mark as read, decline or end a call). */
object SwkLiveHttp {
  fun applyHeaders(conn: HttpURLConnection, cfg: LiveConfig) {
    for ((k, v) in cfg.headers) {
      if (k.equals("authorization", ignoreCase = true)) continue
      conn.setRequestProperty(k, v)
    }
    conn.setRequestProperty("X-SWK-Client", "native")
    conn.setRequestProperty("Authorization", "Bearer ${cfg.token}")
  }

  /** POSTs JSON to the first SWK OS address that answers. Returns the HTTP status (0 when no server could be reached). */
  fun post(ctx: Context, path: String, body: JSONObject): Int {
    val cfg = SwkLiveStore.load(ctx) ?: return 0
    for (base in cfg.baseUrls) {
      var conn: HttpURLConnection? = null
      try {
        conn = (URL(base.trimEnd('/') + path).openConnection() as HttpURLConnection).apply {
          requestMethod = "POST"
          connectTimeout = 12_000
          readTimeout = 15_000
          doOutput = true
          setRequestProperty("Content-Type", "application/json")
          setRequestProperty("Accept", "application/json")
        }
        applyHeaders(conn, cfg)
        conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        val code = conn.responseCode
        // Read the answer to the end so the connection can be reused for the next request (saves battery and time).
        try {
          (if (code >= 400) conn.errorStream else conn.inputStream)?.use { it.readBytes() }
        } catch (_: Exception) {
          /* ignore */
        }
        if (code in 502..526) continue
        return code
      } catch (_: Exception) {
        conn?.disconnect()
        /* try the next address */
      }
    }
    return 0
  }
}
