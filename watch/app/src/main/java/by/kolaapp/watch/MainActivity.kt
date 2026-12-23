package by.kolaapp.watch

import android.app.Activity
import android.app.RemoteInput
import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Bundle
import android.speech.RecognizerIntent
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material.Button
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.Text
import androidx.wear.input.RemoteInputIntentHelper
import kotlinx.coroutines.launch

private const val KEY_TITLE = "title"

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { MaterialTheme { Root() } }
    }
}

@Composable
private fun Root() {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var writing by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("") }
    var queued by remember { mutableIntStateOf(Pending.all(ctx).size) }

    suspend fun submit(raw: String) {
        val title = raw.replace(Regex("\\s+"), " ").trim()
        if (title.isEmpty()) return
        val id = Pending.newId()
        status = "Отправляю…"
        when (val r = Capture.send(id, title)) {
            is SendResult.Ok -> status = "Добавлено во входящие"
            is SendResult.Rejected -> status = r.message
            is SendResult.BadKey -> {
                Pending.add(ctx, id, title); SendWorker.schedule(ctx)
                status = "${r.message}. Задача сохранена"
            }
            is SendResult.Retry -> {
                Pending.add(ctx, id, title); SendWorker.schedule(ctx)
                status = "Нет связи. Отправлю позже"
            }
        }
        queued = Pending.all(ctx).size
    }

    // Голос: сразу окно распознавания речи. Если его на часах нет, откроется стандартный ввод Wear OS.
    val speech = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        if (res.resultCode == Activity.RESULT_OK) {
            val data = res.data
            val text = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
                ?: data?.let { RemoteInput.getResultsFromIntent(it) }?.getCharSequence(KEY_TITLE)?.toString()
            if (!text.isNullOrBlank()) scope.launch { submit(text) }
        }
    }

    fun speak() {
        val voice = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ru-RU")
            putExtra(RecognizerIntent.EXTRA_PROMPT, "Новая задача")
        }
        try {
            speech.launch(voice)
        } catch (e: ActivityNotFoundException) {
            val fallback = RemoteInputIntentHelper.createActionRemoteInputIntent()
            val input = RemoteInput.Builder(KEY_TITLE).setLabel("Новая задача").build()
            RemoteInputIntentHelper.putRemoteInputsExtra(fallback, listOf(input))
            speech.launch(fallback)
        }
    }

    LaunchedEffect(Unit) {
        if (Pending.all(ctx).isNotEmpty()) SendWorker.schedule(ctx)
    }

    if (writing) {
        BackHandler { writing = false }
        WriteScreen(
            onSend = { text -> writing = false; scope.launch { submit(text) } },
            onCancel = { writing = false },
        )
    } else {
        Column(
            modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterVertically),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Button(
                onClick = { status = ""; speak() },
                modifier = Modifier.fillMaxWidth().height(64.dp),
            ) { Text("Сказать", fontSize = 20.sp) }
            Button(
                onClick = { status = ""; writing = true },
                modifier = Modifier.fillMaxWidth().height(64.dp),
            ) { Text("Написать", fontSize = 20.sp) }
            if (status.isNotEmpty()) Text(status, fontSize = 12.sp, textAlign = TextAlign.Center)
            if (queued > 0) Text("В очереди: $queued", fontSize = 12.sp, textAlign = TextAlign.Center)
        }
    }
}

/** Ввод с клавиатуры: поле в фокусе, клавиатура открывается сразу; «Готово» на клавиатуре отправляет задачу. */
@Composable
private fun WriteScreen(onSend: (String) -> Unit, onCancel: () -> Unit) {
    var text by remember { mutableStateOf("") }
    val focus = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current
    LaunchedEffect(Unit) {
        focus.requestFocus()
        keyboard?.show()
    }
    Box(
        modifier = Modifier.fillMaxSize().padding(horizontal = 24.dp, vertical = 20.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Новая задача", fontSize = 12.sp)
            BasicTextField(
                value = text,
                onValueChange = { text = it },
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color(0xFF2A2A2A), RoundedCornerShape(12.dp))
                    .padding(10.dp)
                    .focusRequester(focus),
                textStyle = TextStyle(color = Color.White, fontSize = 16.sp),
                cursorBrush = SolidColor(Color.White),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                keyboardActions = KeyboardActions(onSend = { if (text.isNotBlank()) onSend(text) else onCancel() }),
            )
            Button(onClick = { if (text.isNotBlank()) onSend(text) else onCancel() }) {
                Text(if (text.isBlank()) "Назад" else "Отправить")
            }
        }
    }
}
