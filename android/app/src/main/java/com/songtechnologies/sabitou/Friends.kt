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

@Composable
fun FriendsScreen(api: Api) = Screen {
    val scope = rememberCoroutineScope()
    var data by remember { mutableStateOf<Friends?>(null) }
    var found by remember { mutableStateOf<List<UserCard>>(emptyList()) }
    var query by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var pending by remember { mutableStateOf<Pair<String, suspend () -> Unit>?>(null) }
    var reported by remember { mutableStateOf<UserCard?>(null) }

    fun act(block: suspend () -> Unit) {
        if (busy) return
        busy = true; error = null
        scope.launch {
            try { block(); data = api.friends() }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = errorCode(e) }
            busy = false
        }
    }
    fun retrofit2.Response<Unit>.check() { if (!isSuccessful) throw retrofit2.HttpException(this) }
    LaunchedEffect(Unit) { act { found = api.suggestions().users } }

    Title(stringResource(R.string.friends))
    error?.let { Text(stringResource(R.string.error, it)) }
    if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
    OutlinedTextField(query, { query = it.take(20) }, Modifier.fillMaxWidth(), singleLine = true)
    BigButton(stringResource(R.string.search)) { if (query.trim().length >= 2) act { found = api.search(query.trim()).users } }
    val known = data?.let { d -> (d.friends + d.incoming.map { it.user } + d.outgoing.map { it.user }).map { it.id } }.orEmpty()
    found.filter { it.id !in known }.forEach { user ->
        Person(user) { TextButton({ act { api.request(UserBody(user.id)).check() } }) { Text(stringResource(R.string.add)) } }
    }
    data?.incoming?.forEach { r ->
        Person(r.user) {
            TextButton({ act { api.acceptRequest(r.requestId).check() } }) { Text(stringResource(R.string.accept)) }
            TextButton({ act { api.decline(r.requestId).check() } }) { Text(stringResource(R.string.decline)) }
        }
    }
    data?.outgoing?.forEach { r ->
        Person(r.user) { TextButton({ act { api.decline(r.requestId).check() } }) { Text(stringResource(R.string.cancel)) } }
    }
    data?.friends?.forEach { user ->
        val remove = stringResource(R.string.remove)
        val block = stringResource(R.string.block)
        Person(user) {
            TextButton({ pending = Pair<String, suspend () -> Unit>("$remove ${user.username} ?", { api.remove(user.id).check() }) }) { Text(remove) }
            TextButton({ pending = Pair<String, suspend () -> Unit>("$block ${user.username} ?", { api.block(UserBody(user.id)).check() }) }) { Text(block) }
            TextButton({ reported = user }) { Text(stringResource(R.string.report)) }
        }
    }
    pending?.let { (message, action) -> Confirm(message, onDismiss = { pending = null }) { pending = null; act(action) } }
    reported?.let { user ->
        val reasons = listOf("harassment", "inappropriate_content", "cheating", "impersonation", "other")
        val labels = stringArrayResource(R.array.reasons)
        AlertDialog(
            onDismissRequest = { reported = null }, confirmButton = {},
            text = { Column { reasons.forEachIndexed { i, reason ->
                TextButton({ reported = null; act { api.report(ReportBody(user.id, reason)).check() } }) { Text(labels[i]) }
            } } },
        )
    }
}

@Composable
private fun Person(user: UserCard, actions: @Composable RowScope.() -> Unit) = Card(Modifier.fillMaxWidth()) {
    Column(Modifier.padding(12.dp)) {
        Text(user.username + (user.league?.let { " · $it" } ?: ""))
        Row(content = actions)
    }
}
