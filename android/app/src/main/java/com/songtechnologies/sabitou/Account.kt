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
import androidx.compose.ui.platform.LocalContext
import com.songtechnologies.sabitou.data.*
import kotlinx.coroutines.*
import java.time.LocalDate
import java.time.format.TextStyle

@Composable
fun AccountScreen(app: AppViewModel) = Screen {
    val p = app.profile ?: return@Screen
    val boot = app.boot ?: return@Screen
    val context = LocalContext.current
    var name by remember(p.username) { mutableStateOf(p.username.orEmpty()) }
    var available by remember { mutableStateOf<Boolean?>(null) }
    var courses by remember(p.courseCodes) { mutableStateOf(p.courseCodes.toSet()) }
    var picked by remember { mutableStateOf<String?>(null) }
    var step by remember { mutableStateOf(0) }
    val valid = name.matches(Regex("[A-Za-z0-9_]{3,20}"))
    LaunchedEffect(name) {
        available = null
        if (valid && name != p.username) {
            delay(400)
            try { available = app.api.usernameAvailable(name).available }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { available = null }
        }
    }
    Title(stringResource(R.string.ui_account))
    if (app.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
    app.error?.let { Text(stringResource(R.string.error, it), color = MaterialTheme.colorScheme.error) }
    if (app.linkSent) Text(stringResource(R.string.sent))
    Section(stringResource(R.string.ui_username)) {
        val locked = p.usernameChangeAllowedAt
        OutlinedTextField(name, { name = it.take(20) }, Modifier.fillMaxWidth(), enabled = locked == null, singleLine = true, shape = RoundedCornerShape(16.dp),
            leadingIcon = { Icon(Icons.Filled.AlternateEmail, null) },
            supportingText = {
                Text(when {
                    locked != null -> stringResource(R.string.ui_next_change, locked.take(10))
                    available == true -> stringResource(R.string.available)
                    available == false -> stringResource(R.string.taken)
                    else -> stringResource(R.string.ui_username_rule)
                })
            })
        Button({ app.saveUsername(name) }, enabled = available == true && !app.busy) { Text(stringResource(R.string.save)) }
    }
    Section(stringResource(R.string.ui_extra_courses)) {
        FlowChips(boot.courses.filter { it.isAdditional }.map { it.code to it.name.get(language) }, courses) { code ->
            courses = if (code in courses) courses - code else if (courses.size < 3) courses + code else courses
        }
        Button({ app.saveCourses(courses.toList()) }, enabled = courses != p.courseCodes.toSet() && !app.busy) { Text(stringResource(R.string.save)) }
    }
    Section(stringResource(R.string.ui_domain)) {
        Text(stringResource(R.string.domain_warning), color = MaterialTheme.colorScheme.error)
        FlowChips(boot.domains.map { it.code to it.name.get(language) }, setOfNotNull(p.domainCode)) { code ->
            if (code != p.domainCode) { picked = code; step = 1 }
        }
    }
    picked?.let { code ->
        if (step == 1) Confirm(stringResource(R.string.ui_erase), onDismiss = { picked = null }) { step = 2 }
        else AlertDialog(
            onDismissRequest = { picked = null },
            text = { Text(stringResource(R.string.ui_reauth)) },
            confirmButton = { TextButton({ picked = null; app.changeDomainWithGoogle(context, code) }) { Text("Google") } },
            dismissButton = { TextButton({ picked = null; app.changeDomainByEmail(code) }) { Text(stringResource(R.string.ui_by_email)) } },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FlowChips(items: List<Pair<String, String>>, selected: Set<String>, onClick: (String) -> Unit) =
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        items.forEach { (code, label) ->
            FilterChip(code in selected, { onClick(code) }, { Text(label) }, leadingIcon = if (code in selected) ({ Icon(Icons.Filled.Check, null, Modifier.size(18.dp)) }) else null)
        }
    }

@Composable
fun StatsScreen(app: AppViewModel) = Screen {
    var stats by remember { mutableStateOf<Stats?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) {
        try { stats = app.api.stats() }
        catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = errorCode(e) }
    }
    Title(stringResource(R.string.ui_stats))
    error?.let { Text(stringResource(R.string.error, it)) }
    val s = stats
    if (s == null) { if (error == null) LinearProgressIndicator(Modifier.fillMaxWidth()) } else {
        val answered = s.courses.sumOf { it.answered }
        val accuracy = if (answered == 0) 0 else s.courses.sumOf { it.correct } * 100 / answered
        val best = s.courses.maxByOrNull { it.highestLevel }?.courseCode
        val bestName = app.boot?.courses?.firstOrNull { it.code == best }?.name?.get(language) ?: "-"
        listOf(
            R.string.ui_accuracy to "$accuracy %", R.string.ui_answered to "$answered",
            R.string.ui_streak to "${s.streakDays}", R.string.ui_time to "${s.timeSpentSec / 60} min",
            R.string.ui_duels to "${s.duels.won}/${s.duels.played}", R.string.ui_best_course to bestName,
        ).chunked(2).forEachIndexed { i, row ->
            Row(Modifier.enter(i), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                row.forEach { (label, value) ->
                    Surface(Modifier.weight(1f), RoundedCornerShape(20.dp), MaterialTheme.colorScheme.surfaceContainer) {
                        Column(Modifier.padding(16.dp)) {
                            Text(value, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.ExtraBold, maxLines = 2)
                            Text(stringResource(label), style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        }
        Section(stringResource(R.string.ui_activity)) {
            val top = s.week.maxOfOrNull { it.answered }?.coerceAtLeast(1) ?: 1
            val grow = remember { Animatable(0f) }
            LaunchedEffect(Unit) { grow.animateTo(1f, tween(700)) }
            Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.Bottom) {
                s.week.forEach { day ->
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text("${day.answered}", style = MaterialTheme.typography.labelSmall)
                        Box(Modifier.width(24.dp).height((4 + 100 * grow.value * day.answered / top).dp).clip(RoundedCornerShape(8.dp)).background(MaterialTheme.colorScheme.primary))
                        Text(LocalDate.parse(day.date).dayOfWeek.getDisplayName(TextStyle.NARROW, java.util.Locale.getDefault()))
                    }
                }
            }
        }
    }
}
