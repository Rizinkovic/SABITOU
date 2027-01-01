package com.songtechnologies.sabitou

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.automirrored.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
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
    val now by produceState(System.currentTimeMillis()) { while (true) { delay(1000); value = System.currentTimeMillis() } }
    Surface(Modifier.fillMaxWidth().enter(0), RoundedCornerShape(28.dp), MaterialTheme.colorScheme.primary) {
        Column(Modifier.padding(24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(Icons.Filled.EmojiEvents, null, Modifier.size(48.dp))
            Title(stringResource(R.string.competition))
            week?.let { w ->
                val left = ((Instant.parse(w.closesAt).toEpochMilli() - now) / 1000).coerceAtLeast(0)
                val closes = DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT).format(Instant.parse(w.closesAt).atZone(ZoneId.systemDefault()))
                Text("%dd %02d:%02d:%02d".format(left / 86400, left / 3600 % 24, left / 60 % 60, left % 60), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.ExtraBold)
                Text(stringResource(R.string.closes, closes) + " · ${w.stars} ★")
            }
        }
    }
    Text(stringResource(R.string.round_rules), style = MaterialTheme.typography.bodySmall)
    error?.let { Text(stringResource(R.string.error, it), color = MaterialTheme.colorScheme.error) }
    if (week == null && error == null) LinearProgressIndicator(Modifier.fillMaxWidth())
    week?.rounds?.forEachIndexed { i, round ->
        val open = round.state == "open"
        val (label, icon) = when (round.state) {
            "open" -> R.string.state_open to Icons.Filled.PlayArrow
            "started" -> R.string.state_started to Icons.Filled.HourglassTop
            "completed" -> R.string.state_completed to Icons.Filled.Check
            "forfeited" -> R.string.state_forfeited to Icons.Filled.Close
            else -> R.string.level_locked to Icons.Filled.Lock
        }
        Surface({ chosen = round.id }, Modifier.fillMaxWidth().enter(i + 1), open, RoundedCornerShape(20.dp),
            if (open) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surfaceContainer,
            border = if (open) BorderStroke(2.dp, MaterialTheme.colorScheme.primary) else null) {
            Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                RoundMark("${round.number}", open)
                Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                    Text(stringResource(R.string.round, round.number), fontWeight = FontWeight.Bold)
                    Text(stringResource(label) + (round.stars?.let { " · $it ★" } ?: ""))
                }
                Icon(icon, null)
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
