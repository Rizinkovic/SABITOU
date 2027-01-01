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
import androidx.compose.ui.draw.scale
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

import android.os.SystemClock
import androidx.compose.foundation.BorderStroke
import androidx.lifecycle.compose.LifecycleEventEffect
import java.time.Instant

class QuizViewModel(private val api: Api, private val open: suspend Api.() -> Quiz) : ViewModel() {
    var quiz by mutableStateOf<Quiz?>(null); private set
    val questions = mutableStateListOf<Question>()
    var index by mutableStateOf(0); private set
    var seconds by mutableStateOf(0); private set
    var locked by mutableStateOf(false); private set
    var choice by mutableStateOf<String?>(null); private set
    var graded by mutableStateOf<Graded?>(null); private set
    var result by mutableStateOf<Result?>(null); private set
    var error by mutableStateOf<String?>(null); private set
    var cancelled by mutableStateOf(false); private set
    private var serverBase = 0L
    private var shownAt = 0L
    private var timer: Job? = null

    init { request {
        val q = api.open()
        serverBase = Instant.parse(q.serverNow).toEpochMilli() - SystemClock.elapsedRealtime()
        questions.addAll(q.questions)
        quiz = q
    } }

    private fun request(block: suspend () -> Unit) {
        viewModelScope.launch {
            try { block() }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = errorCode(e) }
        }
    }

    /** Called once the question is drawn. Uses a monotonic clock. */
    fun shown() {
        val q = questions.getOrNull(index) ?: return
        if (locked || cancelled || timer?.isActive == true) return
        shownAt = serverBase + SystemClock.elapsedRealtime()
        val end = SystemClock.elapsedRealtime() + q.timeLimitSec * 1000L
        timer = viewModelScope.launch {
            while (SystemClock.elapsedRealtime() < end) {
                seconds = ((end - SystemClock.elapsedRealtime() + 999) / 1000).toInt()
                delay(100)
            }
            answer(null)
        }
    }

    fun answer(id: String?) {
        val q = quiz ?: return
        if (locked || cancelled) return
        locked = true; choice = id; timer?.cancel()
        request {
            val g = api.answer(q.sessionId, AnswerBody(index, id, Instant.ofEpochMilli(shownAt).toString()))
            g.upcoming?.let { questions.add(it) }
            graded = g
            if (g.correct) { delay(700); next() }
        }
    }

    fun next() {
        val q = quiz ?: return
        if (cancelled) return
        if (index == q.total - 1) request { result = api.complete(q.sessionId) }
        else { index++; locked = false; choice = null; graded = null }
    }

    fun leftApp() {
        val q = quiz ?: return
        if (result != null || cancelled) return
        cancelled = true; timer?.cancel()
        request { api.cancel(q.sessionId) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun QuizScreen(vm: QuizViewModel, onExit: () -> Unit) = Screen {
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { vm.leftApp() }
    val result = vm.result
    val question = vm.questions.getOrNull(vm.index)
    val leave = { vm.leftApp(); onExit() }
    LaunchedEffect(vm.graded) {
        vm.graded?.let { if (it.correct) Fx.play(R.raw.correct, 30) else Fx.play(R.raw.wrong, 180) }
    }
    LaunchedEffect(vm.seconds) { if (vm.seconds in 1..3 && !vm.locked) Fx.play(R.raw.tick) }
    LaunchedEffect(result) { if (result?.passed == true) Fx.play(R.raw.level_complete, 60) }
    vm.error?.let { Text(stringResource(R.string.error, it), color = MaterialTheme.colorScheme.error) }
    if (vm.cancelled) {
        Title(stringResource(R.string.cancelled))
        BigButton(stringResource(R.string.home), leave)
    } else if (result != null) {
        val zoom = remember { Animatable(0f) }
        LaunchedEffect(Unit) { zoom.animateTo(1f, spring(Spring.DampingRatioMediumBouncy, Spring.StiffnessLow)) }
        Box(Modifier.align(Alignment.CenterHorizontally).scale(zoom.value).size(140.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary), Alignment.Center) {
            Icon(if (result.passed) Icons.Filled.EmojiEvents else Icons.Filled.Replay, null, Modifier.size(72.dp), MaterialTheme.colorScheme.onPrimary)
        }
        Title(stringResource(if (result.passed) R.string.passed else R.string.failed))
        Text(stringResource(R.string.score, result.correct, result.total))
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            listOf("+${result.pointsAwarded}" to "Points", "+${result.starsAwarded}" to stringResource(R.string.ui_stars)).forEach { (value, name) ->
                Surface(Modifier.weight(1f), RoundedCornerShape(20.dp), MaterialTheme.colorScheme.secondaryContainer) {
                    Column(Modifier.padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(value, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.ExtraBold)
                        Text(name)
                    }
                }
            }
        }
        if (result.passed) AskNotifications()
        BigButton(stringResource(R.string.home), leave)
    } else if (question != null) {
        LaunchedEffect(vm.index) { withFrameNanos { }; vm.shown() }
        val total = vm.quiz?.total ?: 0
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(leave) { Icon(Icons.Filled.Close, stringResource(R.string.home)) }
            Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                repeat(total) { Box(Modifier.weight(1f).height(8.dp).clip(CircleShape).background(if (it <= vm.index) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant)) }
            }
            Text("${vm.index + 1}/$total", Modifier.padding(start = 12.dp))
        }
        Countdown(if (vm.seconds == 0 && !vm.locked) question.timeLimitSec else vm.seconds, question.timeLimitSec)
        QuestionCard(question.text)
        question.options.forEachIndexed { i, option ->
            val right = vm.graded?.correctOptionId == option.id
            AnswerTile(i, option.text, right, vm.graded != null && vm.choice == option.id && !right, vm.choice == option.id, !vm.locked) { vm.answer(option.id) }
        }
        vm.graded?.takeIf { !it.correct }?.let {
            val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true, confirmValueChange = { v -> v != SheetValue.Hidden })
            ModalBottomSheet(onDismissRequest = {}, sheetState = sheet) {
                Column(Modifier.padding(24.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    Icon(Icons.Filled.Lightbulb, null, Modifier.size(40.dp), MaterialTheme.colorScheme.primary)
                    Text(it.explanation, style = MaterialTheme.typography.bodyLarge)
                    BigButton(stringResource(R.string.next), vm::next)
                }
            }
        }
    } else if (vm.error == null) LinearProgressIndicator(Modifier.fillMaxWidth())
    else BigButton(stringResource(R.string.home), leave)
}
