package by.kolaapp.watch

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

/** Результат отправки одной задачи. */
sealed class SendResult {
    object Ok : SendResult()
    /** Нет связи, 429, 5xx — задачу стоит отправить позже. */
    data class Retry(val message: String) : SendResult()
    /** Ключ не подошёл или не задан — повтор не поможет, пока не заменишь ключ. */
    data class BadKey(val message: String) : SendResult()
    /** Сервер отклонил текст (пустой, слишком длинный) — повтор бессмыслен. */
    data class Rejected(val message: String) : SendResult()
}

object Capture {
    suspend fun send(id: String, title: String): SendResult = withContext(Dispatchers.IO) {
        val url = BuildConfig.CAPTURE_URL
        val key = BuildConfig.CAPTURE_KEY
        if (url.isBlank() || key.isBlank()) {
            return@withContext SendResult.BadKey("Не задан capture.properties")
        }
        try {
            val c = (URL(url).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 10_000
                readTimeout = 15_000
                doOutput = true
                setRequestProperty("Authorization", "Bearer $key")
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
            }
            val body = JSONObject().put("id", id).put("title", title).toString()
            c.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val code = c.responseCode
            val text = (if (code in 200..299) c.inputStream else c.errorStream)
                ?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
            c.disconnect()
            val err = runCatching { JSONObject(text).optString("error") }.getOrDefault("")
            when {
                code in 200..299 -> SendResult.Ok
                code == 401 -> SendResult.BadKey(err.ifBlank { "Ключ не подходит" })
                code == 400 -> SendResult.Rejected(err.ifBlank { "Задача отклонена" })
                else -> SendResult.Retry(err.ifBlank { "Ошибка $code" })
            }
        } catch (e: Exception) {
            SendResult.Retry("Нет связи")
        }
    }
}

/** Очередь неотправленных задач (переживает перезапуск). id задачи создаётся на часах, поэтому повторная отправка не даёт дублей. */
object Pending {
    private fun prefs(c: Context): SharedPreferences = c.getSharedPreferences("pending", Context.MODE_PRIVATE)

    @Synchronized
    fun all(c: Context): List<Pair<String, String>> {
        val arr = JSONArray(prefs(c).getString("items", "[]"))
        return (0 until arr.length()).map { arr.getJSONObject(it).let { o -> o.getString("id") to o.getString("title") } }
    }

    @Synchronized
    private fun save(c: Context, items: List<Pair<String, String>>) {
        val arr = JSONArray()
        items.forEach { arr.put(JSONObject().put("id", it.first).put("title", it.second)) }
        prefs(c).edit().putString("items", arr.toString()).apply()
    }

    @Synchronized
    fun add(c: Context, id: String, title: String) {
        if (all(c).none { it.first == id }) save(c, all(c) + (id to title))
    }

    @Synchronized
    fun remove(c: Context, id: String) = save(c, all(c).filterNot { it.first == id })

    fun newId(): String = UUID.randomUUID().toString()
}
