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

@Composable
fun QuizScreen(vm: QuizViewModel, onExit: () -> Unit) = Screen {
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { vm.leftApp() }
    val result = vm.result
    val question = vm.questions.getOrNull(vm.index)
    LaunchedEffect(vm.graded) {
        vm.graded?.let { if (it.correct) Fx.play(R.raw.correct, 30) else Fx.play(R.raw.wrong, 180) }
    }
    LaunchedEffect(vm.seconds) { if (vm.seconds in 1..3 && !vm.locked) Fx.play(R.raw.tick) }
    LaunchedEffect(result) { if (result?.passed == true) Fx.play(R.raw.level_complete, 60) }
    vm.error?.let { Text(stringResource(R.string.error, it)) }
    if (vm.cancelled) Title(stringResource(R.string.cancelled))
    else if (result != null) {
        Title(stringResource(if (result.passed) R.string.passed else R.string.failed))
        Text(stringResource(R.string.score, result.correct, result.total) + " · +${result.pointsAwarded} pts · +${result.starsAwarded} ★")
        if (result.passed) AskNotifications()
    } else if (question != null) {
        LaunchedEffect(vm.index) { withFrameNanos { }; vm.shown() }
        Text(stringResource(R.string.question, vm.index + 1, vm.quiz?.total ?: 0))
        Title(stringResource(R.string.seconds, vm.seconds))
        Text(question.text, style = MaterialTheme.typography.headlineSmall)
        question.options.forEach { option ->
            val right = vm.graded?.correctOptionId == option.id
            val wrong = vm.graded != null && vm.choice == option.id && !right
            val mark = when { right -> " ✓ " + stringResource(R.string.correct); wrong -> " ✕ " + stringResource(R.string.wrong); else -> "" }
            OutlinedButton({ vm.answer(option.id) }, Modifier.fillMaxWidth().heightIn(min = 64.dp), enabled = !vm.locked,
                border = BorderStroke(if (right || wrong) 3.dp else 1.dp, when { right -> Success; wrong -> Failure; else -> MaterialTheme.colorScheme.primary })
            ) { Text(option.text + mark, color = MaterialTheme.colorScheme.onSurface) }
        }
        vm.graded?.takeIf { !it.correct }?.let {
            Text(it.explanation)
            BigButton(stringResource(R.string.next), vm::next)
        }
    } else if (vm.error == null) CircularProgressIndicator()
    BigButton(stringResource(R.string.home)) { vm.leftApp(); onExit() }
}
