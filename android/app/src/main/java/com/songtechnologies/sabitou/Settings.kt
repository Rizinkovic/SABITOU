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
fun SettingsScreen(app: AppViewModel, onAccount: () -> Unit) = Screen {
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
    LinkRow(Icons.Filled.ManageAccounts, stringResource(R.string.ui_account), onAccount)
    Section(stringResource(R.string.preferences)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { listOf("en" to "English", "fr" to "Français").forEach { (code, label) ->
            FilterChip(language == code, { Prefs.setLanguage(context, code); (context as Activity).recreate() }, { Text(label) })
        } }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { listOf(R.string.system, R.string.light, R.string.dark).forEachIndexed { i, label ->
            FilterChip(Prefs.theme == i, { Prefs.setTheme(context, i) }, { Text(stringResource(label)) })
        } }
        Toggle(stringResource(R.string.sound), sound) { sound = it; Fx.sound = it }
        Toggle(stringResource(R.string.vibration), vibration) { vibration = it; Fx.vibration = it }
        AskNotifications()
    }
    Section(stringResource(R.string.security)) {
        error?.let { Text(stringResource(R.string.error, it)) }
        devices.forEach { d ->
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.Smartphone, null)
                Text((d.deviceName ?: "Android") + " · " + d.lastUsedAt.take(10), Modifier.weight(1f).padding(horizontal = 12.dp))
                if (!d.current) TextButton({ devicesCall(d.id) }) { Text(stringResource(R.string.remove)) }
            }
        }
    }
    Section(stringResource(R.string.privacy_title)) {
        LinkRow(Icons.Filled.Lock, stringResource(R.string.privacy_policy)) { link("https://sabitou.srichard.site/privacy") }
        LinkRow(Icons.Filled.Description, stringResource(R.string.terms_title)) { link("https://sabitou.srichard.site/terms") }
    }
    Section(stringResource(R.string.about)) {
        Text("Sabitou ${BuildConfig.VERSION_NAME} · Song Technologies")
        app.boot?.app?.let { if (it.latestVersion != BuildConfig.VERSION_NAME) Text(stringResource(R.string.latest, it.latestVersion)) }
        LinkRow(Icons.Filled.Language, "sabitou.srichard.site") { link("https://sabitou.srichard.site") }
        LinkRow(Icons.AutoMirrored.Filled.Send, "t.me/songtechnologies") { link("https://t.me/songtechnologies") }
        LinkRow(Icons.Filled.Email, "rsongrichard@gmail.com") { link("mailto:rsongrichard@gmail.com") }
    }
    BigButton(stringResource(R.string.logout), app::logout)
    TextButton({ deleting = true }) { Text(stringResource(R.string.delete_account), color = MaterialTheme.colorScheme.error) }
    if (deleting) Confirm(stringResource(R.string.delete_warning), onDismiss = { deleting = false }) { deleting = false; app.deleteAccount() }
}

private suspend fun api(app: AppViewModel, session: String) {
    val response = app.api.endSession(session)
    if (!response.isSuccessful) throw retrofit2.HttpException(response)
}

@Composable
private fun Toggle(label: String, checked: Boolean, onChange: (Boolean) -> Unit) =
    Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
        Text(label)
        Switch(checked, onChange)
    }
