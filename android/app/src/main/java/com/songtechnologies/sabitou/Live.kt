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

import androidx.lifecycle.compose.LifecycleEventEffect
import java.time.Instant

private fun courses(app: AppViewModel) = app.boot?.courses
    ?.filter { it.domainCode == app.profile?.domainCode || it.code in app.profile?.courseCodes.orEmpty() }.orEmpty()

@Composable
fun DuelScreen(app: AppViewModel, onMatch: (String) -> Unit) = Screen {
    var course by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    Title(stringResource(R.string.duel))
    error?.let { Text(stringResource(R.string.error, it)) }
    val chosen = course
    if (chosen == null) courses(app).forEach { BigButton(it.name.get(language)) { error = null; course = it.code } }
    else {
        CircularProgressIndicator()
        Text(stringResource(R.string.searching))
        TextButton({ course = null }) { Text(stringResource(R.string.cancel)) }
        LaunchedEffect(chosen) {
            var matched = false
            try {
                while (!matched) {
                    val queue = app.api.queue(CourseBody(chosen))
                    val id = queue.matchId
                    if (id != null) { matched = true; Fx.play(R.raw.match_found, 100); course = null; onMatch(id) }
                    else delay(1500)
                }
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = errorCode(e); course = null }
            finally {
                if (!matched) withContext(NonCancellable) { runCatching { app.api.leaveQueue() } }
            }
        }
    }
}

@Composable
fun ClashScreen(app: AppViewModel, onMatch: (String) -> Unit) = Screen {
    val scope = rememberCoroutineScope()
    var clashes by remember { mutableStateOf<List<Clash>>(emptyList()) }
    var friends by remember { mutableStateOf<List<UserCard>>(emptyList()) }
    var friend by remember { mutableStateOf<UserCard?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    fun act(block: suspend () -> Unit) {
        if (busy) return
        busy = true; error = null
        scope.launch {
            try { block() } catch (e: CancellationException) { throw e } catch (e: Exception) { error = errorCode(e) }
            busy = false
        }
    }
    LaunchedEffect(Unit) { act { clashes = app.api.clashes().clashes; friends = app.api.friends().friends } }
    Title(stringResource(R.string.clash))
    error?.let { Text(stringResource(R.string.error, it)) }
    if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
    clashes.forEach { c ->
        if (c.myTurnStarted) BigButton(c.opponent.username) { onMatch(c.matchId) }
        else BigButton(stringResource(if (c.incoming) R.string.accept else R.string.play) + " · " + c.opponent.username) {
            act { onMatch(app.api.accept(c.matchId, language).id) }
        }
    }
    val target = friend
    if (target == null) {
        Text(stringResource(R.string.challenge))
        friends.forEach { f -> OutlinedButton({ friend = f }, Modifier.fillMaxWidth()) { Text(f.username) } }
    } else {
        Text(target.username)
        courses(app).forEach { course ->
            BigButton(course.name.get(language)) {
                act { app.api.challenge(ClashBody(target.id, course.code)); friend = null; clashes = app.api.clashes().clashes }
            }
        }
    }
}

@Composable
fun MatchScreen(api: Api, id: String, onExit: () -> Unit) = Screen {
    val scope = rememberCoroutineScope()
    var match by remember { mutableStateOf<Match?>(null) }
    var offset by remember { mutableStateOf(0L) }
    var now by remember { mutableStateOf(System.currentTimeMillis()) }
    var choice by remember { mutableStateOf<Pair<Int, String>?>(null) }
    var graded by remember { mutableStateOf<MatchGraded?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var left by remember { mutableStateOf(false) }
    fun accept(m: Match) {
        offset = Instant.parse(m.serverNow).toEpochMilli() - System.currentTimeMillis()
        match = m
    }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) {
        if (match?.state == "active" && !left) {
            left = true
            scope.launch { runCatching { api.event(EventBody("app_backgrounded", id)) } }
        }
    }
    LaunchedEffect(left) {
        while (!left && match?.state !in listOf("finished", "expired")) {
            try { accept(api.match(id, language)); error = null }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = errorCode(e) }
            delay(1000)
        }
    }
    LaunchedEffect(Unit) { while (true) { now = System.currentTimeMillis(); delay(200) } }

    error?.let { Text(stringResource(R.string.error, it)) }
    if (left) Title(stringResource(R.string.forfeited))
    val m = match
    if (m != null && !left) {
        m.players.forEach { p ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Avatar(p.avatarId, p.colorId, p.username, Modifier.size(48.dp))
                Text("  ${p.username} · ${p.score} · ${p.answered}/${m.total}")
            }
        }
        val current = m.current
        val result = m.result
        if (result != null) {
            val best = m.players.maxOfOrNull { it.score }
            val mine = m.players.firstOrNull { it.isMe }?.score
            Title(stringResource(when {
                result.winnerUserId == null -> R.string.draw
                mine == best -> R.string.won
                else -> R.string.lost
            }))
            Text("+${result.starsAwarded} ★ · +${result.pointsAwarded} pts")
        } else if (current != null) {
            val server = now + offset
            val wait = Instant.parse(current.opensAt).toEpochMilli() - server
            val question = m.questions.firstOrNull()
            if (wait > 0) Title("${(wait + 999) / 1000}")
            else if (question != null) {
                Title(stringResource(R.string.seconds, ((Instant.parse(current.closesAt).toEpochMilli() - server + 999) / 1000).coerceAtLeast(0).toInt()))
                Text(question.text, style = MaterialTheme.typography.headlineSmall)
                val answered = current.answered || choice?.first == current.index
                question.options.forEach { option ->
                    val right = graded?.index == current.index && graded?.correctOptionId == option.id
                    val picked = choice == (current.index to option.id)
                    val mark = if (right) " ✓" else if (picked && graded?.index == current.index) " ✕" else if (picked) " •" else ""
                    OutlinedButton({
                        choice = current.index to option.id
                        scope.launch {
                            try {
                                val g = api.matchAnswer(id, MatchAnswer(current.index, option.id, language))
                                graded = g; accept(g.match)
                                Fx.play(if (g.correct) R.raw.correct else R.raw.wrong, 40)
                            } catch (e: CancellationException) { throw e }
                            catch (e: Exception) { error = errorCode(e) }
                        }
                    }, Modifier.fillMaxWidth().heightIn(min = 64.dp), enabled = !answered) { Text(option.text + mark) }
                }
            }
        } else CircularProgressIndicator()
    }
    BigButton(stringResource(R.string.home), onExit)
}
