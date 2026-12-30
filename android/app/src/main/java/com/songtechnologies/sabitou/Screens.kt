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

@Composable
fun WelcomeScreen(app: AppViewModel) = Screen {
    val context = LocalContext.current
    var email by remember { mutableStateOf("") }
    androidx.compose.foundation.Image(painterResource(R.drawable.logo), "Sabitou", Modifier.fillMaxWidth().height(180.dp))
    Title("Sabitou")
    Text(stringResource(R.string.tagline))
    BigButton(stringResource(R.string.google)) { app.google(context) }
    OutlinedTextField(email, { email = it.trim() }, Modifier.fillMaxWidth(), singleLine = true)
    BigButton(stringResource(R.string.email)) { if ('@' in email) app.email(email) }
    if (app.linkSent) Text(stringResource(R.string.sent))
    app.error?.let { Text(stringResource(R.string.error, it)) }
}

@Composable
fun HomeScreen(app: AppViewModel, onCourse: (String) -> Unit, onRanking: () -> Unit, onCompetition: () -> Unit, onFriends: () -> Unit, onProfile: () -> Unit, onSettings: () -> Unit, onDuel: () -> Unit, onClash: () -> Unit) = Screen {
    val p = app.profile ?: return@Screen
    Avatar(p.avatarId, p.colorId, stringResource(R.string.profile), Modifier.size(72.dp).clickable(onClick = onProfile))
    Title(p.username ?: "Sabitou")
    Text("${p.league} · ${p.points} pts · ${p.stars} ★")
    Text(stringResource(R.string.warning))
    app.boot?.courses?.filter { it.domainCode == p.domainCode || it.code in p.courseCodes }?.forEach {
        BigButton(it.name.get(language)) { onCourse(it.code) }
    }
    BigButton(stringResource(R.string.competition), onCompetition)
    BigButton(stringResource(R.string.duel), onDuel)
    BigButton(stringResource(R.string.clash), onClash)
    BigButton(stringResource(R.string.friends), onFriends)
    BigButton(stringResource(R.string.ranking), onRanking)
    BigButton(stringResource(R.string.settings), onSettings)
}

@Composable
fun RankingScreen(api: Api) = Screen {
    var board by remember { mutableStateOf<Board?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) {
        try { board = api.leaderboard("weekly") }
        catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = errorCode(e) }
    }
    Title(stringResource(R.string.ranking))
    error?.let { Text(stringResource(R.string.error, it)) }
    if (board == null && error == null) CircularProgressIndicator()
    board?.entries?.forEach { Text("${it.rank}. ${it.username} · ${it.stars} ★") }
}
