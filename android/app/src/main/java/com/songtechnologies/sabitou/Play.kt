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
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.draw.scale

private val tones = listOf(Color(0xFFF4B942), Color(0xFF8FC9B9), Color(0xFF9DB9E8), Color(0xFFE99A7C))

/** Answer card. right/wrong always carry an icon and a label, not only colour. */
@Composable
fun AnswerTile(i: Int, text: String, right: Boolean, wrong: Boolean, picked: Boolean, enabled: Boolean, onClick: () -> Unit) {
    val source = remember { MutableInteractionSource() }
    val pop by animateFloatAsState(if (right) 1.03f else 1f, spring(Spring.DampingRatioMediumBouncy), label = "pop")
    val fill by androidx.compose.animation.animateColorAsState(when { right -> Success; wrong -> Failure; else -> tones[i % 4] })
    val ink = if (right || wrong) Color.White else Ebony
    Surface(onClick, Modifier.fillMaxWidth().scale(pop).press(source), enabled, RoundedCornerShape(18.dp), fill, ink,
        border = BorderStroke(if (picked) 4.dp else 2.dp, Ebony), interactionSource = source) {
        Row(Modifier.heightIn(min = 64.dp).padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("ABCD".getOrElse(i) { '?' }.toString(), fontWeight = FontWeight.ExtraBold)
            Text(text, Modifier.weight(1f).padding(horizontal = 16.dp), fontWeight = FontWeight.Bold)
            if (right) Icon(Icons.Filled.CheckCircle, stringResource(R.string.correct))
            if (wrong) Icon(Icons.Filled.Cancel, stringResource(R.string.wrong))
        }
    }
}

@Composable
fun Countdown(seconds: Int, limit: Int) {
    val share by animateFloatAsState(seconds.toFloat() / limit.coerceAtLeast(1), tween(300), label = "time")
    val color = if (seconds <= 3) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary
    Row(verticalAlignment = Alignment.CenterVertically) {
        Icon(Icons.Filled.Timer, null, tint = color)
        LinearProgressIndicator(progress = { share }, modifier = Modifier.weight(1f).padding(horizontal = 12.dp).height(12.dp), color = color)
        Text(stringResource(R.string.seconds, seconds), color = color, fontWeight = FontWeight.ExtraBold)
    }
}

@Composable
fun QuestionCard(text: String) = Surface(Modifier.fillMaxWidth(), RoundedCornerShape(24.dp), MaterialTheme.colorScheme.surfaceContainer) {
    Box(Modifier.heightIn(min = 160.dp).padding(24.dp), Alignment.Center) {
        Text(text, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
    }
}
