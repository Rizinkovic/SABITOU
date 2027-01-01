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
    error?.let { Text(stringResource(R.string.error, it), color = MaterialTheme.colorScheme.error) }
    if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
    fun search() { if (query.trim().length >= 2) act { found = api.search(query.trim()).users } }
    OutlinedTextField(query, { query = it.take(20) }, Modifier.fillMaxWidth(), singleLine = true, shape = RoundedCornerShape(28.dp),
        placeholder = { Text(stringResource(R.string.search)) },
        trailingIcon = { IconButton({ search() }) { Icon(Icons.Filled.Search, stringResource(R.string.search)) } })
    val known = data?.let { d -> (d.friends + d.incoming.map { it.user } + d.outgoing.map { it.user }).map { it.id } }.orEmpty()
    val others = found.filter { it.id !in known }
    if (others.isNotEmpty()) Section(stringResource(R.string.ui_discover)) {
        others.forEach { user -> Person(user) { IconButton({ act { api.request(UserBody(user.id)).check() } }) { Icon(Icons.Filled.PersonAdd, stringResource(R.string.add)) } } }
    }
    data?.incoming?.takeIf { it.isNotEmpty() }?.let { list -> Section(stringResource(R.string.ui_requests)) {
        list.forEach { r -> Person(r.user) {
            IconButton({ act { api.acceptRequest(r.requestId).check() } }) { Icon(Icons.Filled.Check, stringResource(R.string.accept)) }
            IconButton({ act { api.decline(r.requestId).check() } }) { Icon(Icons.Filled.Close, stringResource(R.string.decline)) }
        } }
    } }
    data?.outgoing?.takeIf { it.isNotEmpty() }?.let { list -> Section(stringResource(R.string.ui_sent)) {
        list.forEach { r -> Person(r.user) { TextButton({ act { api.decline(r.requestId).check() } }) { Text(stringResource(R.string.cancel)) } } }
    } }
    data?.let { d -> Section(stringResource(R.string.friends)) {
        if (d.friends.isEmpty()) Text(stringResource(R.string.ui_no_friends))
        d.friends.forEach { user ->
            val remove = stringResource(R.string.remove)
            val block = stringResource(R.string.block)
            Person(user) {
                var menu by remember { mutableStateOf(false) }
                Box {
                    IconButton({ menu = true }) { Icon(Icons.Filled.MoreVert, user.username) }
                    DropdownMenu(menu, { menu = false }) {
                        DropdownMenuItem({ Text(remove) }, { menu = false; pending = Pair<String, suspend () -> Unit>("$remove ${user.username} ?", { api.remove(user.id).check() }) })
                        DropdownMenuItem({ Text(block) }, { menu = false; pending = Pair<String, suspend () -> Unit>("$block ${user.username} ?", { api.block(UserBody(user.id)).check() }) })
                        DropdownMenuItem({ Text(stringResource(R.string.report)) }, { menu = false; reported = user })
                    }
                }
            }
        }
    } }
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
private fun Person(user: UserCard, actions: @Composable RowScope.() -> Unit) = Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
    RoundMark(user.username.take(1).uppercase())
    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
        Text(user.username, fontWeight = FontWeight.Bold)
        user.league?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
    }
    actions()
}
