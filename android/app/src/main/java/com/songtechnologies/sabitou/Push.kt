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

import android.Manifest
import android.app.*
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.*

/** Does nothing until google-services.json is added. */
fun registerPush(context: Context, api: Api) {
    if (FirebaseApp.getApps(context).isEmpty()) return
    FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
        CoroutineScope(Dispatchers.IO).launch { runCatching { api.device(DeviceBody(token, "android")) } }
    }
}

class PushService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        val (store, api) = Net.get(this)
        if (store.session != null) CoroutineScope(Dispatchers.IO).launch { runCatching { api.device(DeviceBody(token, "android")) } }
    }

    /** Push messages carry data only: the app writes the text. */
    override fun onMessageReceived(message: RemoteMessage) {
        val type = message.data["type"] ?: return
        val text = Prefs.localized(this).getString(when (type) {
            "friend_request" -> R.string.push_friend
            "chat_message" -> R.string.push_message
            "clash_invite" -> R.string.push_clash
            "competition_open" -> R.string.push_competition
            "league_up" -> R.string.push_league
            else -> return
        })
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(type, text, NotificationManager.IMPORTANCE_DEFAULT))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        manager.notify(type.hashCode(), Notification.Builder(this, type)
            .setSmallIcon(R.drawable.ic_notification).setContentTitle("Sabitou").setContentText(text)
            .setContentIntent(open).setAutoCancel(true).build())
    }
}

/** Shows the reason before the system permission dialog. */
@Composable
fun AskNotifications() {
    if (Build.VERSION.SDK_INT < 33) return
    val context = LocalContext.current
    var granted by remember { mutableStateOf(context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted = it }
    if (granted) return
    Text(stringResource(R.string.notify_reason))
    OutlinedButton({ launcher.launch(Manifest.permission.POST_NOTIFICATIONS) }) { Text(stringResource(R.string.enable_notifications)) }
}
