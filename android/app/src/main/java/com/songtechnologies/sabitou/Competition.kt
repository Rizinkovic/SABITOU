package com.songtechnologies.sabitou
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.res.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.*
import com.songtechnologies.sabitou.data.*
import com.songtechnologies.sabitou.domain.*
import kotlinx.coroutines.*
import java.util.Locale

import android.app.Activity
import android.view.WindowManager
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

/** Blocks screenshots while a competition round is on screen. */
@Composable
fun SecureWindow() {
    val window = (LocalContext.current as Activity).window
    DisposableEffect(Unit) {
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        onDispose { window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE) }
    }
}

@Composable
fun CompetitionScreen(api: Api, onStart: (String) -> Unit) = Screen {
    var week by remember { mutableStateOf<Week?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var chosen by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) {
        try { week = api.week() }
        catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = errorCode(e) }
    }
    Title(stringResource(R.string.competition))
    Text(stringResource(R.string.round_rules))
    error?.let { Text(stringResource(R.string.error, it)) }
    if (week == null && error == null) CircularProgressIndicator()
    week?.let { w ->
        val closes = DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)
            .format(Instant.parse(w.closesAt).atZone(ZoneId.systemDefault()))
        Text(stringResource(R.string.closes, closes) + " · ${w.stars} ★")
        w.rounds.forEach { round ->
            val state = stringResource(when (round.state) {
                "open" -> R.string.state_open
                "started" -> R.string.state_started
                "completed" -> R.string.state_completed
                "forfeited" -> R.string.state_forfeited
                else -> R.string.level_locked
            })
            Button({ chosen = round.id }, Modifier.fillMaxWidth().heightIn(min = 56.dp), enabled = round.state == "open") {
                Text(stringResource(R.string.round, round.number) + " · " + state + (round.stars?.let { " · $it ★" } ?: ""))
            }
        }
    }
    chosen?.let { id ->
        Confirm(stringResource(R.string.round_rules), onDismiss = { chosen = null }) { chosen = null; onStart(id) }
    }
}

@Composable
fun Confirm(message: String, onDismiss: () -> Unit, onConfirm: () -> Unit) = AlertDialog(
    onDismissRequest = onDismiss,
    text = { Text(message) },
    confirmButton = { TextButton(onConfirm) { Text(stringResource(R.string.confirm)) } },
    dismissButton = { TextButton(onDismiss) { Text(stringResource(R.string.cancel)) } },
)
