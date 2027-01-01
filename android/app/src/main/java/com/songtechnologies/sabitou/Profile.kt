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

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color

private val avatars = listOf(R.drawable.avatar_1, R.drawable.avatar_2, R.drawable.avatar_3, R.drawable.avatar_4, R.drawable.avatar_5, R.drawable.avatar_6)
private val backgrounds = listOf(Color(0xFFF6E9D8), Color(0xFFF4B942), Color(0xFF8FC9B9), Color(0xFF9DB9E8), Color(0xFFE99A7C), Color(0xFFB9A3D0))

@Composable
fun Avatar(avatarId: Int, colorId: Int, description: String, modifier: Modifier = Modifier) = Image(
    painterResource(avatars[(avatarId - 1).mod(avatars.size)]), description,
    modifier.clip(CircleShape).background(backgrounds[(colorId - 1).mod(backgrounds.size)]),
)

@Composable
fun ProfileScreen(app: AppViewModel, onStats: () -> Unit) = Screen {
    val p = app.profile ?: return@Screen
    var avatar by remember { mutableStateOf(p.avatarId.coerceIn(1, 6)) }
    var color by remember { mutableStateOf(p.colorId.coerceIn(1, 6)) }
    var bio by remember { mutableStateOf(p.bio) }
    Surface(Modifier.fillMaxWidth(), RoundedCornerShape(28.dp), MaterialTheme.colorScheme.primary) {
        Column(Modifier.padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Avatar(avatar, color, p.username.orEmpty(), Modifier.size(120.dp))
            Title(p.username.orEmpty())
            Text(p.league)
            Row(Modifier.fillMaxWidth(), Arrangement.SpaceEvenly) {
                listOf("${p.points}" to "Points", "${p.stars}" to stringResource(R.string.ui_stars), "${p.highestLevel}" to stringResource(R.string.ui_best_level)).forEach { (value, name) ->
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(value, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.ExtraBold)
                        Text(name, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
    }
    LinkRow(Icons.Filled.BarChart, stringResource(R.string.ui_stats), onStats)
    val label = stringResource(R.string.choose_avatar)
    (1..6).chunked(3).forEach { row ->
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
            row.forEach { id -> Avatar(id, color, "$label $id", Modifier.size(if (id == avatar) 80.dp else 64.dp).clickable { avatar = id }) }
        }
    }
    val colorLabel = stringResource(R.string.choose_color)
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        backgrounds.forEachIndexed { i, c ->
            Box(Modifier.size(48.dp).clip(CircleShape).background(c).clickable(onClickLabel = "$colorLabel ${i + 1}") { color = i + 1 }) {
                if (color == i + 1) Icon(Icons.Filled.Check, null, Modifier.align(Alignment.Center), Color(0xFF2A1B15))
            }
        }
    }
    OutlinedTextField(bio, { bio = it.take(Rules.MAX_BIO_LENGTH) }, Modifier.fillMaxWidth(), label = { Text("Bio") }, shape = RoundedCornerShape(16.dp), supportingText = { Text("${bio.length}/${Rules.MAX_BIO_LENGTH}") })
    app.error?.let { Text(stringResource(R.string.error, it)) }
    BigButton(stringResource(R.string.save)) { app.saveLook(LookBody(avatar, color, bio.trim())) }
}

