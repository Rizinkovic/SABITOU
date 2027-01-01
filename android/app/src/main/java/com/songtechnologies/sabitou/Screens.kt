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
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.ui.graphics.graphicsLayer

import androidx.compose.animation.core.*
import androidx.compose.foundation.Image
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
/** The logo surrounded by slowly floating subject symbols. */
@Composable
fun BrandArt(modifier: Modifier = Modifier) {
    val t by rememberInfiniteTransition(label = "idle").animateFloat(-1f, 1f, infiniteRepeatable(tween(2600, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "float")
    val colors = MaterialTheme.colorScheme
    Box(modifier.fillMaxWidth().height(260.dp), Alignment.Center) {
        Box(Modifier.size(240.dp).background(colors.secondaryContainer, CircleShape))
        Image(painterResource(R.drawable.logo), "Sabitou", Modifier.size(220.dp, 132.dp).graphicsLayer { translationY = t * 8f })
        listOf(Triple(Icons.Filled.Calculate, -112, -90), Triple(Icons.Filled.Science, 112, -70), Triple(Icons.Filled.Public, -108, 82), Triple(Icons.Filled.Lightbulb, 106, 96)).forEachIndexed { i, (icon, px, py) ->
            Surface(Modifier.offset(px.dp, py.dp).graphicsLayer { translationY = t * (if (i % 2 == 0) 18f else -18f); rotationZ = t * 6f }, RoundedCornerShape(14.dp), colors.primary, shadowElevation = 4.dp) {
                Icon(icon, null, Modifier.padding(10.dp).size(26.dp), colors.onPrimary)
            }
        }
    }
}

@Composable
fun IntroScreen(onStart: () -> Unit) = Screen {
    Spacer(Modifier.height(24.dp))
    BrandArt(Modifier.enter(0))
    Text(stringResource(R.string.intro_title), Modifier.enter(2), style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.ExtraBold)
    Text(stringResource(R.string.intro_body), Modifier.enter(4), style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
    Box(Modifier.enter(6)) { BigButton(stringResource(R.string.start), onStart) }
}

@Composable
fun WelcomeScreen(app: AppViewModel) = Screen {
    val context = LocalContext.current
    var email by remember { mutableStateOf("") }
    val shape = RoundedCornerShape(16.dp)
    BrandArt()
    Title("Sabitou")
    Text(stringResource(R.string.tagline))
    OutlinedButton({ app.google(context) }, Modifier.fillMaxWidth().heightIn(min = 54.dp), enabled = !app.busy, shape = shape) {
        Icon(painterResource(R.drawable.ic_google), null, Modifier.size(20.dp), Color.Unspecified)
        Spacer(Modifier.width(12.dp)); Text(stringResource(R.string.google))
    }
    OutlinedTextField(email, { email = it.trim() }, Modifier.fillMaxWidth(), singleLine = true, shape = shape,
        label = { Text(stringResource(R.string.email_label)) }, leadingIcon = { Icon(Icons.Filled.Email, null) })
    BigButton(stringResource(R.string.email)) { if ('@' in email) app.email(email) }
    if (app.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
    if (app.linkSent) Text(stringResource(R.string.sent))
    app.error?.let { Text(stringResource(R.string.error, it), color = MaterialTheme.colorScheme.error) }
}

@Composable
private fun Tile(icon: ImageVector, title: String, modifier: Modifier, detail: String? = null, onClick: () -> Unit) {
    val source = remember { MutableInteractionSource() }
    Surface(onClick, modifier.press(source), shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceVariant, interactionSource = source) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(icon, null, Modifier.size(28.dp), MaterialTheme.colorScheme.primary)
            Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            detail?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
        }
    }
}

@Composable
fun HomeScreen(app: AppViewModel, onCourse: (String) -> Unit, onCompetition: () -> Unit, onProfile: () -> Unit, onDuel: () -> Unit, onClash: () -> Unit) = Screen {
    val p = app.profile ?: return@Screen
    val colors = MaterialTheme.colorScheme
    val points by animateIntAsState(p.points, tween(900), label = "points")
    Row(Modifier.enter(0), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(stringResource(R.string.hello))
            Title(p.username ?: "Sabitou")
        }
        Avatar(p.avatarId, p.colorId, stringResource(R.string.profile), Modifier.size(64.dp).clickable(onClick = onProfile))
    }
    Surface(Modifier.fillMaxWidth().enter(1), RoundedCornerShape(28.dp), colors.primary) {
        Column(Modifier.padding(24.dp)) {
            Text(p.league, style = MaterialTheme.typography.titleMedium)
            Text("$points pts", style = MaterialTheme.typography.displayMedium, fontWeight = FontWeight.ExtraBold)
            Row(verticalAlignment = Alignment.CenterVertically) { Icon(Icons.Filled.Star, null); Text(" ${p.stars}") }
        }
    }
    Text(stringResource(R.string.courses), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
    app.boot?.courses?.filter { it.domainCode == p.domainCode || it.code in p.courseCodes }?.forEachIndexed { i, course ->
        val level = (app.boot?.progress?.firstOrNull { it.courseCode == course.code }?.highestLevel ?: 0) + 1
        Tile(Icons.Filled.PlayArrow, course.name.get(language), Modifier.fillMaxWidth().enter(2 + i.coerceAtMost(4)), stringResource(R.string.level, level)) { onCourse(course.code) }
    }
    Text(stringResource(R.string.challenges), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
    Tile(Icons.Filled.EmojiEvents, stringResource(R.string.competition), Modifier.fillMaxWidth(), onClick = onCompetition)
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Tile(Icons.Filled.Bolt, stringResource(R.string.duel), Modifier.weight(1f), onClick = onDuel)
        Tile(Icons.Filled.Group, stringResource(R.string.clash), Modifier.weight(1f), onClick = onClash)
    }
    Text(stringResource(R.string.warning), style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)
}

@Composable
fun RankingScreen(api: Api, me: String?) = Screen {
    var period by remember { mutableStateOf("weekly") }
    var board by remember { mutableStateOf<Board?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(period) {
        board = null; error = null
        try { board = api.leaderboard(period) }
        catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = errorCode(e) }
    }
    Title(stringResource(R.string.ranking))
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf("weekly" to R.string.ui_weekly, "allTime" to R.string.ui_all_time).forEach { (key, label) ->
            FilterChip(period == key, { period = key }, { Text(stringResource(label)) })
        }
    }
    error?.let { Text(stringResource(R.string.error, it)) }
    if (board == null && error == null) LinearProgressIndicator(Modifier.fillMaxWidth())
    if (board?.entries?.isEmpty() == true) Text(stringResource(R.string.ui_no_ranking))
    board?.entries?.forEachIndexed { i, e ->
        val colors = MaterialTheme.colorScheme
        Surface(Modifier.fillMaxWidth().enter(i.coerceAtMost(8)), RoundedCornerShape(16.dp), if (e.username == me) colors.secondaryContainer else colors.surfaceContainer) {
            Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                RoundMark("${e.rank}", e.rank <= 3)
                Text(e.username, Modifier.weight(1f).padding(horizontal = 12.dp), fontWeight = FontWeight.Bold)
                Text("${e.stars} ")
                Icon(Icons.Filled.Star, null, tint = colors.primary)
            }
        }
    }
}
