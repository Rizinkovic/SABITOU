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
import androidx.compose.foundation.clickable

import android.app.Activity
import android.content.Intent
import android.net.Uri

@Composable
fun SettingsScreen(app: AppViewModel) = Screen {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var sound by remember { mutableStateOf(Fx.sound) }
    var vibration by remember { mutableStateOf(Fx.vibration) }
    var deleting by remember { mutableStateOf(false) }
    var devices by remember { mutableStateOf<List<Device>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    fun link(url: String) { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } }
    fun devicesCall(end: String?) = scope.launch {
        try {
            if (end != null) api(app, end)
            devices = app.api.sessions().sessions
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = errorCode(e) }
    }
    LaunchedEffect(Unit) { devicesCall(null) }

    Title(stringResource(R.string.settings))
    Heading(R.string.preferences)
    Row { listOf("en" to "English", "fr" to "Français").forEach { (code, label) ->
        TextButton({ Prefs.setLanguage(context, code); (context as Activity).recreate() }) { Text(label) }
    } }
    Row { listOf(R.string.system, R.string.light, R.string.dark).forEachIndexed { i, label ->
        FilterChip(Prefs.theme == i, { Prefs.setTheme(context, i) }, { Text(stringResource(label)) }, Modifier.padding(end = 8.dp))
    } }
    Toggle(stringResource(R.string.sound), sound) { sound = it; Fx.sound = it }
    Toggle(stringResource(R.string.vibration), vibration) { vibration = it; Fx.vibration = it }
    AskNotifications()

    Heading(R.string.security)
    error?.let { Text(stringResource(R.string.error, it)) }
    devices.forEach { d ->
        Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
            Text((d.deviceName ?: "Android") + " · " + d.lastUsedAt.take(10))
            if (!d.current) TextButton({ devicesCall(d.id) }) { Text(stringResource(R.string.remove)) }
        }
    }

    Heading(R.string.privacy_title)
    TextButton({ link("https://sabitou.srichard.site/privacy") }) { Text(stringResource(R.string.privacy_policy)) }
    TextButton({ link("https://sabitou.srichard.site/terms") }) { Text(stringResource(R.string.terms_title)) }

    Heading(R.string.about)
    Text("Sabitou ${BuildConfig.VERSION_NAME} · Song Technologies")
    app.boot?.app?.let { if (it.latestVersion != BuildConfig.VERSION_NAME) Text(stringResource(R.string.latest, it.latestVersion)) }
    TextButton({ link("https://sabitou.srichard.site") }) { Text("sabitou.srichard.site") }
    TextButton({ link("https://t.me/songtechnologies") }) { Text("t.me/songtechnologies") }
    TextButton({ link("mailto:rsongrichard@gmail.com") }) { Text("rsongrichard@gmail.com") }

    BigButton(stringResource(R.string.logout), app::logout)
    TextButton({ deleting = true }) { Text(stringResource(R.string.delete_account), color = MaterialTheme.colorScheme.error) }
    if (deleting) Confirm(stringResource(R.string.delete_warning), onDismiss = { deleting = false }) { deleting = false; app.deleteAccount() }
}

private suspend fun api(app: AppViewModel, session: String) {
    val response = app.api.endSession(session)
    if (!response.isSuccessful) throw retrofit2.HttpException(response)
}

@Composable
private fun Heading(text: Int) = Text(stringResource(text), style = MaterialTheme.typography.titleMedium)

@Composable
private fun Toggle(label: String, checked: Boolean, onChange: (Boolean) -> Unit) =
    Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
        Text(label)
        Switch(checked, onChange)
    }
