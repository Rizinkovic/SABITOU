package com.songtechnologies.sabitou

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.songtechnologies.sabitou.domain.Rules

/** Levels are endless: show those passed, the current one and a few locked ones. */
@Composable
fun LevelsScreen(current: Int, onPlay: () -> Unit) = LazyColumn(
    Modifier.fillMaxSize().safeDrawingPadding(),
    state = rememberLazyListState((current - 3).coerceAtLeast(0)),
    contentPadding = PaddingValues(24.dp),
    verticalArrangement = Arrangement.spacedBy(12.dp),
) {
    items(maxOf(current + 10, Rules.MASTER_LEVEL)) { i ->
        val level = i + 1
        val status = stringResource(when {
            level < current -> R.string.level_passed
            level == current -> R.string.level_current
            else -> R.string.level_locked
        })
        val master = if (level == Rules.MASTER_LEVEL) " · " + stringResource(R.string.master) else ""
        FilledTonalButton(onPlay, Modifier.fillMaxWidth().heightIn(min = 56.dp), enabled = level == current) {
            Text(stringResource(R.string.level, level) + master + " · " + status)
        }
    }
}
