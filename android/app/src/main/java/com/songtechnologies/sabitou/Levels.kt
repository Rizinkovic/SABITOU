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
import androidx.compose.foundation.lazy.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.songtechnologies.sabitou.domain.Rules

/** Levels are endless: a winding path of passed, current and locked levels. */
@Composable
fun LevelsScreen(current: Int, onPlay: () -> Unit) {
    val pulse by rememberInfiniteTransition(label = "current").animateFloat(1f, 1.12f, infiniteRepeatable(tween(900), RepeatMode.Reverse), label = "pulse")
    val colors = MaterialTheme.colorScheme
    LazyColumn(Modifier.fillMaxSize().safeDrawingPadding(), rememberLazyListState((current - 3).coerceAtLeast(0)), PaddingValues(24.dp)) {
        items(maxOf(current + 10, Rules.MASTER_LEVEL)) { i ->
            val level = i + 1
            val status = stringResource(when { level < current -> R.string.level_passed; level == current -> R.string.level_current; else -> R.string.level_locked })
            val bias = listOf(-0.6f, 0f, 0.6f, 0f)[i % 4]
            Box(Modifier.fillMaxWidth().padding(vertical = 10.dp)) {
                Column(Modifier.align(BiasAlignment(bias, 0f)), horizontalAlignment = Alignment.CenterHorizontally) {
                    Surface(onPlay, Modifier.size(76.dp).scale(if (level == current) pulse else 1f), level == current, CircleShape,
                        when { level < current -> Success; level == current -> colors.primary; else -> colors.surfaceVariant },
                        if (level <= current) colors.surface else colors.onSurfaceVariant, border = BorderStroke(3.dp, colors.onSurface)) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(when { level == Rules.MASTER_LEVEL -> Icons.Filled.WorkspacePremium; level < current -> Icons.Filled.Check; level == current -> Icons.Filled.PlayArrow; else -> Icons.Filled.Lock }, status, Modifier.size(36.dp))
                        }
                    }
                    Text(stringResource(R.string.level, level) + if (level == Rules.MASTER_LEVEL) " · " + stringResource(R.string.master) else "", fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}
