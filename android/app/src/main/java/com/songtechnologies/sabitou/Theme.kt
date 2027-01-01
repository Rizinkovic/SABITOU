package com.songtechnologies.sabitou
import androidx.compose.animation.core.*
import androidx.compose.foundation.interaction.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.graphicsLayer
import kotlinx.coroutines.delay
import android.os.SystemClock
import androidx.activity.*
import androidx.activity.compose.setContent
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.res.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.ui.graphics.Color

val Laterite = Color(0xFFA63D20)
val Chalk = Color(0xFFF6E9D8)
val Ebony = Color(0xFF2A1B15)
val Success = Color(0xFF1E6B45)
val Failure = Color(0xFFA11D2F)

@Composable
fun SabitouTheme(content: @Composable () -> Unit) {
    val colors = if (Prefs.theme == 2 || (Prefs.theme == 0 && isSystemInDarkTheme()))
        darkColorScheme(primary = Color(0xFFFFB59F), onPrimary = Ebony, background = Ebony, surface = Ebony, onSurface = Chalk, onBackground = Chalk, surfaceVariant = Color(0xFF3D2A22), onSurfaceVariant = Color(0xFFDCC5B5), secondaryContainer = Color(0xFF6B2D1B), onSecondaryContainer = Chalk, surfaceContainer = Color(0xFF33221B))
    else lightColorScheme(primary = Laterite, background = Color(0xFFFBF8F4), surface = Color(0xFFFBF8F4), onSurface = Ebony, onBackground = Ebony, surfaceVariant = Color(0xFFF3E6DA), onSurfaceVariant = Color(0xFF6A5247), secondaryContainer = Chalk, onSecondaryContainer = Ebony, surfaceContainer = Color(0xFFF7EEE5))
    MaterialTheme(colorScheme = colors, content = content)
}

@Composable
fun Screen(content: @Composable ColumnScope.() -> Unit) = Column(
    Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(24.dp),
    verticalArrangement = Arrangement.spacedBy(16.dp), content = content
)

@Composable
fun Title(text: String) = Text(text, style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.ExtraBold)

@Composable
fun Modifier.press(source: androidx.compose.foundation.interaction.InteractionSource): Modifier {
    val down by source.collectIsPressedAsState()
    val s by animateFloatAsState(if (down) .95f else 1f, label = "press")
    return graphicsLayer { scaleX = s; scaleY = s }
}

@Composable
fun Modifier.enter(index: Int): Modifier {
    val a = remember { Animatable(0f) }
    LaunchedEffect(Unit) { delay(index * 60L); a.animateTo(1f, tween(280)) }
    return graphicsLayer { alpha = a.value; translationY = (1 - a.value) * 40f }
}

@Composable
fun BigButton(text: String, onClick: () -> Unit) {
    val source = remember { MutableInteractionSource() }
    Button(onClick, Modifier.fillMaxWidth().heightIn(min = 54.dp).press(source), shape = RoundedCornerShape(16.dp), interactionSource = source) { Text(text, fontWeight = FontWeight.Bold) }
}
